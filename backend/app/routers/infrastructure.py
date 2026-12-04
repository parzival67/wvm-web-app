"""
Infrastructure Status & Generic Multi-Aggregator Management Router.
Provides:
- Dynamic CRUD for Edge Gateways (stored in database, configurable from frontend)
- Real-time diagnostic health check across all registered edge gateways
- Mosquitto MQTT broker configuration and LAN bridge monitoring
- Central TimescaleDB connectivity check
"""
import time
import socket
import urllib.request
import json
from concurrent.futures import ThreadPoolExecutor
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
from loguru import logger

from app.db import get_db, engine
from app.models.models import EdgeGateway, PhysicalLocation
from app.config import (
    MQTT_BROKER,
    MQTT_PORT,
    MQTT_USER,
    MQTT_PASSKEY,
    AGGREGATOR_CONFIGS,
)
from app.routers.devices import get_scanner

router = APIRouter(prefix="/infrastructure", tags=["infrastructure"])


# ---------------------------------------------------------------------------
# Pydantic Schemas for Generic Gateway & Broker Configuration
# ---------------------------------------------------------------------------

class GatewayCreate(BaseModel):
    gateway_id: Optional[str] = None
    name: str
    role: str = "secondary"  # "primary" | "secondary"
    host: str
    http_port: int = 8000
    mqtt_port: int = 1883
    wifi_ap_ip: Optional[str] = "10.42.0.1"
    location: Optional[str] = None
    is_enabled: bool = True


