import os
import sys
import subprocess
import time
import socket
import selectors
import queue
import struct
import threading
import json
import zlib
import ipaddress
from collections import deque
from datetime import datetime, timezone, timedelta
from typing import Dict, List, Optional, Any
import numpy as np
import paho.mqtt.client as mqtt
import psycopg2
from psycopg2.extras import execute_values
from psycopg2.pool import ThreadedConnectionPool
from loguru import logger

from db import DATABASE_URL, SessionLocal
from config import (
    MQTT_BROKER,
    MQTT_PORT,
    MQTT_USER,
    MQTT_PASSKEY,
    BASE_UDP_PORT,
    GATEWAY_IP,
    AUTO_SCHEDULER_ENABLED,
    MEASUREMENT_INTERVAL_SEC,
    SAMPLE_DURATION_SEC,
    MEASUREMENT_AXIS
)
from models.models import (
    MasterTable as MasterTableModel,
    Checkpoint as CheckpointModel,
    Machine as MachineModel,
    TrendMetric as TrendMetricModel,
    WaveformChunk as WaveformChunkModel
)
from services.signal_processing import compute_time_domain_metrics

# Clean DSN for psycopg2
DB_DSN = DATABASE_URL.replace("postgresql+psycopg2://", "postgresql://")

# Full-scale range sensitivity multipliers (g/LSB)
FS_RANGES = {
    "2": 0.000061,
    "4": 0.000122,
    "8": 0.000244,
    "16": 0.000488
}
DEFAULT_SENSITIVITY = 0.000122  # ±4g
SAMPLING_RATE = 26666.666

# UDP packet layouts:
# 3-Axis Simultaneous Format: uint32 seq, 600 int16 samples (200 triplets X,Y,Z), uint16 full_scale_g, uint64 timestamp_us, uint8 axis ('A' = 65) = 1215 bytes
PACKET_STRUCT_1215 = struct.Struct("<I600hHQB")
PACKET_SIZE_1215 = struct.calcsize("<I600hHQB")

# Standard WVM node format: uint32 seq, 1024 int16 samples, uint16 count/scale, uint64 timestamp_us, uint8 axis = 2063 bytes
PACKET_STRUCT_2063 = struct.Struct("<I1024hHQB")
PACKET_SIZE_2063 = struct.calcsize("<I1024hHQB")

# Legacy format: uint32 seq, 1024 int16 samples, uint8 fs_raw, uint64 timestamp_us, uint8 axis = 2060 bytes
PACKET_STRUCT_2060 = struct.Struct("<I1024hBQB")
PACKET_SIZE_2060 = struct.calcsize("<I1024hBQB")


