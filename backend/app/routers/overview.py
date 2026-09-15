from datetime import datetime
from typing import Dict, List, Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.db import get_db
from app.models.models import Machine as MachineModel, MasterTable as MasterTableModel, Checkpoint as CheckpointModel, TrendMetric as TrendMetricModel
from app.schemas.overview import OverviewResponse, OverviewMachine, ParameterState

router = APIRouter(prefix="/overview", tags=["overview"])



@router.get("/")
def get_factory_overview(db: Session = Depends(get_db)):
    """
    Get aggregated overview of all machines for the 3D Isometric View (without line grouping).
    Calculates live state (OK, WARNING, CRITICAL, DISCONNECTED) from latest 1 Hz vibration metrics and ISO 10816.
    """
    machines = db.query(MachineModel).order_by(MachineModel.id.asc()).all()
    
    machine_list: List[Dict] = []
    total_ok = 0
    total_warning = 0
    total_critical = 0
    total_disconnected = 0
    
    for idx, machine in enumerate(machines):
        master = db.query(MasterTableModel).filter(MasterTableModel.machine_id == machine.id).first()
        latest_checkpoint = None
        latest_trend = None
        
        if master:
            latest_checkpoint = db.query(CheckpointModel).filter(CheckpointModel.master_id == master.id)\
                                  .order_by(CheckpointModel.id.desc()).first()
            if latest_checkpoint:
                latest_trend = db.query(TrendMetricModel).filter(TrendMetricModel.checkpoint_id == latest_checkpoint.id)\
                                 .order_by(TrendMetricModel.timestamp.desc()).first()
                                 
        params = []
        machine_state = "DISCONNECTED"
        latest_ts = None
        
        if latest_trend:
            latest_ts = latest_trend.timestamp
            
            # 1. Velocity RMS (ISO 10816)
            vel_state = "OK"
            if latest_trend.velocity_rms > 4.5:
                vel_state = "CRITICAL"
            elif latest_trend.velocity_rms > 2.8:
                vel_state = "WARNING"
                
            params.append({
                "actual_parameter_name": "Velocity RMS (ISO 10816)",
                "internal_parameter_name": "velocity_rms",
                "parameter_value": round(latest_trend.velocity_rms, 2),
                "parameter_state": vel_state,
                "unit": "mm/s",
                "warning_limit": 2.8,
                "critical_limit": 4.5,
                "latest_update_time": latest_ts
            })
            
            # 2. Accel Peak
            pk_state = "OK"
            if latest_trend.accel_peak > 8.0:
                pk_state = "CRITICAL"
            elif latest_trend.accel_peak > 4.5:
                pk_state = "WARNING"
                
            params.append({
                "actual_parameter_name": "Peak Acceleration",
                "internal_parameter_name": "accel_peak",
                "parameter_value": round(latest_trend.accel_peak, 2),
                "parameter_state": pk_state,
                "unit": "g",
                "warning_limit": 4.5,
                "critical_limit": 8.0,
                "latest_update_time": latest_ts
            })
            
            # 3. Kurtosis
            kurt_state = "OK"
            if latest_trend.kurtosis > 6.0:
                kurt_state = "CRITICAL"
            elif latest_trend.kurtosis > 4.0:
                kurt_state = "WARNING"
                
            params.append({
                "actual_parameter_name": "Kurtosis",
                "internal_parameter_name": "kurtosis",
                "parameter_value": round(latest_trend.kurtosis, 2),
                "parameter_state": kurt_state,
                "unit": "factor",
                "warning_limit": 4.0,
                "critical_limit": 6.0,
                "latest_update_time": latest_ts
            })
            
            # 4. Accel RMS
            params.append({
                "actual_parameter_name": "Acceleration RMS",
                "internal_parameter_name": "accel_rms",
                "parameter_value": round(latest_trend.accel_rms, 3),
                "parameter_state": "OK",
                "unit": "g",
                "warning_limit": 2.5,
                "critical_limit": 5.0,
                "latest_update_time": latest_ts
            })
            
            states = [p["parameter_state"] for p in params]
            if "CRITICAL" in states:
                machine_state = "CRITICAL"
            elif "WARNING" in states:
                machine_state = "WARNING"
            else:
                machine_state = "OK"
        else:
            machine_state = "DISCONNECTED"
            
        if machine_state == "OK":
            total_ok += 1
        elif machine_state == "WARNING":
            total_warning += 1
        elif machine_state == "CRITICAL":
            total_critical += 1
        else:
            total_disconnected += 1
            
        m_name = machine.model or machine.type or f"Machine #{machine.id}"
        
        # Grid coordinates
        grid_u = machine.grid_u if machine.grid_u is not None else (idx % 4) * 2.0
        grid_v = machine.grid_v if machine.grid_v is not None else (idx // 4) * 2.0
        
        machine_list.append({
            "machine_id": machine.id,
            "machine_name": m_name,
            "machine_state": machine_state,
            "grid_u": grid_u,
            "grid_v": grid_v,
            "make": machine.make,
            "model": machine.model,
            "type": machine.type,
            "latest_timestamp": latest_ts,
            "parameters": params,
            "latest_checkpoint_id": latest_checkpoint.id if latest_checkpoint else None,
            "device_id": master.device_id if master else None,
            "measurement_point": master.measurement_point if master else None,
            "rpm": master.rpm if master else None
        })
        
    return {
        "total_machines": len(machines),
        "total_ok": total_ok,
        "total_warning": total_warning,
        "total_critical": total_critical,
        "total_disconnected": total_disconnected,
        "machines": machine_list,
        "timestamp": datetime.utcnow()
    }
