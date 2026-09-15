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
    rpm: float = 1480.0
) -> np.ndarray:
    """
    Generate realistic industrial vibration waveform (acceleration in g)
    with exact kinematic bearing fault frequencies, unbalance, and harmonics.
    """
    t = np.linspace(0, duration_sec, int(fs * duration_sec), endpoint=False)
    freq_1x = rpm / 60.0  # Shaft rotational speed (Hz), e.g. 24.67 Hz for 1480 RPM
    
    # Base background machine noise
    noise = np.random.normal(0, 0.08, len(t))
    
    # 1X Running speed (Unbalance) & 2X (Misalignment)
    sig_1x = 0.15 * np.sin(2 * np.pi * freq_1x * t)
    sig_2x = 0.05 * np.sin(2 * np.pi * (2 * freq_1x) * t)
    
    if condition == "NORMAL":
        # Low vibration, ISO Zone A (< 1.4 mm/s RMS)
        accel = sig_1x * 0.4 + sig_2x * 0.2 + noise * 0.5
        
    elif condition == "WARNING":
        # Elevated 1X/2X unbalance and mild bearing looseness, ISO Zone C (2.8 - 4.5 mm/s RMS)
        sig_unbalance = 1.2 * np.sin(2 * np.pi * freq_1x * t)
        sig_misalign = 0.6 * np.sin(2 * np.pi * (2 * freq_1x) * t)
        sig_3x = 0.3 * np.sin(2 * np.pi * (3 * freq_1x) * t)
        accel = sig_unbalance + sig_misalign + sig_3x + noise * 1.2
        
    elif condition == "CRITICAL_BEARING":
        # Bearing Outer Race Defect (BPFO impacts ring-down at resonance ~ 3200 Hz)
        # 6205 bearing at 1480 RPM -> BPFO order ~ 3.58 -> BPFO freq ~ 88.3 Hz
        bpfo_hz = 3.58 * freq_1x
        f_resonance = 3450.0  # Structural resonance ringing
        
        # Periodic impulse train at BPFO
        impact_train = np.zeros_like(t)
        period_samples = int(fs / bpfo_hz)
        for idx in range(0, len(t), period_samples):
            # Sharp impact with exponential decay
            decay_len = min(int(fs * 0.006), len(t) - idx)
            decay_t = np.linspace(0, 0.006, decay_len)
            impact = 4.5 * np.exp(-decay_t * 600) * np.sin(2 * np.pi * f_resonance * decay_t)
            impact_train[idx:idx + decay_len] += impact
            
        accel = sig_1x * 0.8 + impact_train + noise * 1.5
        
    elif condition == "CRITICAL_UNBALANCE":
        # Severe mechanical unbalance / resonance -> High velocity RMS (> 4.5 mm/s, ISO Zone D)
        sig_severe = 3.5 * np.sin(2 * np.pi * freq_1x * t)
        sig_2x_high = 1.8 * np.sin(2 * np.pi * (2 * freq_1x) * t)
        accel = sig_severe + sig_2x_high + noise * 1.8
    else:
        accel = sig_1x + noise
        
    return accel.astype(np.float32)


