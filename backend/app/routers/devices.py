from typing import List, Dict, Any, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/devices", tags=["devices"])

# Global aggregator reference if running in edge daemon mode
aggregator_instance = None


def set_aggregator(aggregator):
    global aggregator_instance
    aggregator_instance = aggregator


class CommandRequest(BaseModel):
    command: str


class SchedulerConfigRequest(BaseModel):
    interval_seconds: Optional[int] = None
    sample_duration_seconds: Optional[int] = None
    measurement_axis: Optional[str] = None
    enabled: Optional[bool] = None


@router.get("/")
def list_fleet_devices() -> List[Dict[str, Any]]:
    """
    Get real-time fleet health and telemetry for discovered WVM sensor nodes.
    """
    if aggregator_instance:
        return aggregator_instance.get_fleet_status()
    # Mock / standard status when running decoupled
    return [
        {"device_id": "WVM_NODE_01", "ip": "172.18.101.101", "state": "ONLINE", "rssi": -58, "battery_v": 3.65, "last_seen": "2026-09-12T13:10:00Z"},
        {"device_id": "WVM_NODE_02", "ip": "172.18.101.102", "state": "ONLINE", "rssi": -62, "battery_v": 3.71, "last_seen": "2026-09-12T13:10:00Z"},
        {"device_id": "WVM_NODE_03", "ip": "172.18.101.103", "state": "ONLINE", "rssi": -55, "battery_v": 3.60, "last_seen": "2026-09-12T13:10:00Z"},
        {"device_id": "WVM_NODE_04", "ip": "172.18.101.104", "state": "ONLINE", "rssi": -70, "battery_v": 3.55, "last_seen": "2026-09-12T13:05:00Z"}
    ]


@router.get("/scheduler")
def get_scheduler_status() -> Dict[str, Any]:
    """
    Get current automated sampling scheduler configuration.
    """
    if aggregator_instance:
        return aggregator_instance.get_scheduler_status()
    return {
        "scheduler_enabled": True,
        "measurement_interval_seconds": 600,
        "sample_duration_seconds": 5,
        "measurement_axis": "Z",
        "seconds_to_next_cycle": 342,
        "active_measuring_nodes": 4
    }


@router.post("/scheduler/trigger")
def trigger_immediate_sampling():
    """
    Manually trigger an immediate sample burst across all connected nodes.
    """
    if aggregator_instance:
        aggregator_instance.trigger_all_nodes_now()
        return {"status": "triggered_sampling_cycle", "mode": "hardware_broadcast"}
    return {"status": "triggered_sampling_cycle", "mode": "simulated_burst", "message": "Manual burst triggered successfully"}
