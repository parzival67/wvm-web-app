from datetime import datetime
from typing import Dict, List, Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.db import get_db
from app.models.models import Machine as MachineModel, MasterTable as MasterTableModel, Checkpoint as CheckpointModel
from app.schemas.overview import OverviewResponse, OverviewMachine, ParameterState

router = APIRouter(prefix="/overview", tags=["overview"])



@router.get("/")
def get_factory_overview(db: Session = Depends(get_db)):
    """
    Get aggregated overview of all machines for the 3D Isometric View (without line grouping).
    Calculates live state (OK, WARNING, CRITICAL, DISCONNECTED) from latest checkpoint vibration metrics and ISO 10816.
    """
    machines = db.query(MachineModel).order_by(MachineModel.id.asc()).all()
    
    machine_list: List[Dict] = []
    total_ok = 0
    total_warning = 0
    total_critical = 0
    total_disconnected = 0
    
    for idx, machine in enumerate(machines):
        masters = db.query(MasterTableModel).filter(
            MasterTableModel.machine_id == machine.id
        ).order_by(MasterTableModel.id.asc()).all()
        
        sensors = []
        overall_machine_state = "DISCONNECTED"
        latest_machine_ts = None
        
        for master in masters:
            # Query the latest checkpoint with calculated telemetry metrics first
            latest_checkpoint = db.query(CheckpointModel).filter(
                CheckpointModel.master_id == master.id,
                CheckpointModel.accel_rms.isnot(None)
            ).order_by(CheckpointModel.id.desc()).first()

            # If no completed metric checkpoint exists, fall back to any latest checkpoint
            if not latest_checkpoint:
                latest_checkpoint = db.query(CheckpointModel).filter(
                    CheckpointModel.master_id == master.id
                ).order_by(CheckpointModel.id.desc()).first()

            params = []
            sensor_state = "DISCONNECTED"
            sensor_ts = None

            if latest_checkpoint:
                sensor_ts = latest_checkpoint.end or latest_checkpoint.start
                if sensor_ts and (latest_machine_ts is None or sensor_ts > latest_machine_ts):
                    latest_machine_ts = sensor_ts

            if latest_checkpoint and latest_checkpoint.accel_rms is not None:
                
                # 1. Velocity RMS (ISO 10816)
                vel_val = latest_checkpoint.velocity_rms or 0.0
                vel_state = "OK"
                if vel_val > 4.5:
                    vel_state = "CRITICAL"
                elif vel_val > 2.8:
                    vel_state = "WARNING"
                    
                params.append({
                    "actual_parameter_name": "Velocity RMS (ISO 10816)",
                    "internal_parameter_name": "velocity_rms",
                    "parameter_value": round(vel_val, 2),
                    "parameter_state": vel_state,
                    "unit": "mm/s",
                    "warning_limit": 2.8,
                    "critical_limit": 4.5,
                    "latest_update_time": sensor_ts
                })
                
                # 2. Accel Peak
                pk_val = latest_checkpoint.accel_peak or 0.0
                pk_state = "OK"
                if pk_val > 8.0:
                    pk_state = "CRITICAL"
                elif pk_val > 4.5:
                    pk_state = "WARNING"
                    
                params.append({
                    "actual_parameter_name": "Peak Acceleration",
                    "internal_parameter_name": "accel_peak",
                    "parameter_value": round(pk_val, 2),
                    "parameter_state": pk_state,
                    "unit": "g",
                    "warning_limit": 4.5,
                    "critical_limit": 8.0,
                    "latest_update_time": sensor_ts
                })
                
                # 3. Kurtosis
                kurt_val = latest_checkpoint.kurtosis or 0.0
                kurt_state = "OK"
                if kurt_val > 6.0:
                    kurt_state = "CRITICAL"
                elif kurt_val > 4.0:
                    kurt_state = "WARNING"
                    
                params.append({
                    "actual_parameter_name": "Kurtosis",
                    "internal_parameter_name": "kurtosis",
                    "parameter_value": round(kurt_val, 2),
                    "parameter_state": kurt_state,
                    "unit": "factor",
                    "warning_limit": 4.0,
                    "critical_limit": 6.0,
                    "latest_update_time": sensor_ts
                })
                
                # 4. Accel RMS
                acc_rms = latest_checkpoint.accel_rms or 0.0
                params.append({
                    "actual_parameter_name": "Acceleration RMS",
                    "internal_parameter_name": "accel_rms",
                    "parameter_value": round(acc_rms, 3),
                    "parameter_state": "OK",
                    "unit": "g",
                    "warning_limit": 2.5,
                    "critical_limit": 5.0,
                    "latest_update_time": sensor_ts
                })
                
                # 5. Accel Peak-to-Peak
                params.append({
                    "actual_parameter_name": "Peak-to-Peak Acceleration",
                    "internal_parameter_name": "accel_p2p",
                    "parameter_value": round(latest_checkpoint.accel_p2p, 2) if latest_checkpoint.accel_p2p is not None else None,
                    "parameter_state": "OK",
                    "unit": "g",
                    "warning_limit": None,
                    "critical_limit": None,
                    "latest_update_time": sensor_ts
                })
                
                # 6. Crest Factor
                params.append({
                    "actual_parameter_name": "Crest Factor",
                    "internal_parameter_name": "crest_factor",
                    "parameter_value": round(latest_checkpoint.crest_factor, 2) if latest_checkpoint.crest_factor is not None else None,
                    "parameter_state": "OK",
                    "unit": "factor",
                    "warning_limit": None,
                    "critical_limit": None,
                    "latest_update_time": sensor_ts
                })
                
                states = [p["parameter_state"] for p in params]
                if "CRITICAL" in states:
                    sensor_state = "CRITICAL"
                elif "WARNING" in states:
                    sensor_state = "WARNING"
                else:
                    sensor_state = "OK"
            else:
                sensor_state = "DISCONNECTED"
                
            sensors.append({
                "master_id": master.id,
                "device_id": master.device_id,
                "measurement_point": master.measurement_point or f"Point #{master.id}",
                "rpm": master.rpm,
                "sensor_state": sensor_state,
                "latest_checkpoint_id": latest_checkpoint.id if latest_checkpoint else None,
                "latest_timestamp": sensor_ts,
                "iso_zone": latest_checkpoint.iso_zone if latest_checkpoint else None,
                "parameters": params,
            })
            
        # Overall machine state: worst-case among all sensors
        sensor_states = [s["sensor_state"] for s in sensors]
        if "CRITICAL" in sensor_states:
            overall_machine_state = "CRITICAL"
        elif "WARNING" in sensor_states:
            overall_machine_state = "WARNING"
        elif "OK" in sensor_states:
            overall_machine_state = "OK"
        else:
            overall_machine_state = "DISCONNECTED"
            
        if overall_machine_state == "OK":
            total_ok += 1
        elif overall_machine_state == "WARNING":
            total_warning += 1
        elif overall_machine_state == "CRITICAL":
            total_critical += 1
        else:
            total_disconnected += 1
            
        m_name = machine.model or machine.type or f"Machine #{machine.id}"
        first_sensor = sensors[0] if sensors else None
        
        machine_list.append({
            "machine_id": machine.id,
            "machine_name": m_name,
            "machine_state": overall_machine_state,
            "make": machine.make,
            "model": machine.model,
            "type": machine.type,
            "latest_timestamp": latest_machine_ts,
            "parameters": first_sensor["parameters"] if first_sensor else [],
            "latest_checkpoint_id": first_sensor["latest_checkpoint_id"] if first_sensor else None,
            "device_id": first_sensor["device_id"] if first_sensor else None,
            "measurement_point": first_sensor["measurement_point"] if first_sensor else None,
            "rpm": first_sensor["rpm"] if first_sensor else None,
            "sensors": sensors,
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
