from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.db import get_db
from app.models.models import Checkpoint as CheckpointModel, MasterTable as MasterTableModel
from app.schemas.checkpoint import Checkpoint, CheckpointCreate, CheckpointUpdate

router = APIRouter(prefix="/checkpoint", tags=["checkpoint"])


@router.post("/", response_model=Checkpoint)
def create_checkpoint(checkpoint: CheckpointCreate, db: Session = Depends(get_db)):
    db_checkpoint = CheckpointModel(**checkpoint.model_dump())
    db.add(db_checkpoint)
    db.commit()
    db.refresh(db_checkpoint)
    return db_checkpoint


@router.get("/", response_model=List[Checkpoint])
def get_checkpoints(
    master_id: Optional[int] = Query(None, description="Filter by master_table ID"),
    machine_id: Optional[int] = Query(None, description="Filter by machine ID"),
    trigger_type: Optional[str] = Query(None, description="Filter by trigger type (interval, threshold, machining, manual)"),
    exclude_empty: bool = Query(True, description="Exclude empty checkpoints with no measurement samples/RMS"),
    skip: int = Query(0, ge=0),
    limit: Optional[int] = Query(None, ge=1, le=10000, description="Max rows to fetch, None for all"),
    start_time: Optional[str] = Query(None, description="ISO start datetime"),
    end_time: Optional[str] = Query(None, description="ISO end datetime"),
    db: Session = Depends(get_db)
):
    query = db.query(CheckpointModel)
    if exclude_empty:
        query = query.filter(CheckpointModel.accel_rms.isnot(None))
    if master_id is not None:
        query = query.filter(CheckpointModel.master_id == master_id)
    elif machine_id is not None:
        query = query.join(MasterTableModel, CheckpointModel.master_id == MasterTableModel.id)\
                     .filter(MasterTableModel.machine_id == machine_id)

    if trigger_type is not None and trigger_type.lower() != "all":
        tt = trigger_type.lower()
        if tt in ("idle", "threshold"):
            query = query.filter(CheckpointModel.trigger_type.in_(["idle", "threshold"]))
        elif tt in ("machining", "production", "cut"):
            query = query.filter(CheckpointModel.trigger_type.in_(["machining", "production", "cut"]))
        elif tt in ("interval", "int"):
            query = query.filter((CheckpointModel.trigger_type.in_(["interval", "int"])) | (CheckpointModel.trigger_type.is_(None)))
        else:
            query = query.filter(CheckpointModel.trigger_type == tt)
                     
    if start_time:
        query = query.filter(CheckpointModel.start >= start_time)
    if end_time:
        query = query.filter(CheckpointModel.start <= end_time)
                     
    query = query.order_by(CheckpointModel.start.desc())
    if skip > 0:
        query = query.offset(skip)
    if limit is not None:
        query = query.limit(limit)
    return query.all()


@router.get("/base/recent", response_model=Checkpoint)
def get_recent_base_checkpoint(master_id: Optional[int] = None, db: Session = Depends(get_db)):
    """
    Returns the most recent checkpoint where is_base=True.
    Optionally filter by master_id to scope to a specific machine configuration.
    """
    query = db.query(CheckpointModel).filter(CheckpointModel.is_base == True)
    if master_id is not None:
        query = query.filter(CheckpointModel.master_id == master_id)

    checkpoint = query.order_by(CheckpointModel.start.desc()).first()
    if not checkpoint:
        detail = (
            f"No base checkpoint found for master_id {master_id}"
            if master_id
            else "No base checkpoint found"
        )
        raise HTTPException(status_code=404, detail=detail)
    return checkpoint


