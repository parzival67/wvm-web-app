from typing import List, Dict, Any, Optional
from fastapi import APIRouter, HTTPException, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.models import StateNode as StateNodeModel
from app.schemas.state_node import (
    StateNodeRemoteConfig,
    StateNodeCreate,
    StateNodeUpdate,
)
from app.services.state_node_manager import get_state_node_manager

router = APIRouter(prefix="/state-nodes", tags=["state-nodes"])


def _merge_and_populate_channels(
    db_chans: Optional[Dict[str, Any]],
    live_chans: Optional[Dict[str, Any]],
    device_id: str,
    db: Session,
) -> Dict[str, Any]:
    from app.models.models import MasterTable as MasterTableModel
    db_c = db_chans or {}
    live_c = live_chans or {}
    all_keys = ["ch0", "ch1", "ch2", "ch3"]
    extra_keys = [k for k in list(db_c.keys()) + list(live_c.keys()) if k not in all_keys]

    # Pre-fetch mapped sensors for this device_id
    mapped_sensors = db.query(MasterTableModel).filter(
        MasterTableModel.state_node_id == device_id
    ).all()
    mapped_by_ch = {
        (s.state_node_channel or "ch0").lower().strip(): s
        for s in mapped_sensors
    }

    merged: Dict[str, Any] = {}
    for ch in all_keys + extra_keys:
        c_db = dict(db_c.get(ch) or {})
        c_live = dict(live_c.get(ch) or {})
        # Overlay live onto db
        c_res = {**c_db, **c_live}

        # Preserve DB fields that physical ESP32 node doesn't echo back
        for prop in ("idle_threshold", "production_threshold"):
            if c_db.get(prop) is not None:
                c_res[prop] = c_db[prop]

        # If idle_threshold is still None or not set, populate from mapped sensor if configured
        if c_res.get("idle_threshold") is None:
            mapped_s = mapped_by_ch.get(ch.lower().strip())
            if mapped_s and mapped_s.idle_current is not None:
                c_res["idle_threshold"] = round(float(mapped_s.idle_current), 2)

        merged[ch] = c_res
    return merged


@router.get("/", response_model=List[Dict[str, Any]])
def list_state_nodes(db: Session = Depends(get_db)):
    """List all registered and discovered ESP32-S3 state nodes."""
    manager = get_state_node_manager()
    live_nodes = manager.get_discovered_nodes()

    # Also check DB records to present registered nodes that might currently be offline
    db_nodes = db.query(StateNodeModel).all()
    db_map = {n.device_id: n for n in db_nodes}

    merged: Dict[str, Dict[str, Any]] = {}

    for node in live_nodes:
        d_id = node["device_id"]
        db_rec = db_map.get(d_id)
        if db_rec:
            node["name"] = db_rec.name or node.get("name")
            if db_rec.publish_interval_ms and not node.get("config_reported"):
                node["publish_interval_ms"] = db_rec.publish_interval_ms
            # Deep merge stored & live configuration with default idle threshold fallback
            live_chans = node.get("channels_config") or {}
            db_chans = db_rec.channels_config or {}
            node["channels_config"] = _merge_and_populate_channels(db_chans, live_chans, d_id, db)
        else:
            live_chans = node.get("channels_config") or {}
            node["channels_config"] = _merge_and_populate_channels({}, live_chans, d_id, db)
        merged[d_id] = node

    for d_id, db_rec in db_map.items():
        if d_id not in merged:
            merged[d_id] = {
                "device_id": db_rec.device_id,
                "name": db_rec.name,
                "ip": db_rec.ip,
                "publish_interval_ms": db_rec.publish_interval_ms or 1000,
                "channels_config": _merge_and_populate_channels(db_rec.channels_config or {}, {}, d_id, db),
                "last_readings": db_rec.last_readings or {},
                "last_seen": db_rec.last_seen.isoformat() if db_rec.last_seen else None,
                "is_online": False,
                "last_seen_sec_ago": 999999,
            }

    return list(merged.values())


@router.get("/{device_id}", response_model=Dict[str, Any])
def get_state_node(device_id: str, db: Session = Depends(get_db)):
    """Fetch status and current configuration of a specific state node."""
    manager = get_state_node_manager()
    node = manager.get_node(device_id)

    db_rec = db.query(StateNodeModel).filter(StateNodeModel.device_id == device_id).first()

    if not node and not db_rec:
        raise HTTPException(status_code=404, detail=f"State Node '{device_id}' not found.")

    if not node and db_rec:
        return {
            "device_id": db_rec.device_id,
            "name": db_rec.name,
            "ip": db_rec.ip,
            "publish_interval_ms": db_rec.publish_interval_ms or 1000,
            "channels_config": _merge_and_populate_channels(db_rec.channels_config or {}, {}, device_id, db),
            "last_readings": db_rec.last_readings or {},
            "last_seen": db_rec.last_seen.isoformat() if db_rec.last_seen else None,
            "is_online": False,
        }

    if db_rec and node:
        node["name"] = db_rec.name or node.get("name")
        if db_rec.publish_interval_ms and not node.get("config_reported"):
            node["publish_interval_ms"] = db_rec.publish_interval_ms
        live_chans = node.get("channels_config") or {}
        db_chans = db_rec.channels_config or {}
        node["channels_config"] = _merge_and_populate_channels(db_chans, live_chans, device_id, db)
    elif node and not db_rec:
        live_chans = node.get("channels_config") or {}
        node["channels_config"] = _merge_and_populate_channels({}, live_chans, device_id, db)

    return node


