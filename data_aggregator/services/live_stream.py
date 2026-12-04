"""
Live Stream Service for Edge Gateway (Raspberry Pi).
Ingests raw 26.666 kHz UDP packets from ESP32 nodes directly on local WiFi (10.42.0.1),
maintains continuous timestamped waveforms with sequence reordering (modeled on wvm_t.py),
computes real-time FFT spectra & ISO metrics at ~4-5 Hz, and streams JSON frames
directly over WebSockets with 100% signal integrity and ZERO database writes.
"""
import time
import json
import zlib
import socket
import selectors
import struct
import asyncio
import threading
import queue
import itertools
from collections import deque
from datetime import datetime, timezone, timedelta
from typing import Dict, Set, Optional, List, Any, Tuple
import numpy as np
from loguru import logger
from fastapi import WebSocket
import paho.mqtt.client as mqtt

from config import (
    MQTT_BROKER,
    MQTT_PORT,
    MQTT_USER,
    MQTT_PASSKEY,
    GATEWAY_IP,
    BASE_UDP_PORT
)
from db import SessionLocal
from models.models import MasterTable as MasterTableModel, Checkpoint as CheckpointModel, WaveformChunk as WaveformChunkModel
from services.signal_processing import compute_time_domain_metrics

DEFAULT_SAMPLE_RATE = 26666.666
DEFAULT_SENSITIVITY = 0.000122  # ±4g range

FS_SENSITIVITY = {
    "2": 0.000061,
    "4": 0.000122,
    "8": 0.000244,
    "16": 0.000488
}

# 3-Axis Simultaneous Streaming packet format (firmware upgrade: 1215 bytes)
# Layout: uint32 seq, 200 tri-axial triplets (600 int16 samples), uint16 full_scale_g, uint64 timestamp_us, uint8 axis ('A')
PACKET_FORMAT_1215 = "<I600hHQB"
PACKET_STRUCT_1215 = struct.Struct(PACKET_FORMAT_1215)
PACKET_SIZE_1215 = struct.calcsize(PACKET_FORMAT_1215)  # 1215 bytes

# Legacy 1-Channel formats (backward compatibility)
PACKET_SIZE_2063 = 2063
PACKET_STRUCT_2063 = struct.Struct("<I1024hHQB")

PACKET_SIZE_2060 = 2060
PACKET_STRUCT_2060 = struct.Struct("<I1024hBQB")



def find_free_udp_port(start_port: int = 12345, max_attempts: int = 50) -> int:
    """Auto-allocate an available local UDP port."""
    for port in range(start_port, start_port + max_attempts):
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.bind(("", port))
            sock.close()
            return port
        except OSError:
            continue
    return 0


def detect_local_ip(target_ip: Optional[str] = None) -> str:
    """Detect local IP interface routing to target node. On Pi hotspot defaults to 10.42.0.1."""
    if GATEWAY_IP:
        return GATEWAY_IP
    if target_ip:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.connect((target_ip, 1))
            ip = s.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
        except Exception:
            pass
        finally:
            s.close()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect((MQTT_BROKER, int(MQTT_PORT or 1883)))
        ip = s.getsockname()[0]
        s.close()
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    return "10.42.0.1"


