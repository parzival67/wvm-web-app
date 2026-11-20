from typing import List, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from loguru import logger

from app.db import get_db
from app.models.models import PhysicalLocation, Machine, EdgeGateway
from app.schemas.location import (
    PhysicalLocationCreate,
    PhysicalLocationUpdate,
    PhysicalLocationOut,
)

router = APIRouter(prefix="/locations", tags=["locations"])


def ensure_default_locations(db: Session):
    """Seed initial physical locations mapped to existing Edge Data Aggregators if table is empty."""
    try:
        count = db.query(PhysicalLocation).count()
        if count == 0:
            logger.info("[Locations] Seeding initial physical plant zones mapped to Data Aggregators...")
            defaults = [
                PhysicalLocation(
                    name="Bay 1 / Machine Cell 1",
                    description="Primary 5-Axis CNC milling cell connected to Gateway cmf-25",
                    aggregator_id="cmf-25",
                    aggregator_name="Data Aggregator 1 (cmf-25)",
                    created_at=datetime.now(timezone.utc),
                    updated_at=datetime.now(timezone.utc),
                ),
                PhysicalLocation(
                    name="Bay 2 / Machine Cell 2",
                    description="Secondary CNC lathe and machining cell connected to Gateway cmf-24",
                    aggregator_id="cmf-24",
                    aggregator_name="Data Aggregator 2 (cmf-24)",
                    created_at=datetime.now(timezone.utc),
                    updated_at=datetime.now(timezone.utc),
                ),
            ]
            for loc in defaults:
                db.add(loc)
            db.commit()
    except Exception as e:
        logger.warning(f"[Locations] Default locations seed note: {e}")


@router.get("/", response_model=List[PhysicalLocationOut])
def get_physical_locations(db: Session = Depends(get_db)):
    """List all physical plant locations along with mapped Data Aggregators and machine count."""
    ensure_default_locations(db)
    locations = db.query(PhysicalLocation).order_by(PhysicalLocation.id.asc()).all()

    # Calculate assigned machine counts per location
    results = []
    for loc in locations:
        m_count = db.query(Machine).filter(Machine.location == loc.name).count()
        results.append(
            PhysicalLocationOut(
                id=loc.id,
                name=loc.name,
                description=loc.description,
                aggregator_id=loc.aggregator_id,
                aggregator_name=loc.aggregator_name,
                machine_count=m_count,
                created_at=loc.created_at,
                updated_at=loc.updated_at,
            )
        )
    return results


@router.post("/", response_model=PhysicalLocationOut)
def create_physical_location(data: PhysicalLocationCreate, db: Session = Depends(get_db)):
    """Create a new physical location and map with an Edge Data Aggregator."""
    clean_name = data.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Physical location name cannot be empty")

    existing = db.query(PhysicalLocation).filter(PhysicalLocation.name.ilike(clean_name)).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Location '{clean_name}' already exists")

    now = datetime.now(timezone.utc)
    db_loc = PhysicalLocation(
        name=clean_name,
        description=data.description.strip() if data.description else None,
        aggregator_id=data.aggregator_id,
        aggregator_name=data.aggregator_name,
        created_at=now,
        updated_at=now,
    )
    db.add(db_loc)
    db.commit()
    db.refresh(db_loc)

    return PhysicalLocationOut(
        id=db_loc.id,
        name=db_loc.name,
        description=db_loc.description,
        aggregator_id=db_loc.aggregator_id,
        aggregator_name=db_loc.aggregator_name,
        machine_count=0,
        created_at=db_loc.created_at,
        updated_at=db_loc.updated_at,
    )


@router.put("/{location_id}", response_model=PhysicalLocationOut)
def update_physical_location(
    location_id: int,
    data: PhysicalLocationUpdate,
    db: Session = Depends(get_db),
):
    """Update a physical location and keep referencing machines synchronized."""
    db_loc = db.query(PhysicalLocation).filter(PhysicalLocation.id == location_id).first()
    if not db_loc:
        raise HTTPException(status_code=404, detail="Physical location not found")

    old_name = db_loc.name

    if data.name is not None:
        clean_name = data.name.strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="Location name cannot be empty")
        
        # Check if new name conflicts with another location
        conflict = db.query(PhysicalLocation).filter(
            PhysicalLocation.name.ilike(clean_name),
            PhysicalLocation.id != location_id
        ).first()
        if conflict:
            raise HTTPException(status_code=400, detail=f"Location '{clean_name}' already exists")

        # Synchronize machines that were mapped to old name
        if clean_name != old_name:
            db.query(Machine).filter(Machine.location == old_name).update(
                {Machine.location: clean_name}, synchronize_session="fetch"
            )
        db_loc.name = clean_name

    if data.description is not None:
        db_loc.description = data.description.strip() if data.description else None

    if data.aggregator_id is not None:
        db_loc.aggregator_id = data.aggregator_id

    if data.aggregator_name is not None:
        db_loc.aggregator_name = data.aggregator_name

    db_loc.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(db_loc)

    m_count = db.query(Machine).filter(Machine.location == db_loc.name).count()
    return PhysicalLocationOut(
        id=db_loc.id,
        name=db_loc.name,
        description=db_loc.description,
        aggregator_id=db_loc.aggregator_id,
        aggregator_name=db_loc.aggregator_name,
        machine_count=m_count,
        created_at=db_loc.created_at,
        updated_at=db_loc.updated_at,
    )


@router.delete("/{location_id}")
def delete_physical_location(location_id: int, db: Session = Depends(get_db)):
    """Delete a physical location and clear location reference on associated machines."""
    db_loc = db.query(PhysicalLocation).filter(PhysicalLocation.id == location_id).first()
    if not db_loc:
        raise HTTPException(status_code=404, detail="Physical location not found")

    # Clear location on referencing machines so they aren't orphaned
    db.query(Machine).filter(Machine.location == db_loc.name).update(
        {Machine.location: None}, synchronize_session="fetch"
    )

    db.delete(db_loc)
    db.commit()
    return {"message": f"Physical location '{db_loc.name}' deleted successfully"}
