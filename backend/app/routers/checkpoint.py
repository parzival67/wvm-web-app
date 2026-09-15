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
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db)
):
    query = db.query(CheckpointModel)
    if master_id is not None:
        query = query.filter(CheckpointModel.master_id == master_id)
    elif machine_id is not None:
        query = query.join(MasterTableModel, CheckpointModel.master_id == MasterTableModel.id)\
                     .filter(MasterTableModel.machine_id == machine_id)
                     
    return query.order_by(CheckpointModel.id.desc()).offset(skip).limit(limit).all()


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


@router.delete("/{checkpoint_id}")
def delete_checkpoint(checkpoint_id: int, db: Session = Depends(get_db)):
    db_checkpoint = db.query(CheckpointModel).filter(CheckpointModel.id == checkpoint_id).first()
    if not db_checkpoint:
        raise HTTPException(status_code=404, detail="Checkpoint not found")
    
    db.delete(db_checkpoint)
    db.commit()
    return {"message": "Checkpoint deleted successfully"}
