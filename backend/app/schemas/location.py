from typing import Optional
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class PhysicalLocationBase(BaseModel):
    name: str
    description: Optional[str] = None
    aggregator_id: Optional[str] = None
    aggregator_name: Optional[str] = None


class PhysicalLocationCreate(PhysicalLocationBase):
    pass


class PhysicalLocationUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    aggregator_id: Optional[str] = None
    aggregator_name: Optional[str] = None


class PhysicalLocationOut(PhysicalLocationBase):
    id: int
    machine_count: Optional[int] = 0
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
