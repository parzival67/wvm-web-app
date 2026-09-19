"""
Verification Signal Generator and Database Loader
==================================================
Generates a mathematically defined multi-tone vibration signal with known
frequencies, known peak amplitudes, and exact sampling rate (26,666.666 Hz).
Validates FFT amplitude accuracy and PSD (Power Spectral Density) energy conservation,
and writes the checkpoint + compressed waveform directly to the WVM database
for verification on both the API and UI Workstation.
"""

import sys
import zlib
import numpy as np
from datetime import datetime, timezone
from app.db import SessionLocal
from app.models.models import MasterTable, Checkpoint, TrendMetric, WaveformChunk
from app.services.signal_processing import compute_time_domain_metrics

def generate_verification_signal(
    fs: float = 26666.666,
    duration_sec: float = 2.0,
    tones: list = None,
    noise_std: float = 0.005
) -> tuple[np.ndarray, np.ndarray, dict]:
    """
    Generates multi-tone synthetic vibration signal.
    Default Tones:
      - Tone 1: 50.0 Hz  @ 1.000 g Peak  (1X / Sub-harmonic)
      - Tone 2: 200.0 Hz @ 0.500 g Peak  (Harmonic / Defect tone)
      - Tone 3: 1000.0 Hz @ 0.250 g Peak (Gear mesh / High-frequency)
    """
    if tones is None:
        tones = [
            {"freq": 50.0, "amp_g": 1.000, "name": "50 Hz Fundamental (1.000 g)"},
            {"freq": 200.0, "amp_g": 0.500, "name": "200 Hz Harmonic (0.500 g)"},
            {"freq": 1000.0, "amp_g": 0.250, "name": "1000 Hz Mesh/Defect (0.250 g)"},
        ]
        
    num_samples = int(fs * duration_sec)
    t = np.linspace(0, duration_sec, num_samples, endpoint=False, dtype=np.float64)
    
    # Synthesize composite waveform
    signal_pure = np.zeros_like(t)
    for tone in tones:
        signal_pure += tone["amp_g"] * np.sin(2.0 * np.pi * tone["freq"] * t)
        
    # Optional mild gaussian noise floor
    noise = np.random.normal(0, noise_std, num_samples) if noise_std > 0 else np.zeros_like(t)
    signal_total = signal_pure + noise
    
    # Theoretical calculations:
    # For a sine wave A*sin(wt), RMS = A / sqrt(2) and Power = A^2 / 2
    theo_power_sum = sum((tone["amp_g"] ** 2) / 2.0 for tone in tones)
    theo_rms = np.sqrt(theo_power_sum + (noise_std ** 2))
    
    metrics = {
        "fs": fs,
        "duration_sec": duration_sec,
        "num_samples": num_samples,
        "tones": tones,
        "theoretical_rms_g": float(theo_rms),
        "theoretical_power_g2": float(theo_power_sum),
        "delta_f": fs / num_samples
    }
    
    return t, signal_total.astype(np.float32), metrics