def get_interface_ip_for_target(target_ip: str) -> str:
    """Query OS routing table to determine which local interface IP routes to target_ip."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect((target_ip, 1))
        ip = s.getsockname()[0]
        return ip if ip and not ip.startswith("127.") else "127.0.0.1"
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


def detect_local_ip(target_ip: str) -> str:
    """Auto-detect which local IP interface (e.g. 10.42.0.1 or 172.18.x.x) routes to the target node."""
    if GATEWAY_IP:
        return GATEWAY_IP
    return get_interface_ip_for_target(target_ip)


def _get_local_interface_networks() -> List[ipaddress.IPv4Network]:
    """Return IPv4 networks (with real prefix lengths like /22, /24, /16) for all non-loopback interfaces."""
    nets: List[ipaddress.IPv4Network] = []
    try:
        res = subprocess.run(
            ["ip", "-o", "-4", "addr", "show"],
            capture_output=True,
            text=True,
            timeout=2,
            check=False,
        )
        if res.returncode == 0:
            for line in res.stdout.splitlines():
                parts = line.split()
                if "inet" in parts:
                    idx = parts.index("inet")
                    cidr = parts[idx + 1]
                    if not cidr.startswith("127."):
                        nets.append(ipaddress.ip_network(cidr, strict=False))
    except Exception:
        pass
    return nets


def is_node_on_local_subnet(node_ip: str) -> bool:
    """
    Verify if the sensor node IP is directly attached to this aggregator's local network/subnet.
    Uses actual OS interface subnet masks (e.g., /22 for dedicated router, /24 for hotspot).
    Prevents cross-aggregator ingestion across bridged MQTT brokers.
    """
    try:
        if not node_ip or node_ip.startswith("127."):
            return False
        addr = ipaddress.ip_address(node_ip)
        nets = _get_local_interface_networks()
        if nets:
            return any(addr in net for net in nets)
        local_ip = get_interface_ip_for_target(node_ip)
        if local_ip.startswith("127."):
            return False
        net_node = ipaddress.ip_network(f"{node_ip}/24", strict=False)
        net_local = ipaddress.ip_network(f"{local_ip}/24", strict=False)
        return net_node == net_local
    except Exception as e:
        logger.warning(f"[AGGREGATOR] Subnet check failed for {node_ip}: {e}")
        return False


class UDPStreamIngester:
    """
    Handles high-throughput UDP ingestion, real-time metric extraction,
    and tiered database writes (1 Hz Trend Metrics + Compressed Waveform Chunks).
    """
    def __init__(self, device_name: str, port: int, checkpoint_id: int, pool: ThreadedConnectionPool, broadcast_callback=None):
        self.device_name = device_name
        self.port = port
        self.checkpoint_id = checkpoint_id
        self.pool = pool
        self.broadcast_callback = broadcast_callback
        
        self.stop_event = threading.Event()
        self.thread: Optional[threading.Thread] = None
        self.db_thread: Optional[threading.Thread] = None
        self.db_queue: queue.Queue = queue.Queue(maxsize=128)
        self.sock: Optional[socket.socket] = None
        self.tcp_sock: Optional[socket.socket] = None
        self.tcp_clients: Dict[int, Any] = {}
        self.tcp_eof_event = threading.Event()
        self.transport_mode: str = "UDP"
        self.packets_received: int = 0
        self.started_at: float = time.time()
        
        self.axis: Optional[str] = None
        self.current_fs: str = "4"
        self.sensitivity: float = DEFAULT_SENSITIVITY
        self.records_flushed = 0
        self.chunks_flushed = 0
        self.time_offset_us: Optional[int] = None
        self.last_packet_time = time.time()
        
        # Mode detection (True when receiving 1,215-byte 3-axis packets)
        self.is_3axis: bool = False

        # Legacy 1-channel rolling accumulation buffer (~26,624 samples)
        self.second_raw_int16 = []
        self.second_start_time: Optional[datetime] = None
        self.session_samples: List[int] = []

        # 3-channel simultaneous rolling accumulation buffers (~26,600 samples per axis)
        self.second_raw_x: List[int] = []
        self.second_raw_y: List[int] = []
        self.second_raw_z: List[int] = []
        self.second_start_time_3ch: Optional[datetime] = None
        self.session_samples_x: List[int] = []
        self.session_samples_y: List[int] = []
        self.session_samples_z: List[int] = []

        self.conn = None

        # Sequence tracking, UDP packet reordering & gap preservation
        self.expected_seq: Optional[int] = None
        self.reorder_buffer: Dict[int, tuple] = {}
        self.MAX_REORDER_BUF = 256  # 256 packets (~1.9s jitter window for 133 pkts/s)
        self.last_seqs = deque(maxlen=5)
        self.seq_check_bypassed = False
        self.last_hw_ts_us: Optional[int] = None
        self.dropped_packet_count = 0
        self.last_sample_3ch: Optional[List[int]] = None
        self.last_sample_1ch: Optional[int] = None

    def _is_conn_alive(self, conn) -> bool:
        """Verify that a PostgreSQL connection is open and responsive to queries."""
        if conn is None:
            return False
        if getattr(conn, "closed", 1) != 0:
            return False
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
            return True
        except Exception:
            return False

    def _release_conn(self, conn, close: bool = False):
        """Safely return connection to pool or close if stale/dead."""
        if not conn:
            return
        try:
            is_closed = getattr(conn, "closed", 1) != 0
            if close or is_closed:
                try:
                    self.pool.putconn(conn, close=True)
                except Exception:
                    try:
                        conn.close()
                    except Exception:
                        pass
            else:
                try:
                    self.pool.putconn(conn, close=False)
                except Exception:
                    try:
                        conn.close()
                    except Exception:
                        pass
        except Exception as e:
            logger.debug(f"[{self.device_name}] Note releasing conn: {e}")

    def _acquire_healthy_connection(self):
        """
        Acquire a verified, responsive PostgreSQL connection.
        Tests pool connections and discards any that went stale during long idle intervals,
        with automatic fallback to direct psycopg2 connection if pool is exhausted.
        """
        # 1. Try pool connections, discarding dead ones
        for attempt in range(5):
            try:
                candidate = self.pool.getconn()
                if self._is_conn_alive(candidate):
                    return candidate
                else:
                    logger.warning(f"[{self.device_name}] Discarded stale DB connection from pool (attempt {attempt + 1}).")
                    self._release_conn(candidate, close=True)
            except Exception as e:
                logger.warning(f"[{self.device_name}] Pool getconn note (attempt {attempt + 1}): {e}")
                break

        # 2. Fallback to direct reconnect
        for attempt in range(3):
            try:
                logger.info(f"[{self.device_name}] Establishing direct PostgreSQL reconnect (attempt {attempt + 1})...")
                direct_conn = psycopg2.connect(DB_DSN, connect_timeout=5)
                if self._is_conn_alive(direct_conn):
                    logger.info(f"[{self.device_name}] Direct database reconnect established successfully.")
                    return direct_conn
                else:
                    try:
                        direct_conn.close()
                    except Exception:
                        pass
            except Exception as e:
                logger.error(f"[{self.device_name}] Database reconnect attempt {attempt + 1} failed: {e}")
                time.sleep(0.5)

        logger.critical(f"[{self.device_name}] Failed to obtain a healthy database connection after all attempts.")
        return None

    def start(self):
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4194304)  # 4 MB OS buffer
        except OSError as e:
            logger.warning(f"[{self.device_name}] Could not enlarge UDP SO_RCVBUF: {e}")

        self.sock.bind(("0.0.0.0", self.port))
        self.sock.setblocking(False)

        # Dual-stack: bind reliable TCP listener on the exact same port (separate kernel namespace)
        try:
            self.tcp_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self.tcp_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                self.tcp_sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4194304)
            except OSError:
                pass
            self.tcp_sock.bind(("0.0.0.0", self.port))
            self.tcp_sock.listen(4)
            self.tcp_sock.setblocking(False)
        except OSError as e:
            logger.warning(f"[{self.device_name}] Could not bind TCP listener on port {self.port}: {e}")
            self.tcp_sock = None

        self.db_thread = threading.Thread(
            target=self._db_worker_loop,
            name=f"db_{self.device_name}_{self.port}",
            daemon=True
        )
        self.db_thread.start()

        self.thread = threading.Thread(
            target=self._run_loop, 
            name=f"ingest_{self.device_name}_{self.port}", 
            daemon=True
        )
        self.thread.start()
        logger.info(f"[{self.device_name}] Ingestion engine listening (TCP+UDP) on port {self.port} (Checkpoint {self.checkpoint_id})")

    def stop(self):
        # If TCP was active, give firmware up to 2.0s to flush tail packets and close TCP FIN cleanly
        if self.transport_mode == "TCP" and not self.tcp_eof_event.is_set():
            self.tcp_eof_event.wait(timeout=2.0)

        self.stop_event.set()
        for s in (self.sock, self.tcp_sock):
            if s:
                try:
                    s.close()
                except Exception:
                    pass
        if self.thread:
            self.thread.join(timeout=2.0)
        if self.db_thread:
            self.db_thread.join(timeout=10.0)
        captured = len(self.session_samples_x) if self.is_3axis else len(self.session_samples)
        logger.info(
            f"[{self.device_name}] Ingestion stopped ({self.transport_mode}). "
            f"Captured {captured} samples ({self.packets_received} pkts, {self.dropped_packet_count} dropped) "
            f"across {self.chunks_flushed} waveform chunks."
        )

    def _enqueue_flush(self, raw_int16_list: List[int], start_dt: datetime, axis: str, sensitivity: float):
        """Queue a 1s block for asynchronous compression/DSP/DB write without blocking socket recv."""
        if not raw_int16_list:
            return
        try:
            self.db_queue.put((raw_int16_list, start_dt, axis, sensitivity), timeout=2.0)
        except queue.Full:
            logger.error(f"[{self.device_name}] DB flush queue full; flushing synchronously")
            self._flush_second_block(raw_int16_list, start_dt, axis, sensitivity)

    def _db_worker_loop(self):
        self.conn = self._acquire_healthy_connection()
        try:
            while True:
                item = self.db_queue.get()
                if item[0] is None:
                    self.db_queue.task_done()
                    break
                raw_int16_list, start_dt, axis, sensitivity = item
                try:
                    self._flush_second_block(raw_int16_list, start_dt, axis, sensitivity)
                finally:
                    self.db_queue.task_done()
        finally:
            if self.conn:
                self._release_conn(self.conn, close=False)
                self.conn = None

    def _flush_second_block(self, raw_int16_list: List[int], start_dt: datetime, axis: str, sensitivity: float):
        if not raw_int16_list:
            return

        raw_array = np.array(raw_int16_list, dtype=np.int16)
        
        # Compress Raw int16 binary buffer with zlib
        compressed_bytes = zlib.compress(raw_array.tobytes(), level=4)
        
        sql_chunk = """
            INSERT INTO waveform_chunk (
                checkpoint_id, axis, start_time,
                sample_rate, sample_count, sensitivity,
                compression, raw_bytes
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """
        chunk_params = (
            self.checkpoint_id, axis, start_dt,
            SAMPLING_RATE, len(raw_array), sensitivity,
            'zlib', psycopg2.Binary(compressed_bytes)
        )

        # Compute 1-second trend metrics
        samples_g = raw_array.astype(np.float64) * sensitivity
        metrics = compute_time_domain_metrics(samples_g, SAMPLING_RATE)

        sql_trend = """
            INSERT INTO trend_metric (
                checkpoint_id, timestamp, axis,
                accel_rms, accel_peak, accel_p2p, crest_factor, kurtosis,
                velocity_rms, iso_zone
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """
        trend_params = (
            self.checkpoint_id, start_dt, axis,
            float(metrics.get("accel_rms", 0.0) or 0.0),
            float(metrics.get("accel_peak", 0.0) or 0.0),
            float(metrics.get("accel_p2p", 0.0) or 0.0),
            float(metrics.get("crest_factor", 0.0) or 0.0),
            float(metrics.get("kurtosis", 0.0) or 0.0),
            float(metrics.get("velocity_rms", 0.0) or 0.0),
            str(metrics.get("iso_zone", "A"))
        )

        max_flush_retries = 3
        flushed = False

        for attempt in range(max_flush_retries):
            # Verify and auto-reconnect if connection is dead, stale, or missing
            if not self._is_conn_alive(self.conn):
                if self.conn:
                    self._release_conn(self.conn, close=True)
                    self.conn = None
                self.conn = self._acquire_healthy_connection()

            if not self.conn:
                logger.error(f"[{self.device_name}] No valid DB connection to flush block (attempt {attempt + 1}/{max_flush_retries})")
                time.sleep(0.3)
                continue

            try:
                with self.conn.cursor() as cur:
                    cur.execute(sql_chunk, chunk_params)
                    try:
                        cur.execute(sql_trend, trend_params)
                    except Exception as te:
                        logger.debug(f"[{self.device_name}] Trend metric insert note: {te}")
                self.conn.commit()
                self.chunks_flushed += 1
                flushed = True
                break
            except Exception as e:
                logger.warning(f"[{self.device_name}] Chunk flush error (attempt {attempt + 1}/{max_flush_retries}): {e}")
                try:
                    self.conn.rollback()
                except Exception:
                    pass
                # Mark connection dead and clean up so next attempt reconnects cleanly
                self._release_conn(self.conn, close=True)
                self.conn = None
                time.sleep(0.3)

        if not flushed:
            logger.critical(
                f"[{self.device_name}] DROPPED waveform chunk for Checkpoint #{self.checkpoint_id} "
                f"({len(raw_array)} pts, Axis {axis}) after {max_flush_retries} attempts!"
            )
            return

        if self.broadcast_callback:
            try:
                self.broadcast_callback(self.device_name, {
                    "checkpoint_id": self.checkpoint_id,
                    "timestamp": start_dt.isoformat(),
                    "axis": axis,
                    "metrics": metrics,
                    "sample_count": len(raw_array)
                })
            except Exception as e:
                logger.debug(f"[{self.device_name}] Live broadcast note: {e}")

    def _run_loop(self):
        def _append_packet_1ch(samples_to_add: List[int], ts_us: int):
            if self.time_offset_us is None:
                host_now_us = int(time.time() * 1000000.0)
                self.time_offset_us = host_now_us - ts_us

            packet_dt = datetime.fromtimestamp((self.time_offset_us + ts_us) / 1000000.0)
            if self.second_start_time is None:
                self.second_start_time = packet_dt

            self.second_raw_int16.extend(samples_to_add)
            self.session_samples.extend(samples_to_add)

            while len(self.second_raw_int16) >= 26624:
                block_data = self.second_raw_int16[:26624]
                self.second_raw_int16 = self.second_raw_int16[26624:]
                block_start = self.second_start_time

                if self.second_raw_int16:
                    self.second_start_time = block_start + timedelta(seconds=(26624.0 / SAMPLING_RATE))
                else:
                    self.second_start_time = None

                self._enqueue_flush(block_data, block_start, self.axis or 'Z', self.sensitivity)

        def _append_packet_3ch(triplets_to_add: np.ndarray, ts_us: int):
            # triplets_to_add has shape (200, 3) int16
            if self.time_offset_us is None:
                host_now_us = int(time.time() * 1000000.0)
                self.time_offset_us = host_now_us - ts_us

            packet_dt = datetime.fromtimestamp((self.time_offset_us + ts_us) / 1000000.0)
            if self.second_start_time_3ch is None:
                self.second_start_time_3ch = packet_dt

            x_batch = triplets_to_add[:, 0].tolist()
            y_batch = triplets_to_add[:, 1].tolist()
            z_batch = triplets_to_add[:, 2].tolist()

            self.second_raw_x.extend(x_batch)
            self.second_raw_y.extend(y_batch)
            self.second_raw_z.extend(z_batch)

            self.session_samples_x.extend(x_batch)
            self.session_samples_y.extend(y_batch)
            self.session_samples_z.extend(z_batch)
            # Maintain session_samples count for backward compatibility
            self.session_samples.extend(z_batch)

            # Block size: 133 packets * 200 samples = 26,600 samples (~0.9975 s at 26,666.67 Hz)
            BLOCK_SIZE = 26600
            while len(self.second_raw_x) >= BLOCK_SIZE:
                bx = self.second_raw_x[:BLOCK_SIZE]
                by = self.second_raw_y[:BLOCK_SIZE]
                bz = self.second_raw_z[:BLOCK_SIZE]

                self.second_raw_x = self.second_raw_x[BLOCK_SIZE:]
                self.second_raw_y = self.second_raw_y[BLOCK_SIZE:]
                self.second_raw_z = self.second_raw_z[BLOCK_SIZE:]

                block_start = self.second_start_time_3ch

                if self.second_raw_x:
                    self.second_start_time_3ch = block_start + timedelta(seconds=(BLOCK_SIZE / SAMPLING_RATE))
                else:
                    self.second_start_time_3ch = None

                self._enqueue_flush(bx, block_start, 'X', self.sensitivity)
                self._enqueue_flush(by, block_start, 'Y', self.sensitivity)
                self._enqueue_flush(bz, block_start, 'Z', self.sensitivity)

        def _dispatch_packet(pkt_payload: Any, ts_us: int, is_3ch: bool):
            if is_3ch:
                if len(pkt_payload) > 0:
                    self.last_sample_3ch = pkt_payload[-1].tolist() if hasattr(pkt_payload[-1], "tolist") else list(pkt_payload[-1])
                _append_packet_3ch(pkt_payload, ts_us)
            else:
                if len(pkt_payload) > 0:
                    self.last_sample_1ch = int(pkt_payload[-1])
                _append_packet_1ch(pkt_payload, ts_us)

        def _process_raw_packet(data: bytes):
            n_bytes = len(data)
            if n_bytes == PACKET_SIZE_1215:
                unpacked = PACKET_STRUCT_1215.unpack(data)
                axis_raw = unpacked[603]
                is_packet_3ch = (axis_raw == ord('A') or axis_raw == ord('a'))
            elif n_bytes == PACKET_SIZE_2063:
                unpacked = PACKET_STRUCT_2063.unpack(data)
                is_packet_3ch = False
            elif n_bytes == PACKET_SIZE_2060:
                unpacked = PACKET_STRUCT_2060.unpack(data)
                is_packet_3ch = False
            else:
                return

            self.last_packet_time = time.time()
            self.packets_received += 1

            try:
                seq = unpacked[0]
                if is_packet_3ch:
                    self.is_3axis = True
                    pkt_payload = np.frombuffer(data, dtype=np.int16, count=600, offset=4).reshape(-1, 3)
                    fs_raw = unpacked[601]
                    timestamp_us = unpacked[602]
                    axis_raw = unpacked[603]  # 'A' = 65
                    self.axis = "3-Axis"
                    expected_delta_us = 7490
                    delta_threshold_us = 25000
                elif n_bytes == PACKET_SIZE_1215:
                    self.is_3axis = False
                    pkt_payload = list(unpacked[1:601])
                    fs_raw = unpacked[601]
                    timestamp_us = unpacked[602]
                    axis_raw = unpacked[603]
                    axis_char = chr(axis_raw) if axis_raw in (ord('X'), ord('Y'), ord('Z'), ord('x'), ord('y'), ord('z')) else 'Z'
                    self.axis = axis_char.upper()
                    expected_delta_us = 22500
                    delta_threshold_us = 45000
                else:
                    self.is_3axis = False
                    pkt_payload = list(unpacked[1:1025])
                    fs_raw = unpacked[1025]
                    timestamp_us = unpacked[1026]
                    axis_raw = unpacked[1027]
                    axis_char = chr(axis_raw) if axis_raw in (ord('X'), ord('Y'), ord('Z')) else 'Z'
                    self.axis = axis_char
                    expected_delta_us = 38400
                    delta_threshold_us = 55000

                fs_val = str(fs_raw)
                if fs_val in FS_RANGES:
                    self.current_fs = fs_val
                    self.sensitivity = FS_RANGES[fs_val]

                # Hardware timestamp delta check
                if self.last_hw_ts_us is not None:
                    hw_delta_us = timestamp_us - self.last_hw_ts_us
                    if hw_delta_us > delta_threshold_us:
                        logger.warning(
                            f"[{self.device_name}] Hardware timer gap detected: {hw_delta_us} us (expected ~{expected_delta_us} us)"
                        )
                self.last_hw_ts_us = timestamp_us

                # Constant sequence check bypass (e.g. test nodes or mock telemetry)
                self.last_seqs.append(seq)
                if not self.seq_check_bypassed and len(self.last_seqs) == 5:
                    if len(set(self.last_seqs)) == 1:
                        self.seq_check_bypassed = True
                        logger.info(f"[{self.device_name}] Constant sequence number ({seq}) detected. Bypassing sequence validation.")

                if self.seq_check_bypassed:
                    _dispatch_packet(pkt_payload, timestamp_us, is_packet_3ch)
                    return

                if self.expected_seq is None:
                    self.expected_seq = seq

                diff = (seq - self.expected_seq) & 0xFFFFFFFF
                if diff > 5000 and ((self.expected_seq - seq) & 0xFFFFFFFF) > 5000:
                    logger.info(f"[{self.device_name}] Sequence jump detected ({self.expected_seq} -> {seq}). Resetting sequence tracking.")
                    self.reorder_buffer.clear()
                    self.expected_seq = seq
                    diff = 0

                if diff == 0:
                    _dispatch_packet(pkt_payload, timestamp_us, is_packet_3ch)
                    self.expected_seq = (self.expected_seq + 1) & 0xFFFFFFFF

                    while self.expected_seq in self.reorder_buffer:
                        r_payload, r_ts, r_is_3ch = self.reorder_buffer.pop(self.expected_seq)
                        _dispatch_packet(r_payload, r_ts, r_is_3ch)
                        self.expected_seq = (self.expected_seq + 1) & 0xFFFFFFFF

                elif diff < 0x80000000:
                    if diff < 1000:
                        self.reorder_buffer[seq] = (pkt_payload, timestamp_us, is_packet_3ch)
                        if len(self.reorder_buffer) >= self.MAX_REORDER_BUF:
                            next_avail_seq = min(
                                self.reorder_buffer.keys(),
                                key=lambda k: (k - self.expected_seq) & 0xFFFFFFFF
                            )
                            gap = (next_avail_seq - self.expected_seq) & 0xFFFFFFFF
                            self.dropped_packet_count += gap
                            logger.warning(
                                f"[{self.device_name}] Telemetry packet gap: dropped {gap} packets between seq {self.expected_seq} and {next_avail_seq}. Forward-filling with last known samples."
                            )

                            curr_missing = self.expected_seq
                            while curr_missing != next_avail_seq:
                                missing_ts = (self.last_hw_ts_us or timestamp_us) + expected_delta_us
                                if is_packet_3ch:
                                    pad_val = self.last_sample_3ch if self.last_sample_3ch is not None else [0, 0, 0]
                                    pad_payload = np.tile(pad_val, (200, 1)).astype(np.int16)
                                    _append_packet_3ch(pad_payload, missing_ts)
                                else:
                                    pad_val = self.last_sample_1ch if self.last_sample_1ch is not None else 0
                                    pad_payload = [pad_val] * (600 if n_bytes == PACKET_SIZE_1215 else 1024)
                                    _append_packet_1ch(pad_payload, missing_ts)
                                curr_missing = (curr_missing + 1) & 0xFFFFFFFF

                            self.expected_seq = next_avail_seq
                            while self.expected_seq in self.reorder_buffer:
                                r_payload, r_ts, r_is_3ch = self.reorder_buffer.pop(self.expected_seq)
                                _dispatch_packet(r_payload, r_ts, r_is_3ch)
                                self.expected_seq = (self.expected_seq + 1) & 0xFFFFFFFF
            except Exception as e:
                logger.error(f"[{self.device_name}] Packet unpack error: {e}")

        sel = selectors.DefaultSelector()
        try:
            if self.sock:
                sel.register(self.sock, selectors.EVENT_READ, data="udp")
            if self.tcp_sock:
                sel.register(self.tcp_sock, selectors.EVENT_READ, data="tcp_accept")

            while not self.stop_event.is_set():
                try:
                    events = sel.select(timeout=0.25)
                except OSError:
                    break

                for key, _ in events:
                    kind = key.data
                    if kind == "udp":
                        while True:
                            try:
                                data, _ = self.sock.recvfrom(4096)
                                _process_raw_packet(data)
                            except BlockingIOError:
                                break
                            except OSError:
                                break
                    elif kind == "tcp_accept":
                        try:
                            conn, addr = self.tcp_sock.accept()
                            conn.setblocking(False)
                            try:
                                conn.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4194304)
                                if hasattr(socket, "TCP_QUICKACK"):
                                    conn.setsockopt(socket.IPPROTO_TCP, socket.TCP_QUICKACK, 1)
                            except OSError:
                                pass
                            self.transport_mode = "TCP"
                            self.tcp_eof_event.clear()
                            self.tcp_clients[conn.fileno()] = (conn, bytearray())
                            sel.register(conn, selectors.EVENT_READ, data="tcp_client")
                            logger.info(f"[{self.device_name}] Accepted reliable TCP telemetry connection from {addr[0]}:{addr[1]}")
                        except OSError:
                            pass
                    elif kind == "tcp_client":
                        fd = key.fd
                        entry = self.tcp_clients.get(fd)
                        if not entry:
                            continue
                        conn, rx_buf = entry
                        closed = False
                        while True:
                            try:
                                chunk = conn.recv(65536)
                                if not chunk:
                                    closed = True
                                    break
                                rx_buf.extend(chunk)
                            except BlockingIOError:
                                break
                            except OSError:
                                closed = True
                                break

                        offset = 0
                        buf_len = len(rx_buf)
                        if buf_len > 0 and hasattr(socket, "TCP_QUICKACK"):
                            try:
                                conn.setsockopt(socket.IPPROTO_TCP, socket.TCP_QUICKACK, 1)
                            except OSError:
                                pass
                        while buf_len - offset >= PACKET_SIZE_1215:
                            frame = bytes(rx_buf[offset:offset + PACKET_SIZE_1215])
                            offset += PACKET_SIZE_1215
                            _process_raw_packet(frame)
                        if offset > 0:
                            del rx_buf[:offset]

                        if closed:
                            try:
                                sel.unregister(conn)
                            except Exception:
                                pass
                            self.tcp_clients.pop(fd, None)
                            try:
                                conn.close()
                            except Exception:
                                pass
                            self.tcp_eof_event.set()
                            logger.info(f"[{self.device_name}] TCP telemetry stream closed cleanly (EOF).")

            # Drain any remaining out-of-order UDP packets buffered in reorder_buffer
            if self.reorder_buffer:
                sorted_seqs = sorted(self.reorder_buffer.keys(), key=lambda k: (k - (self.expected_seq or 0)) & 0xFFFFFFFF)
                for s in sorted_seqs:
                    r_payload, r_ts, r_is_3ch = self.reorder_buffer.pop(s)
                    _dispatch_packet(r_payload, r_ts, r_is_3ch)

            # Enqueue remaining partial blocks for DB flush
            if self.is_3axis:
                if self.second_raw_x and self.second_start_time_3ch:
                    if len(self.second_raw_x) >= 200:
                        self._enqueue_flush(self.second_raw_x, self.second_start_time_3ch, 'X', self.sensitivity)
                        self._enqueue_flush(self.second_raw_y, self.second_start_time_3ch, 'Y', self.sensitivity)
                        self._enqueue_flush(self.second_raw_z, self.second_start_time_3ch, 'Z', self.sensitivity)
            else:
                if self.second_raw_int16 and self.second_start_time:
                    if len(self.second_raw_int16) >= 1024:
                        self._enqueue_flush(self.second_raw_int16, self.second_start_time, self.axis or 'Z', self.sensitivity)

        finally:
            for fd, (conn, _) in list(self.tcp_clients.items()):
                try:
                    sel.unregister(conn)
                except Exception:
                    pass
                try:
                    conn.close()
                except Exception:
                    pass
            self.tcp_clients.clear()
            sel.close()
            try:
                self.db_queue.put((None, None, None, None), timeout=2.0)
            except Exception:
                pass


class PortPoolManager:
    """
    Manages a pool of UDP ports for concurrent, collision-free sensor streams.
    Ensures every simultaneously streaming node binds to a unique UDP port.
    """
    def __init__(self, base_port: int = BASE_UDP_PORT, max_ports: int = 100):
        self.base_port = base_port
        self.max_ports = max_ports
        self.allocated: Dict[str, int] = {}  # device_id -> leased_port
        self.lock = threading.Lock()

    def lease_port(self, device_id: str) -> int:
        with self.lock:
            if device_id in self.allocated:
                return self.allocated[device_id]
            used_ports = set(self.allocated.values())
            for offset in range(self.max_ports):
                candidate = self.base_port + offset
                if candidate not in used_ports:
                    self.allocated[device_id] = candidate
                    logger.info(f"[PORT POOL] Leased UDP port {candidate} to node '{device_id}'")
                    return candidate
            logger.warning(f"[PORT POOL] Port pool exhausted (all {self.max_ports} ports in use). Reusing base port {self.base_port}.")
            return self.base_port

    def release_port(self, device_id: str) -> Optional[int]:
        with self.lock:
            port = self.allocated.pop(device_id, None)
            if port:
                logger.info(f"[PORT POOL] Released UDP port {port} from node '{device_id}'")
            return port

    def get_port(self, device_id: str) -> Optional[int]:
        with self.lock:
            return self.allocated.get(device_id)


class VibrationDataAggregator:
    """
    Fleet Coordinator & Edge Automated Scheduler:
    - Subscribes to MQTT status telemetry.
    - Automated per-sensor periodic burst scheduler (Independent timers per sensor).
    - Concurrent multi-node sampling with collision-free dynamic UDP ports.
    - Remote MQTT command proxy for Web Applications.
    """
    def __init__(
        self,
        broker_ip: str = MQTT_BROKER,
        broker_port: int = MQTT_PORT,
        base_udp_port: int = BASE_UDP_PORT,
        passkey: str = MQTT_PASSKEY,
        interval_sec: int = MEASUREMENT_INTERVAL_SEC,
        duration_sec: int = SAMPLE_DURATION_SEC,
        axis: str = MEASUREMENT_AXIS,
        scheduler_enabled: bool = AUTO_SCHEDULER_ENABLED
    ):
        self.broker_ip = broker_ip
        self.broker_port = broker_port
        self.base_udp_port = base_udp_port
        self.passkey = passkey
        
        # Default scheduler parameters (e.g. 10 mins = 600s, 5s burst, Z axis)
        self.interval_sec = interval_sec
        self.duration_sec = duration_sec
        self.axis = axis
        self.scheduler_enabled = scheduler_enabled
        self.last_scheduled_run = time.time()
        
        # Dynamic UDP port manager for simultaneous streams
        self.port_manager = PortPoolManager(base_port=self.base_udp_port, max_ports=100)
        
        # Per-sensor schedule states: { device_id: { "last_run": float, "interval_sec": int, "duration_sec": int, "axis": str } }
        self.device_schedules: Dict[str, Dict[str, Any]] = {}
        self.schedules_lock = threading.RLock()

        self.active_streams: Dict[str, UDPStreamIngester] = {}
        self.streams_lock = threading.RLock()
        
        self.discovered_nodes: Dict[str, Dict[str, Any]] = {}
        self.nodes_lock = threading.RLock()
        
        # Idle State Trigger trackers: {master_id: {"in_window_since": float, "triggered_this_session": bool}}
        self._idle_trackers: Dict[int, Dict[str, Any]] = {}
        self._idle_lock = threading.RLock()

        # Pending burst metadata for tagging Checkpoints: {device_id: {"trigger_type": str, "trigger_details": dict}}
        self._pending_burst_meta: Dict[str, Dict[str, Any]] = {}
        self._meta_lock = threading.Lock()

        self.pool = ThreadedConnectionPool(minconn=2, maxconn=30, dsn=DB_DSN)
        
        # MQTT Client
        try:
            self.mqtt_client = mqtt.Client(
                callback_api_version=mqtt.CallbackAPIVersion.VERSION2
                if hasattr(mqtt, "CallbackAPIVersion") else None
            )
        except Exception:
            self.mqtt_client = mqtt.Client()
            
        self.mqtt_client.on_connect = self._on_mqtt_connect
        self.mqtt_client.on_message = self._on_mqtt_message
        self.mqtt_client.on_disconnect = self._on_mqtt_disconnect
        
        self._running = False

    def start(self):
        if self._running:
            return
        self._running = True
        logger.info(f"Starting Edge Aggregator Daemon (Per-Sensor Scheduler: Default {self.interval_sec}s, Duration: {self.duration_sec}s, Axis: {self.axis})...")
        
        try:
            self.mqtt_client.username_pw_set(MQTT_USER, self.passkey)
        except Exception:
            pass
            
        try:
            self.mqtt_client.connect_async(self.broker_ip, self.broker_port, keepalive=60)
            self.mqtt_client.loop_start()
        except Exception as e:
            logger.error(f"MQTT connection failed to start: {e}")
            
        # Start background threads
        threading.Thread(target=self._scheduler_loop, daemon=True, name="edge_scheduler").start()
        threading.Thread(target=self._stale_cleanup_loop, daemon=True, name="stale_cleaner").start()
        threading.Thread(target=self._discovery_beacon_loop, daemon=True, name="discovery_beacon").start()

    def stop(self):
        self._running = False
        self.mqtt_client.loop_stop()
        self.mqtt_client.disconnect()
        
        with self.streams_lock:
            for device_name, ingester in list(self.active_streams.items()):
                ingester.stop()
                self._close_checkpoint(ingester)
                self.port_manager.release_port(device_name)
            self.active_streams.clear()
            
        self.pool.closeall()
        logger.info("Vibration Data Aggregator Service stopped.")

    def send_command(self, device_id: str, command: str) -> bool:
        """Send a remote command to a node via MQTT."""
        if not self._running or not self.mqtt_client:
            logger.error("Cannot send command: MQTT client is not connected.")
            return False
            
        topic = f"wvm/{device_id}/command"
        payload = f"{self.passkey} {command}"
        res = self.mqtt_client.publish(topic, payload, qos=1)
        if res.rc == mqtt.MQTT_ERR_SUCCESS:
            logger.info(f"Dispatched command to {topic} -> '{command}'")
            return True
        else:
            logger.error(f"Failed to dispatch command to {topic} (rc={res.rc})")
            return False

    def trigger_scheduled_burst_for_device(
        self,
        device_id: str,
        ip: str,
        port: Optional[int] = None,
        duration_sec: Optional[int] = None,
        axis: Optional[str] = None
    ):
        """Executes a single-axis measurement burst on a node on a dedicated, collision-free UDP port."""
        if port is None:
            port = self.port_manager.lease_port(device_id)
        if duration_sec is None:
            duration_sec = self.duration_sec
        if axis is None:
            axis = self.axis

        # Protect active Live streaming sessions from scheduler command collisions
        try:
            from services.live_stream import live_stream_manager
            if live_stream_manager.is_streaming(device_id):
                logger.info(f"[SCHEDULER] Node '{device_id}' is actively streaming in LIVE mode. Deferring scheduled burst to preserve live session.")
                return
        except Exception:
            pass

        gateway_ip = detect_local_ip(ip)
        logger.info(f"[SCHEDULER] Triggering {duration_sec}s burst on '{device_id}' (Axis: {axis}, Port: {gateway_ip}:{port})...")

        try:
            # 1. Configure axis FIRST and allow its MQTT IDLE ack to pass before opening ingestion
            axis_clean = (axis or self.axis or "ALL").upper().strip()
            if axis_clean in ('ALL', 'XYZ', '3-AXIS', '3AXIS', 'A'):
                self.send_command(device_id, "SET_AXIS ALL")
            elif axis_clean in ('X', 'Y', 'Z'):
                self.send_command(device_id, f"SET_AXIS {axis_clean}")
            time.sleep(0.15)

            # 2. Pre-start ingestion sockets (TCP+UDP) BEFORE sending START so zero handshake/head packets are dropped
            self._start_device_ingestion(device_id, ip, port)

            # 3. Start streaming to dedicated port
            self.send_command(device_id, f"START {gateway_ip}:{port}")

            # 4. Wait for configured sample duration
            time.sleep(duration_sec)

            # 5. Stop streaming cleanly & allow TCP/UDP tail drain (including PSRAM buffer) before closing checkpoint
            self.send_command(device_id, "STOP")
            with self.streams_lock:
                ing = self.active_streams.get(device_id)
            if ing:
                if ing.transport_mode == "TCP":
                    ing.tcp_eof_event.wait(timeout=30.0)
                else:
                    time.sleep(0.5)
            self._stop_device_ingestion(device_id)
            logger.info(f"[SCHEDULER] Completed {duration_sec}s burst on '{device_id}'.")
        except Exception as e:
            logger.error(f"[SCHEDULER] Error during burst execution on '{device_id}': {e}")

    def trigger_all_nodes_now(self):
        """Manually trigger immediate burst on all online nodes simultaneously with dedicated UDP ports."""
        now = time.time()
        online_nodes = []
        with self.nodes_lock:
            for name, info in self.discovered_nodes.items():
                if (now - info.get("last_seen", 0)) < 30.0:
                    node_ip = info.get("ip")
                    if node_ip and is_node_on_local_subnet(node_ip):
                        port = self.port_manager.lease_port(name)
                        online_nodes.append((name, node_ip, port))
                    
        for name, ip, port in online_nodes:
            with self._meta_lock:
                self._pending_burst_meta[name] = {
                    "trigger_type": "manual",
                    "trigger_details": {
                        "trigger_type": "manual",
                        "timestamp": datetime.now(timezone.utc).isoformat()
                    }
                }
            threading.Thread(
                target=self.trigger_scheduled_burst_for_device,
                args=(name, ip, port),
                daemon=True,
                name=f"burst_manual_{name}"
            ).start()

    def get_scheduler_status(self) -> Dict[str, Any]:
        now = time.time()
        per_device = {}
        with self.schedules_lock:
            for dev_id, s in self.device_schedules.items():
                next_in = max(0, int(s["interval_sec"] - (now - s.get("last_run", 0))))
                per_device[dev_id] = {
                    "interval_seconds": s["interval_sec"],
                    "duration_seconds": s["duration_sec"],
                    "axis": s["axis"],
                    "next_run_in_seconds": next_in,
                    "leased_port": self.port_manager.get_port(dev_id)
                }
        return {
            "enabled": self.scheduler_enabled,
            "default_interval_seconds": self.interval_sec,
            "default_sample_duration_seconds": self.duration_sec,
            "default_axis": self.axis,
            "active_streams_count": len(self.active_streams),
            "allocated_ports": dict(self.port_manager.allocated),
            "device_schedules": per_device
        }

    def _scheduler_loop(self):
        """Automated per-sensor periodic scheduler loop reading configured sensors from master_table."""
        time.sleep(5.0)  # Initial wait for network / broker stabilization
        while self._running:
            now = time.time()
            if self.scheduler_enabled:
                # 1. Fetch registered sensors from master_table
                registered_sensors = []
                db = None
                try:
                    db = SessionLocal()
                    registered_sensors = db.query(MasterTableModel).filter(
                        MasterTableModel.device_id.isnot(None),
                        MasterTableModel.device_id != ""
                    ).all()
                except Exception as e:
                    logger.error(f"[SCHEDULER] DB error querying master_table: {e}")
                finally:
                    if db:
                        db.close()

                # 2. Iterate each configured sensor and evaluate its timer
                active_device_ids = set()
                for master in registered_sensors:
                    dev_id = master.device_id.strip() if master.device_id else None
                    if not dev_id:
                        continue

                    active_device_ids.add(dev_id)

                    # Extract updated parameters from database row
                    configured_interval = (
                        master.sample_interval_sec
                        if master.sample_interval_sec is not None and master.sample_interval_sec > 0
                        else self.interval_sec
                    )
                    configured_duration = (
                        master.sample_duration_sec
                        if master.sample_duration_sec is not None and master.sample_duration_sec > 0
                        else self.duration_sec
                    )
                    configured_axis = (
                        master.measurement_axis.upper()
                        if master.measurement_axis and master.measurement_axis.strip()
                        else self.axis
                    )

                    # Check online status from MQTT discovery
                    dev_info = None
                    with self.nodes_lock:
                        info = self.discovered_nodes.get(dev_id)
                        if info and (now - info.get("last_seen", 0)) < 30.0:
                            dev_info = info

                    # Always sync/update active schedule in memory for this sensor
                    with self.schedules_lock:
                        if dev_id not in self.device_schedules:
                            self.device_schedules[dev_id] = {
                                "last_run": 0.0,
                                "interval_sec": configured_interval,
                                "duration_sec": configured_duration,
                                "axis": configured_axis,
                            }
                            logger.info(
                                f"[SCHEDULER] Registered schedule for '{dev_id}': Interval={configured_interval}s, Duration={configured_duration}s, Axis={configured_axis}"
                            )
                        else:
                            # Dynamic live update if configuration changed in DB
                            prev = self.device_schedules[dev_id]
                            if (
                                prev["interval_sec"] != configured_interval or
                                prev["duration_sec"] != configured_duration or
                                prev["axis"] != configured_axis
                            ):
                                logger.info(
                                    f"[SCHEDULER] Live updated schedule for '{dev_id}': Interval {prev['interval_sec']}s -> {configured_interval}s, Duration {prev['duration_sec']}s -> {configured_duration}s, Axis {prev['axis']} -> {configured_axis}"
                                )
                                prev["interval_sec"] = configured_interval
                                prev["duration_sec"] = configured_duration
                                prev["axis"] = configured_axis

                        sched = self.device_schedules[dev_id]

                    if not dev_info:
                        continue  # Skip offline nodes until they heartbeat

                    # Only schedule bursts for nodes on our local subnet
                    target_ip = dev_info.get("ip")
                    if not target_ip or not is_node_on_local_subnet(target_ip):
                        continue

                    # Check if periodic interval triggering is enabled for this point
                    t_mode = (master.trigger_mode or "interval").lower()
                    if "interval" not in t_mode:
                        continue

                    # Trigger if interval elapsed and not currently streaming (or live streaming)
                    if now - sched["last_run"] >= sched["interval_sec"]:
                        with self.streams_lock:
                            if dev_id in self.active_streams:
                                continue
                        try:
                            from services.live_stream import live_stream_manager
                            if dev_id in live_stream_manager._sessions:
                                logger.info(f"[SCHEDULER] Deferring scheduled burst on '{dev_id}' because live streaming is active.")
                                continue
                        except Exception:
                            pass

                        sched["last_run"] = now
                        target_ip = dev_info.get("ip")
                        target_port = self.port_manager.lease_port(dev_id)
                        dur = sched["duration_sec"]
                        ax = sched["axis"]

                        logger.info(
                            f"[SCHEDULER] Timer elapsed for '{dev_id}' (Every {sched['interval_sec']}s). Starting burst on port {target_port}..."
                        )
                        with self._meta_lock:
                            self._pending_burst_meta[dev_id] = {
                                "trigger_type": "interval",
                                "trigger_details": {
                                    "trigger_type": "interval",
                                    "interval_sec": sched["interval_sec"],
                                    "duration_sec": dur,
                                    "axis": ax,
                                    "timestamp": datetime.now(timezone.utc).isoformat()
                                }
                            }
                        threading.Thread(
                            target=self.trigger_scheduled_burst_for_device,
                            args=(dev_id, target_ip, target_port, dur, ax),
                            daemon=True,
                            name=f"burst_{dev_id}"
                        ).start()

                # Clean up deleted / unmapped sensor schedules
                with self.schedules_lock:
                    stale = [d for d in self.device_schedules if d not in active_device_ids]
                    for d in stale:
                        logger.info(f"[SCHEDULER] Removed de-registered sensor schedule '{d}'")
                        del self.device_schedules[d]

            time.sleep(2.0)

    def get_fleet_status(self) -> List[Dict[str, Any]]:
        now = time.time()
        result = []
        with self.nodes_lock:
            for name, info in self.discovered_nodes.items():
                is_online = (now - info.get("last_seen", 0)) < 30.0
                is_streaming = name in self.active_streams
                node_ip = info.get("ip")
                is_local = is_node_on_local_subnet(node_ip) if node_ip else False
                result.append({
                    "device_id": name,
                    "ip": node_ip,
                    "port": info.get("port"),
                    "rssi": info.get("rssi"),
                    "state": "STREAMING" if is_streaming else (info.get("state") if is_online else "OFFLINE"),
                    "online": is_online,
                    "local_subnet": is_local,
                    "last_seen_sec_ago": int(now - info.get("last_seen", 0)),
                    "active_checkpoint_id": self.active_streams[name].checkpoint_id if is_streaming else None
                })
        return result

    def _on_mqtt_connect(self, client, userdata, flags, rc, *args, **kwargs):
        code = rc.value if hasattr(rc, "value") else rc
        if code == 0:
            logger.info(f"MQTT Connected to broker {self.broker_ip}:{self.broker_port}")
            client.subscribe("wvm/+/status", qos=0)
            client.subscribe("state-node/+/readings", qos=0)
            logger.info("Subscribed to wvm/+/status and state-node/+/readings")
        else:
            logger.error(f"MQTT Connection refused (code {code})")

    def _on_mqtt_disconnect(self, client, userdata, *args, **kwargs):
        logger.warning("MQTT Disconnected from broker.")

    def _on_mqtt_message(self, client, userdata, msg):
        try:
            topic = msg.topic
            payload_str = msg.payload.decode("utf-8")
            if not payload_str:
                return
            payload = json.loads(payload_str)

            # 1. Handle State Node CT readings: state-node/<device_id>/readings
            if topic.startswith("state-node/") and topic.endswith("/readings"):
                parts = topic.split("/")
                if len(parts) >= 3:
                    state_node_id = parts[1]
                    self._handle_state_node_reading(state_node_id, payload)
                return

            # 2. Handle Vibration Node status: wvm/<device_id>/status
            parts = topic.split("/")
            if len(parts) < 3:
                return
            device_name = parts[1]
            
            ip = payload.get("ip")
            state = payload.get("state", "UNKNOWN")
            port = payload.get("port", self.base_udp_port)
            rssi = payload.get("rssi", 0)
            
            with self.nodes_lock:
                self.discovered_nodes[device_name] = {
                    "ip": ip,
                    "state": state,
                    "port": port,
                    "rssi": rssi,
                    "last_seen": time.time()
                }
            
            if not ip or ip == "0.0.0.0":
                return
                
            if state == "STREAMING":
                # Bypass persistent DB ingestion if port is in live streaming range (>= 13000)
                if port and port >= 13000:
                    logger.info(f"[AGGREGATOR] Device '{device_name}' is STREAMING on live ephemeral port {port}. Bypassing persistent database ingestion.")
                    return
                # Verify that node is physically attached to this aggregator's local subnet
                if not is_node_on_local_subnet(ip):
                    logger.debug(f"[AGGREGATOR] Device '{device_name}' ({ip}) is not on local subnet. Ignoring foreign stream.")
                    return
                self._start_device_ingestion(device_name, ip, port)
            elif state in ("STOPPED", "IDLE"):
                if port and port >= 13000:
                    return
                with self.streams_lock:
                    ing = self.active_streams.get(device_name)
                    if ing and (time.time() - ing.started_at) > 1.5:
                        self._stop_device_ingestion(device_name)
                
        except Exception as e:
            logger.error(f"MQTT message parsing error: {e}")

    def _handle_state_node_reading(self, device_id: str, payload: Dict[str, Any]):
        """Handle 1 Hz True-RMS current telemetry from ESP32 CT nodes and evaluate idle triggers."""
        raw_channels = payload.get("channels", {})
        channels: Dict[str, float] = {}

        if isinstance(raw_channels, list):
            for item in raw_channels:
                if isinstance(item, dict) and "ch" in item:
                    ch_key = f"ch{item['ch']}"
                    val = item.get("rms_a")
                    if val is None:
                        val = item.get("current", 0.0)
                    try:
                        channels[ch_key] = float(val)
                    except (ValueError, TypeError):
                        channels[ch_key] = 0.0
        elif isinstance(raw_channels, dict):
            for k, v in raw_channels.items():
                try:
                    channels[str(k).lower()] = float(v)
                except (ValueError, TypeError):
                    pass

        self._evaluate_idle_triggers(device_id, channels)

    def _evaluate_idle_triggers(self, state_node_id: str, channels: Dict[str, float]):
        """
        Evaluates whether current on mapped channel is sustained in the idle window
        target ± tolerance % for >= idle_dwell_sec.
        Triggers a vibration burst once per idle session.
        """
        now = time.time()
        db = SessionLocal()
        try:
            pts = db.query(MasterTableModel).filter(
                MasterTableModel.state_node_id == state_node_id
            ).all()

            for pt in pts:
                mode = (pt.trigger_mode or "interval").lower()
                # Only evaluate if threshold / idle trigger is enabled
                if "threshold" not in mode and "idle" not in mode:
                    continue

                vibration_dev_id = (pt.device_id or "").strip()
                if not vibration_dev_id:
                    continue

                chan = (pt.state_node_channel or "ch0").lower().strip()
                curr = channels.get(chan)
                if curr is None:
                    continue

                # Calculate idle target & window
                if pt.idle_current is not None:
                    target = float(pt.idle_current)
                    tol = float(pt.idle_tolerance_pct if pt.idle_tolerance_pct is not None else 10.0)
                    c_min = max(0.0, round(target * (1.0 - tol / 100.0), 2))
                    c_max = round(target * (1.0 + tol / 100.0), 2)
                else:
                    c_min = float(pt.idle_current_min if pt.idle_current_min is not None else 1.5)
                    c_max = float(pt.idle_current_max if pt.idle_current_max is not None else 4.5)
                    target = round((c_min + c_max) / 2.0, 2)
                    tol = round(((c_max - target) / target) * 100.0, 1) if target > 0 else 10.0

                dwell_sec = float(pt.idle_dwell_sec if pt.idle_dwell_sec is not None else 3.0)
                duration_sec = int(pt.idle_duration_sec or pt.sample_duration_sec or 5)
                axis = (pt.measurement_axis or self.axis or "ALL").upper()

                with self._idle_lock:
                    tracker = self._idle_trackers.setdefault(pt.id, {
                        "in_window_since": None,
                        "triggered_this_session": False,
                    })

                    in_window = (c_min <= curr <= c_max)

                    if in_window:
                        if tracker["in_window_since"] is None:
                            tracker["in_window_since"] = now
                        elif (now - tracker["in_window_since"]) >= dwell_sec:
                            if not tracker["triggered_this_session"]:
                                # Condition met! Check if vibration sensor is already streaming
                                with self.streams_lock:
                                    is_streaming = vibration_dev_id in self.active_streams

                                try:
                                    from services.live_stream import live_stream_manager
                                    if live_stream_manager.is_streaming(vibration_dev_id):
                                        is_streaming = True
                                except Exception:
                                    pass

                                # Check if node is online and on local subnet
                                dev_info = None
                                with self.nodes_lock:
                                    info = self.discovered_nodes.get(vibration_dev_id)
                                    if info and (now - info.get("last_seen", 0)) < 30.0:
                                        target_ip = info.get("ip")
                                        if target_ip and is_node_on_local_subnet(target_ip):
                                            dev_info = info

                                if not is_streaming and dev_info:
                                    sustained = round(now - tracker["in_window_since"], 1)
                                    logger.info(
                                        f"[IDLE TRIGGER] Point #{pt.id} ('{pt.measurement_point}', Node '{vibration_dev_id}') "
                                        f"detected IDLE state: {curr:.2f}A in window [{c_min:.2f}A – {c_max:.2f}A] "
                                        f"(Target: {target:.2f}A ±{tol:.1f}%) sustained for {sustained}s. "
                                        f"Dispatching {duration_sec}s burst!"
                                    )
                                    tracker["triggered_this_session"] = True

                                    # Queue metadata for Checkpoint creation
                                    meta = {
                                        "trigger_type": "idle",
                                        "trigger_details": {
                                            "trigger_type": "idle",
                                            "current_rms_a": round(curr, 3),
                                            "idle_current": target,
                                            "tolerance_pct": tol,
                                            "window": [c_min, c_max],
                                            "dwell_sec": dwell_sec,
                                            "sustained_sec": sustained,
                                            "channel": chan,
                                            "state_node_id": state_node_id,
                                            "timestamp": datetime.now(timezone.utc).isoformat()
                                        }
                                    }
                                    with self._meta_lock:
                                        self._pending_burst_meta[vibration_dev_id] = meta

                                    # Dispatch measurement burst asynchronously
                                    target_ip = dev_info.get("ip")
                                    target_port = self.port_manager.lease_port(vibration_dev_id)
                                    threading.Thread(
                                        target=self.trigger_scheduled_burst_for_device,
                                        args=(vibration_dev_id, target_ip, target_port, duration_sec, axis),
                                        daemon=True,
                                        name=f"burst_idle_{vibration_dev_id}"
                                    ).start()
                                else:
                                    if is_streaming:
                                        logger.debug(f"[IDLE TRIGGER] Device '{vibration_dev_id}' is currently busy streaming. Waiting...")
                    else:
                        # Current exited idle window (e.g. machine turned off or started cutting)
                        if tracker["in_window_since"] is not None:
                            logger.debug(f"[IDLE TRIGGER] Point #{pt.id} exited idle window (current={curr:.2f}A). Resetting session.")
                        tracker["in_window_since"] = None
                        tracker["triggered_this_session"] = False

        except Exception as e:
            logger.error(f"[IDLE TRIGGER] Evaluation error: {e}")
        finally:
            db.close()

    def _start_device_ingestion(self, device_name: str, device_ip: str, port: int):
        if port and port >= 13000:
            logger.info(f"[AGGREGATOR] Ignoring live streaming session for '{device_name}' on port {port}")
            return

        with self.streams_lock:
            if device_name in self.active_streams:
                return
                
            logger.info(f"Device '{device_name}' is STREAMING. Initializing ingestion on port {port}...")
            
            db = SessionLocal()
            try:
                master = db.query(MasterTableModel).filter(MasterTableModel.device_id == device_name).first()
                if not master:
                    machine = db.query(MachineModel).first()
                    if not machine:
                        machine = MachineModel(
                            work_center_id="SHOPFLOOR_MAIN",
                            type="CNC Machine",
                            make="Generic",
                            model="Generic",
                            remarks="Auto-created by Aggregator"
                        )
                        db.add(machine)
                        db.commit()
                        db.refresh(machine)
                        
                    master = MasterTableModel(
                        machine_id=machine.id,
                        device_id=device_name,
                        measurement_point="Main Spindle Bearing",
                        ball_circle_diameter=7.94,
                        pitch_circle_diameter=38.5,
                        no_of_balls=9,
                        angle=0.0,
                        rpm=1500.0
                    )
                    db.add(master)
                    db.commit()
                    db.refresh(master)
                
                # Retrieve trigger metadata if set by idle or scheduler, else default to interval
                with self._meta_lock:
                    burst_meta = self._pending_burst_meta.pop(device_name, {
                        "trigger_type": "interval",
                        "trigger_details": {
                            "trigger_type": "interval",
                            "timestamp": datetime.now(timezone.utc).isoformat()
                        }
                    })

                # Create Checkpoint
                checkpoint = CheckpointModel(
                    master_id=master.id,
                    start=datetime.now(),
                    is_base=False,
                    trigger_type=burst_meta.get("trigger_type", "interval"),
                    trigger_details=burst_meta.get("trigger_details")
                )
                db.add(checkpoint)
                db.commit()
                db.refresh(checkpoint)
                checkpoint_id = checkpoint.id
            except Exception as e:
                logger.error(f"Database error during checkpoint creation: {e}")
                return
            finally:
                db.close()

            # Start Ingester
            ingester = UDPStreamIngester(
                device_name=device_name,
                port=port,
                checkpoint_id=checkpoint_id,
                pool=self.pool,
                broadcast_callback=self._broadcast_live_metric
            )
            ingester.start()
            self.active_streams[device_name] = ingester

    def _stop_device_ingestion(self, device_name: str):
        with self.streams_lock:
            ingester = self.active_streams.pop(device_name, None)
            if ingester:
                logger.info(f"Stopping ingestion stream for device '{device_name}'...")
                ingester.stop()
                self._close_checkpoint(ingester)
                self.port_manager.release_port(device_name)

    def _close_checkpoint(self, ingester: UDPStreamIngester):
        checkpoint_id = ingester.checkpoint_id
        db = SessionLocal()
        try:
            checkpoint = db.query(CheckpointModel).filter(CheckpointModel.id == checkpoint_id).first()
            if checkpoint:
                end_time = datetime.now()
                checkpoint.end = end_time
                
                if ingester.is_3axis and len(ingester.session_samples_x) > 0:
                    sample_count = len(ingester.session_samples_x)
                    checkpoint.duration = round(float(sample_count / SAMPLING_RATE), 2)
                    checkpoint.axis = "3-Axis"
                    
                    # Compute Time-Domain & ISO metrics for X, Y, Z
                    raw_x = np.array(ingester.session_samples_x, dtype=np.int16)
                    raw_y = np.array(ingester.session_samples_y, dtype=np.int16)
                    raw_z = np.array(ingester.session_samples_z, dtype=np.int16)
                    
                    mx = compute_time_domain_metrics(raw_x.astype(np.float64) * ingester.sensitivity, SAMPLING_RATE)
                    my = compute_time_domain_metrics(raw_y.astype(np.float64) * ingester.sensitivity, SAMPLING_RATE)
                    mz = compute_time_domain_metrics(raw_z.astype(np.float64) * ingester.sensitivity, SAMPLING_RATE)
                    
                    # Tri-axial resultant RMS: sqrt(X^2 + Y^2 + Z^2)
                    res_accel_rms = float(np.sqrt((mx.get("accel_rms") or 0.0)**2 + (my.get("accel_rms") or 0.0)**2 + (mz.get("accel_rms") or 0.0)**2))
                    res_vel_rms = float(np.sqrt((mx.get("velocity_rms") or 0.0)**2 + (my.get("velocity_rms") or 0.0)**2 + (mz.get("velocity_rms") or 0.0)**2))
                    
                    checkpoint.accel_rms = round(res_accel_rms, 4)
                    checkpoint.velocity_rms = round(res_vel_rms, 2)
                    checkpoint.accel_peak = round(max(mx.get("accel_peak") or 0.0, my.get("accel_peak") or 0.0, mz.get("accel_peak") or 0.0), 4)
                    checkpoint.accel_p2p = round(max(mx.get("accel_p2p") or 0.0, my.get("accel_p2p") or 0.0, mz.get("accel_p2p") or 0.0), 4)
                    checkpoint.crest_factor = round(max(mx.get("crest_factor") or 0.0, my.get("crest_factor") or 0.0, mz.get("crest_factor") or 0.0), 2)
                    checkpoint.kurtosis = round(float(np.mean([mx.get("kurtosis") or 0.0, my.get("kurtosis") or 0.0, mz.get("kurtosis") or 0.0])), 2)
                    
                    # Highest ISO zone amongst the 3 channels
                    zone_order = {"A": 1, "B": 2, "C": 3, "D": 4}
                    zones = [mx.get("iso_zone") or "A", my.get("iso_zone") or "A", mz.get("iso_zone") or "A"]
                    worst_zone = max(zones, key=lambda z: zone_order.get(z, 1))
                    checkpoint.iso_zone = worst_zone
                    
                    # Store tri-axial breakdown in trigger_details JSON
                    curr_details = checkpoint.trigger_details or {}
                    if isinstance(curr_details, dict):
                        curr_details["triaxial_metrics"] = {
                            "x": mx,
                            "y": my,
                            "z": mz,
                            "resultant_accel_rms": res_accel_rms,
                            "resultant_velocity_rms": res_vel_rms
                        }
                        checkpoint.trigger_details = curr_details
                        
                    db.commit()
                    logger.info(
                        f"Finalized Checkpoint ID {checkpoint_id} (Tri-Axial, {sample_count} pts/ch, {checkpoint.duration:.2f}s): "
                        f"Resultant Accel RMS={checkpoint.accel_rms:.4f}g, Resultant Vel RMS={checkpoint.velocity_rms:.2f}mm/s, ISO={checkpoint.iso_zone}"
                    )
                else:
                    sample_count = len(ingester.session_samples)
                    if sample_count > 0:
                        checkpoint.duration = round(float(sample_count / SAMPLING_RATE), 2)
                        
                        # Compute Time-Domain & ISO 10816 Metrics on the ENTIRE sample burst
                        raw_array = np.array(ingester.session_samples, dtype=np.int16)
                        samples_g = raw_array.astype(np.float64) * ingester.sensitivity
                        metrics = compute_time_domain_metrics(samples_g, SAMPLING_RATE)
                        
                        checkpoint.axis = ingester.axis or self.axis or 'ALL'
                        checkpoint.accel_rms = metrics.get("accel_rms")
                        checkpoint.accel_peak = metrics.get("accel_peak")
                        checkpoint.accel_p2p = metrics.get("accel_p2p")
                        checkpoint.crest_factor = metrics.get("crest_factor")
                        checkpoint.kurtosis = metrics.get("kurtosis")
                        checkpoint.velocity_rms = metrics.get("velocity_rms")
                        checkpoint.iso_zone = metrics.get("iso_zone")
                        
                        db.commit()
                        logger.info(
                            f"Finalized Checkpoint ID {checkpoint_id} on single-axis sample ({sample_count} pts, "
                            f"{checkpoint.duration:.2f}s, Axis {checkpoint.axis}): "
                            f"Accel RMS={checkpoint.accel_rms:.4f}g, Velocity RMS={checkpoint.velocity_rms:.2f}mm/s, ISO={checkpoint.iso_zone}"
                        )
                    else:
                        logger.warning(f"Discarding empty Checkpoint ID {checkpoint_id} (0 samples received).")
                        db.delete(checkpoint)
                        db.commit()
        except Exception as e:
            logger.error(f"Failed to close Checkpoint ID {checkpoint_id}: {e}")
        finally:
            db.close()

    def _stale_cleanup_loop(self):
        while self._running:
            time.sleep(10.0)
            now = time.time()
            with self.streams_lock:
                for name, ingester in list(self.active_streams.items()):
                    if now - ingester.last_packet_time > 30.0:
                        logger.warning(f"Device '{name}' has had no packets for 30s. Cleaning up session.")
                        self.active_streams.pop(name)
                        ingester.stop()
                        self._close_checkpoint(ingester)
                        self.port_manager.release_port(name)

    def _broadcast_live_metric(self, device_name: str, payload: Dict[str, Any]):
        pass

    def _discovery_beacon_loop(self):
        """
        Periodically broadcast local aggregator IP on UDP port 12344
        so listening WVM sensor nodes can auto-discover this edge aggregator.
        """
        logger.info("[BEACON] WVM Discovery Beacon started on UDP port 12344")
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)

        while self._running:
            try:
                targets = []
                # 1. Detect active non-loopback network interfaces and their broadcast addresses
                try:
                    out = subprocess.check_output(["ip", "-o", "-4", "addr", "show"], text=True)
                    for line in out.splitlines():
                        parts = line.split()
                        if len(parts) >= 4:
                            iface = parts[1]
                            if iface.startswith("lo"):
                                continue
                            ip_addr = parts[3].split("/")[0]
                            brd = parts[5] if len(parts) > 5 and parts[4] == 'brd' else '255.255.255.255'
                            targets.append((ip_addr, brd))
                except Exception:
                    pass

                # Fallback if ip command is unavailable (e.g. non-Linux / test)
                if not targets:
                    if GATEWAY_IP and not GATEWAY_IP.startswith("127."):
                        targets.append((GATEWAY_IP, "255.255.255.255"))
                    else:
                        try:
                            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                            s.connect(("8.8.8.8", 80))
                            h_ip = s.getsockname()[0]
                            s.close()
                            if h_ip and not h_ip.startswith("127."):
                                targets.append((h_ip, "255.255.255.255"))
                        except Exception:
                            pass

                # Announce each detected interface IP to nodes
                for ip_addr, brd in targets:
                    msg = f"WVM_BROKER:{ip_addr}".encode("utf-8")
                    if brd and brd != "255.255.255.255":
                        try:
                            sock.sendto(msg, (brd, 12344))
                        except Exception:
                            pass
                    try:
                        sock.sendto(msg, ("255.255.255.255", 12344))
                    except Exception:
                        pass

            except Exception as e:
                logger.debug(f"[BEACON] Error in discovery beacon loop: {e}")

            time.sleep(3.0)
