from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class MachineBase(BaseModel):
    work_center_id: Optional[str] = None
    type: Optional[str] = None
    make: Optional[str] = None
    model: Optional[str] = None
    year_of_installation: Optional[int] = None
    cnc_controller: Optional[str] = None
    cnc_controller_service: Optional[str] = None
    remarks: Optional[str] = None
    calibration_date: Optional[datetime] = None
    calibration_due_date: Optional[datetime] = None
    password: Optional[str] = None
    user_id: Optional[int] = None
    grid_u: Optional[float] = None
    grid_v: Optional[float] = None


class MachineCreate(MachineBase):
    pass


class MachineUpdate(MachineBase):
    pass


class Machine(MachineBase):
    id: int
    model_config = ConfigDict(from_attributes=True)