def seed_database():
    """Populate database with sample machines, lines, sensors, checkpoints, and waveforms."""
    Base.metadata.create_all(bind=engine)
    
    # Auto-migrate columns if missing
    try:
        from sqlalchemy import text
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE machine ADD COLUMN IF NOT EXISTS grid_u FLOAT;"))
            conn.execute(text("ALTER TABLE machine ADD COLUMN IF NOT EXISTS grid_v FLOAT;"))
    except Exception as e:
        logger.warning(f"Column migration notice: {e}")
        
    db = SessionLocal()
    
    try:
        # Check if full factory already exists
        existing_count = db.query(Machine).count()
        if existing_count >= 20:
            logger.info(f"Database already contains {existing_count} machines. Skipping full re-seed.")
            return

        logger.info(f"Database contains {existing_count} machines. Seeding complete multi-line shopfloor assets...")
        
        # Define 3 Production Lines (Matching ManagerialOverview config)
        lines_def = [
            {
                "name": "BLOCK",
                "count": 7,
                "types": ["CNC Milling 5-Axis", "Drill-Tap Center", "Boring Mill"],
                "makes": ["Makino", "Mazak", "DMG Mori"],
                "models_prefix": "BLOCK_OP"
            },
            {
                "name": "CRANK",
                "count": 14,
                "types": ["CNC Crankshaft Lathe", "Journal Grinder", "Superfinisher"],
                "makes": ["Landis", "EMAG", "Junker"],
                "models_prefix": "CRANK_OP"
            },
            {
                "name": "HEAD",
                "count": 20,
                "types": ["Machining Center", "Valve Seat Grinder", "Leak Tester"],
                "makes": ["Brother", "Chiron", "Heller"],
                "models_prefix": "HEAD_OP"
            }
        ]
        
        total_created = 0
        now = datetime.utcnow()
        
        for line_idx, line in enumerate(lines_def):
            for m_idx in range(line["count"]):
                op_num = (m_idx + 1) * 10
                machine_name = f"{line['models_prefix']}{op_num}"
                
                # Determine state distribution: OP30 Warning, OP50 Critical, others OK
                if op_num == 30 and line["name"] == "BLOCK":
                    sim_condition = "WARNING"
                elif op_num == 50 and line["name"] == "BLOCK":
                    sim_condition = "CRITICAL_BEARING"
                elif op_num == 40 and line["name"] == "CRANK":
                    sim_condition = "WARNING"
                elif op_num == 80 and line["name"] == "CRANK":
                    sim_condition = "CRITICAL_UNBALANCE"
                elif op_num == 60 and line["name"] == "HEAD":
                    sim_condition = "WARNING"
                else:
                    sim_condition = "NORMAL"
                    
                machine = Machine(
                    work_center_id=line["name"],
                    type=line["types"][m_idx % len(line["types"])],
                    make=line["makes"][m_idx % len(line["makes"])],
                    model=machine_name,
                    year_of_installation=2021 + (m_idx % 4),
                    cnc_controller="FANUC 31i-B5",
                    cnc_controller_service="Ethernet/IP",
                    remarks=f"Production Line {line['name']} - Operation {op_num}",
                    calibration_date=now - timedelta(days=60),
                    calibration_due_date=now + timedelta(days=305)
                )
                db.add(machine)
                db.flush()
                
                # Master Table (Sensor Mapping & Bearing Kinematics for 6205 bearing)
                rpm_val = 1480.0 if line["name"] != "HEAD" else 2950.0
                master = MasterTable(
                    machine_id=machine.id,
                    device_id=f"WVM_NODE_{(total_created % 12) + 1:02d}",
                    measurement_point="Spindle DE (Drive End)",
                    ball_circle_diameter=7.94,   # d = 7.94 mm
                    pitch_circle_diameter=39.04, # D = 39.04 mm (SKF 6205)
                    no_of_balls=9,               # N = 9
                    angle=0.0,                   # theta = 0 deg
                    rpm=rpm_val
                )
                db.add(master)
                db.flush()
                
                # Checkpoint Session
                checkpoint = Checkpoint(
                    master_id=master.id,
                    start=now - timedelta(minutes=15),
                    end=now - timedelta(minutes=14, seconds=55),
                    duration=5.0,
                    is_base=(m_idx == 0)
                )
                db.add(checkpoint)
                db.flush()
                
                # Generate Raw Waveform Buffer (2 seconds at 26.666 kHz = 53333 samples)
                fs = 26666.666
                waveform_samples = generate_synthetic_waveform(
                    condition=sim_condition,
                    duration_sec=2.0,
                    fs=fs,
                    rpm=rpm_val
                )
                
                # Compute 1-second trend metrics
                metrics = compute_time_domain_metrics(waveform_samples, fs=fs)
                
                # Add 5 seconds of 1 Hz trend metrics
                for sec in range(5):
                    trend = TrendMetric(
                        checkpoint_id=checkpoint.id,
                        timestamp=now - timedelta(minutes=15) + timedelta(seconds=sec),
                        axis="Z",
                        accel_rms=metrics["accel_rms"] * (1.0 + np.random.uniform(-0.02, 0.02)),
                        accel_peak=metrics["accel_peak"] * (1.0 + np.random.uniform(-0.03, 0.03)),
                        accel_p2p=metrics["accel_p2p"] * (1.0 + np.random.uniform(-0.03, 0.03)),
                        crest_factor=metrics["crest_factor"],
                        kurtosis=metrics["kurtosis"],
                        velocity_rms=metrics["velocity_rms"] * (1.0 + np.random.uniform(-0.02, 0.02)),
                        iso_zone=metrics["iso_zone"]
                    )
                    db.add(trend)
                    
                # Compress waveform to int16 bytes (zlib)
                sensitivity = 0.000122  # g/LSB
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
                total_created += 1
                
        db.commit()
        logger.info(f"Database successfully populated with {total_created} machines, sensors, checkpoints, and waveforms!")
        
    except Exception as e:
        db.rollback()
        logger.error(f"Error seeding database: {e}")
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
