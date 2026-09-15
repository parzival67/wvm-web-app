import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from loguru import logger

from app.db import engine, Base
from app.models.models import Machine, MasterTable, Checkpoint, TrendMetric, WaveformChunk
from app.routers import (
    machine,
    master_table,
    checkpoint,
    trends,
    waveforms,
    analysis,
    defects,
    overview,
    devices
)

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
        
        # Auto-migrate columns if missing
        from sqlalchemy import text
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE machine ADD COLUMN IF NOT EXISTS grid_u FLOAT;"))
            conn.execute(text("ALTER TABLE machine ADD COLUMN IF NOT EXISTS grid_v FLOAT;"))
            
        logger.info("PostgreSQL Database schema initialized successfully.")
    except Exception as e:
        logger.warning(f"Database connection note: {e}")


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
