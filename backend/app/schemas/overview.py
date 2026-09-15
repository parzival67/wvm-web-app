from typing import List, Optional, Dict, Any
from datetime import datetime
from pydantic import BaseModel


class ParameterState(BaseModel):
    actual_parameter_name: str
    internal_parameter_name: str
    parameter_value: Optional[float] = None
    parameter_state: str  # "OK", "WARNING", "CRITICAL", "DISCONNECTED"
    unit: str
    warning_limit: Optional[float] = None
    critical_limit: Optional[float] = None
    latest_update_time: Optional[datetime] = None


class OverviewMachine(BaseModel):
    machine_id: int
    machine_name: str
    machine_state: str  # "OK", "WARNING", "CRITICAL", "DISCONNECTED"
    grid_u: Optional[float] = None
    grid_v: Optional[float] = None
    make: Optional[str] = None
    model: Optional[str] = None
    type: Optional[str] = None
    latest_timestamp: Optional[datetime] = None
    parameters: List[ParameterState] = []
    latest_checkpoint_id: Optional[int] = None
    device_id: Optional[str] = None
    measurement_point: Optional[str] = None
    rpm: Optional[float] = None


class OverviewResponse(BaseModel):
    total_machines: int
    total_ok: int
    total_warning: int
    total_critical: int
    total_disconnected: int
    machines: List[OverviewMachine]
    timestamp: datetime