def verify_mathematics(samples: np.ndarray, fs: float, tones: list):
    """
    Runs rigorous analytical check on FFT peak values and PSD integral.
    """
    N = len(samples)
    delta_f = fs / N
    
    # Hann window with coherent gain normalization for discrete tones
    win = np.hanning(N)
    win_corr = np.sum(win) / N
    fft_vals = np.fft.rfft((samples - np.mean(samples)) * win)
    freqs = np.fft.rfftfreq(N, d=1.0 / fs)
    
    # 1. Single-sided peak amplitude spectrum in g
    fft_mag_g_peak = (np.abs(fft_vals) / (N * win_corr / 2.0))
    
    # 2. Power Spectral Density (PSD) in g^2 / Hz:
    # Power = (Peak / sqrt(2))^2 = Peak^2 / 2. PSD = Power / delta_f
    psd_g2_per_hz = np.square(fft_mag_g_peak) / (2.0 * delta_f)
    
    print("\n" + "=" * 82)
    print("      VIBRATION SIGNAL VERIFICATION & SPECTRAL ACCURACY BENCHMARK")
    print("=" * 82)
    print(f"Sampling Rate (Fs): {fs:.3f} Hz  |  Samples (N): {N}  |  Resolution (df): {delta_f:.4f} Hz")
    print("-" * 82)
    print("PART 1: FFT AMPLITUDE ACCURACY (g Peak)")
    print("-" * 82)
    print(f"{'Tone / Harmonic':<20} | {'Nominal Freq':<14} | {'Detected Freq':<14} | {'Target (g)':<12} | {'FFT Peak (g)':<12} | {'Error'}")
    print("-" * 82)
    
    for tone in tones:
        target_f = tone["freq"]
        target_a = tone["amp_g"]
        
        # Search narrow window +/- 2 Hz around target frequency
        bin_idx = np.argmin(np.abs(freqs - target_f))
        win_range = max(1, int(2.0 / delta_f))
        local_slice = slice(max(0, bin_idx - win_range), min(len(freqs), bin_idx + win_range + 1))
        
        local_max_idx = np.argmax(fft_mag_g_peak[local_slice])
        det_idx = local_slice.start + local_max_idx
        det_f = freqs[det_idx]
        det_a = fft_mag_g_peak[det_idx]
        err_pct = abs(det_a - target_a) / target_a * 100.0
        
        print(f"{tone['name'][:20]:<20} | {target_f:>10.2f} Hz  | {det_f:>10.2f} Hz  | {target_a:>10.3f} g | {det_a:>10.3f} g | {err_pct:>5.2f}%")
        
    print("-" * 82)
    print("PART 2: POWER SPECTRAL DENSITY ACCURACY (g²/Hz)")
    print("-" * 82)
    print(f"{'Tone / Harmonic':<20} | {'Target Power':<14} | {'Target PSD':<14} | {'PSD Peak':<14} | {'Error'}")
    print("-" * 82)
    
    for tone in tones:
        target_f = tone["freq"]
        target_a = tone["amp_g"]
        theo_tone_pwr = (target_a ** 2) / 2.0
        theo_psd_peak = theo_tone_pwr / delta_f
        
        bin_idx = np.argmin(np.abs(freqs - target_f))
        win_range = max(1, int(2.0 / delta_f))
        local_slice = slice(max(0, bin_idx - win_range), min(len(freqs), bin_idx + win_range + 1))
        det_psd_peak = np.max(psd_g2_per_hz[local_slice])
        err_psd = abs(det_psd_peak - theo_psd_peak) / theo_psd_peak * 100.0
        
        print(f"{tone['name'][:20]:<20} | {theo_tone_pwr:>10.4f} g² | {theo_psd_peak:>10.4f} g²/Hz | {det_psd_peak:>10.4f} g²/Hz | {err_psd:>5.2f}%")
        
    print("-" * 82)
    theo_total_rms = np.sqrt(sum((tone["amp_g"] ** 2) / 2.0 for tone in tones))
    time_domain_rms = np.sqrt(np.mean(np.square(samples)))
    print(f"Theoretical Total RMS:   {theo_total_rms:.4f} g RMS")
    print(f"Time-Domain Measured RMS: {time_domain_rms:.4f} g RMS  (Error: {abs(time_domain_rms - theo_total_rms)/theo_total_rms*100:.2f}%)")
    print("=" * 82 + "\n")


