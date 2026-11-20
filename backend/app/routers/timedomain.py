import zlib
import numpy as np
from datetime import datetime, timedelta
from typing import Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.models import (
    Checkpoint as CheckpointModel,
    WaveformChunk as WaveformChunkModel,
    Record as RecordModel
)
from app.schemas.fft import TimeDomainPlotResponse
from app.services.signal_processing import compute_time_domain_metrics

router = APIRouter(prefix="/timedomain", tags=["timedomain"])

SAMPLING_RATE_DEFAULT = 26666.666


def fetch_axis_waveform(
    db: Session, 
    checkpoint_id: int, 
    axis: str
) -> Tuple[np.ndarray, float, Optional[datetime]]:
    norm_axis = axis.strip().upper()

    # 1. Check WaveformChunk
    chunks = db.query(WaveformChunkModel).filter(
        WaveformChunkModel.checkpoint_id == checkpoint_id,
        WaveformChunkModel.axis == norm_axis
    ).order_by(WaveformChunkModel.start_time.asc()).all()

    if chunks:
        sample_arrays = []
        sample_rate = chunks[0].sample_rate or SAMPLING_RATE_DEFAULT
        start_time = chunks[0].start_time
        for chunk in chunks:
            try:
                raw_bytes = zlib.decompress(chunk.raw_bytes)
                raw_int16 = np.frombuffer(raw_bytes, dtype=np.int16)
                samples = raw_int16.astype(np.float32) * float(chunk.sensitivity)
                sample_arrays.append(samples)
            except Exception:
                continue
        if sample_arrays:
            return np.concatenate(sample_arrays), sample_rate, start_time

    # 2. Check Record table
    axis_col = norm_axis.lower()
    if hasattr(RecordModel, axis_col):
        records = db.query(RecordModel.timestamp, getattr(RecordModel, axis_col)).filter(
            RecordModel.checkpoint_id == checkpoint_id,
            getattr(RecordModel, axis_col).isnot(None)
        ).order_by(RecordModel.timestamp.asc()).all()
        if records:
            samples = np.array([r[1] for r in records], dtype=np.float32)
            start_time = records[0][0]
            return samples, SAMPLING_RATE_DEFAULT, start_time

    raise ValueError(f"No waveform records found for checkpoint {checkpoint_id} on axis {norm_axis}")