class GatewayUpdate(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    host: Optional[str] = None
    http_port: Optional[int] = None
    mqtt_port: Optional[int] = None
    wifi_ap_ip: Optional[str] = None
    location: Optional[str] = None
    is_enabled: Optional[bool] = None


class BrokerSettingsUpdate(BaseModel):
    broker: str
    port: int = 1883
    user: Optional[str] = None
    passkey: Optional[str] = None


# ---------------------------------------------------------------------------
# Seeding Helper
# ---------------------------------------------------------------------------

def ensure_default_gateways(db: Session):
    """Seed default edge gateways if table is currently empty."""
    try:
        count = db.query(EdgeGateway).count()
        if count == 0:
            logger.info("[Infrastructure] Seeding default edge gateways (cmf-25 and cmf-24)...")
            defaults = [
                EdgeGateway(
                    gateway_id="cmf-25",
                    name="Data Aggregator 1 (cmf-25)",
                    role="secondary",
                    host="172.18.101.64",
                    http_port=8000,
                    mqtt_port=1883,
                    wifi_ap_ip="10.42.0.1",
                    location=None,
                    is_enabled=True,
                    created_at=datetime.now(timezone.utc),
                    updated_at=datetime.now(timezone.utc),
                ),
                EdgeGateway(
                    gateway_id="cmf-24",
                    name="Data Aggregator 2 (cmf-24)",
                    role="secondary",
                    host="172.18.100.206",
                    http_port=8000,
                    mqtt_port=1883,
                    wifi_ap_ip="192.168.68.53",
                    location=None,
                    is_enabled=True,
                    created_at=datetime.now(timezone.utc),
                    updated_at=datetime.now(timezone.utc),
                ),
            ]
            for g in defaults:
                db.add(g)
            db.commit()
    except Exception as e:
        logger.warning(f"[Infrastructure] Default gateways seeding note: {e}")


# ---------------------------------------------------------------------------
# Diagnostic Socket & HTTP Probes
# ---------------------------------------------------------------------------

def check_tcp_port(host: str, port: int, timeout: float = 1.0) -> Dict[str, Any]:
    """Check TCP connectivity and measure socket connection latency."""
    t0 = time.perf_counter()
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(timeout)
    try:
        res = s.connect_ex((host, port))
        latency_ms = round((time.perf_counter() - t0) * 1000, 2)
        s.close()
        return {
            "open": res == 0,
            "latency_ms": latency_ms if res == 0 else None,
            "error": None if res == 0 else f"Err code {res}",
        }
    except Exception as e:
        return {
            "open": False,
            "latency_ms": None,
            "error": str(e),
        }
    finally:
        try:
            s.close()
        except Exception:
            pass


def check_http_endpoint(url: str, timeout: float = 1.2) -> Dict[str, Any]:
    """Check HTTP API endpoint and measure round-trip response time."""
    t0 = time.perf_counter()
    try:
        req = urllib.request.Request(
            url,
            headers={"User-Agent": "WVM-Backend-Monitor/2.0"}
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            latency_ms = round((time.perf_counter() - t0) * 1000, 2)
            is_online = resp.status in (200, 301, 302, 307, 308)
            return {
                "online": is_online,
                "status_code": resp.status,
                "latency_ms": latency_ms if is_online else None,
                "error": None,
            }
    except Exception as e:
        return {
            "online": False,
            "status_code": None,
            "latency_ms": None,
            "error": str(e),
        }


# ---------------------------------------------------------------------------
# Generic Edge Gateways CRUD Endpoints (Frontend Configurable)
# ---------------------------------------------------------------------------

@router.get("/gateways")
def list_edge_gateways(db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    """List all registered edge gateways from the database."""
    ensure_default_gateways(db)
    gateways = db.query(EdgeGateway).order_by(EdgeGateway.id.asc()).all()
    return [
        {
            "id": g.id,
            "gateway_id": g.gateway_id,
            "name": g.name,
            "role": g.role,
            "host": g.host,
            "http_port": g.http_port,
            "mqtt_port": g.mqtt_port,
            "wifi_ap_ip": g.wifi_ap_ip,
            "location": g.location,
            "is_enabled": g.is_enabled,
            "http_url": f"http://{g.host}:{g.http_port}",
            "ws_url": f"ws://{g.host}:{g.http_port}",
            "created_at": g.created_at.isoformat() if g.created_at else None,
            "updated_at": g.updated_at.isoformat() if g.updated_at else None,
        }
        for g in gateways
    ]


@router.post("/gateways")
def create_edge_gateway(payload: GatewayCreate, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Register a new edge gateway dynamically from the frontend."""
    ensure_default_gateways(db)
    gid = payload.gateway_id or payload.host.replace(".", "-")
    existing = db.query(EdgeGateway).filter(EdgeGateway.gateway_id == gid).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Gateway ID '{gid}' already exists.")

    new_gw = EdgeGateway(
        gateway_id=gid,
        name=payload.name,
        role=payload.role.lower(),
        host=payload.host.strip(),
        http_port=payload.http_port,
        mqtt_port=payload.mqtt_port,
        wifi_ap_ip=payload.wifi_ap_ip,
        location=payload.location,
        is_enabled=payload.is_enabled,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )
    db.add(new_gw)
    db.commit()
    db.refresh(new_gw)
    logger.info(f"[Infrastructure] Registered new Edge Gateway '{new_gw.name}' ({new_gw.host})")
    return {"status": "success", "message": f"Gateway '{new_gw.name}' registered successfully.", "gateway_id": new_gw.gateway_id}


@router.put("/gateways/{gateway_id}")
def update_edge_gateway(gateway_id: str, payload: GatewayUpdate, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Update any parameters of an edge gateway from the frontend."""
    gw = db.query(EdgeGateway).filter(EdgeGateway.gateway_id == gateway_id).first()
    if not gw:
        # Check by integer ID if passed
        if gateway_id.isdigit():
            gw = db.query(EdgeGateway).filter(EdgeGateway.id == int(gateway_id)).first()
    if not gw:
        raise HTTPException(status_code=404, detail=f"Gateway '{gateway_id}' not found.")

    if payload.name is not None:
        gw.name = payload.name
    if payload.role is not None:
        gw.role = payload.role.lower()
    if payload.host is not None:
        gw.host = payload.host.strip()
    if payload.http_port is not None:
        gw.http_port = payload.http_port
    if payload.mqtt_port is not None:
        gw.mqtt_port = payload.mqtt_port
    if payload.wifi_ap_ip is not None:
        gw.wifi_ap_ip = payload.wifi_ap_ip
    if payload.location is not None:
        gw.location = payload.location
    if payload.is_enabled is not None:
        gw.is_enabled = payload.is_enabled

    gw.updated_at = datetime.now(timezone.utc)
    db.commit()
    logger.info(f"[Infrastructure] Updated Edge Gateway '{gw.name}' ({gw.host})")
    return {"status": "success", "message": f"Gateway '{gw.name}' updated successfully."}


@router.delete("/gateways/{gateway_id}")
def delete_edge_gateway(gateway_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Remove an edge gateway from the system."""
    gw = db.query(EdgeGateway).filter(EdgeGateway.gateway_id == gateway_id).first()
    if not gw and gateway_id.isdigit():
        gw = db.query(EdgeGateway).filter(EdgeGateway.id == int(gateway_id)).first()
    if not gw:
        raise HTTPException(status_code=404, detail=f"Gateway '{gateway_id}' not found.")

    name = gw.name
    db.delete(gw)
    db.commit()
    logger.info(f"[Infrastructure] Deleted Edge Gateway '{name}' ({gateway_id})")
    return {"status": "success", "message": f"Gateway '{name}' deleted."}


@router.post("/gateways/{gateway_id}/test")
def test_edge_gateway(gateway_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Test live connectivity (HTTP & TCP) to a specific edge gateway."""
    gw = db.query(EdgeGateway).filter(EdgeGateway.gateway_id == gateway_id).first()
    if not gw and gateway_id.isdigit():
        gw = db.query(EdgeGateway).filter(EdgeGateway.id == int(gateway_id)).first()
    if not gw:
        raise HTTPException(status_code=404, detail=f"Gateway '{gateway_id}' not found.")

    http_check = check_http_endpoint(f"http://{gw.host}:{gw.http_port}/docs", timeout=1.5)
    mqtt_check = check_tcp_port(gw.host, gw.mqtt_port, timeout=1.0)
    return {
        "gateway_id": gw.gateway_id,
        "name": gw.name,
        "host": gw.host,
        "http_port": gw.http_port,
        "mqtt_port": gw.mqtt_port,
        "http_online": http_check["online"],
        "http_latency_ms": http_check["latency_ms"],
        "mqtt_online": mqtt_check["open"],
        "mqtt_latency_ms": mqtt_check["latency_ms"],
        "overall_status": "online" if (http_check["online"] and mqtt_check["open"]) else ("degraded" if (http_check["online"] or mqtt_check["open"]) else "offline"),
    }


# ---------------------------------------------------------------------------
# Dynamic Infrastructure Status (Queries All Registered Gateways)
# ---------------------------------------------------------------------------

def _fetch_gateway_fleet_and_health(host: str, http_port: int, timeout: float = 1.2) -> Dict[str, Any]:
    """Query edge aggregator /devices/ endpoint for both HTTP RTT and locally attached sensors."""
    t0 = time.perf_counter()
    try:
        req = urllib.request.Request(
            f"http://{host}:{http_port}/devices/",
            headers={"User-Agent": "WVM-Backend-Monitor/2.0"}
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            latency_ms = round((time.perf_counter() - t0) * 1000, 2)
            body = resp.read().decode("utf-8", errors="ignore")
            items = json.loads(body) if body else []
            local_nodes = [
                n for n in (items if isinstance(items, list) else [])
                if n.get("online", False) and n.get("local_subnet", False)
            ]
            return {
                "online": resp.status == 200,
                "latency_ms": latency_ms,
                "attached_nodes": local_nodes,
            }
    except Exception:
        http_check = check_http_endpoint(f"http://{host}:{http_port}/docs", timeout=timeout)
        return {
            "online": http_check["online"],
            "latency_ms": http_check["latency_ms"],
            "attached_nodes": [],
        }


def _probe_single_gateway(
    gw_info: Dict[str, Any],
    bridge_reports: Dict[str, Any],
    broker_host: str,
    discovered_map: Dict[str, Dict[str, Any]],
) -> Dict[str, Any]:
    """Test HTTP, local Mosquitto bridge, and attached subnet sensors for a single gateway."""
    if not gw_info.get("is_enabled", True):
        return {
            "id": gw_info["gateway_id"],
            "name": gw_info["name"],
            "role": gw_info["role"],
            "host": gw_info["host"],
            "location": gw_info.get("location") or "",
            "wifi_ap_ip": gw_info.get("wifi_ap_ip") or "10.42.0.1",
            "http_url": f"http://{gw_info['host']}:{gw_info['http_port']}",
            "http_online": False,
            "http_latency_ms": None,
            "mqtt_port": gw_info["mqtt_port"],
            "mqtt_online": False,
            "mqtt_latency_ms": None,
            "bridge_status": "disabled",
            "overall_status": "disabled",
            "attached_nodes": [],
            "attached_node_count": 0,
        }

    fleet_check = _fetch_gateway_fleet_and_health(gw_info["host"], gw_info["http_port"], timeout=1.2)
    mqtt_check = check_tcp_port(gw_info["host"], gw_info["mqtt_port"], timeout=1.0)

    is_broker_host = (gw_info["host"] == broker_host)
    bridge_info = bridge_reports.get(gw_info["gateway_id"])
    if is_broker_host:
        bridge_state = "primary_broker"
    elif bridge_info is not None:
        bridge_state = "active" if bridge_info.get("online") else "disconnected"
    elif mqtt_check["open"]:
        bridge_state = "active"
    else:
        bridge_state = "disconnected"

    http_online = fleet_check["online"]
    is_online = http_online and mqtt_check["open"]
    is_degraded = (http_online or mqtt_check["open"]) and not is_online
    overall_status = "online" if is_online else ("degraded" if is_degraded else "offline")

    best_latency = fleet_check["latency_ms"] if http_online else (mqtt_check["latency_ms"] if mqtt_check["open"] else None)

    enriched_nodes = []
    for node in fleet_check.get("attached_nodes", []):
        dev_id = node.get("device_id")
        scanner_info = discovered_map.get(dev_id, {})
        enriched_nodes.append({
            "device_id": dev_id,
            "ip": node.get("ip") or scanner_info.get("ip"),
            "state": node.get("state") or scanner_info.get("state") or "ONLINE",
            "rssi": node.get("rssi") if node.get("rssi") is not None else scanner_info.get("rssi"),
            "firmware": scanner_info.get("firmware") or node.get("firmware") or "",
            "online": True,
        })

    return {
        "id": gw_info["gateway_id"],
        "name": gw_info["name"],
        "role": gw_info["role"],
        "host": gw_info["host"],
        "location": gw_info.get("location") or "",
        "wifi_ap_ip": gw_info.get("wifi_ap_ip") or "10.42.0.1",
        "http_url": f"http://{gw_info['host']}:{gw_info['http_port']}",
        "http_online": http_online,
        "http_latency_ms": fleet_check["latency_ms"],
        "mqtt_port": gw_info["mqtt_port"],
        "mqtt_online": mqtt_check["open"],
        "mqtt_latency_ms": mqtt_check["latency_ms"],
        "latency_ms": best_latency,
        "bridge_status": bridge_state,
        "overall_status": overall_status,
        "attached_nodes": enriched_nodes,
        "attached_node_count": len(enriched_nodes),
    }


@router.get("/status")
def get_infrastructure_status(db: Session = Depends(get_db)) -> Dict[str, Any]:
    """
    Comprehensive infrastructure telemetry and diagnostics endpoint.
    Dynamically tests all registered edge gateways in DB, Mosquitto LAN bridges, and TimescaleDB in parallel.
    """
    ensure_default_gateways(db)
    gateways = db.query(EdgeGateway).order_by(EdgeGateway.id.asc()).all()

    zones_by_gw: Dict[str, List[str]] = {}
    for z in db.query(PhysicalLocation).order_by(PhysicalLocation.id.asc()).all():
        if z.aggregator_id and z.name:
            zones_by_gw.setdefault(z.aggregator_id, []).append(z.name)

    # Snapshot data for thread safety
    gw_snapshots = [
        {
            "gateway_id": g.gateway_id,
            "name": g.name,
            "role": g.role,
            "host": g.host,
            "http_port": g.http_port,
            "mqtt_port": g.mqtt_port,
            "wifi_ap_ip": g.wifi_ap_ip,
            "location": ", ".join(zones_by_gw.get(g.gateway_id, [])) or (
                "" if g.location in ("Physical Bay 1", "Physical Bay 2") else (g.location or "")
            ),
            "is_enabled": g.is_enabled,
        }
        for g in gateways
    ]

    scanner = get_scanner()
    bridge_reports = scanner.get_bridge_statuses()
    discovered_nodes = scanner.get_discovered_nodes()

    # Dynamic DB host and database name from SQLAlchemy engine
    try:
        db_host = f"{engine.url.host}:{engine.url.port}" if engine.url.port else str(engine.url.host or "127.0.0.1")
        db_name = str(engine.url.database or "wvm_vibration_db")
    except Exception:
        db_host = "172.18.7.91:5432"
        db_name = "wvm_vibration_db"

    def check_db() -> Dict[str, Any]:
        res: Dict[str, Any] = {
            "host": db_host,
            "database": db_name,
            "status": "offline",
            "latency_ms": None,
            "timescaledb": False,
            "error": None,
        }
        t0_db = time.perf_counter()
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
                res["latency_ms"] = round((time.perf_counter() - t0_db) * 1000, 2)
                res["status"] = "healthy"
                try:
                    ht_check = conn.execute(text(
                        "SELECT count(*) FROM timescaledb_information.hypertables WHERE hypertable_name = 'trend_metric'"
                    )).scalar()
                    res["timescaledb"] = bool(ht_check and ht_check > 0)
                except Exception:
                    res["timescaledb"] = False
        except Exception as e:
            res["error"] = str(e)
            logger.warning(f"[Infrastructure] DB health check failed: {e}")
        return res

    def check_broker() -> Dict[str, Any]:
        return check_tcp_port(scanner.broker, scanner.port, timeout=1.0)

    # Execute DB, Broker, and all Gateway probes in parallel
    discovered_map = {n.get("device_id"): n for n in discovered_nodes if n.get("device_id")}
    with ThreadPoolExecutor(max_workers=8) as executor:
        future_db = executor.submit(check_db)
        future_broker = executor.submit(check_broker)
        futures_gw = [
            executor.submit(_probe_single_gateway, gw, bridge_reports, scanner.broker, discovered_map)
            for gw in gw_snapshots
        ]

        db_status = future_db.result()
        broker_check = future_broker.result()
        aggregators_result = [f.result() for f in futures_gw]

    total_aggregators = len(aggregators_result)
    online_aggregators = sum(1 for a in aggregators_result if a["overall_status"] == "online")

    broker_result = {
        "host": f"{scanner.broker}:{scanner.port}",
        "primary_host": scanner.broker,
        "primary_port": scanner.port,
        "backend_client_connected": scanner.is_connected,
        "socket_open": broker_check["open"],
        "latency_ms": broker_check["latency_ms"] if broker_check["open"] else None,
        "bridge_count": len([a for a in aggregators_result if a["bridge_status"] != "primary_broker"]),
        "active_bridges": len([a for a in aggregators_result if a["bridge_status"] == "active"]),
        "bridge_reports": bridge_reports,
        "status": "connected" if (scanner.is_connected and broker_check["open"]) else "disconnected",
    }

    # Overall Health Assessment
    is_fully_healthy = (
        db_status["status"] == "healthy"
        and broker_result["status"] == "connected"
        and online_aggregators == total_aggregators
    )
    is_degraded = (
        db_status["status"] == "healthy"
        and (broker_result["status"] == "connected" or online_aggregators > 0)
    )

    system_status = "healthy" if is_fully_healthy else ("degraded" if is_degraded else "critical")

    return {
        "system_status": system_status,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "total_aggregators": total_aggregators,
            "online_aggregators": online_aggregators,
            "active_sensor_nodes": len(discovered_nodes),
            "db_healthy": db_status["status"] == "healthy",
            "broker_healthy": broker_result["status"] == "connected",
        },
        "database": db_status,
        "broker": broker_result,
        "aggregators": aggregators_result,
        "discovered_nodes": discovered_nodes,
    }


@router.get("/ping")
def ping_infrastructure() -> Dict[str, Any]:
    """Lightweight 1-line health probe."""
    scanner = get_scanner()
    return {
        "status": "ok",
        "mqtt_connected": scanner.is_connected,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
