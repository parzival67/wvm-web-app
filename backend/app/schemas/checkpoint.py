from typing import Optional, Any, Dict
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class CheckpointBase(BaseModel):
    master_id: int
    start: Optional[datetime] = None
    end: Optional[datetime] = None
    duration: Optional[float] = None
    is_base: Optional[bool] = False
    axis: Optional[str] = None
    accel_rms: Optional[float] = None
    accel_peak: Optional[float] = None
    accel_p2p: Optional[float] = None
    crest_factor: Optional[float] = None
    kurtosis: Optional[float] = None
    velocity_rms: Optional[float] = None
    iso_zone: Optional[str] = None
    trigger_type: Optional[str] = "interval"  # "interval", "threshold", "machining", "manual"
    trigger_details: Optional[Dict[str, Any]] = None
    name: Optional[str] = None


class CheckpointCreate(CheckpointBase):
    pass


class CheckpointUpdate(BaseModel):
    master_id: Optional[int] = None
    start: Optional[datetime] = None
    end: Optional[datetime] = None
    duration: Optional[float] = None
    is_base: Optional[bool] = None
    axis: Optional[str] = None
    accel_rms: Optional[float] = None
    accel_peak: Optional[float] = None
    accel_p2p: Optional[float] = None
    crest_factor: Optional[float] = None
    kurtosis: Optional[float] = None
    velocity_rms: Optional[float] = None
    iso_zone: Optional[str] = None
    trigger_type: Optional[str] = None
    trigger_details: Optional[Dict[str, Any]] = None
    name: Optional[str] = None


class Checkpoint(CheckpointBase):
    id: int
    model_config = ConfigDict(from_attributes=True)
