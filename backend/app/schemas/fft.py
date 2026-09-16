from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class FftPlotResponse(BaseModel):
    checkpoint_id: int
    axis: str
    sample_count: int
    rms: float
    dominant_frequency_hz: float
    dominant_amplitude: float
    sampling_rate_hz: float
    freq_min: float
    freq_max: float
    max_points: int
    point_count: int
    frequencies: List[float] = Field(description="Downsampled frequency bins (Hz)")
    magnitudes: List[float] = Field(description="Downsampled FFT magnitudes")
    unit: Optional[str] = "accel"
    rpm: Optional[float] = None
    defect_frequencies: Optional[Dict[str, Any]] = None


class TimeDomainPlotResponse(BaseModel):
    checkpoint_id: int
    axis: str
    point_count: int
    timestamps: List[str]
    values: List[float]
    sample_rate: Optional[float] = 26666.666
    rms: Optional[float] = None
    peak: Optional[float] = None
    p2p: Optional[float] = None
    crest_factor: Optional[float] = None
    kurtosis: Optional[float] = None