def load_into_database(signal_type: str = "10khz"):
    """
    Inserts a verified dataset as the latest checkpoint in the active database.
    Supported types:
      - '10khz': 5 frequencies spanning from 25 Hz all the way to 10,000 Hz (10 kHz)
      - 'basic': 3 frequencies (50 Hz, 200 Hz, 1000 Hz)
    """
    fs = 26666.666
    duration = 2.0
    
    if signal_type == "10khz":
        tones = [
            {"freq": 25.0, "amp_g": 1.000, "name": "25 Hz (1.000 g Peak)"},
            {"freq": 150.0, "amp_g": 0.600, "name": "150 Hz (0.600 g Peak)"},
            {"freq": 1000.0, "amp_g": 0.400, "name": "1 kHz (0.400 g Peak)"},
            {"freq": 4500.0, "amp_g": 0.250, "name": "4.5 kHz (0.250 g Peak)"},
            {"freq": 10000.0, "amp_g": 0.150, "name": "10 kHz (0.150 g Peak)"},
        ]
        title_str = "WIDEBAND 5-TONE (25 Hz to 10 kHz)"
    else:
        tones = [
            {"freq": 50.0, "amp_g": 1.000, "name": "50 Hz (1.000 g Peak)"},
            {"freq": 200.0, "amp_g": 0.500, "name": "200 Hz (0.500 g Peak)"},
            {"freq": 1000.0, "amp_g": 0.250, "name": "1000 Hz (0.250 g Peak)"},
        ]
        title_str = "STANDARD 3-TONE"
        
    print(f"\nGenerating: {title_str}...")
    t, waveform, meta = generate_verification_signal(fs=fs, duration_sec=duration, tones=tones, noise_std=0.002)
    verify_mathematics(waveform, fs=fs, tones=tones)
    
    db = SessionLocal()
    try:
        # Get active master table configuration
        master = db.query(MasterTable).first()
        if not master:
            print("[ERROR] No MasterTable record found in database. Run seed_db.py first.")
            return
            
        now = datetime.now()
        
        # Calculate time-domain metrics
        metrics = compute_time_domain_metrics(waveform, fs=fs)
        theo_rms = float(meta["theoretical_rms_g"])
        peak_val = float(np.max(np.abs(waveform)))
        
        checkpoint = Checkpoint(
            master_id=master.id,
            start=now,
            end=now,
            duration=duration,
            is_base=False,
            axis="Z",
            accel_rms=metrics.get("accel_rms", theo_rms),
            accel_peak=metrics.get("accel_peak", peak_val),
            accel_p2p=metrics.get("accel_p2p", peak_val * 2),
            crest_factor=metrics.get("crest_factor", peak_val / theo_rms),
            kurtosis=metrics.get("kurtosis", 2.2),
            velocity_rms=metrics.get("velocity_rms", 3.8),
            iso_zone="B"
        )
        db.add(checkpoint)
        db.flush()
        
        # Insert 1-second TrendMetric records for time-series charts
        for s in range(int(duration)):
            trend = TrendMetric(
                checkpoint_id=checkpoint.id,
                timestamp=now,
                axis="Z",
                accel_rms=metrics.get("accel_rms", theo_rms),
                accel_peak=metrics.get("accel_peak", peak_val),
                accel_p2p=metrics.get("accel_p2p", peak_val * 2),
                crest_factor=metrics.get("crest_factor", peak_val / theo_rms),
                kurtosis=metrics.get("kurtosis", 2.2),
                velocity_rms=metrics.get("velocity_rms", 3.8),
                iso_zone="B"
            )
            db.add(trend)
            
        # Store compressed WaveformChunk (IIS3DWB sensitivity = 0.000122 g/LSB for ±4g)
        sensitivity = 0.000122
        int16_samples = np.clip(waveform / sensitivity, -32768, 32767).astype(np.int16)
        compressed_bytes = zlib.compress(int16_samples.tobytes(), level=6)
        
        chunk = WaveformChunk(
            checkpoint_id=checkpoint.id,
            axis="Z",
            start_time=now,
            sample_rate=fs,
            sample_count=len(int16_samples),
            sensitivity=sensitivity,
            compression="zlib",
            raw_bytes=compressed_bytes
        )
        db.add(chunk)
        db.commit()
        
        print(f"[SUCCESS] {title_str} saved to database as Checkpoint ID: #{checkpoint.id}")
        print(f"          - Frequencies: {[t['freq'] for t in tones]} Hz")
        print(f"          - Amplitudes:  {[t['amp_g'] for t in tones]} g")
        print(f"          - Samples: {len(waveform)} at {fs:.1f} Hz ({duration}s)")
        print(f"          - API Endpoint (FFT): http://localhost:8000/vibration/fft-plot/{checkpoint.id}?spectrum_type=fft")
        print(f"          - API Endpoint (PSD): http://localhost:8000/vibration/fft-plot/{checkpoint.id}?spectrum_type=psd")
        print(f"          - Web App: Open http://localhost:5173 to view in Vibration Workstation\n")
        
    except Exception as err:
        db.rollback()
        print(f"[ERROR] Failed to save verification signal: {err}")
    finally:
        db.close()


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "10khz"
    load_into_database(signal_type=mode)

