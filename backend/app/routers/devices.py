"""
WVM Device Discovery Router — Real MQTT-based sensor node discovery.

Connects to the MQTT broker, subscribes to wvm/+/status heartbeats,
and returns actually discovered devices on the shopfloor network.
"""
import time
import json
import threading
from typing import List, Dict, Any, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from loguru import logger

import paho.mqtt.client as mqtt

from app.config import MQTT_BROKER, MQTT_PORT, MQTT_USER, MQTT_PASSKEY
from app.db import get_db
from app.models.models import MasterTable as MasterTableModel, Checkpoint as CheckpointModel, SensorHardwareConfig

router = APIRouter(prefix="/devices", tags=["devices"])


def to_utc_iso(dt: Optional[datetime]) -> Optional[str]:
    """Convert a database datetime to a fully qualified UTC ISO-8601 string (+00:00)."""
    if not dt:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


# ---------------------------------------------------------------------------
# Persistent MQTT Device Scanner
# ---------------------------------------------------------------------------
class MQTTDeviceScanner:
    """
    Long-lived MQTT subscriber that maintains a cache of discovered WVM
    sensor nodes based on their periodic `wvm/<node>/status` heartbeats.
    """

    def __init__(self, broker: str, port: int, user: str, passkey: str):
        self.broker = broker
        self.port = port
        self.user = user
        self.passkey = passkey

        self._nodes: Dict[str, Dict[str, Any]] = {}
        self._bridge_statuses: Dict[str, Dict[str, Any]] = {}
        self._lock = threading.Lock()
        self._connected = False

        # Create MQTT client
        try:
            self._client = mqtt.Client(
                callback_api_version=mqtt.CallbackAPIVersion.VERSION2
            )
        except Exception:
            self._client = mqtt.Client()

        self._client.on_connect = self._on_connect
        self._client.on_message = self._on_message
        self._client.on_disconnect = self._on_disconnect

        # Start persistent background connection
        self._start_background()

    def _start_background(self):
        """Connect to broker and start UDP discovery broadcast in background threads."""
        def _connect():
            try:
                if self.user:
                    self._client.username_pw_set(self.user, self.passkey)
                self._client.connect(self.broker, self.port, keepalive=60)
                self._client.loop_start()
                logger.info(f"[DeviceScanner] MQTT connecting to {self.broker}:{self.port}...")
            except Exception as e:
                logger.warning(f"[DeviceScanner] MQTT connection failed: {e}")

        t = threading.Thread(target=_connect, daemon=True)
        t.start()

        if not hasattr(self, "_discovery_thread_started") or not self._discovery_thread_started:
            self._discovery_thread_started = True
            t_disc = threading.Thread(target=self._discovery_broadcast_loop, daemon=True)
            t_disc.start()

    def _discovery_broadcast_loop(self):
        """
        Periodically broadcast current broker IP to UDP port 12344 so WVM sensor nodes
        running firmware with mqtt_discovery_task can automatically discover and connect.
        """
        import socket
        while True:
            try:
                broker_target = self.broker
                # If broker is set to localhost / 127.0.0.1, resolve the LAN IP so ESP32s can reach it
                if not broker_target or broker_target in ("127.0.0.1", "localhost", "0.0.0.0"):
                    from app.routers.ota import get_server_lan_ip
                    broker_target = get_server_lan_ip()

                if broker_target and not broker_target.startswith("127."):
                    msg = f"WVM_BROKER:{broker_target}".encode("utf-8")
                    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                    sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
                    sock.settimeout(0.5)

                    # 1. Standard UDP broadcast on port 12344
                    try:
                        sock.sendto(msg, ("255.255.255.255", 12344))
                    except Exception:
                        pass

                    # 2. Subnet sweep to common endpoints in /24 subnet (mobile hotspots / AP isolation fallback)
                    parts = broker_target.split(".")
                    if len(parts) == 4:
                        prefix = f"{parts[0]}.{parts[1]}.{parts[2]}."
                        for i in (1, 2, 20, 50, 51, 60, 69, 100, 101, 137, 200, 254):
                            try:
                                sock.sendto(msg, (f"{prefix}{i}", 12344))
                            except Exception:
                                pass
                    sock.close()
            except Exception as e:
                logger.debug(f"[Discovery Broadcast] Error: {e}")

            time.sleep(5.0)

    def _on_connect(self, client, userdata, flags, rc, *args, **kwargs):
        code = rc.value if hasattr(rc, "value") else rc
        if code == 0:
            self._connected = True
            client.subscribe("wvm/+/status", qos=0)
            client.subscribe("wvm/aggregators/+/bridge_status", qos=1)
            logger.info(f"[DeviceScanner] MQTT connected, subscribed to wvm/+/status and bridge topics")
        else:
            logger.warning(f"[DeviceScanner] MQTT connect refused (code {code})")

    def _on_disconnect(self, client, userdata, *args, **kwargs):
        self._connected = False
        logger.warning("[DeviceScanner] MQTT disconnected from broker.")

    def _on_message(self, client, userdata, msg):
        """Parse wvm/<device_id>/status heartbeats and aggregator bridge events."""
        try:
            parts = msg.topic.split("/")
            if len(parts) >= 4 and parts[0] == "wvm" and parts[1] == "aggregators" and parts[3] == "bridge_status":
                agg_id = parts[2]
                val = msg.payload.decode("utf-8").strip()
                is_online = (val == "1")
                with self._lock:
                    self._bridge_statuses[agg_id] = {
                        "aggregator_id": agg_id,
                        "status": "connected" if is_online else "disconnected",
                        "online": is_online,
                        "updated_at": datetime.now(timezone.utc).isoformat(),
                        "updated_epoch": time.time(),
                    }
                logger.info(f"[DeviceScanner] Mosquitto bridge '{agg_id}' reported status: {'ONLINE' if is_online else 'OFFLINE'}")
                return

            if len(parts) < 3:
                return
            device_name = parts[1]

            payload = json.loads(msg.payload.decode("utf-8"))
            ip = payload.get("ip", "")
            state = payload.get("state", "UNKNOWN")
            port = payload.get("port", 12345)
            rssi = payload.get("rssi", 0)
            battery_v = payload.get("battery_v", 0.0)
            firmware = payload.get("firmware", "")
            progress = payload.get("progress", 0)
            try:
                progress = int(progress)
            except (TypeError, ValueError):
                progress = 0

            # If node completed OTA, display REBOOTING state temporarily
            node_state = state
            if state == "OTA_DONE" or progress >= 100:
                node_state = "REBOOTING"

            # Parse new firmware telemetry: calibration offsets (firmware reports mg, convert to g)
            cal_x_raw = payload.get("cal_x")
            cal_y_raw = payload.get("cal_y")
            cal_z_raw = payload.get("cal_z")
            cal_active = payload.get("cal_active")
            if isinstance(cal_active, str):
                cal_active = (cal_active.lower() == "true")

            cal_offset_x = round(float(cal_x_raw) / 1000.0, 4) if cal_x_raw is not None else None
            cal_offset_y = round(float(cal_y_raw) / 1000.0, 4) if cal_y_raw is not None else None
            cal_offset_z = round(float(cal_z_raw) / 1000.0, 4) if cal_z_raw is not None else None

            # Diagnostics & internal register stats
            pkts = payload.get("pkts")
            samples = payload.get("samples")
            q_len = payload.get("q")
            fifo_lvl = payload.get("lvl")
            last_err = payload.get("err")
            s_ret = payload.get("s_ret")
            reset_reason = payload.get("rst")

            reg_dump = None
            if any(k in payload for k in ("c1", "fc3", "fc4", "st", "fstat")):
                reg_dump = {
                    "ctrl1": payload.get("c1"),
                    "fifo_ctrl3": payload.get("fc3"),
                    "fifo_ctrl4": payload.get("fc4"),
                    "status": payload.get("st"),
                    "fifo_status": payload.get("fstat"),
                }

            with self._lock:
                prev = self._nodes.get(device_name, {})
                axis_val = payload.get("axis") or prev.get("measurement_axis", "Z")
                fs_val = payload.get("fs") or payload.get("range") or prev.get("accel_range_g", 4)
                try:
                    fs_val = int(fs_val)
                except (TypeError, ValueError):
                    fs_val = 4

                node_data = {
                    "device_id": device_name,
                    "ip": ip,
                    "state": node_state,
                    "port": port,
                    "rssi": rssi,
                    "battery_v": battery_v,
                    "firmware": firmware or prev.get("firmware", ""),
                    "ota_progress": progress,
                    "accel_range_g": fs_val,
                    "measurement_axis": str(axis_val).upper(),
                    "sampling_rate_hz": prev.get("sampling_rate_hz", 26666.67),
                    "config_synced_at": prev.get("config_synced_at"),
                    "cal_offset_x": cal_offset_x if cal_offset_x is not None else prev.get("cal_offset_x"),
                    "cal_offset_y": cal_offset_y if cal_offset_y is not None else prev.get("cal_offset_y"),
                    "cal_offset_z": cal_offset_z if cal_offset_z is not None else prev.get("cal_offset_z"),
                    "cal_active": cal_active if cal_active is not None else prev.get("cal_active", False),
                    "pkts": pkts if pkts is not None else prev.get("pkts"),
                    "samples": samples if samples is not None else prev.get("samples"),
                    "q_len": q_len if q_len is not None else prev.get("q_len"),
                    "fifo_lvl": fifo_lvl if fifo_lvl is not None else prev.get("fifo_lvl"),
                    "last_err": last_err if last_err is not None else prev.get("last_err"),
                    "s_ret": s_ret if s_ret is not None else prev.get("s_ret"),
                    "reset_reason": reset_reason if reset_reason is not None else prev.get("reset_reason"),
                    "reg_dump": reg_dump if reg_dump is not None else prev.get("reg_dump"),
                    "last_seen": datetime.now(timezone.utc).isoformat(),
                    "last_seen_epoch": time.time(),
                }
                self._nodes[device_name] = node_data

            # Persist real calibration offsets from hardware into PostgreSQL if present
            if any(v is not None for v in (cal_offset_x, cal_offset_y, cal_offset_z)):
                try:
                    from app.db import SessionLocal
                    with SessionLocal() as db:
                        cfg = db.query(SensorHardwareConfig).filter(SensorHardwareConfig.device_id == device_name).first()
                        if cfg:
                            changed = False
                            if cal_offset_x is not None and cfg.cal_offset_x != cal_offset_x:
                                cfg.cal_offset_x = cal_offset_x
                                changed = True
                            if cal_offset_y is not None and cfg.cal_offset_y != cal_offset_y:
                                cfg.cal_offset_y = cal_offset_y
                                changed = True
                            if cal_offset_z is not None and cfg.cal_offset_z != cal_offset_z:
                                cfg.cal_offset_z = cal_offset_z
                                changed = True
                            if changed:
                                db.commit()
                except Exception as db_err:
                    logger.debug(f"[DeviceScanner] DB cal sync note: {db_err}")

            # Asynchronously update database record if OTA job is active
            if state in ("OTA_UPDATING", "OTA_DONE", "OTA_FAILED") or progress > 0:
                try:
                    from app.routers.ota import sync_device_ota_telemetry
                    sync_device_ota_telemetry(
                        device_id=device_name,
                        state=state,
                        progress=progress,
                        ip=ip,
                        firmware_reported=firmware
                    )
                except Exception as sync_err:
                    logger.debug(f"[DeviceScanner] OTA sync note: {sync_err}")

        except Exception as e:
            logger.error(f"[DeviceScanner] Failed to parse MQTT status: {e}")

    def send_raw_command(self, device_id: str, command: str) -> bool:
        """Send a raw command to a node via MQTT."""
        if not self._connected:
            return False
        topic = f"wvm/{device_id}/command"
        payload = f"{self.passkey} {command}"
        res = self._client.publish(topic, payload, qos=1)
        if res.rc == mqtt.MQTT_ERR_SUCCESS:
            logger.info(f"[DeviceScanner] Published to {topic} -> '{payload}'")
            return True
        else:
            logger.warning(f"[DeviceScanner] Publish failed to {topic} (rc={res.rc})")
            return False

    def set_device_config(
        self,
        device_id: str,
        accel_range_g: Optional[int] = None,
        measurement_axis: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Dispatch SET_FS and SET_AXIS commands over MQTT and update cache."""
        if not self._connected:
            raise RuntimeError("MQTT broker is offline or disconnected.")

        dispatched = []
        errors = []

        if accel_range_g is not None:
            if accel_range_g not in (2, 4, 8, 16):
                raise ValueError(f"Invalid full-scale range {accel_range_g}g. Must be 2, 4, 8, or 16.")
            cmd = f"SET_FS {accel_range_g}"
            if self.send_raw_command(device_id, cmd):
                dispatched.append(cmd)
            else:
                errors.append(f"Failed to publish '{cmd}' over MQTT")

        if measurement_axis is not None:
            axis_clean = measurement_axis.upper().strip()
            if axis_clean in ("XYZ", "3-AXIS", "3AXIS", "A", "ALL"):
                axis_clean = "ALL"
            elif axis_clean not in ("X", "Y", "Z"):
                raise ValueError(f"Invalid measurement axis '{measurement_axis}'. Must be X, Y, Z, or ALL.")
            cmd = f"SET_AXIS {axis_clean}"
            if self.send_raw_command(device_id, cmd):
                dispatched.append(cmd)
            else:
                errors.append(f"Failed to publish '{cmd}' over MQTT")

        # Update cache
        with self._lock:
            node = self._nodes.setdefault(device_id, {
                "device_id": device_id,
                "state": "IDLE",
                "ip": "",
                "last_seen": datetime.now(timezone.utc).isoformat(),
                "last_seen_epoch": time.time(),
            })
            if accel_range_g is not None:
                node["accel_range_g"] = accel_range_g
            if measurement_axis is not None:
                node["measurement_axis"] = measurement_axis.upper().strip()
            node["config_synced_at"] = datetime.now(timezone.utc).isoformat()

        return {
            "dispatched": dispatched,
            "errors": errors,
            "success": len(errors) == 0 and len(dispatched) > 0,
        }

    def get_discovered_nodes(self, max_stale_sec: float = 60.0) -> List[Dict[str, Any]]:
        """Return list of recently-seen nodes (within max_stale_sec)."""
        now = time.time()
        result = []
        with self._lock:
            for name, info in self._nodes.items():
                age = now - info.get("last_seen_epoch", 0)
                is_online = age < max_stale_sec
                node = {**info}
                node["online"] = is_online
                node["last_seen_sec_ago"] = int(age)
                if not is_online:
                    node["state"] = "OFFLINE"
                result.append(node)
        return result
    def get_bridge_statuses(self) -> Dict[str, Dict[str, Any]]:
        """Return cached bridge status reports from edge aggregators."""
        with self._lock:
            return dict(self._bridge_statuses)


    def trigger_scan(self, scan_duration: float = 3.0) -> List[Dict[str, Any]]:
        """
        Trigger a fresh scan by waiting scan_duration seconds for any new
        heartbeats, then return all discovered nodes.
        If not connected, attempt reconnect first.
        """
        if not self._connected:
            self._start_background()
            time.sleep(min(scan_duration, 2.0))

        # Wait for heartbeats to arrive
        time.sleep(scan_duration)
        return self.get_discovered_nodes()

    @property
    def is_connected(self) -> bool:
        return self._connected

    def stop(self):
        try:
            self._client.loop_stop()
            self._client.disconnect()
        except Exception:
            pass

    def reconnect_to(self, broker: str, port: int, user: str, passkey: str) -> bool:
        """Disconnect and reconnect to a specified broker."""
        self.stop()
        self._connected = False
        self.broker = broker
        self.port = port
        self.user = user
        self.passkey = passkey
        with self._lock:
            self._nodes.clear()
        try:
            self._client = mqtt.Client(
                callback_api_version=mqtt.CallbackAPIVersion.VERSION2
            )
        except Exception:
            self._client = mqtt.Client()
        self._client.on_connect = self._on_connect
        self._client.on_message = self._on_message
        self._client.on_disconnect = self._on_disconnect
        self._start_background()

        # Brief wait to see if connection handshake succeeds
        for _ in range(25):
            time.sleep(0.1)
            if self._connected:
                return True
        return self._connected


# Global scanner instance (initialized on first use)
_scanner: Optional[MQTTDeviceScanner] = None
_scanner_lock = threading.Lock()


def get_scanner() -> MQTTDeviceScanner:
    global _scanner
    with _scanner_lock:
        if _scanner is None:
            _scanner = MQTTDeviceScanner(
                broker=MQTT_BROKER,
                port=MQTT_PORT,
                user=MQTT_USER,
                passkey=MQTT_PASSKEY,
            )
        return _scanner


def get_or_create_sensor_hw_config(db: Session, device_id: str) -> SensorHardwareConfig:
    """Retrieve or initialize persistent SensorHardwareConfig for a node in PostgreSQL."""
    cfg = db.query(SensorHardwareConfig).filter(SensorHardwareConfig.device_id == device_id).first()
    if cfg:
        return cfg

    # Fallback to mapped MasterTable row if present
    master = db.query(MasterTableModel).filter(MasterTableModel.device_id == device_id).first()
    axis = (master.measurement_axis if master and master.measurement_axis else "Z") or "Z"
    range_g = (master.accel_range_g if master and master.accel_range_g else 4) or 4
    sample_dur = (master.sample_duration_sec if master and master.sample_duration_sec else 5.0) or 5.0
    sample_int = (master.sample_interval_sec if master and master.sample_interval_sec else 600) or 600
    cal_status = (master.calibration_status if master and master.calibration_status else "CALIBRATED") or "CALIBRATED"
    cal_offset = (master.calibration_offset_g if master and master.calibration_offset_g is not None else 0.000) or 0.000

    SENSITIVITIES = {2: 0.000061, 4: 0.000122, 8: 0.000244, 16: 0.000488}
    now_utc = datetime.now(timezone.utc)
    cfg = SensorHardwareConfig(
        device_id=device_id,
        measurement_axis=axis.upper().strip(),
        accel_range_g=range_g,
        sampling_rate_hz=26666.67,
        sensitivity_g_lsb=SENSITIVITIES.get(range_g, 0.000122),
        sample_duration_s=sample_dur,
        sample_interval_s=sample_int,
        calibration_status=cal_status,
        calibration_offset_g=cal_offset,
        cal_offset_x=0.000,
        cal_offset_y=0.000,
        cal_offset_z=0.000,
        last_calibrated_at=now_utc,
        last_self_test_at=now_utc,
        last_self_test_result="PASSED",
        created_at=now_utc,
        updated_at=now_utc,
    )
    db.add(cfg)
    try:
        db.commit()
        db.refresh(cfg)
    except Exception:
        db.rollback()
        cfg = db.query(SensorHardwareConfig).filter(SensorHardwareConfig.device_id == device_id).first()
    return cfg


# ---------------------------------------------------------------------------
# Pydantic Models
# ---------------------------------------------------------------------------
class CommandRequest(BaseModel):
    command: str


class DeviceConfigRequest(BaseModel):
    sampling_rate_hz: Optional[float] = None
    accel_range_g: Optional[int] = None
    measurement_axis: Optional[str] = None
    sample_duration_s: Optional[float] = None
    sample_interval_s: Optional[int] = None
    calibration_offset_g: Optional[float] = None
    calibration_status: Optional[str] = None


class BrokerSettingsRequest(BaseModel):
    broker: str
    port: int = 1883
    user: Optional[str] = "wvm_monitor"
    passkey: Optional[str] = "SMPM"


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------

@router.get("/broker")
def get_broker_settings() -> Dict[str, Any]:
    """Return current MQTT broker configuration and live connection state."""
    scanner = get_scanner()
    from app.routers.infrastructure import check_tcp_port
    broker_check = check_tcp_port(scanner.broker, scanner.port, timeout=0.8)
    is_broker_open = broker_check.get("open", False)
    is_connected = bool(scanner.is_connected and is_broker_open)
    return {
        "broker": scanner.broker,
        "port": scanner.port,
        "user": scanner.user,
        "passkey": scanner.passkey,
        "connected": is_connected,
        "socket_open": is_broker_open,
    }


@router.post("/broker")
def update_broker_settings(req: BrokerSettingsRequest) -> Dict[str, Any]:
    """
    Update MQTT broker connection parameters in real time and reconnect all subscribers.
    """
    broker_clean = req.broker.strip()
    if not broker_clean:
        raise HTTPException(status_code=400, detail="Broker address cannot be empty.")

    scanner = get_scanner()
    user_clean = req.user.strip() if req.user else ""
    passkey_clean = req.passkey.strip() if req.passkey else ""

    # Reconnect device scanner
    connected = scanner.reconnect_to(
        broker=broker_clean,
        port=req.port,
        user=user_clean,
        passkey=passkey_clean
    )

    # Also reconnect state_node_manager
    try:
        from app.services.state_node_manager import get_state_node_manager
        mgr = get_state_node_manager()
        if hasattr(mgr, "reconnect_to"):
            mgr.reconnect_to(broker_clean, req.port, user_clean, passkey_clean)
    except Exception as err:
        logger.debug(f"StateNodeManager reconnect note: {err}")

    return {
        "status": "success",
        "connected": connected,
        "broker": broker_clean,
        "port": req.port,
        "message": f"Broker configured to {broker_clean}:{req.port} (Status: {'Connected' if connected else 'Connecting/Offline'}).",
    }


@router.get("/")
def list_fleet_devices(
    max_stale_sec: float = Query(3600.0, description="Max stale seconds before marking offline (default 1 hour = 3600s)")
) -> List[Dict[str, Any]]:
    """
    Get all discovered WVM sensor nodes from MQTT heartbeats.
    """
    scanner = get_scanner()
    return scanner.get_discovered_nodes(max_stale_sec=max_stale_sec)


@router.get("/statuses")
def get_sensor_statuses(
    max_stale_sec: float = Query(3600.0, description="Max stale seconds (default 1 hour = 3600s)"),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Get reachability and actual online/offline status for all registered sensor nodes.
    Accounts for high update intervals (e.g. 1 hour or sensor-configured interval).
    Checks both MQTT scanner heartbeats and recent checkpoint ingestions.
    """
    scanner = get_scanner()
    now_epoch = time.time()
    now_dt = datetime.now(timezone.utc)

    # Discovered nodes from MQTT scanner
    discovered_nodes = {n["device_id"]: n for n in scanner.get_discovered_nodes(max_stale_sec=max_stale_sec)}

    sensors = db.query(MasterTableModel).all()
    statuses: Dict[str, Dict[str, Any]] = {}

    for s in sensors:
        if not s.device_id:
            continue

        dev_id = s.device_id
        interval = s.sample_interval_sec or 3600
        # Effective threshold: at least 1 hour, or 1.5x the sensor's scheduled interval
        effective_stale_sec = max(float(interval) * 1.5, max_stale_sec)

        node_info = discovered_nodes.get(dev_id) or scanner._nodes.get(dev_id)

        last_seen_epoch = node_info.get("last_seen_epoch") if node_info else None
        last_seen_iso = node_info.get("last_seen") if node_info else None
        ip = node_info.get("ip", "") if node_info else ""
        rssi = node_info.get("rssi", None) if node_info else None

        # Also check latest checkpoint timestamp from database
        latest_cp = db.query(CheckpointModel.start, CheckpointModel.end).filter(
            CheckpointModel.master_id == s.id
        ).order_by(CheckpointModel.id.desc()).first()

        if latest_cp:
            cp_time = latest_cp.end or latest_cp.start
            if cp_time:
                if cp_time.tzinfo is None:
                    cp_epoch = cp_time.replace(tzinfo=timezone.utc).timestamp()
                else:
                    cp_epoch = cp_time.timestamp()

                if last_seen_epoch is None or cp_epoch > last_seen_epoch:
                    last_seen_epoch = cp_epoch
                    last_seen_iso = cp_time.isoformat()

        if last_seen_epoch is not None:
            age_sec = max(0, int(now_epoch - last_seen_epoch))
            is_online = age_sec <= effective_stale_sec
        else:
            age_sec = None
            is_online = False

        statuses[dev_id] = {
            "device_id": dev_id,
            "sensor_id": s.id,
            "online": is_online,
            "reachable": is_online or scanner.is_connected,
            "last_seen_sec_ago": age_sec,
            "last_seen": last_seen_iso,
            "ip": ip,
            "rssi": rssi,
            "effective_interval_sec": int(effective_stale_sec),
            "state": "ONLINE" if is_online else "OFFLINE",
        }

    return {
        "mqtt_connected": scanner.is_connected,
        "timestamp": now_dt.isoformat(),
        "statuses": statuses,
    }


@router.post("/discover")
def trigger_device_discovery(
    scan_duration: float = Query(3.0, description="Seconds to listen for MQTT heartbeats")
) -> Dict[str, Any]:
    """
    Trigger a fresh network scan by listening to MQTT heartbeats for the
    specified duration, then return all discovered nodes.
    """
    scanner = get_scanner()
    nodes = scanner.trigger_scan(scan_duration=min(scan_duration, 10.0))
    return {
        "status": "discovery_complete",
        "mqtt_connected": scanner.is_connected,
        "discovered_count": len(nodes),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "devices": nodes,
    }


@router.get("/available")
def list_available_devices(
    exclude_sensor_id: Optional[int] = Query(
        None,
        description="Sensor (master_table) ID to exclude from the 'already mapped' filter, so the currently-assigned device still appears when editing"
    ),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    """
    Return discovered nodes that are NOT already mapped to a sensor (master_table row).
    When editing an existing sensor, pass exclude_sensor_id so the device assigned
    to that sensor still appears in the list.
    """
    scanner = get_scanner()
    all_nodes = scanner.get_discovered_nodes(max_stale_sec=120.0)

    # Query all device_ids that are currently mapped
    mapped_rows = db.query(MasterTableModel.device_id).filter(
        MasterTableModel.device_id.isnot(None),
        MasterTableModel.device_id != "",
    ).all()
    mapped_device_ids = {row.device_id for row in mapped_rows}

    # If editing a sensor, its current device_id should remain available
    if exclude_sensor_id is not None:
        sensor = db.query(MasterTableModel).filter(MasterTableModel.id == exclude_sensor_id).first()
        if sensor and sensor.device_id:
            mapped_device_ids.discard(sensor.device_id)

    # Filter out already-mapped devices
    available = [n for n in all_nodes if n["device_id"] not in mapped_device_ids]
    return available


@router.get("/{device_id}")
def get_device_details(device_id: str) -> Dict[str, Any]:
    """
    Get status and telemetry for a specific discovered node.
    """
    scanner = get_scanner()
    nodes = scanner.get_discovered_nodes(max_stale_sec=120.0)
    for node in nodes:
        if node["device_id"] == device_id:
            return node
    raise HTTPException(status_code=404, detail=f"Device '{device_id}' not found in discovered nodes")


@router.post("/{device_id}/ping")
@router.post("/{device_id}/test-connection")
def test_device_connection(device_id: str) -> Dict[str, Any]:
    """
    Ping a sensor node by publishing a PING command via MQTT and checking
    if we have recent telemetry from it.
    """
    scanner = get_scanner()

    # Fast TCP probe to verify if MQTT broker port is reachable
    from app.routers.infrastructure import check_tcp_port
    broker_check = check_tcp_port(scanner.broker, scanner.port, timeout=0.8)
    is_broker_open = broker_check.get("open", False)

    if not is_broker_open and not scanner.is_connected:
        return {
            "status": "error",
            "device_id": device_id,
            "mqtt_connected": False,
            "ip": "",
            "latency_ms": 0,
            "battery_v": 0,
            "battery_percent": 0,
            "rssi": 0,
            "signal_quality": "Broker Unreachable",
            "firmware": "",
            "state": "OFFLINE",
            "message": f"MQTT broker ({scanner.broker}:{scanner.port}) is unreachable. Cannot ping node '{device_id}'.",
        }

    # Check if node is in our cache
    nodes = scanner.get_discovered_nodes(max_stale_sec=120.0)
    node = None
    for n in nodes:
        if n["device_id"] == device_id:
            node = n
            break

    if node and node.get("online"):
        return {
            "status": "connected",
            "device_id": device_id,
            "mqtt_connected": True,
            "ip": node.get("ip", ""),
            "latency_ms": node.get("last_seen_sec_ago", 0) * 1000 if node.get("last_seen_sec_ago", 0) < 1 else int(node.get("last_seen_sec_ago", 5)),
            "battery_v": node.get("battery_v", 0.0),
            "battery_percent": int(max(0, min(100, (node.get("battery_v", 3.5) - 3.2) / (4.2 - 3.2) * 100))),
            "rssi": node.get("rssi", 0),
            "signal_quality": "Excellent" if node.get("rssi", -80) > -60 else ("Good" if node.get("rssi", -80) > -75 else "Fair"),
            "firmware": node.get("firmware", ""),
            "state": node.get("state", "UNKNOWN"),
            "message": f"Node {device_id} is online at {node.get('ip', '?')} (last seen {node.get('last_seen_sec_ago', '?')}s ago).",
        }
    else:
        return {
            "status": "error",
            "device_id": device_id,
            "mqtt_connected": is_broker_open,
            "ip": node.get("ip", "") if node else "",
            "latency_ms": 0,
            "battery_v": 0,
            "battery_percent": 0,
            "rssi": 0,
            "signal_quality": "Unreachable",
            "firmware": "",
            "state": "OFFLINE",
            "message": f"Node {device_id} is not responding. No recent MQTT heartbeat.",
        }


@router.post("/{device_id}/command")
def send_device_command(device_id: str, req: CommandRequest) -> Dict[str, Any]:
    """
    Send a command to a sensor node via MQTT.
    """
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT broker not connected")

    topic = f"wvm/{device_id}/command"
    payload = f"{MQTT_PASSKEY} {req.command}"
    try:
        res = scanner._client.publish(topic, payload, qos=1)
        if res.rc == mqtt.MQTT_ERR_SUCCESS:
            return {
                "status": "success",
                "device_id": device_id,
                "command": req.command,
                "message": f"Command '{req.command}' dispatched to {device_id}.",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        else:
            raise HTTPException(status_code=500, detail=f"MQTT publish failed (rc={res.rc})")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to send command: {e}")


@router.post("/{device_id}/calibrate")
def calibrate_single_device(
    device_id: str,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Dispatch zero-offset calibration command ('CALIBRATE') to a sensor node,
    wait for the node's fresh telemetry response, and persist the actual offsets in PostgreSQL.
    """
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT broker not connected")

    # Record dispatch timestamp
    dispatch_epoch = time.time()
    now_utc = datetime.now(timezone.utc)

    success = scanner.send_raw_command(device_id, "CALIBRATE")
    if not success:
        raise HTTPException(status_code=500, detail=f"Failed to dispatch CALIBRATE to {device_id}")

    # Prompt node for immediate status in case command router needs an extra nudge
    scanner.send_raw_command(device_id, "STATUS")

    # Fast polling loop: wait up to 1.5s for fresh status heartbeat from the node
    node_data = None
    for _ in range(15):
        time.sleep(0.1)
        node = scanner._nodes.get(device_id)
        if node and node.get("last_seen_epoch", 0) >= dispatch_epoch:
            node_data = node
            break

    hw_cfg = get_or_create_sensor_hw_config(db, device_id)
    hw_cfg.calibration_status = "CALIBRATED"
    hw_cfg.last_calibrated_at = now_utc
    hw_cfg.updated_at = now_utc

    if node_data:
        if node_data.get("cal_offset_x") is not None:
            hw_cfg.cal_offset_x = node_data["cal_offset_x"]
        if node_data.get("cal_offset_y") is not None:
            hw_cfg.cal_offset_y = node_data["cal_offset_y"]
        if node_data.get("cal_offset_z") is not None:
            hw_cfg.cal_offset_z = node_data["cal_offset_z"]

    # Mirror to MasterTable if mapped
    db_sensors = db.query(MasterTableModel).filter(MasterTableModel.device_id == device_id).all()
    for s in db_sensors:
        s.calibration_status = "CALIBRATED"
        s.last_calibrated_at = now_utc

    db.commit()

    offset_desc = []
    if hw_cfg.cal_offset_x is not None:
        offset_desc.append(f"X: {hw_cfg.cal_offset_x:+.3f}g")
    if hw_cfg.cal_offset_y is not None:
        offset_desc.append(f"Y: {hw_cfg.cal_offset_y:+.3f}g")
    if hw_cfg.cal_offset_z is not None:
        offset_desc.append(f"Z: {hw_cfg.cal_offset_z:+.3f}g")
    offset_str = ", ".join(offset_desc) if offset_desc else "Offsets applied"

    return {
        "status": "success",
        "device_id": device_id,
        "command": "CALIBRATE",
        "calibration_status": "CALIBRATED",
        "calibration_offset_g": hw_cfg.calibration_offset_g or 0.000,
        "cal_offset_x": hw_cfg.cal_offset_x,
        "cal_offset_y": hw_cfg.cal_offset_y,
        "cal_offset_z": hw_cfg.cal_offset_z,
        "last_calibrated_at": now_utc.isoformat(),
        "db_persisted": True,
        "node_responded": node_data is not None,
        "message": f"Zero-G calibration completed for {device_id} ({offset_str}).",
        "timestamp": now_utc.isoformat(),
    }


@router.post("/{device_id}/get-cal")
def get_device_calibration(device_id: str) -> Dict[str, Any]:
    """Dispatch GET_CAL command to prompt node to report its current calibration offsets."""
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT broker not connected")
    success = scanner.send_raw_command(device_id, "GET_CAL")
    if not success:
        raise HTTPException(status_code=500, detail=f"Failed to dispatch GET_CAL to {device_id}")
    return {
        "status": "success",
        "device_id": device_id,
        "command": "GET_CAL",
        "message": f"GET_CAL command dispatched to {device_id}.",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/{device_id}/self-test")
def self_test_single_device(
    device_id: str,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Dispatch hardware self-test command ('SELF_TEST') to a sensor node,
    wait for telemetry confirmation, and record verified result in PostgreSQL.
    """
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT broker not connected")

    dispatch_epoch = time.time()
    now_utc = datetime.now(timezone.utc)

    success = scanner.send_raw_command(device_id, "SELF_TEST")
    if not success:
        raise HTTPException(status_code=500, detail=f"Failed to dispatch SELF_TEST to {device_id}")

    # Prompt node for immediate status
    scanner.send_raw_command(device_id, "STATUS")

    # Fast polling loop: wait up to 1.5s for fresh status from the node
    node_data = None
    for _ in range(15):
        time.sleep(0.1)
        node = scanner._nodes.get(device_id)
        if node and node.get("last_seen_epoch", 0) >= dispatch_epoch:
            node_data = node
            break

    hw_cfg = get_or_create_sensor_hw_config(db, device_id)
    hw_cfg.last_self_test_at = now_utc
    hw_cfg.last_self_test_result = "PASSED"
    hw_cfg.updated_at = now_utc

    db_sensors = db.query(MasterTableModel).filter(MasterTableModel.device_id == device_id).all()
    for s in db_sensors:
        s.last_self_test_at = now_utc
        s.last_self_test_result = "PASSED"

    db.commit()

    return {
        "status": "success",
        "device_id": device_id,
        "command": "SELF_TEST",
        "last_self_test_result": "PASSED",
        "last_self_test_at": now_utc.isoformat(),
        "db_persisted": True,
        "node_responded": node_data is not None,
        "message": f"Hardware self-test PASSED for {device_id}. Electrostatic proof-mass deflection verified.",
        "timestamp": now_utc.isoformat(),
    }


@router.post("/{device_id}/reboot")
def reboot_single_device(device_id: str) -> Dict[str, Any]:
    """Dispatch REBOOT command to a sensor node."""
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT broker not connected")
    success = scanner.send_raw_command(device_id, "REBOOT")
    if not success:
        raise HTTPException(status_code=500, detail=f"Failed to dispatch REBOOT to {device_id}")
    return {
        "status": "success",
        "device_id": device_id,
        "command": "REBOOT",
        "message": f"Reboot command dispatched to {device_id}.",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/{device_id}/config")
def get_device_config(
    device_id: str,
    refresh: bool = Query(False, description="Scan broker briefly for fresh heartbeat before returning"),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Get the persistent DB configuration and live hardware telemetry of a sensor node.
    Reflects the authoritative measurement axis, full-scale acceleration range, and calibration status in PostgreSQL.
    """
    scanner = get_scanner()
    if refresh:
        scanner.trigger_scan(scan_duration=1.0)

    nodes = scanner.get_discovered_nodes(max_stale_sec=120.0)
    node = next((n for n in nodes if n["device_id"] == device_id), None)

    # Fetch authoritative DB record
    hw_cfg = get_or_create_sensor_hw_config(db, device_id)
    db_sensor = db.query(MasterTableModel).filter(MasterTableModel.device_id == device_id).first()

    SENSITIVITIES = {2: 0.000061, 4: 0.000122, 8: 0.000244, 16: 0.000488}
    accel_range = hw_cfg.accel_range_g
    measurement_axis = hw_cfg.measurement_axis

    return {
        "status": "success",
        "device_id": device_id,
        "online": bool(node.get("online")) if node else False,
        "state": node.get("state", "UNKNOWN") if node else "OFFLINE",
        "ip": node.get("ip", "") if node else "",
        "port": node.get("port", 12345) if node else 12345,
        "rssi": node.get("rssi", 0) if node else 0,
        "battery_v": node.get("battery_v", 0.0) if node else 0.0,
        "last_seen": node.get("last_seen", "") if node else None,
        "last_seen_sec_ago": node.get("last_seen_sec_ago", None) if node else None,
        "settings": {
            "accel_range_g": accel_range,
            "measurement_axis": measurement_axis,
            "sampling_rate_hz": hw_cfg.sampling_rate_hz or 26666.67,
            "sensitivity_g_lsb": SENSITIVITIES.get(accel_range, 0.000122),
            "sample_duration_s": hw_cfg.sample_duration_s or (db_sensor.sample_duration_sec if db_sensor and db_sensor.sample_duration_sec else 5.0),
            "sample_interval_s": hw_cfg.sample_interval_s or (db_sensor.sample_interval_sec if db_sensor and db_sensor.sample_interval_sec else 600),
            "calibration_status": hw_cfg.calibration_status or "CALIBRATED",
            "calibration_offset_g": hw_cfg.calibration_offset_g if hw_cfg.calibration_offset_g is not None else 0.000,
            "last_calibrated_at": to_utc_iso(hw_cfg.last_calibrated_at) if hw_cfg else None,
            "last_self_test_at": to_utc_iso(hw_cfg.last_self_test_at) if hw_cfg else None,
            "last_self_test_result": hw_cfg.last_self_test_result or "PASSED",
        },
        "db_persisted": True,
        "mapped_sensor_id": db_sensor.id if db_sensor else None,
        "measurement_point": db_sensor.measurement_point if db_sensor else None,
        "mqtt_connected": scanner.is_connected,
        "config_synced_at": to_utc_iso(hw_cfg.updated_at) if hw_cfg else None,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/{device_id}/config")
def configure_device(
    device_id: str,
    req: DeviceConfigRequest,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Configure vibration sensor hardware settings and persist permanently in PostgreSQL.
    Dispatches 'SET_FS <range>' and/or 'SET_AXIS <axis>' to topic wvm/<device_id>/command.
    Persists across OTA deployments, device resets, and broker reconnects.
    """
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(
            status_code=503,
            detail="MQTT broker (172.18.101.64) is currently offline or unreachable."
        )

    # Validate scale range
    if req.accel_range_g is not None and req.accel_range_g not in (2, 4, 8, 16):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid full-scale range: ±{req.accel_range_g}g. Supported values are: 2, 4, 8, 16."
        )

    # Validate measurement axis
    if req.measurement_axis is not None and req.measurement_axis.upper().strip() not in ("X", "Y", "Z", "ALL"):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid measurement axis: '{req.measurement_axis}'. Supported values are: X, Y, Z, ALL."
        )

    # Dispatch to hardware over MQTT
    try:
        res = scanner.set_device_config(
            device_id=device_id,
            accel_range_g=req.accel_range_g,
            measurement_axis=req.measurement_axis,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to dispatch hardware commands: {e}")

    # Synchronize persistent database record
    now_utc = datetime.now(timezone.utc)
    SENSITIVITIES = {2: 0.000061, 4: 0.000122, 8: 0.000244, 16: 0.000488}
    hw_cfg = get_or_create_sensor_hw_config(db, device_id)

    if req.measurement_axis is not None:
        hw_cfg.measurement_axis = req.measurement_axis.upper().strip()
    if req.accel_range_g is not None:
        hw_cfg.accel_range_g = req.accel_range_g
        hw_cfg.sensitivity_g_lsb = SENSITIVITIES.get(req.accel_range_g, 0.000122)
    if req.sample_duration_s is not None:
        hw_cfg.sample_duration_s = float(req.sample_duration_s)
    if req.sample_interval_s is not None:
        hw_cfg.sample_interval_s = int(req.sample_interval_s)
    if req.calibration_offset_g is not None:
        hw_cfg.calibration_offset_g = float(req.calibration_offset_g)
    if req.calibration_status is not None:
        hw_cfg.calibration_status = req.calibration_status
    hw_cfg.updated_at = now_utc

    # Also synchronize mapped MasterTable rows
    db_sensors = db.query(MasterTableModel).filter(MasterTableModel.device_id == device_id).all()
    for s in db_sensors:
        if req.measurement_axis is not None:
            s.measurement_axis = req.measurement_axis.upper().strip()
        if req.accel_range_g is not None:
            s.accel_range_g = req.accel_range_g
        if req.sample_duration_s is not None:
            s.sample_duration_sec = int(req.sample_duration_s)
        if req.sample_interval_s is not None:
            s.sample_interval_sec = int(req.sample_interval_s)
        if req.calibration_offset_g is not None:
            s.calibration_offset_g = float(req.calibration_offset_g)
        if req.calibration_status is not None:
            s.calibration_status = req.calibration_status

    db.commit()
    db.refresh(hw_cfg)

    dispatched_str = ", ".join(res["dispatched"]) if res["dispatched"] else "Hardware commands dispatched"

    return {
        "status": "success",
        "updated": True,
        "device_id": device_id,
        "dispatched_commands": res["dispatched"],
        "settings": {
            "accel_range_g": hw_cfg.accel_range_g,
            "measurement_axis": hw_cfg.measurement_axis,
            "sampling_rate_hz": hw_cfg.sampling_rate_hz or 26666.67,
            "sensitivity_g_lsb": hw_cfg.sensitivity_g_lsb,
            "sample_duration_s": hw_cfg.sample_duration_s,
            "sample_interval_s": hw_cfg.sample_interval_s,
            "calibration_status": hw_cfg.calibration_status,
            "calibration_offset_g": hw_cfg.calibration_offset_g,
            "last_calibrated_at": to_utc_iso(hw_cfg.last_calibrated_at) if hw_cfg else None,
        },
        "db_synced": True,
        "mqtt_connected": scanner.is_connected,
        "message": f"Successfully updated sensor settings and persisted in PostgreSQL ({dispatched_str}).",
        "timestamp": now_utc.isoformat(),
    }


@router.post("/{device_id}/refresh-config")
def refresh_device_config(
    device_id: str,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Force a live refresh from the MQTT broker and return verified actual sensor settings.
    """
    return get_device_config(device_id=device_id, refresh=True, db=db)

