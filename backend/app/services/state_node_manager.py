"""
StateNodeManager — Real-time MQTT manager for ESP32-S3 Multi-Channel Current Nodes.

Handles:
1. Auto-discovery and 1 Hz True-RMS telemetry ingestion (`state-node/+/readings`).
2. Retained configuration state synchronization (`state-node/+/config/state`).
3. Remote configuration dispatch (`state-node/<device_id>/config/set`).
4. Spindle Idle Dry-Run Threshold & Dwell State Machine for triggering vibration captures.
"""
import time
import json
import threading
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone
from loguru import logger
import paho.mqtt.client as mqtt

from app.config import MQTT_BROKER, MQTT_PORT, MQTT_USER, MQTT_PASSKEY
from app.db import SessionLocal
from app.models.models import MasterTable as MasterTableModel, StateNode as StateNodeModel


class StateNodeManager:
    def __init__(self, broker: str, port: int, user: str, passkey: str):
        self.broker = broker
        self.port = port
        self.user = user
        self.passkey = passkey

        self._nodes: Dict[str, Dict[str, Any]] = {}
        self._lock = threading.Lock()
        self._connected = False
        self._config_requested_nodes: set = set()

        # Dwell & cooldown tracking: {master_table_id: {"in_window_since": float, "last_triggered": float}}
        self._dwell_tracker: Dict[int, Dict[str, Optional[float]]] = {}
        self._tracker_lock = threading.Lock()
        self._reading_listeners: List[Any] = []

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

    def _start_background(self):
        """Connect to MQTT broker in a background daemon thread."""
        def _connect():
            try:
                if self.user:
                    self._client.username_pw_set(self.user, self.passkey)
                self._client.connect(self.broker, self.port, keepalive=60)
                self._client.loop_start()
                logger.info(f"[StateNodeManager] Connecting to MQTT broker {self.broker}:{self.port}...")
            except Exception as e:
                logger.warning(f"[StateNodeManager] MQTT connection failed: {e}")

        t = threading.Thread(target=_connect, daemon=True)
        t.start()

    def _on_connect(self, client, userdata, flags, rc, *args, **kwargs):
        code = rc.value if hasattr(rc, "value") else rc
        if code == 0:
            self._connected = True
            # Subscribe to readings and config states
            client.subscribe("state-node/+/readings", qos=0)
            client.subscribe("state-node/+/config/state", qos=0)
            logger.info("[StateNodeManager] Connected to MQTT broker; subscribed to state-node/+/readings & state-node/+/config/state")
        else:
            logger.warning(f"[StateNodeManager] MQTT connect refused (code {code})")

    def _on_disconnect(self, client, userdata, *args, **kwargs):
        self._connected = False
        logger.warning("[StateNodeManager] Disconnected from MQTT broker.")

    def _on_message(self, client, userdata, msg):
        """Process incoming readings and config state topics."""
        try:
            topic = msg.topic
            payload_str = msg.payload.decode("utf-8")
            if not payload_str:
                return

            payload = json.loads(payload_str)
            parts = topic.split("/")
            if len(parts) < 3:
                return

            device_id = parts[1]

            if parts[2] == "readings":
                self._handle_readings(device_id, payload)
            elif parts[2] == "config" and len(parts) >= 4 and parts[3] == "state":
                self._handle_config_state(device_id, payload)

        except Exception as e:
            logger.debug(f"[StateNodeManager] Error handling MQTT message: {e}")

    def _handle_readings(self, device_id: str, payload: Dict[str, Any]):
        """Handle 1 Hz True-RMS current telemetry."""
        raw_channels = payload.get("channels", {})
        channels: Dict[str, float] = {}

        if isinstance(raw_channels, list):
            for item in raw_channels:
                if isinstance(item, dict) and "ch" in item:
                    ch_key = f"ch{item['ch']}"
                    # Can be rms_a or current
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

        now_epoch = time.time()
        now_iso = datetime.now(timezone.utc).isoformat()

        with self._lock:
            node = self._nodes.setdefault(device_id, {
                "device_id": device_id,
                "name": f"Current Node {device_id}",
                "ip": payload.get("ip", ""),
                "publish_interval_ms": None,
                "channels_config": {},
                "created_at": now_iso,
            })
            node["last_readings"] = channels
            node["last_seen"] = now_iso
            node["last_seen_epoch"] = now_epoch
            node["is_online"] = True
            if "ip" in payload and payload["ip"]:
                node["ip"] = payload["ip"]
            if "uptime_s" in payload:
                node["uptime_s"] = payload["uptime_s"]
            if "wifi_rssi" in payload:
                node["wifi_rssi"] = payload["wifi_rssi"]
            if "free_heap" in payload:
                node["free_heap"] = payload["free_heap"]

        # Note: Threshold and idle burst orchestration is handled exclusively by edge Data Aggregator daemon.
        # self._evaluate_triggers(device_id, channels)

        # Notify live telemetry streaming listeners
        listeners = []
        with self._lock:
            listeners = list(self._reading_listeners)
        for cb in listeners:
            try:
                cb(device_id, channels, payload)
            except Exception:
                pass

        # On first reading from a node, automatically request its configuration once
        if device_id not in self._config_requested_nodes:
            self._config_requested_nodes.add(device_id)
            self.request_node_config(device_id)

    def _handle_config_state(self, device_id: str, payload: Dict[str, Any]):
        """Handle retained configuration state reported by node."""
        now_epoch = time.time()
        now_iso = datetime.now(timezone.utc).isoformat()

        with self._lock:
            node = self._nodes.setdefault(device_id, {
                "device_id": device_id,
                "name": f"Current Node {device_id}",
                "ip": "",
                "created_at": now_iso,
            })
            node["last_seen"] = now_iso
            node["last_seen_epoch"] = now_epoch
            node["is_online"] = True
            if "publish_interval_ms" in payload:
                node["publish_interval_ms"] = payload["publish_interval_ms"]
                node["config_reported"] = True
            if "channels" in payload:
                chans = payload["channels"]
                if isinstance(chans, dict):
                    for ch, ch_cfg in chans.items():
                        if isinstance(ch_cfg, dict):
                            if "scale_factor" in ch_cfg and ch_cfg["scale_factor"] is not None:
                                try:
                                    ch_cfg["scale_factor"] = round(float(ch_cfg["scale_factor"]), 3)
                                except (ValueError, TypeError):
                                    pass
                            if "noise_cutoff" in ch_cfg and ch_cfg["noise_cutoff"] is not None:
                                try:
                                    ch_cfg["noise_cutoff"] = round(float(ch_cfg["noise_cutoff"]), 3)
                                except (ValueError, TypeError):
                                    pass
                            if "idle_threshold" in ch_cfg and ch_cfg["idle_threshold"] is not None:
                                try:
                                    ch_cfg["idle_threshold"] = round(float(ch_cfg["idle_threshold"]), 2)
                                except (ValueError, TypeError):
                                    pass
                            if "production_threshold" in ch_cfg and ch_cfg["production_threshold"] is not None:
                                try:
                                    ch_cfg["production_threshold"] = round(float(ch_cfg["production_threshold"]), 2)
                                except (ValueError, TypeError):
                                    pass
                node["channels_config"] = chans
            if "wifi" in payload:
                node["wifi"] = payload["wifi"]
            if "mqtt" in payload:
                node["mqtt"] = payload["mqtt"]

    def _evaluate_triggers(self, device_id: str, channels: Dict[str, float]):
        """
        State Machine: Inspects if current on mapped channel is sustained in the
        [idle_current_min, idle_current_max] window for >= idle_dwell_sec.
        If conditions met and cooldown elapsed, dispatches vibration recording.
        """
        now = time.time()
        db = SessionLocal()
        try:
            # Query measurement points configured for threshold triggering mapped to this device_id
            pts = db.query(MasterTableModel).filter(
                MasterTableModel.trigger_mode.contains("threshold"),
                MasterTableModel.state_node_id == device_id
            ).all()

            for pt in pts:
                chan = (pt.state_node_channel or "ch0").lower().strip()
                current_val = channels.get(chan)
                if current_val is None:
                    continue

                if pt.idle_current is not None:
                    target = float(pt.idle_current)
                    tol = float(pt.idle_tolerance_pct if pt.idle_tolerance_pct is not None else 10.0)
                    c_min = max(0.0, round(target * (1.0 - tol / 100.0), 2))
                    c_max = round(target * (1.0 + tol / 100.0), 2)
                else:
                    c_min = pt.idle_current_min if pt.idle_current_min is not None else 1.5
                    c_max = pt.idle_current_max if pt.idle_current_max is not None else 4.5
                dwell_sec = pt.idle_dwell_sec if pt.idle_dwell_sec is not None else 3.0
                cooldown_sec = pt.cooldown_sec if pt.cooldown_sec is not None else 300

                with self._tracker_lock:
                    tracker = self._dwell_tracker.setdefault(pt.id, {
                        "in_window_since": None,
                        "last_triggered": 0.0,
                    })

                    in_window = (c_min <= current_val <= c_max)

                    if in_window:
                        if tracker["in_window_since"] is None:
                            tracker["in_window_since"] = now
                        elif now - tracker["in_window_since"] >= dwell_sec:
                            # Verify cooldown
                            if now - tracker["last_triggered"] >= cooldown_sec:
                                # Trigger condition met!
                                logger.info(
                                    f"[StateNodeTrigger] Idle Dry-Run Detected on Point #{pt.id} "
                                    f"({pt.measurement_point}): {current_val:.2f}A in [{c_min:.2f}, {c_max:.2f}]A "
                                    f"for {now - tracker['in_window_since']:.1f}s. Dispatching measurement!"
                                )
                                tracker["last_triggered"] = now
                                tracker["in_window_since"] = None

                                # Trigger capture on vibration sensor mapped to this point
                                self._dispatch_vibration_capture(pt, current_val)
                    else:
                        tracker["in_window_since"] = None

        except Exception as e:
            logger.debug(f"[StateNodeTrigger] Evaluation error: {e}")
        finally:
            db.close()

    def _dispatch_vibration_capture(self, pt: MasterTableModel, current_amp: float):
        """Dispatch measurement trigger command to the associated WVM vibration node."""
        if not pt.device_id or not self._connected:
            return
        topic = f"wvm/{pt.device_id}/command"
        duration = pt.sample_duration_sec or 5
        # Passkey authenticated command format
        payload = f"{self.passkey} RECORD {duration}"
        try:
            res = self._client.publish(topic, payload, qos=1)
            logger.info(f"[StateNodeTrigger] Published trigger to {topic} -> '{payload}' (rc={res.rc})")
        except Exception as err:
            logger.warning(f"[StateNodeTrigger] Failed to dispatch trigger: {err}")

    def get_discovered_nodes(self, max_stale_sec: float = 15.0) -> List[Dict[str, Any]]:
        """Return list of active nodes with freshness status."""
        now = time.time()
        result = []
        with self._lock:
            for device_id, info in self._nodes.items():
                age = now - info.get("last_seen_epoch", 0)
                is_online = age < max_stale_sec
                node_copy = {**info}
                node_copy["is_online"] = is_online
                node_copy["last_seen_sec_ago"] = int(age)
                result.append(node_copy)
        return result

    def list_nodes(self, max_stale_sec: float = 15.0) -> List[Dict[str, Any]]:
        """Alias for get_discovered_nodes."""
        return self.get_discovered_nodes(max_stale_sec=max_stale_sec)

    def get_node(self, device_id: str, max_stale_sec: float = 15.0) -> Optional[Dict[str, Any]]:
        now = time.time()
        with self._lock:
            node = self._nodes.get(device_id)
            if not node:
                return None
            node_copy = {**node}
            age = now - node.get("last_seen_epoch", 0)
            node_copy["is_online"] = age < max_stale_sec
            node_copy["last_seen_sec_ago"] = int(age)
            return node_copy

    def register_readings_listener(self, cb: Any):
        """Register a callback (device_id, channels, payload) for live readings."""
        with self._lock:
            if cb not in self._reading_listeners:
                self._reading_listeners.append(cb)

    def unregister_readings_listener(self, cb: Any):
        """Unregister a previously added live reading callback."""
        with self._lock:
            if cb in self._reading_listeners:
                self._reading_listeners.remove(cb)

    def set_node_config(self, device_id: str, config: Dict[str, Any]) -> bool:
        """Publish updated configuration to state-node/<device_id>/config/set."""
        if not self._connected:
            raise RuntimeError("MQTT broker is disconnected.")

        topic = f"state-node/{device_id}/config/set"
        payload_str = json.dumps(config)
        res = self._client.publish(topic, payload_str, qos=1)

        if res.rc == mqtt.MQTT_ERR_SUCCESS:
            logger.info(f"[StateNodeManager] Published config to {topic} -> {payload_str}")
            # Update local memory
            with self._lock:
                if device_id in self._nodes:
                    if "publish_interval_ms" in config:
                        self._nodes[device_id]["publish_interval_ms"] = config["publish_interval_ms"]
                        self._nodes[device_id]["config_reported"] = True
                    if "channels" in config:
                        self._nodes[device_id].setdefault("channels_config", {}).update(config["channels"])
            return True
        else:
            logger.warning(f"[StateNodeManager] Failed to publish config to {topic} (rc={res.rc})")
            return False

    def request_node_config(self, device_id: str) -> bool:
        """
        Request current configuration from device via MQTT:
        Publish to state-node/<device_id>/config/get with payload {"action": "get_config"}.
        The device will respond by publishing its live configuration to state-node/<device_id>/config/state.
        """
        if not self._connected or not self._client:
            return False

        topic = f"state-node/{device_id}/config/get"
        try:
            res = self._client.publish(topic, json.dumps({"action": "get_config"}), qos=1)
            logger.info(f"[StateNodeManager] Requested config from device on {topic} (rc={res.rc})")
            return res.rc == mqtt.MQTT_ERR_SUCCESS
        except Exception as e:
            logger.warning(f"[StateNodeManager] Error requesting config from {topic}: {e}")
            return False

    def broadcast_config(self, config: Dict[str, Any]) -> bool:
        """Broadcast configuration to all nodes via state-node/all/config/set."""
        return self.set_node_config("all", config)

    def stop(self):
        """Disconnect and stop background loop."""
        try:
            self._client.loop_stop()
            self._client.disconnect()
        except Exception:
            pass

    def reconnect_to(self, broker: str, port: int, user: str, passkey: str):
        """Disconnect and reconnect to a new broker address."""
        self.stop()
        self._connected = False
        self.broker = broker
        self.port = port
        self.user = user
        self.passkey = passkey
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



# Global singleton instance
_manager: Optional[StateNodeManager] = None
_manager_lock = threading.Lock()


def get_state_node_manager() -> StateNodeManager:
    global _manager
    with _manager_lock:
        if _manager is None:
            _manager = StateNodeManager(
                broker=MQTT_BROKER,
                port=MQTT_PORT,
                user=MQTT_USER,
                passkey=MQTT_PASSKEY,
            )
        return _manager
