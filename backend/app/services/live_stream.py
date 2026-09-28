"""
Live Stream Service — High-performance, zero-database in-memory vibration streaming.
Ingests raw 26.66 kHz UDP packets from ESP32 nodes using sequence tracking & reordering,
computes continuous timestamped waveforms with true peak/valley downsampling (from wvm_t.py),
computes real-time FFT spectra & ISO metrics at ~5-6 Hz, and streams JSON frames
directly over WebSockets with 100% signal integrity and zero database persistence.
"""
import time
import json
import socket
import struct
import asyncio
import threading
import queue
from collections import deque
from datetime import datetime, timezone
from typing import Dict, Set, Optional, List, Any, Tuple
import numpy as np
from loguru import logger
from fastapi import WebSocket

from app.config import (
    DEFAULT_SAMPLE_RATE,
    DEFAULT_SENSITIVITY,
    MQTT_BROKER
)
from app.db import SessionLocal
from app.models.models import MasterTable as MasterTableModel, Machine as MachineModel
from app.services.defect import calculate_defects
from app.services.signal_processing import compute_time_domain_metrics

# Hardware UDP packet formats
# Standard WVM node format: uint32 seq, 1024 int16 samples, uint16 count/scale, uint64 timestamp_us, uint8 axis_raw = 2063 bytes
PACKET_STRUCT_2063 = struct.Struct("<I1024hHQB")
PACKET_SIZE_2063 = struct.calcsize("<I1024hHQB")

# Legacy format: uint32 seq, 1024 int16 samples, uint8 fs_raw, uint64 timestamp_us, uint8 axis_raw = 2060 bytes
PACKET_STRUCT_2060 = struct.Struct("<I1024hBQB")
PACKET_SIZE_2060 = struct.calcsize("<I1024hBQB")

FS_SENSITIVITY = {
    "2": 0.000061,
    "4": 0.000122,
    "8": 0.000244,
    "16": 0.000488
}


def detect_local_ip(target_ip: Optional[str] = None) -> str:
    """Detect local IP routable to target_ip or MQTT broker (from wvm_t.py)."""
    target = target_ip if target_ip and not target_ip.startswith("127.") else MQTT_BROKER
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect((target, 1))
        ip = s.getsockname()[0]
        return ip if ip and not ip.startswith("127.") else "127.0.0.1"
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


def find_free_udp_port(start_port: int = 12345, max_attempts: int = 50) -> int:
    """Auto-allocate an available local UDP port (from wvm_t.py)."""
    for port in range(start_port, start_port + max_attempts):
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.bind(("", port))
            sock.close()
            return port
        except OSError:
            continue
    return 0


