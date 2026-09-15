from typing import List, Optional
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class WaveformChunkBase(BaseModel):
    checkpoint_id: int
    axis: str
    start_time: datetime
    sample_rate: float
    sample_count: int
    sensitivity: float
    compression: str


class WaveformChunk(WaveformChunkBase):
    id: int
    model_config = ConfigDict(from_attributes=True)


class WaveformSamplesResponse(BaseModel):
    id: int
    checkpoint_id: int
    axis: str
    start_time: datetime
    sample_rate: float
    sample_count: int
    samples: List[float]
    metrics: Optional[dict] = None
