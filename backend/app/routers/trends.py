import math
from typing import List, Optional, Dict, Any
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.db import get_db
from app.models.models import Checkpoint as CheckpointModel, MasterTable as MasterTableModel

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
    ts = cp.start or cp.end
    return [{
        "checkpoint_id": cp.id,
        "master_id": cp.master_id,
        "timestamp": ts.isoformat() if ts else None,
        "axis": (cp.axis or "Z").upper(),
        "accel_rms": cp.accel_rms,
        "accel_peak": cp.accel_peak,
        "accel_p2p": cp.accel_p2p,
        "crest_factor": cp.crest_factor,
        "kurtosis": cp.kurtosis,
        "velocity_rms": cp.velocity_rms,
        "iso_zone": cp.iso_zone or "A",
        "is_base": bool(cp.is_base),
        "trigger_type": cp.trigger_type or "interval",
        "name": cp.name
    }]


@router.get("/master/{master_id}")
def get_master_checkpoints_trend(
    master_id: int,
    axis: Optional[str] = Query(None),
    trigger_type: Optional[str] = Query(None),
    days: Optional[int] = Query(None),
    limit: int = Query(1000, le=5000),
    db: Session = Depends(get_db)
):
    """
    Retrieve historical trend across checkpoints over time for a sensor checkpoint.
    """
    query = db.query(CheckpointModel).filter(
        CheckpointModel.master_id == master_id,
        CheckpointModel.accel_rms.isnot(None)
    )
    if axis and axis.upper() != "ALL":
        query = query.filter(CheckpointModel.axis.ilike(axis.strip()))
    if trigger_type and trigger_type.lower() != "all":
        query = query.filter(CheckpointModel.trigger_type == trigger_type.lower().strip())
    if days and days > 0:
        cutoff = datetime.now() - timedelta(days=days)
        query = query.filter(CheckpointModel.start >= cutoff)

    checkpoints = query.order_by(CheckpointModel.start.asc(), CheckpointModel.id.asc()).limit(limit).all()
    
    return [{
        "checkpoint_id": cp.id,
        "master_id": cp.master_id,
        "timestamp": (cp.start or cp.end).isoformat() if (cp.start or cp.end) else None,
        "axis": (cp.axis or "Z").upper(),
        "accel_rms": cp.accel_rms,
        "accel_peak": cp.accel_peak,
        "accel_p2p": cp.accel_p2p,
        "crest_factor": cp.crest_factor,
        "kurtosis": cp.kurtosis,
        "velocity_rms": cp.velocity_rms,
        "iso_zone": cp.iso_zone or "A",
        "is_base": bool(cp.is_base),
        "trigger_type": cp.trigger_type or "interval",
        "name": cp.name
    } for cp in checkpoints]


@router.get("/machine/{machine_id}")
def get_machine_checkpoints_trend(
    machine_id: int,
    master_id: Optional[int] = Query(None),
    axis: Optional[str] = Query(None),
    trigger_type: Optional[str] = Query(None),
    days: Optional[int] = Query(None),
    limit: int = Query(1000, le=5000),
    db: Session = Depends(get_db)
):
    """
    Retrieve historical trend across all sensors mapped to a machine.
    """
    query = db.query(CheckpointModel, MasterTableModel.measurement_point).join(
        MasterTableModel, CheckpointModel.master_id == MasterTableModel.id
    ).filter(
        MasterTableModel.machine_id == machine_id,
        CheckpointModel.accel_rms.isnot(None)
    )
    
    if master_id:
        query = query.filter(CheckpointModel.master_id == master_id)
    if axis and axis.upper() != "ALL":
        query = query.filter(CheckpointModel.axis.ilike(axis.strip()))
    if trigger_type and trigger_type.lower() != "all":
        query = query.filter(CheckpointModel.trigger_type == trigger_type.lower().strip())
    if days and days > 0:
        cutoff = datetime.now() - timedelta(days=days)
        query = query.filter(CheckpointModel.start >= cutoff)
        
    records = query.order_by(CheckpointModel.start.asc(), CheckpointModel.id.asc()).limit(limit).all()
    
    return [{
        "checkpoint_id": cp.id,
        "master_id": cp.master_id,
        "sensor_name": mp or f"Point #{cp.master_id}",
        "timestamp": (cp.start or cp.end).isoformat() if (cp.start or cp.end) else None,
        "axis": (cp.axis or "Z").upper(),
        "accel_rms": cp.accel_rms,
        "accel_peak": cp.accel_peak,
        "accel_p2p": cp.accel_p2p,
        "crest_factor": cp.crest_factor,
        "kurtosis": cp.kurtosis,
        "velocity_rms": cp.velocity_rms,
        "iso_zone": cp.iso_zone or "A",
        "is_base": bool(cp.is_base),
        "trigger_type": cp.trigger_type or "interval",
        "name": cp.name
    } for cp, mp in records]


