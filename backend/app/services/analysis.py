import numpy as np
from scipy import signal
from typing import Dict, Any, List, Optional
from app.services.defect import calculate_defects


def get_window(window_name: str, length: int) -> np.ndarray:
    name = (window_name or "hanning").lower()
    if name == "hamming":
        return signal.windows.hamming(length)
    elif name == "blackman":
        return signal.windows.blackman(length)
    elif name == "flattop":
        return signal.windows.flattop(length)
    elif name == "rectangular":
        return np.ones(length)
    else:  # default hanning
        return signal.windows.hann(length)


def compute_fft_spectrum(
    samples: np.ndarray,
    sample_rate: float = 26666.666,
    window: str = "hanning",
    unit: str = "velocity",      # "acceleration", "velocity", "displacement"
    scale: str = "linear",       # "linear", "log", "db"
    max_freq_hz: float = 5000.0,
    num_peaks: int = 10,
    rpm: Optional[float] = None
) -> Dict[str, Any]:
    """
    Compute high-resolution FFT spectrum with scientific windowing,
    spectral integration (to velocity mm/s or displacement um),
    peak detection, and order tracking.
    """
    N = len(samples)
    if N < 64:
        return {
            "frequencies": [],
            "amplitudes": [],
            "unit": unit,
            "window": window,
            "scale": scale,
            "nyquist_hz": sample_rate / 2.0,
            "freq_resolution_hz": 0.0,
            "dominant_peaks": []
        }
        
    # Remove DC bias
    x = samples - np.mean(samples)
    
    # Apply Window Function
    win = get_window(window, N)
    win_corr = np.sum(win) / N  # Coherent gain correction
    x_win = x * win
    
    # Fast Fourier Transform (real FFT)
    fft_vals = np.fft.rfft(x_win)
    freqs = np.fft.rfftfreq(N, d=1.0 / sample_rate)
    
    # Raw magnitude spectrum in acceleration (g Peak)
    # Factor of 2.0 for single-sided spectrum (except DC and Nyquist)
    mag_g_peak = (np.abs(fft_vals) / (N * win_corr / 2.0))
    if len(mag_g_peak) > 0:
        mag_g_peak[0] /= 2.0  # DC bin
        
    # Convert to requested Engineering Units:
    # 1 g = 9806.65 mm/s^2
    # Velocity: V(f) = A(f) / (2 * pi * f) * 9806.65 (mm/s Peak or RMS)
    # Displacement: D(f) = A(f) / ((2 * pi * f)^2) * 9806.65 * 1000 (um Peak or Pk-Pk)
    
    two_pi_f = 2.0 * np.pi * np.maximum(freqs, 1.0)  # avoid division by zero at DC
    
    if unit.lower() in ("velocity", "velocity_rms", "mm/s", "mm/s rms"):
        unit_label = "mm/s RMS"
        # Velocity RMS = (Peak / sqrt(2)) * 9806.65 / (2*pi*f)
        amps = (mag_g_peak * 9806.65 / two_pi_f) / np.sqrt(2.0)
        amps[freqs < 2.0] = 0.0  # High-pass filter DC offset below 2Hz
    elif unit.lower() in ("velocity_peak", "mm/s peak"):
        unit_label = "mm/s Peak"
        amps = (mag_g_peak * 9806.65 / two_pi_f)
        amps[freqs < 2.0] = 0.0
    elif unit.lower() in ("displacement", "um", "um p-p", "microns"):
        unit_label = "µm Pk-Pk"
        amps = 2.0 * (mag_g_peak * 9806.65 * 1000.0 / (two_pi_f ** 2))
        amps[freqs < 2.0] = 0.0
    else:  # default acceleration
        unit_label = "g Peak"
        amps = mag_g_peak
        
    # Apply frequency range cutoff
    cutoff_idx = np.searchsorted(freqs, max_freq_hz)
    if cutoff_idx == 0:
        cutoff_idx = len(freqs)
    freqs_cut = freqs[:cutoff_idx]
    amps_cut = amps[:cutoff_idx]
    
    # Downsample if too dense for web transfer (max 4096 display points)
    if len(freqs_cut) > 4096:
        step = int(np.ceil(len(freqs_cut) / 4096.0))
        freqs_out = freqs_cut[::step].tolist()
        amps_out = amps_cut[::step].tolist()
    else:
        freqs_out = freqs_cut.tolist()
        amps_out = amps_cut.tolist()
        
    # Scale transformation if dB or log requested
    if scale.lower() == "db":
        # Reference: 1.0 (for g or mm/s) or 10^-6
        ref = 1e-6
        amps_out = [float(round(20.0 * np.log10(max(a, ref) / 1.0), 2)) for a in amps_out]
        unit_label += " (dB)"
    else:
        amps_out = [float(round(a, 6)) for a in amps_out]
        
    freqs_out = [float(round(f, 2)) for f in freqs_out]
    
    # Peak detection using scipy find_peaks
    peak_indices, _ = signal.find_peaks(amps_cut, distance=max(5, len(amps_cut) // 200), prominence=np.max(amps_cut) * 0.05)
    
    # Sort peaks by amplitude descending
    sorted_peaks = sorted(peak_indices, key=lambda idx: amps_cut[idx], reverse=True)[:num_peaks]
    
    freq_1x = (rpm / 60.0) if (rpm and rpm > 0) else None
    
    dominant_peaks = []
    for rank, p_idx in enumerate(sorted_peaks, 1):
        f_val = float(round(freqs_cut[p_idx], 2))
        a_val = float(round(amps_cut[p_idx], 5))
        order_val = round(f_val / freq_1x, 2) if freq_1x else None
        dominant_peaks.append({
            "rank": rank,
            "frequency_hz": f_val,
            "order": order_val,
            "amplitude": a_val,
            "unit": unit_label
        })
        
    return {
        "frequencies": freqs_out,
        "amplitudes": amps_out,
        "unit": unit_label,
        "window": window,
        "scale": scale,
        "nyquist_hz": round(sample_rate / 2.0, 1),
        "freq_resolution_hz": round(sample_rate / N, 3),
        "dominant_peaks": dominant_peaks
    }
