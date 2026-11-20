import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from loguru import logger

from sqlalchemy import text
from app.db import engine, Base
from app.models.models import Machine, MasterTable, Checkpoint, TrendMetric, WaveformChunk, StateNode, FirmwareBinary, DeviceOtaHistory, EdgeGateway, SensorHardwareConfig, PhysicalLocation
from app.routers import (
    machine,
    master_table,
    checkpoint,
    trends,
    waveforms,
    analysis,
    defects,
    overview,
    devices,
    vibration,
    timedomain,
    state_nodes,
    live_ws,
    ota,
    infrastructure,
    locations
)
from app.services.state_node_manager import get_state_node_manager

app = FastAPI(
    title="WVM Condition Monitoring & Predictive Maintenance API",
    description="Industrial FastAPI backend for machine health monitoring, isometric shopfloor rendering, and scientific vibration FFT analysis.",
    version="2.0.0"
)

# Startup Hook
@app.on_event("startup")
def startup_event():
    try:
        # Create tables on startup if they don't exist
        Base.metadata.create_all(bind=engine)

        # Non-destructive column additions for existing PostgreSQL / SQLite databases
        with engine.begin() as conn:
            # MasterTable trigger columns
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS trigger_mode VARCHAR(64) DEFAULT 'interval'"))
            try:
                conn.execute(text("ALTER TABLE master_table ALTER COLUMN trigger_mode TYPE VARCHAR(64)"))
            except Exception:
                pass
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS state_node_id VARCHAR(64)"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS state_node_channel VARCHAR(10) DEFAULT 'ch0'"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_current DOUBLE PRECISION DEFAULT 3.0"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_tolerance_pct DOUBLE PRECISION DEFAULT 10.0"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_duration_sec INTEGER DEFAULT 5"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_current_min DOUBLE PRECISION DEFAULT 1.5"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_current_max DOUBLE PRECISION DEFAULT 4.5"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_dwell_sec DOUBLE PRECISION DEFAULT 3.0"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS cooldown_sec INTEGER DEFAULT 300"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS calibration_status VARCHAR(30) DEFAULT 'CALIBRATED'"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS calibration_offset_g DOUBLE PRECISION DEFAULT 0.000"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS last_calibrated_at TIMESTAMP"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS last_self_test_at TIMESTAMP"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS last_self_test_result VARCHAR(50) DEFAULT 'PASSED'"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS location VARCHAR(150)"))

            # Machine physical location column
            conn.execute(text("ALTER TABLE machine ADD COLUMN IF NOT EXISTS location VARCHAR(150)"))

            # Checkpoint trigger columns
            conn.execute(text("ALTER TABLE checkpoint ADD COLUMN IF NOT EXISTS trigger_type VARCHAR(20) DEFAULT 'interval'"))
            conn.execute(text("ALTER TABLE checkpoint ADD COLUMN IF NOT EXISTS trigger_details JSON"))
            conn.execute(text("ALTER TABLE checkpoint ADD COLUMN IF NOT EXISTS name VARCHAR(200)"))

        logger.info("Database schema initialized and columns verified.")
        # Eagerly initialize State Node MQTT manager
        get_state_node_manager()
        # Eagerly initialize Device Scanner (listens to wvm/+/status heartbeats)
        try:
            from app.routers.devices import get_scanner
            get_scanner()
            logger.info("DeviceScanner initialized on startup.")
        except Exception as err:
            logger.warning(f"DeviceScanner startup init note: {err}")

        # Seed edge gateways in DB if empty
        try:
            from app.db import SessionLocal
            from app.routers.infrastructure import ensure_default_gateways
            from app.routers.locations import ensure_default_locations
            _db = SessionLocal()
            try:
                ensure_default_gateways(_db)
                ensure_default_locations(_db)
            finally:
                _db.close()
        except Exception as seed_err:
            logger.warning(f"Database seed error: {seed_err}")
    except Exception as e:
        logger.warning(f"Database schema initialization note: {e}")


# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register API Routers
app.include_router(overview.router)
app.include_router(machine.router)
app.include_router(master_table.router)
app.include_router(checkpoint.router)
app.include_router(trends.router)
app.include_router(waveforms.router)
app.include_router(analysis.router)
app.include_router(defects.router)
app.include_router(devices.router)
app.include_router(vibration.router)
app.include_router(timedomain.router)
app.include_router(state_nodes.router)
app.include_router(live_ws.router)
app.include_router(ota.router)
app.include_router(infrastructure.router)
app.include_router(locations.router)

# Mount /api aliases for direct API callers and frontend compatibility
app.include_router(overview.router, prefix="/api")
app.include_router(machine.router, prefix="/api")
app.include_router(master_table.router, prefix="/api")
app.include_router(checkpoint.router, prefix="/api")
app.include_router(trends.router, prefix="/api")
app.include_router(waveforms.router, prefix="/api")
app.include_router(analysis.router, prefix="/api")
app.include_router(defects.router, prefix="/api")
app.include_router(devices.router, prefix="/api")
app.include_router(vibration.router, prefix="/api")
app.include_router(timedomain.router, prefix="/api")
app.include_router(state_nodes.router, prefix="/api")
app.include_router(ota.router, prefix="/api")
app.include_router(infrastructure.router, prefix="/api")
app.include_router(locations.router, prefix="/api")


@app.get("/")
def root():
    return {
        "service": "WVM Condition Monitoring & Predictive Maintenance API",
        "version": "2.0.0",
        "status": "online",
        "docs": "/docs",
        "endpoints": {
            "overview": "/overview",
            "machines": "/machine",
            "master_tables": "/master-table",
            "checkpoints": "/checkpoint",
            "trends": "/trends/checkpoint/{id}",
            "waveforms": "/waveforms/checkpoint/{id}/latest/samples",
            "analysis_fft": "/analysis/fft (POST)",
            "defects": "/defects/machine/{id}",
            "devices": "/devices"
        }
    }


@app.get("/health")
def health_check():
    return {"status": "healthy"}
