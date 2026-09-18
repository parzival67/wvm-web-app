from typing import Optional
from pydantic import BaseModel, ConfigDict


class MasterTableBase(BaseModel):
    machine_id: int
    device_id: Optional[str] = None
    measurement_point: Optional[str] = None
    ball_circle_diameter: Optional[float] = None
    pitch_circle_diameter: Optional[float] = None
    no_of_balls: Optional[int] = None
    angle: Optional[float] = None
    rpm: Optional[float] = None
    sample_interval_sec: Optional[int] = 600
    sample_duration_sec: Optional[int] = 5
    measurement_axis: Optional[str] = "Z"
    accel_range_g: Optional[int] = 4


class MasterTableCreate(MasterTableBase):
    pass


class MasterTableUpdate(BaseModel):
    machine_id: Optional[int] = None
    device_id: Optional[str] = None
    measurement_point: Optional[str] = None
    ball_circle_diameter: Optional[float] = None
    pitch_circle_diameter: Optional[float] = None
    no_of_balls: Optional[int] = None
    angle: Optional[float] = None
    rpm: Optional[float] = None
    sample_interval_sec: Optional[int] = None
    sample_duration_sec: Optional[int] = None
    measurement_axis: Optional[str] = None
    accel_range_g: Optional[int] = None


class MasterTable(MasterTableBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

