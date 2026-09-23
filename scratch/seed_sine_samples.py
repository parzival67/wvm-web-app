import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

import zlib
import datetime
import numpy as np
from app.db import SessionLocal
from app.models.models import Checkpoint, WaveformChunk, MasterTable

def seed_sine_samples():
    db = SessionLocal()
    try:
        master = db.query(MasterTable).filter(MasterTable.id == 1).first()
        if not master:
            print("Master sensor #1 not found!")
            return

        sample_rate = 26666.666
        duration = 5.0
        n_samples = int(duration * sample_rate)
        t = np.arange(n_samples) / sample_rate
        sensitivity = 0.000122

        test_configs = [
            {"freq": 10.0, "name": "Sine Wave 10 Hz (1g pk, 2g pk-pk)"},
            {"freq": 100.0, "name": "Sine Wave 100 Hz (1g pk, 2g pk-pk)"},
            {"freq": 1000.0, "name": "Sine Wave 1000 Hz (1g pk, 2g pk-pk)"},
            {"freq": 10000.0, "name": "Sine Wave 10,000 Hz (1g pk, 2g pk-pk)"},
        ]

        now = datetime.datetime.now()
        created_ids = []

        for idx, cfg in enumerate(test_configs):
            freq = cfg["freq"]
            name = cfg["name"]
            
            # Pure sine wave with exactly 1.0g peak (2.0g pk-pk)
            y = 1.0 * np.sin(2.0 * np.pi * freq * t)
            
            accel_rms = float(np.sqrt(np.mean(y ** 2)))
            accel_peak = float(np.max(np.abs(y)))
            accel_p2p = float(np.max(y) - np.min(y))
            crest_factor = float(accel_peak / (accel_rms + 1e-9))
            kurtosis = 1.50
            
            # Theoretical velocity RMS (mm/s RMS): (1.0 * 9806.65 / (2*pi*freq)) / sqrt(2)
            vel_rms = float((1.0 * 9806.65 / (2.0 * np.pi * max(freq, 1.0))) / np.sqrt(2.0))
            iso_zone = "A" if vel_rms <= 1.4 else ("B" if vel_rms <= 2.8 else ("C" if vel_rms <= 4.5 else "D"))

            start_time = now + datetime.timedelta(seconds=idx * 10)
            end_time = start_time + datetime.timedelta(seconds=duration)

            cp = Checkpoint(
                master_id=master.id,
                start=start_time,
                end=end_time,
                duration=duration,
                is_base=False,
                axis="Z",
                accel_rms=round(accel_rms, 4),
                accel_peak=round(accel_peak, 4),
                accel_p2p=round(accel_p2p, 4),
                crest_factor=round(crest_factor, 3),
                kurtosis=round(kurtosis, 2),
                velocity_rms=round(vel_rms, 3),
                iso_zone=iso_zone,
                trigger_type="manual",
                trigger_details={"type": "calibration_sine_benchmark", "frequency_hz": freq, "peak_g": 1.0},
                name=name,
            )
            db.add(cp)
            db.flush()

            # Encode into int16 compressed binary
            raw_int16 = np.round(y / sensitivity).clip(-32767, 32767).astype(np.int16)
            raw_bytes = zlib.compress(raw_int16.tobytes())

            for ax in ["X", "Y", "Z"]:
                chunk = WaveformChunk(
                    checkpoint_id=cp.id,
                    axis=ax,
                    start_time=start_time,
                    sample_rate=sample_rate,
                    sample_count=n_samples,
                    sensitivity=sensitivity,
                    compression="zlib",
                    raw_bytes=raw_bytes,
                )
                db.add(chunk)

            created_ids.append((cp.id, name, freq))

        db.commit()
        print(f"Successfully created {len(created_ids)} sine benchmark checkpoints:")
        for cid, cname, cfreq in created_ids:
            print(f"  Checkpoint #{cid}: {cname} (Freq={cfreq} Hz)")

    except Exception as e:
        db.rollback()
        print("Error seeding sine samples:", e)
    finally:
        db.close()

if __name__ == "__main__":
    seed_sine_samples()
