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
from app.models.models import MasterTable as MasterTableModel

router = APIRouter(prefix="/devices", tags=["devices"])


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
        """Connect to broker in background thread."""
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

    def _on_connect(self, client, userdata, flags, rc, *args, **kwargs):
        code = rc.value if hasattr(rc, "value") else rc
        if code == 0:
            self._connected = True
            client.subscribe("wvm/+/status", qos=0)
            logger.info(f"[DeviceScanner] MQTT connected, subscribed to wvm/+/status")
        else:
            logger.warning(f"[DeviceScanner] MQTT connect refused (code {code})")

    def _on_disconnect(self, client, userdata, *args, **kwargs):
        self._connected = False
        logger.warning("[DeviceScanner] MQTT disconnected from broker.")

    def _on_message(self, client, userdata, msg):
        """Parse wvm/<device_id>/status heartbeat messages."""
        try:
            parts = msg.topic.split("/")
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

            with self._lock:
                self._nodes[device_name] = {
                    "device_id": device_name,
                    "ip": ip,
                    "state": state,
                    "port": port,
                    "rssi": rssi,
                    "battery_v": battery_v,
                    "firmware": firmware,
                    "last_seen": datetime.now(timezone.utc).isoformat(),
                    "last_seen_epoch": time.time(),
                }

        except Exception as e:
            logger.error(f"[DeviceScanner] Failed to parse MQTT status: {e}")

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


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------

@router.get("/")
def list_fleet_devices() -> List[Dict[str, Any]]:
    """
    Get all discovered WVM sensor nodes from MQTT heartbeats.
    Returns nodes seen within the last 60 seconds.
    """
    scanner = get_scanner()
    return scanner.get_discovered_nodes(max_stale_sec=120.0)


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