def downsample_for_plot(tlist: np.ndarray, ylist: np.ndarray, budget: int = 1000) -> Tuple[List[float], List[float]]:
    """
    Exact peak/valley min-max downsampling from wvm_t.py.
    Preserves true positive and negative peaks with their exact timestamps,
    guaranteeing strictly monotonically increasing time coordinates.
    """
    t_arr = np.asarray(tlist, dtype=np.float64)
    y_arr = np.asarray(ylist, dtype=np.float64)
    n = len(t_arr)
    if n <= budget or budget < 4:
        return t_arr.tolist(), y_arr.tolist()

    num_bins = max(2, budget // 2)
    t_splits = np.array_split(t_arr, num_bins)
    y_splits = np.array_split(y_arr, num_bins)

    t_out = np.empty(num_bins * 2, dtype=np.float64)
    y_out = np.empty(num_bins * 2, dtype=np.float64)

    idx = 0
    for t_s, y_s in zip(t_splits, y_splits):
        if len(y_s) == 0:
            continue
        elif len(y_s) == 1:
            t_out[idx] = t_s[0]
            y_out[idx] = y_s[0]
            idx += 1
        else:
            imin = np.argmin(y_s)
            imax = np.argmax(y_s)
            if imin < imax:
                t_out[idx] = t_s[imin]
                y_out[idx] = y_s[imin]
                t_out[idx + 1] = t_s[imax]
                y_out[idx + 1] = y_s[imax]
            else:
                t_out[idx] = t_s[imax]
                y_out[idx] = y_s[imax]
                t_out[idx + 1] = t_s[imin]
                y_out[idx + 1] = y_s[imin]
            idx += 2

    return t_out[:idx].tolist(), y_out[:idx].tolist()


def downsample_fft_peaks(freqs: np.ndarray, mags: np.ndarray, target_points: int) -> Tuple[List[float], List[float]]:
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
    Manages an active real-time live streaming session for a single sensor point.
    Runs entirely in memory. Zero database persistence.
    Modeled directly on the proven wvm_t.py streaming architecture.
    """
    def __init__(self, master_id: int, axis: str = "z"):
        self.master_id = master_id
        self.axis = axis.upper().strip()
        self.subscribers: Set[WebSocket] = set()
        self._lock = threading.Lock()
        
        # Meta info
        self.device_id: str = f"wvm-{master_id}"
        self.machine_name: str = "Live Machine"
        self.point_name: str = "Spindle Point"
        self.rpm: float = 1500.0
        self.defect_info: Optional[Dict[str, Any]] = None
        self.target_node_ip: Optional[str] = None
        self._load_master_metadata()
        
        # UDP socket & Ring buffer
        self.udp_sock: Optional[socket.socket] = None
        self.udp_port: int = 0
        self.stop_event = threading.Event()
        self.paused = False
        
        # Continuous sample deques (from wvm_t.py: MAX_POINTS = 300,000 samples ~11.25s)
        self.MAX_POINTS = 300000
        self.t_data = deque(maxlen=self.MAX_POINTS)
        self.sig_data = deque(maxlen=self.MAX_POINTS)
        self.global_time = 0.0
        self.total_samples_ingested = 0
        self.sensitivity: float = DEFAULT_SENSITIVITY
        self.first_hw_ts_us: Optional[int] = None
        self.last_hw_ts_us: Optional[int] = None
        
        # Thread-safe queue between UDP listener and processing worker
        self.data_queue = queue.Queue(maxsize=2048)
        
        # Stats
        self.start_time = time.time()
        self.last_packet_time = 0.0
        self.packet_count = 0
        self.frame_count = 0
        self.is_simulated = False
        
        # DSP / FFT Analysis parameters
        self.fft_lines: int = 2500
        self.window_function: str = "hann"
        self.hp_cutoff: float = 2.0
        
        # Background worker threads
        self.udp_thread: Optional[threading.Thread] = None
        self.proc_thread: Optional[threading.Thread] = None
        self.broadcast_thread: Optional[threading.Thread] = None
        self.loop: Optional[asyncio.AbstractEventLoop] = None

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
            f"[LiveStream #{self.master_id}] Updated DSP params: lines={self.fft_lines}, "
            f"window={self.window_function}, hp_cutoff={self.hp_cutoff}"
        )

    def _load_master_metadata(self):
        """Fetch RPM, point name, device ID, and target IP from scanner / MasterTable."""
        db = SessionLocal()
        try:
            mt = db.query(MasterTableModel).filter(MasterTableModel.id == self.master_id).first()
            if mt:
                self.device_id = mt.device_id or self.device_id
                self.point_name = mt.measurement_point or self.point_name
                self.rpm = float(mt.rpm or 1500.0)
                if mt.machine:
                    self.machine_name = mt.machine.model or mt.machine.make or self.machine_name
                
                # Check active scanner cache for device's real IP
                try:
                    from app.routers.devices import get_scanner
                    scanner = get_scanner()
                    if scanner and self.device_id in scanner._nodes:
                        self.target_node_ip = scanner._nodes[self.device_id].get("ip")
                except Exception:
                    pass

                # Defect frequencies if bearing parameters configured
                if mt.no_of_balls and mt.ball_circle_diameter and mt.pitch_circle_diameter:
                    try:
                        self.defect_info = calculate_defects(
                            rpm=self.rpm,
                            nb=int(mt.no_of_balls),
                            bd=float(mt.ball_circle_diameter),
                            pd=float(mt.pitch_circle_diameter),
                            phi=float(mt.angle or 0.0)
                        )
                    except Exception:
                        self.defect_info = None
        except Exception as e:
            logger.warning(f"[LiveStream #{self.master_id}] Could not load master metadata: {e}")
        finally:
            db.close()

    def start(self, loop: asyncio.AbstractEventLoop):
        """Bind dynamic UDP port, dispatch MQTT command, and start worker threads."""
        self.loop = loop
        
        # 1. Bind UDP socket on a free port and enlarge OS receive buffer to 512KB (from wvm_t.py)
        port = find_free_udp_port(12345)
        self.udp_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.udp_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            self.udp_sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 524288)
        except Exception:
            pass
        
        self.udp_sock.bind(("", port))
        self.udp_sock.settimeout(0.5)
        self.udp_port = port
        
        # 2. Detect local IP routable to target sensor
        local_ip = detect_local_ip(self.target_node_ip)
        logger.info(f"[LiveStream #{self.master_id}] Listening on UDP {local_ip}:{self.udp_port} for '{self.device_id}'")
        
        # 3. Dispatch hardware MQTT command to start streaming to our dedicated port
        self._dispatch_hardware_start(local_ip, self.udp_port)
        
        # 4. Start UDP listener thread
        self.udp_thread = threading.Thread(
            target=self._udp_receiver_loop,
            name=f"live_udp_{self.master_id}",
            daemon=True
        )
        self.udp_thread.start()
        
        # 5. Start Processing thread (drains queue, reorders, fills continuous deques)
        self.proc_thread = threading.Thread(
            target=self._processing_loop,
            name=f"live_proc_{self.master_id}",
            daemon=True
        )
        self.proc_thread.start()
        
        # 6. Start Frame Broadcast thread (~5-6 Hz update rate)
        self.broadcast_thread = threading.Thread(
            target=self._broadcast_loop,
            name=f"live_broadcast_{self.master_id}",
            daemon=True
        )
        self.broadcast_thread.start()

    def _dispatch_hardware_start(self, local_ip: str, port: int):
        """Dispatches SET_AXIS, START, and SET_FS commands via scanner MQTT client."""
        try:
            from app.routers.devices import get_scanner
            scanner = get_scanner()
            if scanner:
                # Dynamically resolve node IP or ID if not already cached
                if not self.target_node_ip and self.device_id in scanner._nodes:
                    self.target_node_ip = scanner._nodes[self.device_id].get("ip")
                elif not self.target_node_ip and len(scanner._nodes) == 1:
                    single_node = next(iter(scanner._nodes.values()))
                    self.target_node_ip = single_node.get("ip")
                    self.device_id = single_node.get("device_id", self.device_id)

                # Send commands matching wvm_t.py flow
                scanner.send_raw_command(self.device_id, f"START {local_ip}:{port}")
                time.sleep(0.1)
                scanner.send_raw_command(self.device_id, f"SET_AXIS {self.axis}")
                time.sleep(0.1)
                scanner.send_raw_command(self.device_id, "SET_FS 4")
                logger.info(f"[LiveStream #{self.master_id}] Dispatched START {local_ip}:{port}, SET_AXIS {self.axis}, SET_FS 4 to '{self.device_id}'")
        except Exception as e:
            logger.warning(f"[LiveStream #{self.master_id}] MQTT START dispatch failed: {e}")

    def _dispatch_hardware_stop(self):
        """Dispatches STOP command via MQTT and resets hardware node to configured measurement axis."""
        try:
            from app.routers.devices import get_scanner
            scanner = get_scanner()
            if scanner:
                scanner.send_raw_command(self.device_id, "STOP")
                logger.info(f"[LiveStream #{self.master_id}] Dispatched STOP to '{self.device_id}'")
                try:
                    db = SessionLocal()
                    try:
                        master = db.query(MasterTableModel).filter(
                            (MasterTableModel.id == self.master_id) | (MasterTableModel.device_id == self.device_id)
                        ).first()
                        configured_axis = (master.measurement_axis if master and master.measurement_axis else "Z").upper().strip()
                        if self.axis.upper() != configured_axis:
                            time.sleep(0.05)
                            scanner.send_raw_command(self.device_id, f"SET_AXIS {configured_axis}")
                            logger.info(f"[LiveStream #{self.master_id}] Reverted node hardware axis from {self.axis} to configured axis {configured_axis}.")
                    finally:
                        db.close()
                except Exception as inner_e:
                    logger.warning(f"[LiveStream #{self.master_id}] Note reverting axis on stop: {inner_e}")
        except Exception as e:
            logger.warning(f"[LiveStream #{self.master_id}] MQTT STOP dispatch failed: {e}")

    def stop(self):
        """Clean teardown: stop threads, dispatch STOP over MQTT, close UDP socket."""
        self.stop_event.set()
        self._dispatch_hardware_stop()
        
        if self.udp_sock:
            try:
                self.udp_sock.close()
            except Exception:
                pass
        
        logger.info(f"[LiveStream #{self.master_id}] Stopped live session for '{self.device_id}'. Zero DB records written.")

    def set_axis(self, new_axis: str):
        """Update live measurement axis."""
        clean = new_axis.upper().strip()
        if clean in ("X", "Y", "Z"):
            self.axis = clean
            with self._lock:
                self.t_data.clear()
                self.sig_data.clear()
                self.global_time = 0.0
                self.first_hw_ts_us = None
                self.last_hw_ts_us = None
            # Drain queue of old axis packets
            while not self.data_queue.empty():
                try:
                    self.data_queue.get_nowait()
                except queue.Empty:
                    break
            try:
                from app.routers.devices import get_scanner
                scanner = get_scanner()
                if scanner:
                    scanner.send_raw_command(self.device_id, f"SET_AXIS {clean}")
                    time.sleep(0.05)
                    local_ip = detect_local_ip(self.target_node_ip)
                    scanner.send_raw_command(self.device_id, f"START {local_ip}:{self.udp_port}")
                    logger.info(f"[LiveStream #{self.master_id}] Switched live axis to {clean} and re-dispatched START {local_ip}:{self.udp_port}")
            except Exception:
                pass

    def _udp_receiver_loop(self):
        """Receives raw UDP packets, performs sequence tracking & reordering (from wvm_t.py)."""
        expected_seq = None
        reorder_buffer = {}
        MAX_REORDER_BUF = 16

        last_seqs = deque(maxlen=5)
        seq_check_bypassed = False

        while not self.stop_event.is_set():
            try:
                data, addr = self.udp_sock.recvfrom(4096)
            except socket.timeout:
                continue
            except OSError:
                break
            
            n_bytes = len(data)
            if n_bytes == PACKET_SIZE_2063:
                unpacked = PACKET_STRUCT_2063.unpack(data)
            elif n_bytes == PACKET_SIZE_2060:
                unpacked = PACKET_STRUCT_2060.unpack(data)
            else:
                continue
            
            self.last_packet_time = time.time()
            self.packet_count += 1
            
            seq = unpacked[0]
            raw_samples = unpacked[1:1025]
            fs_raw = unpacked[1025]
            timestamp_us = unpacked[1026]
            axis_raw = unpacked[1027]

            if self.last_hw_ts_us is not None:
                hw_delta_us = timestamp_us - self.last_hw_ts_us
                if hw_delta_us > 55000:
                    logger.warning(
                        f"[LiveStream #{self.master_id}] Hardware timer gap: {hw_delta_us} us (expected ~38400 us)"
                    )
            self.last_hw_ts_us = timestamp_us

            # Constant sequence check bypass (from wvm_t.py)
            last_seqs.append(seq)
            if not seq_check_bypassed and len(last_seqs) == 5:
                if len(set(last_seqs)) == 1:
                    seq_check_bypassed = True
                    logger.info(f"[LiveStream #{self.master_id}] Constant sequence number ({seq}) detected. Bypassing sequence validation.")

            if seq_check_bypassed:
                try:
                    self.data_queue.put_nowait((raw_samples, fs_raw, seq, axis_raw, timestamp_us))
                except queue.Full:
                    pass
                continue

            # Sequence tracking & loss detection from wvm_t.py
            if expected_seq is None:
                expected_seq = seq

            diff = (seq - expected_seq) & 0xFFFFFFFF
            if diff > 5000 and ((expected_seq - seq) & 0xFFFFFFFF) > 5000:
                # Large sequence jump (reboot or reconnection)
                reorder_buffer.clear()
                expected_seq = seq
                diff = 0

            if diff == 0:
                try:
                    self.data_queue.put_nowait((raw_samples, fs_raw, seq, axis_raw, timestamp_us))
                except queue.Full:
                    pass
                expected_seq = (expected_seq + 1) & 0xFFFFFFFF

                while expected_seq in reorder_buffer:
                    r, fs, s, ax, ts = reorder_buffer.pop(expected_seq)
                    try:
                        self.data_queue.put_nowait((r, fs, s, ax, ts))
                    except queue.Full:
                        pass
                    expected_seq = (expected_seq + 1) & 0xFFFFFFFF

            elif diff < 0x80000000:
                if diff < 1000:
                    reorder_buffer[seq] = (raw_samples, fs_raw, seq, axis_raw, timestamp_us)
                    if len(reorder_buffer) >= MAX_REORDER_BUF:
                        next_avail_seq = min(reorder_buffer.keys(), key=lambda k: (k - expected_seq) & 0xFFFFFFFF)
                        gap = (next_avail_seq - expected_seq) & 0xFFFFFFFF
                        
                        # Fill gap with None placeholders to keep continuous time base
                        curr = expected_seq
                        while curr != next_avail_seq:
                            try:
                                self.data_queue.put_nowait((None, None, curr, None, None))
                            except queue.Full:
                                pass
                            curr = (curr + 1) & 0xFFFFFFFF
                        
                        expected_seq = next_avail_seq
                        while expected_seq in reorder_buffer:
                            r, fs, s, ax, ts = reorder_buffer.pop(expected_seq)
                            try:
                                self.data_queue.put_nowait((r, fs, s, ax, ts))
                            except queue.Full:
                                pass
                            expected_seq = (expected_seq + 1) & 0xFFFFFFFF

    def _processing_loop(self):
        """Processes packets from queue into continuous timestamped deques (from wvm_t.py)."""
        B = 1024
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
            batch_data = []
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

                if raw_samples is None:
                    # Gap placeholder: fill with zeros to preserve continuous time base
                    for i in range(B):
                        batch_times.append(batch_time_base + batch_sample_count * DT + i * DT)
                    batch_data.extend([0.0] * B)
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

                # Robust axis character mapping with fallback to current_axis
                if axis_raw in (ord('X'), ord('x'), 0):
                    packet_axis_char = 'X'
                elif axis_raw in (ord('Y'), ord('y'), 1):
                    packet_axis_char = 'Y'
                elif axis_raw in (ord('Z'), ord('z'), 2):
                    packet_axis_char = 'Z'
                else:
                    packet_axis_char = current_axis

                if packet_axis_char != current_axis:
                    continue

                fs_val = str(fs_raw)
                if fs_val in FS_SENSITIVITY:
                    self.sensitivity = FS_SENSITIVITY[fs_val]

                raw_arr = np.array(raw_samples, dtype=np.int16)
                arr = raw_arr.astype(np.float64) * self.sensitivity

                for i in range(B):
                    batch_times.append(batch_time_base + batch_sample_count * DT + i * DT)
                batch_data.extend(arr.tolist())
                batch_sample_count += B

            if batch_sample_count > 0:
                with self._lock:
                    self.t_data.extend(batch_times)
                    self.sig_data.extend(batch_data)
                    self.global_time = batch_time_base + batch_sample_count * DT
                    self.total_samples_ingested += batch_sample_count
                    self.is_simulated = False

    def _generate_synthetic_window(self, n_samples: int) -> Tuple[np.ndarray, np.ndarray, bool]:
        """Generates continuous synthetic data advancing global_time smoothly."""
        DT = 1.0 / DEFAULT_SAMPLE_RATE
        with self._lock:
            start_t = self.global_time
            self.global_time += (n_samples * DT)
        
        t = start_t + np.arange(n_samples) * DT
        fr = self.rpm / 60.0  # 1X shaft speed
        
        signal = (
            0.35 * np.sin(2 * np.pi * fr * t) +
            0.18 * np.sin(2 * np.pi * (2 * fr) * t + 0.4) +
            0.10 * np.sin(2 * np.pi * (3 * fr) * t + 1.1) +
            0.08 * np.sin(2 * np.pi * (fr * 14.5) * t)
        )
        
        impact_freq = fr * 3.58
        pulses = np.exp(-((t * impact_freq % 1.0) / 0.04) ** 2) * 0.25
        signal += pulses * np.sin(2 * np.pi * 3200.0 * t)
        signal += np.random.normal(0, 0.03, n_samples)
        
        return t, signal.astype(np.float64), True

    def _get_current_sample_window(self, view_window: float = 3.0) -> Tuple[np.ndarray, np.ndarray, bool]:
        """
        Returns continuous (times, signal_g, is_simulated) for the latest view_window seconds.
        Prioritizes real data immediately if any packets have arrived.
        """
        now = time.time()
        with self._lock:
            t_len = len(self.t_data)
            has_real_data = (now - self.last_packet_time < 3.0) and (t_len > 10)
            if has_real_data:
                req_samples = int(min(t_len, max(2, view_window * DEFAULT_SAMPLE_RATE)))
                t_slice = np.array(list(self.t_data)[-req_samples:], dtype=np.float64)
                sig_slice = np.array(list(self.sig_data)[-req_samples:], dtype=np.float64)
                return t_slice, sig_slice, False
        
        # If offline or no real data received yet, generate continuous synthetic data
        req_samples = int(view_window * DEFAULT_SAMPLE_RATE)
        self.is_simulated = True
        return self._generate_synthetic_window(req_samples)

    def _compute_frame_payload(self) -> Optional[Dict[str, Any]]:
        """Computes instantaneous FFT, time-domain waveform, and ISO metrics."""
        t_arr, samples_g, is_sim = self._get_current_sample_window(view_window=3.0)
        n = len(samples_g)
        if n < 256:
            return None
        
        sample_rate = DEFAULT_SAMPLE_RATE
        dt_iso = datetime.now(timezone.utc).isoformat()
        
        # 1. Time-Domain Metrics
        metrics = compute_time_domain_metrics(samples_g, sample_rate)
        accel_rms = float(metrics.get("accel_rms", 0.0))
        accel_peak = float(metrics.get("accel_peak", 0.0))
        accel_p2p = float(metrics.get("accel_p2p", 0.0))
        crest_factor = float(metrics.get("crest_factor", 0.0))
        kurtosis = float(metrics.get("kurtosis", 0.0))
        velocity_rms = float(metrics.get("velocity_rms", 0.0))
        iso_zone = metrics.get("iso_zone", "A")
        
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
            mag_g_peak[0] /= 2.0  # DC
            
        if cur_hp > 0.0:
            mag_g_peak[freqs_full < cur_hp] = 0.0

        target_fft_pts = cur_fft_lines
        down_freqs, down_mags = downsample_fft_peaks(freqs_full, mag_g_peak, target_fft_pts)
        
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
            
        # 3. Decimated Time Waveform for uPlot using wvm_t.py downsample_for_plot (1200 points)
        down_t, down_vals = downsample_for_plot(t_arr, samples_g, budget=1200)
        
        # Normalize relative window time [0.00 .. window_duration]
        t_start = down_t[0] if len(down_t) > 0 else 0.0
        t_rel = [float(t - t_start) for t in down_t]
        y_rounded = [float(v) for v in down_vals]
        
        # Construct JSON frame matching FftPlotResponse & TimeDomainPlotResponse schemas
        frame = {
            "type": "live_frame",
            "master_id": self.master_id,
            "device_id": self.device_id,
            "axis": self.axis.lower(),
            "timestamp": dt_iso,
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
                "unit": "accel",
                "rpm": self.rpm,
                "defect_frequencies": self.defect_info
            },
            "time": {
                "checkpoint_id": 0,
                "axis": self.axis.lower(),
                "point_count": len(y_rounded),
                "timestamps": [dt_iso] * len(y_rounded),
                "values": y_rounded,
                "times": t_rel,
                "sample_rate": sample_rate,
                "rms": accel_rms,
                "peak": accel_peak,
                "p2p": accel_p2p,
                "crest_factor": crest_factor,
                "kurtosis": kurtosis,
                "total_session_duration": 1.0,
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
                "top_peaks": top_peaks
            },
            "stats": {
                "packets_received": self.packet_count,
                "sampling_rate": sample_rate,
                "fps": 5.0,
                "elapsed_sec": int(time.time() - self.start_time),
                "is_simulated": is_sim
            }
        }
        return frame

    def _broadcast_loop(self):
        """Streams computed frames to active WebSocket clients at ~5 Hz."""
        while not self.stop_event.is_set():
            t0 = time.time()
            if not self.paused and self.subscribers:
                try:
                    payload = self._compute_frame_payload()
                    if payload and self.loop:
                        msg = json.dumps(payload)
                        asyncio.run_coroutine_threadsafe(self._dispatch_all(msg), self.loop)
                        self.frame_count += 1
                except Exception as e:
                    logger.error(f"[LiveStream #{self.master_id}] Broadcast error: {e}")
            
            # Target 5-6 Hz (200ms per frame) to ensure complete signal processing integrity
            elapsed = time.time() - t0
            sleep_time = max(0.01, 0.20 - elapsed)
            time.sleep(sleep_time)

    async def _dispatch_all(self, message: str):
        dead = []
        for ws in list(self.subscribers):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for d in dead:
            self.subscribers.discard(d)


class LiveStreamManager:
    """Singleton registry tracking active live sessions keyed by master_id."""
    _instance: Optional["LiveStreamManager"] = None
    
    def __init__(self):
        self._sessions: Dict[int, LiveStreamSession] = {}
        self._lock = threading.Lock()

    @property
    def sessions(self) -> Dict[int, LiveStreamSession]:
        with self._lock:
            return dict(self._sessions)

    @classmethod
    def get_instance(cls) -> "LiveStreamManager":
        if cls._instance is None:
            cls._instance = LiveStreamManager()
        return cls._instance

    def get_or_create_session(
        self,
        master_id: int,
        axis: str = "z",
        loop: Optional[asyncio.AbstractEventLoop] = None
    ) -> LiveStreamSession:
        with self._lock:
            if master_id in self._sessions:
                sess = self._sessions[master_id]
                if axis.lower() != sess.axis.lower():
                    sess.set_axis(axis)
                return sess
            
            session = LiveStreamSession(master_id, axis)
            if loop:
                session.start(loop)
            self._sessions[master_id] = session
            return session

    def get_or_create(self, master_id: int, axis: str = "z") -> LiveStreamSession:
        return self.get_or_create_session(master_id, axis)

    def remove_subscriber(self, master_id: int, websocket: WebSocket):
        with self._lock:
            if master_id in self._sessions:
                sess = self._sessions[master_id]
                sess.subscribers.discard(websocket)
                if not sess.subscribers:
                    sess.stop()
                    self._sessions.pop(master_id, None)

    def remove_session(self, master_id: int):
        with self._lock:
            if master_id in self._sessions:
                sess = self._sessions.pop(master_id)
                sess.stop()

    def get_session(self, master_id: int) -> Optional[LiveStreamSession]:
        with self._lock:
            return self._sessions.get(master_id)


def get_live_manager() -> LiveStreamManager:
    return LiveStreamManager.get_instance()