def min_max_downsample(
    samples: np.ndarray,
    sample_rate: float,
    start_sec: float,
    max_points: int = 2500
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Min-Max envelope downsampling that preserves all transient vibration peaks and shocks
    while reducing dense points to max_points.
    """
    N = len(samples)
    if N <= max_points or max_points < 4:
        times = start_sec + np.arange(N) / sample_rate
        return times, samples

    num_buckets = max_points // 2
    bucket_size = int(np.ceil(N / num_buckets))
    pad_len = bucket_size * num_buckets - N
    padded = np.pad(samples, (0, pad_len), mode='edge') if pad_len > 0 else samples
    reshaped = padded.reshape(num_buckets, bucket_size)

    argmins = np.argmin(reshaped, axis=1)
    argmaxs = np.argmax(reshaped, axis=1)

    bucket_offsets = np.arange(num_buckets) * bucket_size
    min_indices = bucket_offsets + argmins
    max_indices = bucket_offsets + argmaxs

    # Interleave preserving chronological sequence
    first = np.where(min_indices < max_indices, min_indices, max_indices)
    second = np.where(min_indices < max_indices, max_indices, min_indices)

    combined = np.empty((num_buckets, 2), dtype=np.int64)
    combined[:, 0] = first
    combined[:, 1] = second
    flat_indices = combined.ravel()
    flat_indices = flat_indices[flat_indices < N]

    times = start_sec + flat_indices / sample_rate
    return times, samples[flat_indices]


def compute_timedomain_plot_internal(
    db: Session,
    checkpoint_id: int,
    axis: str,
    max_points: int = 2500,
    start_sec: Optional[float] = None,
    end_sec: Optional[float] = None
) -> dict:
    if not isinstance(max_points, int):
        max_points = 2500
    samples, sample_rate, start_time = fetch_axis_waveform(db, checkpoint_id, axis)
    total_len = len(samples)
    if total_len == 0:
        raise ValueError("Waveform contains zero samples")

    total_duration_sec = total_len / sample_rate
    base_dt = start_time or datetime.now()

    # Determine whether user is requesting a zoomed interval or full session
    is_zoomed = start_sec is not None or end_sec is not None
    if is_zoomed:
        win_start = max(0.0, float(start_sec if start_sec is not None else 0.0))
        win_end = min(total_duration_sec, float(end_sec if end_sec is not None else total_duration_sec))
        if win_end <= win_start:
            win_end = min(total_duration_sec, win_start + 0.001)

        start_idx = int(np.floor(win_start * sample_rate))
        end_idx = int(np.ceil(win_end * sample_rate))
        start_idx = max(0, min(start_idx, total_len - 1))
        end_idx = max(start_idx + 1, min(end_idx, total_len))

        sliced_samples = samples[start_idx:end_idx]
        actual_start_sec = start_idx / sample_rate
        actual_end_sec = end_idx / sample_rate
    else:
        sliced_samples = samples
        actual_start_sec = 0.0
        actual_end_sec = total_duration_sec

    # Dynamic downsampling: if sliced samples <= max_points, return full raw resolution
    window_samples = len(sliced_samples)
    is_raw_resolution = window_samples <= max_points

    if is_raw_resolution:
        down_times = actual_start_sec + np.arange(window_samples) / sample_rate
        down_samples = sliced_samples
    else:
        down_times, down_samples = min_max_downsample(
            sliced_samples, sample_rate, actual_start_sec, max_points
        )

    # Generate ISO timestamp strings
    timestamps = [
        (base_dt + timedelta(seconds=float(t_sec))).isoformat()
        for t_sec in down_times
    ]

    # Metrics computed on the active window
    metrics = compute_time_domain_metrics(sliced_samples, sample_rate)

    return {
        "checkpoint_id": checkpoint_id,
        "axis": axis.lower(),
        "point_count": len(down_samples),
        "timestamps": timestamps,
        "values": [round(float(v), 5) for v in down_samples],
        "times": [round(float(t), 6) for t in down_times],
        "sample_rate": sample_rate,
        "rms": metrics.get("accel_rms"),
        "peak": metrics.get("accel_peak"),
        "p2p": metrics.get("accel_p2p"),
        "crest_factor": metrics.get("crest_factor"),
        "kurtosis": metrics.get("kurtosis"),
        "total_session_duration": round(float(total_duration_sec), 5),
        "zoom_start_sec": round(float(actual_start_sec), 5),
        "zoom_end_sec": round(float(actual_end_sec), 5),
        "is_zoomed": is_zoomed,
        "is_raw_resolution": is_raw_resolution
    }


@router.get("/plot/{checkpoint_id}", response_model=TimeDomainPlotResponse)
def get_time_domain_plot(
    checkpoint_id: int,
    axis: str = Query("z", description="Axis to plot: x, y, or z"),
    max_points: int = Query(2500, ge=10, le=50000, description="Max points in the plot series"),
    start_sec: Optional[float] = Query(None, description="Zoom window start in seconds"),
    end_sec: Optional[float] = Query(None, description="Zoom window end in seconds"),
    db: Session = Depends(get_db)
):
    """
    Get dynamic downsampled time-domain vibration signal for plotting a single checkpoint axis.
    Supports zooming to sub-intervals with full raw fidelity or dynamic peak-preserving envelope.
    """
    if axis.lower() not in ("x", "y", "z"):
        if axis.upper() in ("ALL", "3-AXIS", "3AXIS", "A", "XYZ"):
            axis = "z"
        else:
            raise HTTPException(status_code=400, detail="Axis must be 'x', 'y', or 'z'")

    try:
        return compute_timedomain_plot_internal(
            db=db,
            checkpoint_id=checkpoint_id,
            axis=axis,
            max_points=max_points,
            start_sec=start_sec,
            end_sec=end_sec
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Time-domain plot failed: {str(e)}")


@router.get("/plot/recent-base/{master_id}", response_model=TimeDomainPlotResponse)
def get_recent_base_time_domain_plot(
    master_id: int,
    axis: str = Query("z", description="Axis to plot: x, y, or z"),
    max_points: int = Query(2500, ge=10, le=50000, description="Max points in the plot series"),
    start_sec: Optional[float] = Query(None, description="Zoom window start in seconds"),
    end_sec: Optional[float] = Query(None, description="Zoom window end in seconds"),
    db: Session = Depends(get_db)
):
    """
    Get dynamic downsampled time-domain vibration signal for the most recent baseline checkpoint (is_base=True)
    associated with the given master_id.
    """
    if axis.lower() not in ("x", "y", "z"):
        if axis.upper() in ("ALL", "3-AXIS", "3AXIS", "A", "XYZ"):
            axis = "z"
        else:
            raise HTTPException(status_code=400, detail="Axis must be 'x', 'y', or 'z'")

    base_checkpoint = (
        db.query(CheckpointModel)
        .filter(CheckpointModel.master_id == master_id, CheckpointModel.is_base == True)
        .order_by(CheckpointModel.start.desc())
        .first()
    )

    if not base_checkpoint:
        raise HTTPException(
            status_code=404,
            detail=f"No baseline checkpoint found for master_id={master_id}. Set a baseline checkpoint first."
        )

    try:
        return compute_timedomain_plot_internal(
            db=db,
            checkpoint_id=base_checkpoint.id,
            axis=axis,
            max_points=max_points,
            start_sec=start_sec,
            end_sec=end_sec
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Baseline time-domain plot failed: {str(e)}")
