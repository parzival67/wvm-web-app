from typing import Optional
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class CheckpointBase(BaseModel):
    master_id: int
    start: Optional[datetime] = None
    end: Optional[datetime] = None
    duration: Optional[float] = None
    is_base: Optional[bool] = False


class CheckpointCreate(CheckpointBase):
    pass


class CheckpointUpdate(BaseModel):
    master_id: Optional[int] = None
    start: Optional[datetime] = None
    end: Optional[datetime] = None
    duration: Optional[float] = None
    is_base: Optional[bool] = None


class Checkpoint(CheckpointBase):
    id: int
    model_config = ConfigDict(from_attributes=True)
