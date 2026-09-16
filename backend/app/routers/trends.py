from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.db import get_db
from app.models.models import Checkpoint as CheckpointModel

router = APIRouter(prefix="/trends", tags=["trends"])


@router.get("/checkpoint/{checkpoint_id}")
def get_checkpoint_trends(
    checkpoint_id: int,
    db: Session = Depends(get_db)
):
    """
    Retrieve statistical metrics for a checkpoint session directly from the checkpoint record.
    """
    cp = db.query(CheckpointModel).filter(CheckpointModel.id == checkpoint_id).first()
    if not cp:
        raise HTTPException(status_code=404, detail="Checkpoint not found")
    return [{
        "checkpoint_id": cp.id,
        "timestamp": cp.end or cp.start,
        "axis": cp.axis or "Z",
        "accel_rms": cp.accel_rms,
        "accel_peak": cp.accel_peak,
        "accel_p2p": cp.accel_p2p,
        "crest_factor": cp.crest_factor,
        "kurtosis": cp.kurtosis,
        "velocity_rms": cp.velocity_rms,
        "iso_zone": cp.iso_zone or "A"
    }]


@router.get("/master/{master_id}")
def get_master_checkpoints_trend(
    master_id: int,
    limit: int = Query(100, le=1000),
    db: Session = Depends(get_db)
):
    """
    Retrieve historical trend across checkpoints over time for a sensor checkpoint.
    """
    checkpoints = db.query(CheckpointModel).filter(
        CheckpointModel.master_id == master_id,
        CheckpointModel.accel_rms.isnot(None)
    ).order_by(CheckpointModel.id.asc()).limit(limit).all()
    return [{
        "checkpoint_id": cp.id,
        "timestamp": cp.end or cp.start,
        "axis": cp.axis or "Z",
        "accel_rms": cp.accel_rms,
        "accel_peak": cp.accel_peak,
        "accel_p2p": cp.accel_p2p,
        "crest_factor": cp.crest_factor,
        "kurtosis": cp.kurtosis,
        "velocity_rms": cp.velocity_rms,
        "iso_zone": cp.iso_zone or "A"
    } for cp in checkpoints]


@router.get("/summary/{checkpoint_id}")
def get_checkpoint_summary(checkpoint_id: int, db: Session = Depends(get_db)):
    """
    Get summary statistics and overall ISO 10816 health status for a checkpoint.
    """
    cp = db.query(CheckpointModel).filter(CheckpointModel.id == checkpoint_id).first()
    if not cp or cp.accel_rms is None:
        raise HTTPException(status_code=404, detail="No metrics found for this checkpoint")
        
    zone = cp.iso_zone or "A"
    return {
        "checkpoint_id": checkpoint_id,
        "total_seconds": cp.duration or 5.0,
        "mean_accel_rms": cp.accel_rms,
        "max_accel_rms": cp.accel_rms,
        "mean_accel_peak": cp.accel_peak,
        "max_accel_peak": cp.accel_peak,
        "mean_velocity_rms": cp.velocity_rms,
        "max_velocity_rms": cp.velocity_rms,
        "mean_kurtosis": cp.kurtosis,
        "mean_crest_factor": cp.crest_factor,
        "dominant_iso_zone": zone,
        "alarm_status": "OK" if zone in ("A", "B") else ("WARNING" if zone == "C" else "CRITICAL")
    }
