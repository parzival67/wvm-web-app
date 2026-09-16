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


def compute_timedomain_plot_internal(
    db: Session,
    checkpoint_id: int,
    axis: str,
    max_points: int = 2000
) -> dict:
    if not isinstance(max_points, int):
        max_points = 2000
    samples, sample_rate, start_time = fetch_axis_waveform(db, checkpoint_id, axis)
    total_len = len(samples)
    if total_len == 0:
        raise ValueError("Waveform contains zero samples")

    base_dt = start_time or datetime.now()

    # Downsampling for responsive chart rendering
    if total_len <= max_points:
        indices = np.arange(total_len)
    else:
        # Uniform stride downsampling
        step = total_len / max_points
        indices = np.round(np.arange(0, total_len, step)).astype(int)
        indices = indices[indices < total_len]

    down_samples = samples[indices]

    # Generate ISO timestamp strings
    timestamps = [
        (base_dt + timedelta(seconds=float(idx) / sample_rate)).isoformat()
        for idx in indices
    ]

    metrics = compute_time_domain_metrics(samples, sample_rate)

    return {
        "checkpoint_id": checkpoint_id,
        "axis": axis.lower(),
        "point_count": len(down_samples),
        "timestamps": timestamps,
        "values": [round(float(v), 5) for v in down_samples],
        "sample_rate": sample_rate,
        "rms": metrics.get("accel_rms"),
        "peak": metrics.get("accel_peak"),
        "p2p": metrics.get("accel_p2p"),
        "crest_factor": metrics.get("crest_factor"),
        "kurtosis": metrics.get("kurtosis")
    }


@router.get("/plot/{checkpoint_id}", response_model=TimeDomainPlotResponse)
def get_time_domain_plot(
    checkpoint_id: int,
    axis: str = Query("z", description="Axis to plot: x, y, or z"),
    max_points: int = Query(2000, ge=10, le=20000, description="Max points in the plot series"),
    db: Session = Depends(get_db)
):
    """
    Get downsampled time-domain vibration signal for plotting a single checkpoint axis.
    """
    if axis.lower() not in ("x", "y", "z"):
        raise HTTPException(status_code=400, detail="Axis must be 'x', 'y', or 'z'")

    try:
        return compute_timedomain_plot_internal(
            db=db,
            checkpoint_id=checkpoint_id,
            axis=axis,
            max_points=max_points
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Time-domain plot failed: {str(e)}")


@router.get("/plot/recent-base/{master_id}", response_model=TimeDomainPlotResponse)
def get_recent_base_time_domain_plot(
    master_id: int,
    axis: str = Query("z", description="Axis to plot: x, y, or z"),
    max_points: int = Query(2000, ge=10, le=20000, description="Max points in the plot series"),
    db: Session = Depends(get_db)
):
    """
    Get downsampled time-domain vibration signal for the most recent baseline checkpoint (is_base=True)
    associated with the given master_id.
    """
    if axis.lower() not in ("x", "y", "z"):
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
            max_points=max_points
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Baseline time-domain plot failed: {str(e)}")