@router.get("/brief")
def get_checkpoints_brief(
    master_id: Optional[int] = None,
    trigger_type: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    Returns a list of checkpoints containing id, start, is_base, velocity_rms, trigger_type, and has_waveform.
    Optionally filter by master_id and trigger_type.
    """
    from app.models.models import WaveformChunk as WaveformChunkModel
    from sqlalchemy import exists

    has_waveform_subq = exists().where(WaveformChunkModel.checkpoint_id == CheckpointModel.id)

    query = db.query(
        CheckpointModel.id,
        CheckpointModel.start,
        CheckpointModel.is_base,
        CheckpointModel.velocity_rms,
        CheckpointModel.trigger_type,
        CheckpointModel.name,
        has_waveform_subq.label("has_waveform")
    )
    if master_id is not None:
        query = query.filter(CheckpointModel.master_id == master_id)
    if trigger_type is not None and trigger_type.lower() != "all":
        tt = trigger_type.lower()
        if tt in ("idle", "threshold"):
            query = query.filter(CheckpointModel.trigger_type.in_(["idle", "threshold"]))
        elif tt in ("machining", "production", "cut"):
            query = query.filter(CheckpointModel.trigger_type.in_(["machining", "production", "cut"]))
        elif tt in ("interval", "int"):
            query = query.filter((CheckpointModel.trigger_type.in_(["interval", "int"])) | (CheckpointModel.trigger_type.is_(None)))
        else:
            query = query.filter(CheckpointModel.trigger_type == tt)
    
    results = query.order_by(CheckpointModel.start.desc()).all()
    return [
        {
            "id": r.id, 
            "start": r.start.isoformat() if r.start else None,
            "is_base": bool(r.is_base),
            "velocity_rms": r.velocity_rms,
            "trigger_type": getattr(r, "trigger_type", "interval") or "interval",
            "name": getattr(r, "name", None),
            "has_waveform": bool(r.has_waveform)
        } 
        for r in results
    ]


from pydantic import BaseModel

class CheckpointNamePayload(BaseModel):
    name: str

@router.patch("/{checkpoint_id}/name")
def update_checkpoint_name(checkpoint_id: int, payload: CheckpointNamePayload, db: Session = Depends(get_db)):
    """Update checkpoint name (e.g. for manually recorded sessions)."""
    checkpoint = db.query(CheckpointModel).filter(CheckpointModel.id == checkpoint_id).first()
    if not checkpoint:
        raise HTTPException(status_code=404, detail="Checkpoint not found")
    checkpoint.name = payload.name.strip()
    db.commit()
    db.refresh(checkpoint)
    return {"message": "Checkpoint name updated", "id": checkpoint.id, "name": checkpoint.name}


@router.post("/{checkpoint_id}/set-base")
def set_checkpoint_base(checkpoint_id: int, is_base: bool = Query(True), db: Session = Depends(get_db)):
    """
    Designate or clear a checkpoint as the baseline for its measurement point.
    """
    checkpoint = db.query(CheckpointModel).filter(CheckpointModel.id == checkpoint_id).first()
    if not checkpoint:
        raise HTTPException(status_code=404, detail="Checkpoint not found")
        
    if is_base:
        # Clear existing base for this master_id so only one base is active
        db.query(CheckpointModel).filter(
            CheckpointModel.master_id == checkpoint.master_id,
            CheckpointModel.is_base == True
        ).update({"is_base": False})
        
    checkpoint.is_base = is_base
    db.commit()
    return {"message": f"Checkpoint {checkpoint_id} base status set to {is_base}", "is_base": is_base}


@router.get("/{checkpoint_id}", response_model=Checkpoint)
def get_checkpoint(checkpoint_id: int, db: Session = Depends(get_db)):
    checkpoint = db.query(CheckpointModel).filter(CheckpointModel.id == checkpoint_id).first()
    if not checkpoint:
        raise HTTPException(status_code=404, detail="Checkpoint not found")
    return checkpoint


@router.put("/{checkpoint_id}", response_model=Checkpoint)
def update_checkpoint(checkpoint_id: int, checkpoint: CheckpointUpdate, db: Session = Depends(get_db)):
    db_checkpoint = db.query(CheckpointModel).filter(CheckpointModel.id == checkpoint_id).first()
    if not db_checkpoint:
        raise HTTPException(status_code=404, detail="Checkpoint not found")
    
    for key, value in checkpoint.model_dump(exclude_unset=True).items():
        setattr(db_checkpoint, key, value)
    
    db.commit()
    db.refresh(db_checkpoint)
    return db_checkpoint


class CheckpointBatchDeletePayload(BaseModel):
    ids: List[int]


@router.post("/batch-delete")
def delete_checkpoints_batch(payload: CheckpointBatchDeletePayload, db: Session = Depends(get_db)):
    if not payload.ids:
        return {"message": "No checkpoints specified", "deleted_count": 0}
    
    checkpoints = db.query(CheckpointModel).filter(CheckpointModel.id.in_(payload.ids)).all()
    count = len(checkpoints)
    for cp in checkpoints:
        db.delete(cp)
    db.commit()
    return {"message": f"{count} checkpoint(s) deleted successfully", "deleted_count": count}


@router.delete("/{checkpoint_id}")
def delete_checkpoint(checkpoint_id: int, db: Session = Depends(get_db)):
    db_checkpoint = db.query(CheckpointModel).filter(CheckpointModel.id == checkpoint_id).first()
    if not db_checkpoint:
        raise HTTPException(status_code=404, detail="Checkpoint not found")
    
    db.delete(db_checkpoint)
    db.commit()
    return {"message": "Checkpoint deleted successfully"}

