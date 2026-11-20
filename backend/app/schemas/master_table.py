from typing import Optional
from pydantic import BaseModel, ConfigDict


class MasterTableBase(BaseModel):
    machine_id: int
    device_id: Optional[str] = None
    measurement_point: Optional[str] = None
    location: Optional[str] = None
    ball_circle_diameter: Optional[float] = None
    pitch_circle_diameter: Optional[float] = None
    no_of_balls: Optional[int] = None
    angle: Optional[float] = None
    rpm: Optional[float] = None
    sample_interval_sec: Optional[int] = 600
    sample_duration_sec: Optional[int] = 5
    measurement_axis: Optional[str] = "Z"
    accel_range_g: Optional[int] = 4

    # Triggering Configuration
    trigger_mode: Optional[str] = "interval"  # "interval", "threshold", "machining", "manual"
    state_node_id: Optional[str] = None
    state_node_channel: Optional[str] = "ch0"
    idle_current: Optional[float] = 3.0
    idle_tolerance_pct: Optional[float] = 10.0
    idle_dwell_sec: Optional[float] = 3.0
    idle_duration_sec: Optional[int] = 5
    idle_current_min: Optional[float] = 1.5
    idle_current_max: Optional[float] = 4.5
    cooldown_sec: Optional[int] = 300


class MasterTableCreate(MasterTableBase):
    pass


class MasterTableUpdate(BaseModel):
    machine_id: Optional[int] = None
    device_id: Optional[str] = None
    measurement_point: Optional[str] = None
    location: Optional[str] = None
    ball_circle_diameter: Optional[float] = None
    pitch_circle_diameter: Optional[float] = None
    no_of_balls: Optional[int] = None
    angle: Optional[float] = None
    rpm: Optional[float] = None
    sample_interval_sec: Optional[int] = None
    sample_duration_sec: Optional[int] = None
    measurement_axis: Optional[str] = None
    accel_range_g: Optional[int] = None
    trigger_mode: Optional[str] = None
    state_node_id: Optional[str] = None
    state_node_channel: Optional[str] = None
    idle_current: Optional[float] = None
    idle_tolerance_pct: Optional[float] = None
    idle_dwell_sec: Optional[float] = None
    idle_duration_sec: Optional[int] = None
    idle_current_min: Optional[float] = None
    idle_current_max: Optional[float] = None
    cooldown_sec: Optional[int] = None


class MasterTable(MasterTableBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