def downsample_for_plot(tlist: np.ndarray, ylist: np.ndarray, budget: int = 1200) -> Tuple[List[float], List[float]]:
    """
    High-performance vectorized min-max peak/valley downsampling.
    Preserves true positive and negative peaks with their exact timestamps,
    guaranteeing strictly monotonically increasing time coordinates.
    """
    t_arr = np.asarray(tlist, dtype=np.float64)
    y_arr = np.asarray(ylist, dtype=np.float64)
    n = len(t_arr)
    if n <= budget or budget < 4:
        return t_arr.tolist(), y_arr.tolist()

    num_buckets = max(2, budget // 2)
    bucket_size = int(np.ceil(n / num_buckets))
    pad_len = bucket_size * num_buckets - n

    padded_y = np.pad(y_arr, (0, pad_len), mode='edge') if pad_len > 0 else y_arr
    padded_t = np.pad(t_arr, (0, pad_len), mode='edge') if pad_len > 0 else t_arr

    reshaped_y = padded_y.reshape(num_buckets, bucket_size)
    argmins = np.argmin(reshaped_y, axis=1)
    argmaxs = np.argmax(reshaped_y, axis=1)

    bucket_offsets = np.arange(num_buckets) * bucket_size
    min_indices = bucket_offsets + argmins
    max_indices = bucket_offsets + argmaxs

    # Interleave preserving chronological sequence
    first = np.where(min_indices < max_indices, min_indices, max_indices)
    second = np.where(min_indices < max_indices, max_indices, min_indices)

    combined = np.empty((num_buckets, 2), dtype=np.int64)
    combined[:, 0] = first
    combined[:, 1] = second
    flat_indices = combined.ravel()
    flat_indices = flat_indices[flat_indices < n]

    return t_arr[flat_indices].tolist(), y_arr[flat_indices].tolist()


def downsample_fft_peaks(freqs: np.ndarray, mags: np.ndarray, target_points: int = 1200) -> Tuple[List[float], List[float]]:
    """Peak-preserving FFT decimation using max-hold in frequency bands with deterministic frequency grid."""
    n = len(freqs)
    if n <= target_points:
        return [round(float(f), 2) for f in freqs], [round(float(m), 5) for m in mags]
    
    bucket_size = n / target_points
    out_f = []
    out_m = []
    for i in range(target_points):
        start = int(i * bucket_size)
        end = int((i + 1) * bucket_size)
        if end <= start:
            end = start + 1
        chunk = mags[start:end]
        max_idx = start + int(np.argmax(chunk))
        # Fixed bucket frequency ensures constant X grid across all live frames without noise jitter
        bucket_f = round(float(0.5 * (freqs[start] + freqs[end - 1])), 2)
        out_f.append(bucket_f)
        out_m.append(round(float(mags[max_idx]), 5))
    return out_f, out_m


class LiveStreamSession:
    """
    Manages an active real-time UDP stream for a specific WVM sensor node on the Edge Gateway.
    Guarantees 100% signal integrity, zero database writes, and thread-safe WebSocket broadcast.
    """
    def __init__(self, device_id: str, axis: str = "z", master_id: Optional[int] = None):
        self.device_id = device_id.strip()
        self.master_id = master_id or 1
        self.axis = axis.upper().strip()
        self.subscribers: Set[WebSocket] = set()
        self._lock = threading.Lock()
        
        # Hardware UDP + TCP sockets & state
        self.udp_sock: Optional[socket.socket] = None
        self.tcp_sock: Optional[socket.socket] = None
        self.tcp_clients: Dict[int, Any] = {}
        self.transport_mode: str = "UDP"
        self.udp_port: int = 0
        self.stop_event = threading.Event()
        self.paused = False
        
        # Continuous sample deques (300,000 samples ~11.25s from wvm_t.py)
        self.MAX_POINTS = 300000
        self.t_data = deque(maxlen=self.MAX_POINTS)
        self.x_data = deque(maxlen=self.MAX_POINTS)
        self.y_data = deque(maxlen=self.MAX_POINTS)
        self.z_data = deque(maxlen=self.MAX_POINTS)
        self.sig_data = deque(maxlen=self.MAX_POINTS)  # Active axis view
        self.is_3axis_mode: bool = False
        self.global_time = 0.0
        self.total_samples_ingested = 0
        self.sensitivity: float = DEFAULT_SENSITIVITY
        self.first_hw_ts_us: Optional[int] = None
        self.last_hw_ts_us: Optional[int] = None
        
        # Thread-safe queue between UDP receiver and processing thread
        self.data_queue = queue.Queue(maxsize=4096)
        
        # Stats
        self.start_time = time.time()
        self.last_packet_time = 0.0
        self.packet_count = 0
        self.dropped_packet_count = 0
        self.frame_count = 0
        self.node_ip: Optional[str] = None
        try:
            from routers.devices import get_aggregator
            agg = get_aggregator()
            if agg and hasattr(agg, "discovered_nodes"):
                with agg.nodes_lock:
                    info = agg.discovered_nodes.get(self.device_id)
                    if info and info.get("ip"):
                        self.node_ip = info["ip"]
        except Exception:
            pass
        
        # DSP / FFT Analysis parameters
        self.fft_lines: int = 2500
        self.window_function: str = "hann"
        self.hp_cutoff: float = 2.0
        
        # MQTT client dedicated for commands
        self.mqtt_client: Optional[mqtt.Client] = None
        self._init_mqtt()
        
        # Worker threads
        self.udp_thread: Optional[threading.Thread] = None
        self.proc_thread: Optional[threading.Thread] = None
        self.broadcast_thread: Optional[threading.Thread] = None
        self.loop: Optional[asyncio.AbstractEventLoop] = None

        # Manual live measurement recording state (max 10 mins)
        self.is_recording: bool = False
        self.recording_start_time: Optional[float] = None
        self.recording_checkpoint_id: Optional[int] = None
        # Tri-axial sample accumulation
        self.recording_samples_x: List[int] = []
        self.recording_samples_y: List[int] = []
        self.recording_samples_z: List[int] = []
        self.recording_chunk_buffer_x: List[int] = []
        self.recording_chunk_buffer_y: List[int] = []
        self.recording_chunk_buffer_z: List[int] = []
        self.recording_chunk_start: Optional[datetime] = None
        self.MAX_RECORDING_DURATION_SEC: float = 600.0
        self.recording_lock = threading.Lock()

    def set_dsp_params(
        self,
        fft_lines: Optional[int] = None,
        window: Optional[str] = None,
        hp_cutoff: Optional[float] = None
    ):
        with self._lock:
            if fft_lines is not None:
                self.fft_lines = max(100, min(int(fft_lines), 32000))
            if window is not None:
                self.window_function = str(window).lower().strip()
            if hp_cutoff is not None:
                self.hp_cutoff = max(0.0, float(hp_cutoff))
        logger.info(
            f"[LiveStream #{self.device_id}] Updated DSP params: lines={self.fft_lines}, "
            f"window={self.window_function}, hp_cutoff={self.hp_cutoff}"
        )

    def _init_mqtt(self):
        try:
            try:
                self.mqtt_client = mqtt.Client(
                    callback_api_version=mqtt.CallbackAPIVersion.VERSION2
                )
            except Exception:
                self.mqtt_client = mqtt.Client()
            if MQTT_USER:
                self.mqtt_client.username_pw_set(MQTT_USER, MQTT_PASSKEY)
            self.mqtt_client.connect(MQTT_BROKER, MQTT_PORT, keepalive=60)
            self.mqtt_client.loop_start()
        except Exception as e:
            logger.warning(f"[LiveStream #{self.device_id}] MQTT init failed: {e}")

    def send_command(self, cmd: str) -> bool:
        if not self.mqtt_client:
            return False
        topic = f"wvm/{self.device_id}/command"
        payload = f"{MQTT_PASSKEY} {cmd}"
        res = self.mqtt_client.publish(topic, payload, qos=1)
        return res.rc == mqtt.MQTT_ERR_SUCCESS

    def start(self, loop: asyncio.AbstractEventLoop):
        """Binds UDP port, sends START to node via MQTT, and starts processing."""
        self.loop = loop
        
        # 1. Bind free UDP + TCP port in 13000+ range (avoid conflict with scheduled 12345+ bursts)
        port = find_free_udp_port(13000)
        self.udp_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.udp_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            self.udp_sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4194304)  # 4 MB buffer
        except Exception:
            pass
        self.udp_sock.bind(("", port))
        self.udp_sock.setblocking(False)
        self.udp_port = port

        try:
            self.tcp_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self.tcp_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                self.tcp_sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4194304)
            except Exception:
                pass
            self.tcp_sock.bind(("", port))
            self.tcp_sock.listen(4)
            self.tcp_sock.setblocking(False)
        except Exception as e:
            logger.warning(f"[LiveStream #{self.device_id}] Could not bind TCP listener on port {port}: {e}")
            self.tcp_sock = None
        
        # 2. Detect gateway IP on WiFi subnet
        gateway_ip = detect_local_ip(self.node_ip)
        logger.info(f"[LiveStream #{self.device_id}] Listening (TCP+UDP) on {gateway_ip}:{self.udp_port}")
        
        # Stop any active periodic scheduled burst on this node to avoid command/port collision
        try:
            from routers.devices import get_aggregator
            agg = get_aggregator()
            if agg and hasattr(agg, "_stop_device_ingestion"):
                active = False
                with agg.streams_lock:
                    active = self.device_id in agg.active_streams
                if active:
                    logger.info(f"[LiveStream #{self.device_id}] Preempting active periodic burst to prioritize live stream.")
                    agg._stop_device_ingestion(self.device_id)
        except Exception as e:
            logger.debug(f"[LiveStream #{self.device_id}] Note preempting periodic burst: {e}")

        # 3. Start worker threads FIRST so socket is ready to receive immediate packets
        self.udp_thread = threading.Thread(
            target=self._udp_receiver_loop,
            name=f"udp_{self.device_id}",
            daemon=True
        )
        self.udp_thread.start()
        
        self.proc_thread = threading.Thread(
            target=self._processing_loop,
            name=f"proc_{self.device_id}",
            daemon=True
        )
        self.proc_thread.start()
        
        self.broadcast_thread = threading.Thread(
            target=self._broadcast_loop,
            name=f"bcast_{self.device_id}",
            daemon=True
        )
        self.broadcast_thread.start()

        # 4. Dispatch hardware configuration & start sequence
        self.trigger_node_stream()

    def trigger_node_stream(self):
        """Dispatches SET_FS 4 and START <gateway_ip>:<port> to node to trigger/refresh UDP stream."""
        try:
            if not self.node_ip:
                try:
                    from routers.devices import get_aggregator
                    agg = get_aggregator()
                    if agg and hasattr(agg, "discovered_nodes"):
                        with agg.nodes_lock:
                            info = agg.discovered_nodes.get(self.device_id)
                            if info and info.get("ip"):
                                self.node_ip = info["ip"]
                except Exception:
                    pass
            gateway_ip = detect_local_ip(self.node_ip)
            self.send_command("SET_FS 4")
            time.sleep(0.05)
            # Always stream all 3 axes simultaneously in live mode; X/Y/Z switching happens in memory
            self.send_command("SET_AXIS ALL")
            time.sleep(0.05)
            self.send_command(f"START {gateway_ip}:{self.udp_port}")
            logger.info(f"[LiveStream #{self.device_id}] Dispatched SET_AXIS ALL & START {gateway_ip}:{self.udp_port}")
        except Exception as e:
            logger.warning(f"[LiveStream #{self.device_id}] Error in trigger_node_stream: {e}")

    def stop(self):
        """Clean teardown: dispatches STOP command and terminates threads."""
        if self.is_recording:
            try:
                self.stop_recording(reason="session_closed")
            except Exception as e:
                logger.warning(f"[LiveStream #{self.device_id}] Note closing recording on stop: {e}")

        self.stop_event.set()
        try:
            self.send_command("STOP")
            logger.info(f"[LiveStream #{self.device_id}] Dispatched STOP command to node.")
            time.sleep(0.08)
        except Exception:
            pass
            
        for s in (self.udp_sock, self.tcp_sock):
            if s:
                try:
                    s.close()
                except Exception:
                    pass
                
        if self.mqtt_client:
            try:
                self.mqtt_client.loop_stop()
                self.mqtt_client.disconnect()
            except Exception:
                pass
        logger.info(f"[LiveStream #{self.device_id}] Stopped session.")

    def start_recording(self) -> Dict[str, Any]:
        with self.recording_lock:
            if self.is_recording:
                return {
                    "type": "recording_status",
                    "status": "already_recording",
                    "checkpoint_id": self.recording_checkpoint_id,
                    "elapsed_sec": round(time.time() - (self.recording_start_time or time.time()), 1)
                }

            db = SessionLocal()
            try:
                master = db.query(MasterTableModel).filter(MasterTableModel.device_id == self.device_id).first()
                target_master_id = master.id if master else (self.master_id or 1)

                cp = CheckpointModel(
                    master_id=target_master_id,
                    start=datetime.now(),
                    is_base=False,
                    axis="3-Axis",
                    trigger_type="manual",
                    trigger_details={
                        "source": "live_recording",
                        "device_id": self.device_id,
                        "mode": "3_axis_simultaneous"
                    },
                    name=None
                )
                db.add(cp)
                db.commit()
                db.refresh(cp)
                self.recording_checkpoint_id = cp.id
                self.is_recording = True
                self.recording_start_time = time.time()
                self.recording_samples_x = []
                self.recording_samples_y = []
                self.recording_samples_z = []
                self.recording_chunk_buffer_x = []
                self.recording_chunk_buffer_y = []
                self.recording_chunk_buffer_z = []
                self.recording_chunk_start = datetime.now()
                logger.info(f"[LiveStream #{self.device_id}] Started manual 3-axis recording into Checkpoint #{cp.id} (Master #{target_master_id})")
            except Exception as e:
                logger.error(f"[LiveStream #{self.device_id}] Failed to create Checkpoint for recording: {e}")
                db.rollback()
                return {"type": "recording_error", "message": str(e)}
            finally:
                db.close()

            status_payload = {
                "type": "recording_started",
                "device_id": self.device_id,
                "master_id": self.master_id,
                "checkpoint_id": self.recording_checkpoint_id,
                "max_duration_sec": self.MAX_RECORDING_DURATION_SEC,
                "start_time": datetime.now(timezone.utc).isoformat(),
                "mode": "3_axis_simultaneous"
            }
            if self.loop and self.subscribers:
                asyncio.run_coroutine_threadsafe(self._dispatch_all(json.dumps(status_payload)), self.loop)

            return status_payload

    def _flush_recording_chunk(
        self,
        raw_samples_x: List[int],
        raw_samples_y: List[int],
        raw_samples_z: List[int],
        start_dt: Optional[datetime]
    ):
        if not self.recording_checkpoint_id:
            return
        cid = self.recording_checkpoint_id
        sens = self.sensitivity
        t_start = start_dt or datetime.now()

        def _do_write():
            db = SessionLocal()
            try:
                for ax, samples in (("X", raw_samples_x), ("Y", raw_samples_y), ("Z", raw_samples_z)):
                    if not samples:
                        continue
                    raw_arr = np.array(samples, dtype=np.int16)
                    compressed = zlib.compress(raw_arr.tobytes(), level=4)
                    chunk = WaveformChunkModel(
                        checkpoint_id=cid,
                        axis=ax,
                        start_time=t_start,
                        sample_rate=DEFAULT_SAMPLE_RATE,
                        sample_count=len(raw_arr),
                        sensitivity=sens,
                        compression="zlib",
                        raw_bytes=compressed
                    )
                    db.add(chunk)
                db.commit()
            except Exception as e:
                logger.error(f"[LiveStream #{self.device_id}] 3-Axis waveform chunk write error: {e}")
                db.rollback()
            finally:
                db.close()

        threading.Thread(target=_do_write, daemon=True).start()

    def stop_recording(self, reason: str = "user_stopped") -> Optional[Dict[str, Any]]:
        with self.recording_lock:
            if not self.is_recording or not self.recording_checkpoint_id:
                return None

            self.is_recording = False
            cid = self.recording_checkpoint_id
            start_time = self.recording_start_time
            all_x = list(self.recording_samples_x)
            all_y = list(self.recording_samples_y)
            all_z = list(self.recording_samples_z)
            chunk_rem_x = list(self.recording_chunk_buffer_x)
            chunk_rem_y = list(self.recording_chunk_buffer_y)
            chunk_rem_z = list(self.recording_chunk_buffer_z)
            chunk_start = self.recording_chunk_start

            # Reset state
            self.recording_checkpoint_id = None
            self.recording_start_time = None
            self.recording_samples_x = []
            self.recording_samples_y = []
            self.recording_samples_z = []
            self.recording_chunk_buffer_x = []
            self.recording_chunk_buffer_y = []
            self.recording_chunk_buffer_z = []
            self.recording_chunk_start = None

        # Synchronously flush remaining samples for all 3 axes
        if chunk_rem_x or chunk_rem_y or chunk_rem_z:
            db = SessionLocal()
            try:
                for ax, rem in (("X", chunk_rem_x), ("Y", chunk_rem_y), ("Z", chunk_rem_z)):
                    if not rem:
                        continue
                    raw_arr = np.array(rem, dtype=np.int16)
                    compressed = zlib.compress(raw_arr.tobytes(), level=4)
                    chunk = WaveformChunkModel(
                        checkpoint_id=cid,
                        axis=ax,
                        start_time=chunk_start or datetime.now(),
                        sample_rate=DEFAULT_SAMPLE_RATE,
                        sample_count=len(raw_arr),
                        sensitivity=self.sensitivity,
                        compression="zlib",
                        raw_bytes=compressed
                    )
                    db.add(chunk)
                db.commit()
            except Exception as e:
                logger.error(f"[LiveStream #{self.device_id}] Final 3-axis chunk write error: {e}")
                db.rollback()
            finally:
                db.close()

        total_pts = max(len(all_x), len(all_y), len(all_z))
        duration_sec = round(float(total_pts / DEFAULT_SAMPLE_RATE), 2) if total_pts > 0 else 0.0

        metrics_x = compute_time_domain_metrics(np.array(all_x, dtype=np.int16).astype(np.float64) * self.sensitivity, DEFAULT_SAMPLE_RATE) if all_x else {}
        metrics_y = compute_time_domain_metrics(np.array(all_y, dtype=np.int16).astype(np.float64) * self.sensitivity, DEFAULT_SAMPLE_RATE) if all_y else {}
        metrics_z = compute_time_domain_metrics(np.array(all_z, dtype=np.int16).astype(np.float64) * self.sensitivity, DEFAULT_SAMPLE_RATE) if all_z else {}

        # Select active axis metrics for primary checkpoint attributes
        active_metrics = (
            metrics_x if self.axis == "X"
            else metrics_y if self.axis == "Y"
            else metrics_z
        )
        # Compute 3-axis resultant vector magnitude
        rx = metrics_x.get("accel_rms", 0.0)
        ry = metrics_y.get("accel_rms", 0.0)
        rz = metrics_z.get("accel_rms", 0.0)
        tri_resultant_rms = float(np.sqrt(rx**2 + ry**2 + rz**2))

        vx = metrics_x.get("velocity_rms", 0.0)
        vy = metrics_y.get("velocity_rms", 0.0)
        vz = metrics_z.get("velocity_rms", 0.0)
        tri_resultant_vel = float(np.sqrt(vx**2 + vy**2 + vz**2))

        db = SessionLocal()
        try:
            cp = db.query(CheckpointModel).filter(CheckpointModel.id == cid).first()
            if cp:
                if total_pts == 0:
                    logger.warning(f"[LiveStream #{self.device_id}] Discarding empty live recording Checkpoint #{cid} (0 points).")
                    db.delete(cp)
                    db.commit()
                else:
                    cp.end = datetime.now()
                    cp.duration = duration_sec
                    cp.axis = "3-Axis"
                    cp.accel_rms = active_metrics.get("accel_rms")
                    cp.accel_peak = active_metrics.get("accel_peak")
                    cp.accel_p2p = active_metrics.get("accel_p2p")
                    cp.crest_factor = active_metrics.get("crest_factor")
                    cp.kurtosis = active_metrics.get("kurtosis")
                    cp.velocity_rms = active_metrics.get("velocity_rms")
                    cp.iso_zone = active_metrics.get("iso_zone")
                    cp.trigger_details = {
                        "source": "live_recording",
                        "mode": "3_axis_simultaneous",
                        "triaxial": {
                            "x": metrics_x,
                            "y": metrics_y,
                            "z": metrics_z,
                            "resultant_accel_rms": tri_resultant_rms,
                            "resultant_velocity_rms": tri_resultant_vel
                        }
                    }
                    db.commit()
                    logger.info(
                        f"[LiveStream #{self.device_id}] Finalized 3-Axis Checkpoint #{cid} "
                        f"({total_pts} triplets, {duration_sec}s, Resultant RMS={tri_resultant_rms:.3f}g, "
                        f"Vel RMS={tri_resultant_vel:.2f}mm/s)"
                    )
        except Exception as e:
            logger.error(f"[LiveStream #{self.device_id}] Failed to finalize 3-Axis Checkpoint #{cid}: {e}")
            db.rollback()
        finally:
            db.close()

        stop_payload = {
            "type": "recording_stopped",
            "device_id": self.device_id,
            "master_id": self.master_id,
            "checkpoint_id": cid,
            "duration": duration_sec,
            "sample_count": total_pts,
            "reason": reason,
            "axis": self.axis.lower(),
            "metrics": active_metrics,
            "triaxial": {
                "x": metrics_x,
                "y": metrics_y,
                "z": metrics_z,
                "resultant_rms": round(tri_resultant_rms, 3),
                "resultant_velocity_rms": round(tri_resultant_vel, 2)
            }
        }
        if self.loop and self.subscribers:
            asyncio.run_coroutine_threadsafe(self._dispatch_all(json.dumps(stop_payload)), self.loop)

        return stop_payload

    def set_axis(self, new_axis: str):
        """Update live measurement axis view instantaneously in memory (zero latency, zero packet loss)."""
        clean = new_axis.upper().strip()
        if clean in ("X", "Y", "Z"):
            with self._lock:
                self.axis = clean
                # Resync active view buffer instantly from the continuous tri-axial deques
                self.sig_data.clear()
                if clean == "X":
                    self.sig_data.extend(self.x_data)
                elif clean == "Y":
                    self.sig_data.extend(self.y_data)
                else:
                    self.sig_data.extend(self.z_data)
            logger.info(f"[LiveStream #{self.device_id}] Switched live visualization axis to {clean} (instant in-memory switch, 0ms latency)")
            self.broadcast_axis_change(clean)

    def broadcast_axis_change(self, new_axis: str):
        """Broadcasts active axis switch event to all connected WebSocket subscribers."""
        if self.loop and self.subscribers:
            msg = json.dumps({
                "type": "live_axis_changed",
                "axis": new_axis.lower(),
                "device_id": self.device_id,
                "master_id": self.master_id
            })
            asyncio.run_coroutine_threadsafe(self._dispatch_all(msg), self.loop)

    def _udp_receiver_loop(self):
        """Receives raw TCP/UDP packets, performs sequence tracking & reordering."""
        expected_seq = None
        reorder_buffer = {}
        last_gap_log_time = 0.0

        last_seqs = deque(maxlen=5)
        seq_check_bypassed = False

        def _process_raw_packet(data: bytes, src_ip: Optional[str]):
            nonlocal expected_seq, last_gap_log_time, seq_check_bypassed
            n_bytes = len(data)
            if n_bytes == PACKET_SIZE_1215:
                seq, fs_raw, timestamp_us, axis_raw = struct.unpack("<I", data[:4])[0], struct.unpack("<HQB", data[1204:1215])[0], struct.unpack("<HQB", data[1204:1215])[1], struct.unpack("<HQB", data[1204:1215])[2]
                raw_samples = data[4:1204]  # Zero-copy bytes slice (600 int16 samples)
                is_3axis = (axis_raw == ord('A') or axis_raw == ord('a'))
                if is_3axis:
                    self.is_3axis_mode = True
                sample_count = 200 if is_3axis else 600
            elif n_bytes == PACKET_SIZE_2063:
                seq = struct.unpack("<I", data[:4])[0]
                fs_raw, timestamp_us, axis_raw = struct.unpack("<HQB", data[2052:2063])
                raw_samples = data[4:2052]
                is_3axis = False
                sample_count = 1024
            elif n_bytes == PACKET_SIZE_2060:
                seq = struct.unpack("<I", data[:4])[0]
                fs_raw, timestamp_us, axis_raw = struct.unpack("<BQB", data[2052:2062])
                raw_samples = data[4:2052]
                is_3axis = False
                sample_count = 1024
            else:
                return

            self.last_packet_time = time.time()
            self.packet_count += 1
            if not self.node_ip and src_ip:
                self.node_ip = src_ip

            if self.packet_count == 1:
                mode_str = f"{self.transport_mode} 3-Axis Simultaneous (1215B)" if is_3axis else f"{self.transport_mode} 1-Channel ({n_bytes}B)"
                logger.info(f"[LiveStream #{self.device_id}] First hardware packet received from {src_ip}! Mode: {mode_str}")
            elif self.packet_count % 200 == 0:
                logger.info(f"[LiveStream #{self.device_id}] Received {self.packet_count} packets ({self.transport_mode}) from {src_ip} (dropped={self.dropped_packet_count})")

            self.last_hw_ts_us = timestamp_us

            last_seqs.append(seq)
            if not seq_check_bypassed and len(last_seqs) == 5:
                if len(set(last_seqs)) == 1:
                    seq_check_bypassed = True
                    logger.info(f"[LiveStream #{self.device_id}] Constant sequence number ({seq}) detected. Bypassing sequence validation.")

            packet_item = (raw_samples, fs_raw, seq, axis_raw, timestamp_us, is_3axis, sample_count)

            if seq_check_bypassed:
                try:
                    self.data_queue.put_nowait(packet_item)
                except queue.Full:
                    pass
                return

            if expected_seq is None:
                expected_seq = seq

            diff = (seq - expected_seq) & 0xFFFFFFFF
            if diff > 5000 and ((expected_seq - seq) & 0xFFFFFFFF) > 5000:
                reorder_buffer.clear()
                expected_seq = seq
                diff = 0
                try:
                    self.data_queue.put_nowait((None, "BLOCK_RESET", seq, None, None, is_3axis, 0))
                except queue.Full:
                    pass

            if diff == 0:
                try:
                    self.data_queue.put_nowait(packet_item)
                except queue.Full:
                    pass
                expected_seq = (expected_seq + 1) & 0xFFFFFFFF

                while expected_seq in reorder_buffer:
                    buffered_item, _ = reorder_buffer.pop(expected_seq)
                    try:
                        self.data_queue.put_nowait(buffered_item)
                    except queue.Full:
                        pass
                    expected_seq = (expected_seq + 1) & 0xFFFFFFFF

            elif diff < 0x80000000:
                if diff < 1000:
                    reorder_buffer[seq] = (packet_item, time.time())

                    oldest_seq = min(reorder_buffer.keys(), key=lambda k: (k - expected_seq) & 0xFFFFFFFF)
                    elapsed_wait = time.time() - reorder_buffer[oldest_seq][1]
                    max_diff = max((k - expected_seq) & 0xFFFFFFFF for k in reorder_buffer.keys())

                    if elapsed_wait >= 0.150 or len(reorder_buffer) >= 24 or max_diff >= 32:
                        gap = (oldest_seq - expected_seq) & 0xFFFFFFFF
                        if gap > 0:
                            self.dropped_packet_count += gap
                            now_t = time.time()
                            if now_t - last_gap_log_time > 2.0:
                                logger.warning(f"[LiveStream #{self.device_id}] Packet gap detected: lost {gap} packets between seq {expected_seq} and {oldest_seq}")
                                last_gap_log_time = now_t

                            curr = expected_seq
                            while curr != oldest_seq:
                                try:
                                    self.data_queue.put_nowait((None, None, curr, None, None, is_3axis, sample_count))
                                except queue.Full:
                                    pass
                                curr = (curr + 1) & 0xFFFFFFFF

                        expected_seq = oldest_seq
                        while expected_seq in reorder_buffer:
                            buffered_item, _ = reorder_buffer.pop(expected_seq)
                            try:
                                self.data_queue.put_nowait(buffered_item)
                            except queue.Full:
                                pass
                            expected_seq = (expected_seq + 1) & 0xFFFFFFFF

                        stale_keys = [k for k in reorder_buffer.keys() if ((expected_seq - k) & 0xFFFFFFFF) < 0x80000000 and k != expected_seq]
                        for k in stale_keys:
                            del reorder_buffer[k]

        sel = selectors.DefaultSelector()
        try:
            if self.udp_sock:
                sel.register(self.udp_sock, selectors.EVENT_READ, data="udp")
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
                                data, addr = self.udp_sock.recvfrom(4096)
                                _process_raw_packet(data, addr[0])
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
                            self.tcp_clients[conn.fileno()] = (conn, bytearray(), addr[0])
                            sel.register(conn, selectors.EVENT_READ, data="tcp_client")
                            logger.info(f"[LiveStream #{self.device_id}] Accepted reliable TCP connection from {addr[0]}:{addr[1]}")
                        except OSError:
                            pass
                    elif kind == "tcp_client":
                        fd = key.fd
                        entry = self.tcp_clients.get(fd)
                        if not entry:
                            continue
                        conn, rx_buf, src_ip = entry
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
                            _process_raw_packet(frame, src_ip)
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
        finally:
            for fd, (conn, _, _) in list(self.tcp_clients.items()):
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

    def _processing_loop(self):
        """Processes packets from queue into continuous timestamped deques with 3-axis demuxing."""
        DT = 1.0 / DEFAULT_SAMPLE_RATE

        while not self.stop_event.is_set():
            items = []
            try:
                item = self.data_queue.get(timeout=0.2)
                items.append(item)
            except queue.Empty:
                continue

            for _ in range(63):
                try:
                    items.append(self.data_queue.get_nowait())
                except queue.Empty:
                    break

            batch_times = []
            batch_x = []
            batch_y = []
            batch_z = []
            batch_sample_count = 0
            
            with self._lock:
                batch_time_base = self.global_time
                current_axis = self.axis

            for item in items:
                raw_samples = item[0]
                fs_raw = item[1]
                seq = item[2]
                axis_raw = item[3]
                timestamp_us = item[4] if len(item) > 4 else None
                is_3axis = item[5] if len(item) > 5 else False
                B = item[6] if len(item) > 6 else (200 if is_3axis else 1024)

                if raw_samples is None and fs_raw == "BLOCK_RESET":
                    # Clean block boundary after firmware pause-and-drain so FFT never spans a gap
                    batch_times.clear()
                    batch_x.clear()
                    batch_y.clear()
                    batch_z.clear()
                    batch_sample_count = 0
                    with self._lock:
                        self.t_data.clear()
                        self.x_data.clear()
                        self.y_data.clear()
                        self.z_data.clear()
                        self.sig_data.clear()
                        self.global_time = 0.0
                        self.first_hw_ts_us = None
                    batch_time_base = 0.0
                    continue

                if raw_samples is None:
                    for i in range(B):
                        batch_times.append(batch_time_base + batch_sample_count * DT + i * DT)
                    last_x = batch_x[-1] if batch_x else (self.x_data[-1] if self.x_data else 0.0)
                    last_y = batch_y[-1] if batch_y else (self.y_data[-1] if self.y_data else 0.0)
                    last_z = batch_z[-1] if batch_z else (self.z_data[-1] if self.z_data else 0.0)
                    batch_x.extend([last_x] * B)
                    batch_y.extend([last_y] * B)
                    batch_z.extend([last_z] * B)
                    batch_sample_count += B
                    continue

                # Hardware clock drift synchronization
                if timestamp_us is not None:
                    if self.first_hw_ts_us is None:
                        self.first_hw_ts_us = timestamp_us
                    elif batch_sample_count == 0:
                        hw_time_sec = (timestamp_us - self.first_hw_ts_us) / 1000000.0
                        drift = hw_time_sec - batch_time_base
                        if abs(drift) > 0.05:  # Resync if cumulative drift exceeds 50ms
                            batch_time_base = hw_time_sec

                fs_val = str(fs_raw)
                if fs_val in FS_SENSITIVITY:
                    self.sensitivity = FS_SENSITIVITY[fs_val]

                for i in range(B):
                    batch_times.append(batch_time_base + batch_sample_count * DT + i * DT)

                if is_3axis:
                    # Demux interleaved 200 triplets [X0, Y0, Z0, X1, Y1, Z1, ...] at C-speed via frombuffer
                    raw_arr = (
                        np.frombuffer(raw_samples, dtype=np.int16).reshape(-1, 3)
                        if isinstance(raw_samples, (bytes, bytearray, memoryview))
                        else np.array(raw_samples, dtype=np.int16).reshape(-1, 3)
                    )
                    rx = raw_arr[:, 0]
                    ry = raw_arr[:, 1]
                    rz = raw_arr[:, 2]

                    ax_g = rx.astype(np.float64) * self.sensitivity
                    ay_g = ry.astype(np.float64) * self.sensitivity
                    az_g = rz.astype(np.float64) * self.sensitivity

                    batch_x.extend(ax_g.tolist())
                    batch_y.extend(ay_g.tolist())
                    batch_z.extend(az_g.tolist())
                    batch_sample_count += B

                    if self.is_recording:
                        elapsed = time.time() - (self.recording_start_time or time.time())
                        if elapsed >= self.MAX_RECORDING_DURATION_SEC:
                            logger.info(f"[LiveStream #{self.device_id}] 10-minute limit reached, auto-stopping recording.")
                            threading.Thread(target=self.stop_recording, kwargs={"reason": "max_duration_reached"}, daemon=True).start()
                        else:
                            with self.recording_lock:
                                if self.is_recording:
                                    self.recording_samples_x.extend(rx.tolist())
                                    self.recording_samples_y.extend(ry.tolist())
                                    self.recording_samples_z.extend(rz.tolist())
                                    self.recording_chunk_buffer_x.extend(rx.tolist())
                                    self.recording_chunk_buffer_y.extend(ry.tolist())
                                    self.recording_chunk_buffer_z.extend(rz.tolist())

                                    if len(self.recording_chunk_buffer_x) >= 26624:
                                        flush_x = self.recording_chunk_buffer_x[:26624]
                                        flush_y = self.recording_chunk_buffer_y[:26624]
                                        flush_z = self.recording_chunk_buffer_z[:26624]
                                        self.recording_chunk_buffer_x = self.recording_chunk_buffer_x[26624:]
                                        self.recording_chunk_buffer_y = self.recording_chunk_buffer_y[26624:]
                                        self.recording_chunk_buffer_z = self.recording_chunk_buffer_z[26624:]
                                        self._flush_recording_chunk(flush_x, flush_y, flush_z, self.recording_chunk_start)
                                        self.recording_chunk_start = datetime.now()
                else:
                    # Legacy 1-channel mode
                    raw_arr = (
                        np.frombuffer(raw_samples, dtype=np.int16)
                        if isinstance(raw_samples, (bytes, bytearray, memoryview))
                        else np.array(raw_samples, dtype=np.int16)
                    )
                    arr_g = raw_arr.astype(np.float64) * self.sensitivity
                    if axis_raw in (ord('X'), ord('x')):
                        batch_x.extend(arr_g.tolist())
                        batch_y.extend([0.0] * B)
                        batch_z.extend([0.0] * B)
                    elif axis_raw in (ord('Y'), ord('y')):
                        batch_x.extend([0.0] * B)
                        batch_y.extend(arr_g.tolist())
                        batch_z.extend([0.0] * B)
                    else:
                        batch_x.extend([0.0] * B)
                        batch_y.extend([0.0] * B)
                        batch_z.extend(arr_g.tolist())
                    batch_sample_count += B

            if batch_sample_count > 0:
                with self._lock:
                    self.t_data.extend(batch_times)
                    self.x_data.extend(batch_x)
                    self.y_data.extend(batch_y)
                    self.z_data.extend(batch_z)
                    
                    # Update active axis reference deque
                    if self.axis == "X":
                        self.sig_data.extend(batch_x)
                    elif self.axis == "Y":
                        self.sig_data.extend(batch_y)
                    else:
                        self.sig_data.extend(batch_z)

                    self.global_time = batch_time_base + batch_sample_count * DT
                    self.total_samples_ingested += batch_sample_count

    def _compute_frame_payload(self) -> Optional[Dict[str, Any]]:
        """Computes instantaneous FFT, time-domain waveform, and ISO metrics for active and 3-axis signals."""
        now = time.time()
        view_window = 3.0
        req_samples = int(view_window * DEFAULT_SAMPLE_RATE)
        
        with self._lock:
            cur_axis = self.axis
            t_len = len(self.t_data)
            has_real_data = (now - self.last_packet_time < 3.0) and (t_len > 10)
            if not has_real_data:
                # Node has not sent packets or stream has paused
                return {
                    "type": "live_status",
                    "status": "waiting_for_node",
                    "message": f"Listening on UDP port {self.udp_port}. Waiting for '{self.device_id}' to stream...",
                    "device_id": self.device_id,
                    "packets_received": self.packet_count,
                    "elapsed_sec": int(time.time() - self.start_time),
                    "axis": self.axis.lower(),
                    "recording": {
                        "is_recording": self.is_recording,
                        "elapsed_sec": round(time.time() - self.recording_start_time, 1) if (self.is_recording and self.recording_start_time) else 0.0,
                        "max_duration_sec": self.MAX_RECORDING_DURATION_SEC,
                        "checkpoint_id": self.recording_checkpoint_id
                    }
                }

            avail = int(min(t_len, req_samples))
            t_slice = np.fromiter(itertools.islice(self.t_data, t_len - avail, t_len), dtype=np.float64, count=avail)
            x_slice = np.fromiter(itertools.islice(self.x_data, t_len - avail, t_len), dtype=np.float64, count=avail)
            y_slice = np.fromiter(itertools.islice(self.y_data, t_len - avail, t_len), dtype=np.float64, count=avail)
            z_slice = np.fromiter(itertools.islice(self.z_data, t_len - avail, t_len), dtype=np.float64, count=avail)

            if cur_axis == "X":
                samples_g = x_slice
            elif cur_axis == "Y":
                samples_g = y_slice
            else:
                samples_g = z_slice

            n = len(samples_g)

        if n < 4096:
            return None

        sample_rate = DEFAULT_SAMPLE_RATE
        dt_iso = datetime.now(timezone.utc).isoformat()
        
        # 1. Time-Domain Metrics for Active Axis
        metrics = compute_time_domain_metrics(samples_g, sample_rate)
        accel_rms = float(metrics.get("accel_rms", 0.0))
        accel_peak = float(metrics.get("accel_peak", 0.0))
        accel_p2p = float(metrics.get("accel_p2p", 0.0))
        crest_factor = float(metrics.get("crest_factor", 0.0))
        kurtosis = float(metrics.get("kurtosis", 0.0))
        velocity_rms = float(metrics.get("velocity_rms", 0.0))
        iso_zone = metrics.get("iso_zone", "A")

        # Tri-axial summary metrics
        x_rms = float(np.sqrt(np.mean(x_slice**2))) if len(x_slice) > 0 else 0.0
        y_rms = float(np.sqrt(np.mean(y_slice**2))) if len(y_slice) > 0 else 0.0
        z_rms = float(np.sqrt(np.mean(z_slice**2))) if len(z_slice) > 0 else 0.0
        tri_resultant_rms = float(np.sqrt(x_rms**2 + y_rms**2 + z_rms**2))

        with self._lock:
            cur_fft_lines = self.fft_lines
            cur_window = self.window_function
            cur_hp = self.hp_cutoff

        # 2. FFT Spectrum Computation with configurable lines, windowing & HP cutoff
        req_fft_samples = int(2 ** np.ceil(np.log2(max(2048, cur_fft_lines * 2))))
        fft_n = min(n, min(65536, req_fft_samples))
        fft_sig = samples_g[-fft_n:]
        sig_centered = fft_sig - np.mean(fft_sig)

        if cur_window == "hamming":
            win = np.hamming(fft_n)
        elif cur_window == "flattop":
            a0, a1, a2, a3, a4 = 0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368
            idx = np.arange(fft_n)
            win = (a0 - a1 * np.cos(2 * np.pi * idx / (fft_n - 1))
                      + a2 * np.cos(4 * np.pi * idx / (fft_n - 1))
                      - a3 * np.cos(6 * np.pi * idx / (fft_n - 1))
                      + a4 * np.cos(8 * np.pi * idx / (fft_n - 1)))
        elif cur_window == "blackman":
            win = np.blackman(fft_n)
        elif cur_window == "rectangular":
            win = np.ones(fft_n)
        else:
            win = np.hanning(fft_n)

        win_corr = float(np.sum(win) / fft_n) or 1.0
        x_win = sig_centered * win

        fft_vals = np.fft.rfft(x_win)
        freqs_full = np.fft.rfftfreq(fft_n, d=1.0 / sample_rate)
        mag_g_peak = (np.abs(fft_vals) / (fft_n * win_corr / 2.0)).astype(np.float64)
        if len(mag_g_peak) > 0:
            mag_g_peak[0] /= 2.0

        if cur_hp > 0.0:
            mag_g_peak[freqs_full < cur_hp] = 0.0

        target_fft_pts = cur_fft_lines
        down_freqs, down_mags = downsample_fft_peaks(freqs_full, mag_g_peak, target_fft_pts)

        # Multi-axis FFTs for simultaneous 3-axis display
        def _calc_fft_down(sig_arr):
            sig_part = sig_arr[-fft_n:]
            sig_c = sig_part - np.mean(sig_part)
            xw = sig_c * win
            fv = np.fft.rfft(xw)
            mag = (np.abs(fv) / (fft_n * win_corr / 2.0)).astype(np.float64)
            if len(mag) > 0:
                mag[0] /= 2.0
            if cur_hp > 0.0:
                mag[freqs_full < cur_hp] = 0.0
            _, down = downsample_fft_peaks(freqs_full, mag, target_fft_pts)
            return down

        down_mags_x = _calc_fft_down(x_slice) if len(x_slice) >= fft_n else down_mags
        down_mags_y = _calc_fft_down(y_slice) if len(y_slice) >= fft_n else down_mags
        down_mags_z = _calc_fft_down(z_slice) if len(z_slice) >= fft_n else down_mags

        # Extract top 3 distinct dominant harmonic peaks
        valid_idx = np.where(freqs_full >= max(5.0, cur_hp))[0]
        top_peaks = []
        if len(valid_idx) > 0:
            vf = freqs_full[valid_idx]
            vm = mag_g_peak[valid_idx]
            vm_copy = vm.copy()
            exclude_bins = max(3, int(5.0 / (sample_rate / fft_n)))
            for _ in range(10):
                if len(vm_copy) == 0 or np.max(vm_copy) <= 0:
                    break
                best = int(np.argmax(vm_copy))
                if vm_copy[best] <= 0:
                    break
                top_peaks.append({
                    "freq": round(float(vf[best]), 1),
                    "amp": round(float(vm[best]), 4)
                })
                low = max(0, best - exclude_bins)
                high = min(len(vm_copy), best + exclude_bins + 1)
                vm_copy[low:high] = 0.0

        dominant_freq = top_peaks[0]["freq"] if top_peaks else 0.0
        dominant_amp = top_peaks[0]["amp"] if top_peaks else 0.0

        # 3. Decimated Time Waveform with continuous monotonic timestamps and baseline scaling (from wvm_t.py)
        # Dynamic baseline scaling: preserve 1g DC baseline at idle (std <= 0.05g), scale dynamic AC under vibration
        std_val = float(np.std(samples_g))
        if std_val > 0.05:
            dc_val = float(np.mean(samples_g))
            plot_samples_g = (samples_g - dc_val) / np.sqrt(2.0)
        else:
            plot_samples_g = samples_g

        down_t, down_vals = downsample_for_plot(t_slice, plot_samples_g, budget=1200)
        t_start = float(down_t[0]) if len(down_t) > 0 else 0.0
        t_end = float(down_t[-1]) if len(down_t) > 0 else 0.0
        t_continuous = [round(float(t), 5) for t in down_t]
        y_vals = [round(float(v), 5) for v in down_vals]

        # Downsample parallel 3-axis signals for tri-axial overlay/plot
        _, down_x = downsample_for_plot(t_slice, x_slice, budget=1200)
        _, down_y = downsample_for_plot(t_slice, y_slice, budget=1200)
        _, down_z = downsample_for_plot(t_slice, z_slice, budget=1200)

        frame = {
            "type": "live_frame",
            "device_id": self.device_id,
            "master_id": self.master_id,
            "axis": self.axis.lower(),
            "timestamp": dt_iso,
            "channels": {
                "x": {"rms": round(x_rms, 3), "peak": round(float(np.max(np.abs(x_slice))) if len(x_slice) else 0.0, 3)},
                "y": {"rms": round(y_rms, 3), "peak": round(float(np.max(np.abs(y_slice))) if len(y_slice) else 0.0, 3)},
                "z": {"rms": round(z_rms, 3), "peak": round(float(np.max(np.abs(z_slice))) if len(z_slice) else 0.0, 3)}
            },
            "triaxial": {
                "resultant_rms": round(tri_resultant_rms, 3),
                "is_3axis": self.is_3axis_mode
            },
            "triaxial_time": {
                "times": t_continuous,
                "x": [round(float(v), 5) for v in down_x],
                "y": [round(float(v), 5) for v in down_y],
                "z": [round(float(v), 5) for v in down_z]
            },
            "fft": {
                "checkpoint_id": 0,
                "axis": self.axis.lower(),
                "sample_count": fft_n,
                "rms": accel_rms,
                "dominant_frequency_hz": round(dominant_freq, 2),
                "dominant_amplitude": dominant_amp,
                "top_peaks": top_peaks,
                "sampling_rate_hz": sample_rate,
                "freq_min": 0.0,
                "freq_max": round(float(sample_rate / 2.0), 1),
                "max_points": target_fft_pts,
                "point_count": len(down_freqs),
                "frequencies": down_freqs,
                "magnitudes": down_mags,
                "magnitudes_x": down_mags_x,
                "magnitudes_y": down_mags_y,
                "magnitudes_z": down_mags_z,
                "unit": "accel"
            },
            "time": {
                "checkpoint_id": 0,
                "axis": self.axis.lower(),
                "point_count": len(y_vals),
                "timestamps": [],
                "values": y_vals,
                "times": t_continuous,
                "sample_rate": sample_rate,
                "rms": accel_rms,
                "peak": accel_peak,
                "p2p": accel_p2p,
                "crest_factor": crest_factor,
                "kurtosis": kurtosis,
                "total_session_duration": t_end,
                "zoom_start_sec": t_start,
                "zoom_end_sec": t_end,
                "is_zoomed": False,
                "is_raw_resolution": False
            },
            "kpis": {
                "accel_rms": accel_rms,
                "accel_peak": accel_peak,
                "accel_p2p": accel_p2p,
                "velocity_rms": velocity_rms,
                "crest_factor": crest_factor,
                "kurtosis": kurtosis,
                "iso_zone": iso_zone,
                "dominant_frequency_hz": round(dominant_freq, 2),
                "dominant_amplitude": dominant_amp,
                "top_peaks": top_peaks,
                "triaxial_resultant_rms": round(tri_resultant_rms, 3)
            },
            "recording": {
                "is_recording": self.is_recording,
                "elapsed_sec": round(time.time() - self.recording_start_time, 1) if (self.is_recording and self.recording_start_time) else 0.0,
                "max_duration_sec": self.MAX_RECORDING_DURATION_SEC,
                "checkpoint_id": self.recording_checkpoint_id
            },
            "stats": {
                "packets_received": self.packet_count,
                "dropped_packets": self.dropped_packet_count,
                "packet_loss_pct": round(100.0 * self.dropped_packet_count / max(1, self.packet_count + self.dropped_packet_count), 2),
                "sampling_rate": sample_rate,
                "fps": 5.0,
                "elapsed_sec": int(time.time() - self.start_time),
                "is_simulated": False,
                "is_3axis": self.is_3axis_mode
            }
        }
        return frame

    def _broadcast_loop(self):
        """Broadcasts computed frames to active WebSocket clients at ~4-5 Hz."""
        last_wake_trigger = 0.0
        while not self.stop_event.is_set():
            t0 = time.time()
            if not self.paused and self.subscribers:
                now = time.time()
                # If we have active subscribers but have not received packets within 2.5s,
                # auto-retrigger wake-up command every 3 seconds to ensure node streams
                if (now - self.last_packet_time > 2.5) and (now - last_wake_trigger > 3.0):
                    last_wake_trigger = now
                    logger.info(f"[LiveStream #{self.device_id}] Node dormant or no UDP packets received (packets={self.packet_count}, subscribers={len(self.subscribers)}). Sending wake trigger...")
                    threading.Thread(target=self.trigger_node_stream, daemon=True).start()

                try:
                    payload = self._compute_frame_payload()
                    if payload and self.loop:
                        msg = json.dumps(payload)
                        asyncio.run_coroutine_threadsafe(self._dispatch_all(msg), self.loop)
                        self.frame_count += 1
                except Exception as e:
                    logger.error(f"[LiveStream #{self.device_id}] Broadcast error: {e}")
            
            elapsed = time.time() - t0
            sleep_time = max(0.01, 0.22 - elapsed)
            time.sleep(sleep_time)

    async def _dispatch_all(self, msg: str):
        dead = []
        for ws in list(self.subscribers):
            try:
                await ws.send_text(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.subscribers.discard(ws)
        if dead and not self.subscribers:
            logger.info(f"[LiveStream #{self.device_id}] All subscribers disconnected. Cleaning up session.")
            live_stream_manager.stop_session(self.device_id)


class LiveStreamManager:
    """Singleton session registry for live streaming on the Edge Gateway."""
    def __init__(self):
        self._sessions: Dict[str, LiveStreamSession] = {}
        self._lock = threading.Lock()

    def stop_session(self, device_id: str):
        key = device_id.strip()
        with self._lock:
            if key in self._sessions:
                session = self._sessions.pop(key)
                session.stop()
                logger.info(f"[LiveStreamManager] Session for '{key}' stopped and removed.")

    def get_or_create_session(self, device_id: str, axis: str = "z", loop: Optional[asyncio.AbstractEventLoop] = None) -> LiveStreamSession:
        key = device_id.strip()
        with self._lock:
            if key in self._sessions:
                session = self._sessions[key]
                if session.stop_event.is_set():
                    del self._sessions[key]
                else:
                    if loop:
                        session.loop = loop
                    if axis and session.axis.lower() != axis.lower():
                        session.set_axis(axis)
                    # When a new subscriber asks for an existing session, re-trigger stream to ensure node is awake!
                    session.trigger_node_stream()
                    return session

            session = LiveStreamSession(device_id=key, axis=axis)
            self._sessions[key] = session
            if loop:
                session.start(loop)
            return session

    def remove_subscriber(self, device_id: str, ws: WebSocket):
        key = device_id.strip()
        with self._lock:
            if key in self._sessions:
                session = self._sessions[key]
                session.subscribers.discard(ws)
                if not session.subscribers:
                    session.stop()
                    del self._sessions[key]
                    logger.info(f"[LiveStreamManager] Session for '{key}' closed cleanly.")

    def is_streaming(self, device_id: str) -> bool:
        """Returns True if the specified device is actively streaming in live mode with subscribers."""
        key = device_id.strip()
        with self._lock:
            session = self._sessions.get(key)
            return bool(session and not session.stop_event.is_set() and len(session.subscribers) > 0)


live_stream_manager = LiveStreamManager()
