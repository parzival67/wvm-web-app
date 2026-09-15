from typing import List, Optional, Dict, Any
from pydantic import BaseModel


class FFTRequest(BaseModel):
    chunk_id: Optional[int] = None
    checkpoint_id: Optional[int] = None
    axis: Optional[str] = "Z"
    window: Optional[str] = "hanning"  # hanning, hamming, blackman, flattop, rectangular
    unit: Optional[str] = "velocity"   # acceleration (g), velocity (mm/s), displacement (um)
    scale: Optional[str] = "linear"    # linear, log, db
    max_freq_hz: Optional[float] = 5000.0
    num_peaks: Optional[int] = 10


class PeakInfo(BaseModel):
    rank: int
    frequency_hz: float
    order: Optional[float] = None
    amplitude: float
    unit: str


class FFTResponse(BaseModel):
    frequencies: List[float]
    amplitudes: List[float]
    unit: str
    window: str
    scale: str
    nyquist_hz: float
    freq_resolution_hz: float
    dominant_peaks: List[PeakInfo]
    rpm: Optional[float] = None
    defect_frequencies: Optional[Dict[str, Any]] = None
    time_metrics: Optional[Dict[str, Any]] = None
