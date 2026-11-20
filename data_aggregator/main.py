import os
import asyncio
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from loguru import logger

from db import engine, Base
from config import (
    MQTT_BROKER,
    MQTT_PORT,
    BASE_UDP_PORT,
    MQTT_PASSKEY,
    MEASUREMENT_INTERVAL_SEC,
    SAMPLE_DURATION_SEC,
    MEASUREMENT_AXIS,
    AUTO_SCHEDULER_ENABLED
)
from models.models import Machine, MasterTable, Checkpoint, Record, TrendMetric, WaveformChunk
from routers import (
    machine,
    master_table,
    checkpoint,
    record,
    trends,
    waveforms,
    devices,
    defects,
    stream_ws
)
from aggregator import VibrationDataAggregator

app = FastAPI(
    title="WVM Shopfloor Vibration Edge Gateway Daemon",
    description="Edge aggregation daemon and REST/WebSocket API for automated multi-sensor vibration monitoring (10-minute periodic single-axis sampling).",
    version="2.0.0"
)

aggregator = None


@app.on_event("startup")
def startup_event():
    # 0. Verify and resync system clock against PostgreSQL if diverged
    try:
        import time
        import subprocess
        with engine.connect() as conn:
            row = conn.execute(text("SELECT EXTRACT(EPOCH FROM NOW()), NOW() AT TIME ZONE 'UTC'")).fetchone()
            if row:
                db_epoch = float(row[0])
                db_utc_dt = row[1]
                local_epoch = time.time()
                if abs(local_epoch - db_epoch) > 30:
                    logger.warning(
                        f"[TIME] System clock differs from database server time by {abs(local_epoch - db_epoch):.1f}s. "
                        f"Synchronizing OS clock to DB UTC: {db_utc_dt}..."
                    )
                    subprocess.run(
                        ["sudo", "-n", "date", "-u", "-s", db_utc_dt.strftime("%Y-%m-%d %H:%M:%S")],
                        check=False
                    )
                    logger.info("[TIME] System clock resynchronized successfully.")
    except Exception as e:
        logger.warning(f"[TIME] Time sync check note: {e}")

    # 1. Create standard relational tables
    Base.metadata.create_all(bind=engine)
    
    try:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS trigger_mode VARCHAR(64) DEFAULT 'interval'"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS state_node_id VARCHAR(64)"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS state_node_channel VARCHAR(10) DEFAULT 'ch0'"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_current DOUBLE PRECISION DEFAULT 3.0"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_tolerance_pct DOUBLE PRECISION DEFAULT 10.0"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_dwell_sec DOUBLE PRECISION DEFAULT 3.0"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_duration_sec INTEGER DEFAULT 5"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_current_min DOUBLE PRECISION DEFAULT 1.5"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS idle_current_max DOUBLE PRECISION DEFAULT 4.5"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS cooldown_sec INTEGER DEFAULT 300"))
            conn.execute(text("ALTER TABLE master_table ADD COLUMN IF NOT EXISTS accel_range_g INTEGER DEFAULT 4"))

            conn.execute(text("ALTER TABLE checkpoint ADD COLUMN IF NOT EXISTS trigger_type VARCHAR(20) DEFAULT 'interval'"))
            conn.execute(text("ALTER TABLE checkpoint ADD COLUMN IF NOT EXISTS trigger_details JSON"))
            conn.execute(text("ALTER TABLE checkpoint ADD COLUMN IF NOT EXISTS name VARCHAR(200)"))
    except Exception as e:
        logger.warning(f"Column migration notice: {e}")

    # 2. TimescaleDB hypertable setup (optional acceleration)
    try:
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;"))
            
            check_trend_hypertable = conn.execute(text(
                "SELECT * FROM timescaledb_information.hypertables WHERE hypertable_name = 'trend_metric';"
            )).fetchone()
            
            if not check_trend_hypertable:
                logger.info("TimescaleDB: Converting 'trend_metric' table to hypertable...")
                conn.execute(text(
                    "SELECT create_hypertable('trend_metric', 'timestamp', chunk_time_interval => INTERVAL '1 day', if_not_exists => TRUE);"
                ))
                conn.execute(text(
                    "CREATE INDEX IF NOT EXISTS idx_trend_checkpoint_time ON trend_metric (checkpoint_id, timestamp DESC);"
                ))
    except Exception as e:
        logger.warning(f"TimescaleDB notice: {e} (Standard PostgreSQL mode active)")

    # 3. Start Vibration Data Aggregator & Automated Scheduler
    global aggregator
    
    loop = asyncio.get_event_loop()
    def live_broadcast_cb(device_name, payload):
        try:
            asyncio.run_coroutine_threadsafe(
                stream_ws.ws_manager.broadcast_to_device(device_name, payload),
                loop
            )
        except Exception:
            pass

    aggregator = VibrationDataAggregator(
        broker_ip=MQTT_BROKER,
        broker_port=MQTT_PORT,
        base_udp_port=BASE_UDP_PORT,
        passkey=MQTT_PASSKEY,
        interval_sec=MEASUREMENT_INTERVAL_SEC,
        duration_sec=SAMPLE_DURATION_SEC,
        axis=MEASUREMENT_AXIS,
        scheduler_enabled=AUTO_SCHEDULER_ENABLED
    )
    aggregator.start()
    
    devices.set_aggregator(aggregator)
    logger.info("Edge Gateway Daemon initialized and running.")


@app.on_event("shutdown")
def shutdown_event():
    global aggregator
    if aggregator:
        aggregator.stop()
        logger.info("Edge Gateway Daemon stopped.")


# CORS middleware configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include all API routers
app.include_router(devices.router)
app.include_router(trends.router)
app.include_router(waveforms.router)
app.include_router(defects.router)
app.include_router(machine.router)
app.include_router(master_table.router)
app.include_router(checkpoint.router)
app.include_router(record.router)
app.include_router(stream_ws.router)

FIRMWARE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "firmware_storage"))
os.makedirs(FIRMWARE_DIR, exist_ok=True)

@app.get("/devices/ota/download/{filename}")
def download_firmware_binary(filename: str):
    safe_filename = os.path.basename(filename)
    file_path = os.path.join(FIRMWARE_DIR, safe_filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Firmware binary not found on gateway.")
    return FileResponse(path=file_path, filename=safe_filename, media_type="application/octet-stream")


@app.get("/")
def root():
    scheduler_status = aggregator.get_scheduler_status() if aggregator else {}
    return {
        "service": "WVM Shopfloor Vibration Edge Gateway Daemon",
        "version": "2.0.0",
        "scheduler": scheduler_status,
        "endpoints": {
            "docs": "/docs",
            "fleet_devices": "/devices",
            "scheduler_status": "/devices/scheduler",
            "trigger_sampling_now": "/devices/scheduler/trigger (POST)",
            "trends": "/trends/checkpoint/{checkpoint_id}",
            "waveforms": "/waveforms/checkpoint/{checkpoint_id}/latest/samples",
            "defects": "/defects/machine/{machine_id}",
            "websocket_live": "/ws/live/{device_id}"
        }
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "aggregator_active": aggregator is not None and aggregator._running
    }
