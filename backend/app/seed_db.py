import zlib
import math
import numpy as np
from datetime import datetime, timedelta
from loguru import logger
from app.db import engine, SessionLocal, Base
from app.models.models import Machine, MasterTable, Checkpoint, TrendMetric, WaveformChunk
from app.services.signal_processing import compute_time_domain_metrics

def generate_synthetic_waveform(
    condition: str = "NORMAL",
    duration_sec: float = 2.0,
    fs: float = 26666.666,
    rpm: float = 1500.0
) -> np.ndarray:
    """
    Generate realistic industrial vibration waveform (acceleration in g)
    for machine 1.
    """
    t = np.linspace(0, duration_sec, int(fs * duration_sec), endpoint=False)
    freq_1x = rpm / 60.0
    noise = np.random.normal(0, 0.08, len(t))
    sig_1x = 0.15 * np.sin(2 * np.pi * freq_1x * t)
    sig_2x = 0.05 * np.sin(2 * np.pi * (2 * freq_1x) * t)
    accel = sig_1x * 0.4 + sig_2x * 0.2 + noise * 0.5
    return accel.astype(np.float32)


def seed_database():
    """Populate database with ONLY 1 machine asset and 1 sensor mapping configuration."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    
    try:
        logger.info("Resetting database to contain ONLY 1 machine asset and 1 sensor configuration...")
        db.query(WaveformChunk).delete()
        db.query(TrendMetric).delete()
        db.query(Checkpoint).delete()
        db.query(MasterTable).delete()
        db.query(Machine).delete()
        db.commit()
        
        now = datetime.utcnow()
        machine = Machine(
            type="CNC Milling 5-Axis",
            make="Makino",
            model="D500",
            year_of_installation=2021,
            cnc_controller="Fanuc 31i-B5",
            cnc_controller_service="Ethernet/IP",
            remarks="Machining Cell 1",
            calibration_date=now - timedelta(days=60),
            calibration_due_date=now + timedelta(days=305)
        )
        db.add(machine)
        db.flush()
        
        master = MasterTable(
            machine_id=machine.id,
            device_id="WVM_NODE_01",
            measurement_point="Spindle DE (Drive End)",
            ball_circle_diameter=8.5,
            pitch_circle_diameter=55.0,
            no_of_balls=12,
            angle=15.0,
            rpm=1500.0
        )
        db.add(master)
        db.flush()
        
        checkpoint = Checkpoint(
            master_id=master.id,
            start=now - timedelta(minutes=15),
            end=now - timedelta(minutes=14, seconds=55),
            duration=5.0,
            is_base=True
        )
        db.add(checkpoint)
        db.flush()
        
        fs = 26666.666
        waveform_samples = generate_synthetic_waveform(
            condition="NORMAL",
            duration_sec=2.0,
            fs=fs,
            rpm=1500.0
        )
        
        metrics = compute_time_domain_metrics(waveform_samples, fs=fs)
        
        for sec in range(5):
            trend = TrendMetric(
                checkpoint_id=checkpoint.id,
                timestamp=now - timedelta(minutes=15) + timedelta(seconds=sec),
                axis="Z",
                accel_rms=metrics["accel_rms"],
                accel_peak=metrics["accel_peak"],
                accel_p2p=metrics["accel_p2p"],
                crest_factor=metrics["crest_factor"],
                kurtosis=metrics["kurtosis"],
                velocity_rms=metrics["velocity_rms"],
                iso_zone=metrics["iso_zone"]
            )
            db.add(trend)
            
        sensitivity = 0.000122
        int16_samples = np.clip(waveform_samples / sensitivity, -32768, 32767).astype(np.int16)
        compressed_bytes = zlib.compress(int16_samples.tobytes(), level=6)
        
        chunk = WaveformChunk(
            checkpoint_id=checkpoint.id,
            axis="Z",
            start_time=now - timedelta(minutes=15),
            sample_rate=fs,
            sample_count=len(int16_samples),
            sensitivity=sensitivity,
            compression="zlib",
            raw_bytes=compressed_bytes
        )
        db.add(chunk)
        db.commit()
        logger.info("Database cleaned and initialized with exactly 1 machine asset!")
    except Exception as e:
        db.rollback()
        logger.error(f"Error seeding database: {e}")
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