@router.get("/machine/{machine_id}/summary")
def get_machine_trends_summary(
    machine_id: int,
    master_id: Optional[int] = Query(None),
    axis: Optional[str] = Query(None),
    trigger_type: Optional[str] = Query(None),
    days: Optional[int] = Query(30),
    db: Session = Depends(get_db)
):
    """
    Aggregates statistical health, ISO zones, baseline comparison, and linear prognostic regression.
    """
    from sqlalchemy import func

    # Trigger counts for the machine/master
    count_q = db.query(CheckpointModel.trigger_type, func.count(CheckpointModel.id)).join(
        MasterTableModel, CheckpointModel.master_id == MasterTableModel.id
    ).filter(
        MasterTableModel.machine_id == machine_id,
        CheckpointModel.accel_rms.isnot(None)
    )
    if master_id:
        count_q = count_q.filter(CheckpointModel.master_id == master_id)
    if days and days > 0:
        cutoff = datetime.now() - timedelta(days=days)
        count_q = count_q.filter(CheckpointModel.start >= cutoff)
    raw_counts = dict(count_q.group_by(CheckpointModel.trigger_type).all())
    trigger_counts = {
        "all": sum(raw_counts.values()),
        "idle": raw_counts.get("idle", 0),
        "interval": raw_counts.get("interval", 0),
        "manual": raw_counts.get("manual", 0),
    }

    query = db.query(CheckpointModel).join(
        MasterTableModel, CheckpointModel.master_id == MasterTableModel.id
    ).filter(
        MasterTableModel.machine_id == machine_id,
        CheckpointModel.accel_rms.isnot(None)
    )
    if master_id:
        query = query.filter(CheckpointModel.master_id == master_id)
    if axis and axis.upper() != "ALL":
        query = query.filter(CheckpointModel.axis.ilike(axis.strip()))
    if trigger_type and trigger_type.lower() != "all":
        query = query.filter(CheckpointModel.trigger_type.ilike(trigger_type.lower().strip()))
    if days and days > 0:
        cutoff = datetime.now() - timedelta(days=days)
        query = query.filter(CheckpointModel.start >= cutoff)
        
    checkpoints = query.order_by(CheckpointModel.start.asc()).all()
    
    if not checkpoints:
        return {
            "total_points": 0,
            "trigger_counts": trigger_counts,
            "latest_timestamp": None,
            "current_velocity_rms": None,
            "current_accel_rms": None,
            "current_iso_zone": "A",
            "baseline_velocity_rms": None,
            "baseline_accel_rms": None,
            "velocity_slope_per_day": 0.0,
            "projected_days_to_alert": None,
            "mean_kurtosis": 3.0,
            "peak_crest_factor": 1.41
        }

    latest = checkpoints[-1]
    
    # Baseline capture if flagged
    base_cp = next((c for c in reversed(checkpoints) if c.is_base), None)
    
    # Linear Regression & SPC on Velocity RMS over time
    slope_per_day = 0.0
    projected_days = None
    r_squared = 0.0
    degradation_mode = "stable"
    regression_t0 = None
    regression_intercept = None
    stat_limit_2sigma = None
    stat_limit_baseline_50pct = None
    mean_v = 0.0
    std_v = 0.0
    
    valid_points = [
        (c.start.timestamp(), c.velocity_rms or 0.0)
        for c in checkpoints
        if c.start and c.velocity_rms is not None
    ]
    
    if valid_points:
        ys = [p[1] for p in valid_points]
        mean_v = sum(ys) / len(ys)
        if len(ys) > 1:
            var_v = sum((y - mean_v) ** 2 for y in ys) / (len(ys) - 1)
            std_v = math.sqrt(var_v)
            stat_limit_2sigma = round(mean_v + 2.0 * std_v, 2)
        else:
            stat_limit_2sigma = round(mean_v * 1.5, 2)
            
        if base_cp and base_cp.velocity_rms:
            stat_limit_baseline_50pct = round(base_cp.velocity_rms * 1.5, 2)

    if len(valid_points) >= 3:
        t0 = valid_points[0][0]
        regression_t0 = t0
        # x in days from start
        xs = [(p[0] - t0) / 86400.0 for p in valid_points]
        ys = [p[1] for p in valid_points]
        x_mean = sum(xs) / len(xs)
        y_mean = sum(ys) / len(ys)
        denom = sum((x - x_mean) ** 2 for x in xs)
        if denom > 1e-6:
            slope = sum((x - x_mean) * (y - y_mean) for x, y in zip(xs, ys)) / denom
            slope_per_day = round(float(slope), 5)
            regression_intercept = round(y_mean - slope * x_mean, 5)
            
            # Compute R^2 goodness of fit
            ss_tot = sum((y - y_mean) ** 2 for y in ys)
            ss_res = sum((y - (regression_intercept + slope * x)) ** 2 for x, y in zip(xs, ys))
            if ss_tot > 1e-6:
                r_squared = round(max(0.0, min(1.0, 1.0 - (ss_res / ss_tot))), 2)

            curr_v = latest.velocity_rms or y_mean
            ZONE_C_ALERT_MM_S = 4.5
            if slope_per_day > 0.0001 and curr_v < ZONE_C_ALERT_MM_S:
                projected_days = round((ZONE_C_ALERT_MM_S - curr_v) / slope_per_day, 1)

            # Detect degradation mode (Accelerated vs Linear vs Stable)
            if len(valid_points) >= 6:
                mid = len(valid_points) // 2
                xs1, ys1 = xs[:mid], ys[:mid]
                xs2, ys2 = xs[mid:], ys[mid:]
                x1_m, y1_m = sum(xs1)/len(xs1), sum(ys1)/len(ys1)
                x2_m, y2_m = sum(xs2)/len(xs2), sum(ys2)/len(ys2)
                d1 = sum((x - x1_m)**2 for x in xs1)
                d2 = sum((x - x2_m)**2 for x in xs2)
                s1 = sum((x - x1_m)*(y - y1_m) for x, y in zip(xs1, ys1)) / d1 if d1 > 1e-6 else 0
                s2 = sum((x - x2_m)*(y - y2_m) for x, y in zip(xs2, ys2)) / d2 if d2 > 1e-6 else 0
                
                if s2 > 1.7 * max(0.005, s1) and s2 > 0.02:
                    degradation_mode = "accelerated"
                elif slope_per_day > 0.005:
                    degradation_mode = "linear"
                else:
                    degradation_mode = "stable"
            elif slope_per_day > 0.01:
                degradation_mode = "linear"
            else:
                degradation_mode = "stable"

    kurtoses = [c.kurtosis for c in checkpoints if c.kurtosis is not None]
    crest_factors = [c.crest_factor for c in checkpoints if c.crest_factor is not None]

    return {
        "total_points": len(checkpoints),
        "trigger_counts": trigger_counts,
        "latest_timestamp": (latest.start or latest.end).isoformat() if (latest.start or latest.end) else None,
        "current_velocity_rms": latest.velocity_rms,
        "current_accel_rms": latest.accel_rms,
        "current_iso_zone": latest.iso_zone or "A",
        "baseline_velocity_rms": base_cp.velocity_rms if base_cp else None,
        "baseline_accel_rms": base_cp.accel_rms if base_cp else None,
        "velocity_slope_per_day": slope_per_day,
        "projected_days_to_alert": projected_days,
        "degradation_mode": degradation_mode,
        "r_squared": r_squared,
        "stat_limit_2sigma": stat_limit_2sigma,
        "stat_limit_baseline_50pct": stat_limit_baseline_50pct,
        "mean_velocity_rms": round(mean_v, 2),
        "std_velocity_rms": round(std_v, 3),
        "regression_t0": regression_t0,
        "regression_intercept": regression_intercept,
        "mean_kurtosis": round(sum(kurtoses) / len(kurtoses), 2) if kurtoses else 3.0,
        "peak_crest_factor": round(max(crest_factors), 2) if crest_factors else 1.41
    }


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
