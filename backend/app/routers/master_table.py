import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.db import get_db
from app.models.models import MasterTable as MasterTableModel, StateNode as StateNodeModel
from app.schemas.master_table import MasterTable, MasterTableCreate, MasterTableUpdate
from app.services.state_node_manager import get_state_node_manager

logger = logging.getLogger("wvm.master_table")
router = APIRouter(prefix="/master-table", tags=["master-table"])


def sync_sensor_and_state_node(db_master_table: MasterTableModel, db: Session):
    """
    Bidirectional synchronization of idle threshold:
    - If idle_current is specified on the sensor, sync it to the mapped StateNode's channel idle_threshold.
    - If idle_current is not specified on the sensor, inherit any existing idle_threshold from the StateNode.
    """
    if not db_master_table.state_node_id:
        return

    sn_id = str(db_master_table.state_node_id).strip()
    ch = (db_master_table.state_node_channel or "ch0").lower().strip()

    st_node = db.query(StateNodeModel).filter(StateNodeModel.device_id == sn_id).first()

    if db_master_table.idle_current is not None:
        target_idle = round(float(db_master_table.idle_current), 2)
        tol = float(db_master_table.idle_tolerance_pct if db_master_table.idle_tolerance_pct is not None else 10.0)
        db_master_table.idle_current_min = max(0.0, round(target_idle * (1.0 - tol / 100.0), 2))
        db_master_table.idle_current_max = round(target_idle * (1.0 + tol / 100.0), 2)

        if st_node:
            curr_cfg = dict(st_node.channels_config or {})
            ch_cfg = dict(curr_cfg.get(ch) or {})
            ch_cfg["idle_threshold"] = target_idle
            curr_cfg[ch] = ch_cfg
            st_node.channels_config = curr_cfg

            # Dispatch via MQTT to physical ESP32
            try:
                manager = get_state_node_manager()
                manager.set_node_config(sn_id, {"channels": {ch: ch_cfg}})
            except Exception as e:
                logger.warning(f"Failed to dispatch MQTT idle_threshold to {sn_id}: {e}")
    else:
        # If sensor didn't provide idle_current, check if StateNode already has idle_threshold for this channel
        if st_node and st_node.channels_config and ch in st_node.channels_config:
            node_idle = st_node.channels_config[ch].get("idle_threshold")
            if node_idle is not None:
                try:
                    target_idle = round(float(node_idle), 2)
                    db_master_table.idle_current = target_idle
                    tol = float(db_master_table.idle_tolerance_pct if db_master_table.idle_tolerance_pct is not None else 10.0)
                    db_master_table.idle_current_min = max(0.0, round(target_idle * (1.0 - tol / 100.0), 2))
                    db_master_table.idle_current_max = round(target_idle * (1.0 + tol / 100.0), 2)
                except (ValueError, TypeError):
                    pass


@router.post("/", response_model=MasterTable)
def create_master_table(master_table: MasterTableCreate, db: Session = Depends(get_db)):
    db_master_table = MasterTableModel(**master_table.model_dump())
    sync_sensor_and_state_node(db_master_table, db)
    db.add(db_master_table)
    db.commit()
    db.refresh(db_master_table)
    return db_master_table


@router.get("/", response_model=List[MasterTable])
def get_master_tables(
    machine_id: Optional[int] = Query(None, description="Filter by machine ID"),
    skip: int = 0,
    limit: int = 200,
    db: Session = Depends(get_db)
):
    query = db.query(MasterTableModel)
    if machine_id is not None:
        query = query.filter(MasterTableModel.machine_id == machine_id)
    return query.offset(skip).limit(limit).all()


@router.get("/{master_table_id}", response_model=MasterTable)
def get_master_table(master_table_id: int, db: Session = Depends(get_db)):
    master_table = db.query(MasterTableModel).filter(MasterTableModel.id == master_table_id).first()
    if not master_table:
        raise HTTPException(status_code=404, detail="MasterTable not found")
    return master_table


@router.put("/{master_table_id}", response_model=MasterTable)
def update_master_table(master_table_id: int, master_table: MasterTableUpdate, db: Session = Depends(get_db)):
    db_master_table = db.query(MasterTableModel).filter(MasterTableModel.id == master_table_id).first()
    if not db_master_table:
        raise HTTPException(status_code=404, detail="MasterTable not found")
    
    for key, value in master_table.model_dump(exclude_unset=True).items():
        setattr(db_master_table, key, value)
    
    sync_sensor_and_state_node(db_master_table, db)
    db.commit()
    db.refresh(db_master_table)
    return db_master_table


@router.delete("/{master_table_id}")
def delete_master_table(master_table_id: int, db: Session = Depends(get_db)):
    db_master_table = db.query(MasterTableModel).filter(MasterTableModel.id == master_table_id).first()
    if not db_master_table:
        raise HTTPException(status_code=404, detail="MasterTable not found")
    
    db.delete(db_master_table)
    db.commit()
    return {"message": "MasterTable deleted successfully"}