@router.post("/{device_id}/retrieve-config", response_model=Dict[str, Any])
def retrieve_node_config(device_id: str, db: Session = Depends(get_db)):
    """
    Actively request configuration from the physical ESP32 device via MQTT
    (state-node/<device_id>/config/get). Waits briefly for the node's
    state-node/<device_id>/config/state response, then returns the fresh configuration.
    """
    import time
    manager = get_state_node_manager()
    manager.request_node_config(device_id)

    # Allow time for physical device MQTT response
    time.sleep(0.4)

    return get_state_node(device_id, db)


@router.put("/{device_id}/config")
def update_state_node_config(
    device_id: str,
    config: StateNodeRemoteConfig,
    db: Session = Depends(get_db)
):
    """
    Publish remote configuration to state-node/<device_id>/config/set
    and persist configuration parameters to database.
    """
    manager = get_state_node_manager()

    # Normalize floating point precision to 3 decimal places for scale and cutoff
    if config.channels:
        for ch, ch_cfg in config.channels.items():
            if isinstance(ch_cfg, dict):
                if "scale_factor" in ch_cfg and ch_cfg["scale_factor"] is not None:
                    ch_cfg["scale_factor"] = round(float(ch_cfg["scale_factor"]), 3)
                if "noise_cutoff" in ch_cfg and ch_cfg["noise_cutoff"] is not None:
                    ch_cfg["noise_cutoff"] = round(float(ch_cfg["noise_cutoff"]), 3)
                if "bias_mv" in ch_cfg and ch_cfg["bias_mv"] is not None:
                    ch_cfg["bias_mv"] = round(float(ch_cfg["bias_mv"]), 1)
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

    payload = config.model_dump(exclude_unset=True)

    try:
        success = manager.set_node_config(device_id, payload)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"MQTT dispatch error: {e}")

    # Persist in DB
    db_node = db.query(StateNodeModel).filter(StateNodeModel.device_id == device_id).first()
    if not db_node:
        db_node = StateNodeModel(
            device_id=device_id,
            name=f"Current Node {device_id}",
            publish_interval_ms=config.publish_interval_ms or 1000,
            channels_config=config.channels or {},
        )
        db.add(db_node)
    else:
        if config.publish_interval_ms is not None:
            db_node.publish_interval_ms = config.publish_interval_ms
        if config.channels is not None:
            curr = dict(db_node.channels_config or {})
            curr.update(config.channels)
            db_node.channels_config = curr

    # Bidirectional sync: propagate updated idle_threshold to all mapped MasterTable sensors
    if config.channels:
        from app.models.models import MasterTable as MasterTableModel
        for ch, ch_cfg in config.channels.items():
            ch_clean = str(ch).lower().strip()
            if isinstance(ch_cfg, dict) and "idle_threshold" in ch_cfg and ch_cfg["idle_threshold"] is not None:
                try:
                    idle_val = round(float(ch_cfg["idle_threshold"]), 2)
                    mapped_pts = db.query(MasterTableModel).filter(
                        MasterTableModel.state_node_id == device_id,
                        MasterTableModel.state_node_channel == ch_clean
                    ).all()
                    for pt in mapped_pts:
                        pt.idle_current = idle_val
                        tol = float(pt.idle_tolerance_pct if pt.idle_tolerance_pct is not None else 10.0)
                        pt.idle_current_min = max(0.0, round(idle_val * (1.0 - tol / 100.0), 2))
                        pt.idle_current_max = round(idle_val * (1.0 + tol / 100.0), 2)
                except (ValueError, TypeError):
                    pass

    db.commit()
    db.refresh(db_node)

    return {
        "success": success,
        "device_id": device_id,
        "dispatched_payload": payload,
        "message": f"Configuration dispatched to state-node/{device_id}/config/set and saved to DB.",
    }


@router.post("/broadcast/config")
def broadcast_state_node_config(config: StateNodeRemoteConfig):
    """Broadcast configuration to all nodes via state-node/all/config/set."""
    manager = get_state_node_manager()
    if config.channels:
        for ch, ch_cfg in config.channels.items():
            if isinstance(ch_cfg, dict):
                if "scale_factor" in ch_cfg and ch_cfg["scale_factor"] is not None:
                    ch_cfg["scale_factor"] = round(float(ch_cfg["scale_factor"]), 3)
                if "noise_cutoff" in ch_cfg and ch_cfg["noise_cutoff"] is not None:
                    ch_cfg["noise_cutoff"] = round(float(ch_cfg["noise_cutoff"]), 3)
                if "bias_mv" in ch_cfg and ch_cfg["bias_mv"] is not None:
                    ch_cfg["bias_mv"] = round(float(ch_cfg["bias_mv"]), 1)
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

    payload = config.model_dump(exclude_unset=True)
    try:
        success = manager.broadcast_config(payload)
        return {
            "success": success,
            "message": "Broadcast configuration dispatched to state-node/all/config/set.",
            "payload": payload,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"MQTT broadcast error: {e}")


@router.post("/{device_id}/simulate-reading")
def simulate_reading(
    device_id: str,
    payload: Dict[str, Any],
    ip: Optional[str] = "192.168.1.150"
):
    """Development / Testing helper: Injects a test current reading into the state manager."""
    manager = get_state_node_manager()
    # If the payload is already the full dict with 'channels' or raw channels dict
    if "channels" in payload:
        body = payload
        if "device_id" not in body:
            body["device_id"] = device_id
        if "ip" not in body:
            body["ip"] = ip
    else:
        body = {"device_id": device_id, "channels": payload, "ip": ip}

    manager._handle_readings(device_id, body)
    return {"status": "ok", "device_id": device_id, "injected": body}
