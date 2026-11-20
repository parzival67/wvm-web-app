import zlib
import numpy as np
from typing import Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.models import (
    Checkpoint as CheckpointModel,
    WaveformChunk as WaveformChunkModel,
    Record as RecordModel,
    MasterTable as MasterTableModel
)
from app.schemas.fft import FftPlotResponse
from app.services.defect import calculate_defects

router = APIRouter(prefix="/vibration", tags=["vibration"])

SAMPLING_RATE_DEFAULT = 26666.666


def fetch_axis_samples(db: Session, checkpoint_id: int, axis: str) -> Tuple[np.ndarray, float]:
    """
    Fetch contiguous vibration samples for the specified checkpoint and axis.
    First tries compressed WaveformChunk blocks, then falls back to row-level Record table.
    """
    norm_axis = axis.strip().upper()
    
    # 1. Try WaveformChunk
    chunks = db.query(WaveformChunkModel).filter(
        WaveformChunkModel.checkpoint_id == checkpoint_id,
        WaveformChunkModel.axis.in_([norm_axis, norm_axis.lower()])
    ).order_by(WaveformChunkModel.start_time.asc()).all()

    if chunks:
        sample_arrays = []
        sample_rate = chunks[0].sample_rate or SAMPLING_RATE_DEFAULT
        for chunk in chunks:
            try:
                raw_bytes = zlib.decompress(chunk.raw_bytes)
                raw_int16 = np.frombuffer(raw_bytes, dtype=np.int16)
                samples = raw_int16.astype(np.float32) * float(chunk.sensitivity)
                sample_arrays.append(samples)
            except Exception:
                continue
        if sample_arrays:
            return np.concatenate(sample_arrays), sample_rate

    # 2. Fallback to Record table
    axis_col = norm_axis.lower()
    if hasattr(RecordModel, axis_col):
        records = db.query(getattr(RecordModel, axis_col)).filter(
            RecordModel.checkpoint_id == checkpoint_id,
            getattr(RecordModel, axis_col).isnot(None)
        ).order_by(RecordModel.timestamp.asc()).all()
        if records:
            samples = np.array([r[0] for r in records], dtype=np.float32)
            return samples, SAMPLING_RATE_DEFAULT

    raise ValueError(f"No waveform data available for checkpoint {checkpoint_id} on axis '{norm_axis}'")


def downsample_spectrum(freqs: np.ndarray, magnitudes: np.ndarray, max_points: int) -> Tuple[np.ndarray, np.ndarray]:
    """Reduce spectrum size while strictly preserving peaks via per-bucket max-hold on a deterministic frequency grid."""
    n = len(freqs)
    if n <= max_points:
        return freqs, magnitudes

    bucket_size = n / max_points
    out_freqs = []
    out_mags = []
    for i in range(max_points):
        start = int(i * bucket_size)
        end = int((i + 1) * bucket_size)
        if end <= start:
            end = start + 1
        chunk = magnitudes[start:end]
        peak_idx = start + int(np.argmax(chunk))
        bucket_f = 0.5 * (freqs[start] + freqs[end - 1])
        out_freqs.append(bucket_f)
        out_mags.append(magnitudes[peak_idx])
    return np.array(out_freqs, dtype=float), np.array(out_mags, dtype=float)



import scipy.signal.windows as sp_windows

def compute_fft_plot_internal(
    db: Session,
    checkpoint_id: int,
    axis: str,
    max_points: int = 2000,
    freq_min: float = 0.0,
    freq_max: Optional[float] = None,
    unit: str = "accel",
    window: str = "hann",
    hp_cutoff: float = 2.0,
    amp_scale: str = "linear",
    spectrum_type: str = "fft"
) -> dict:
    if not isinstance(max_points, int):
        max_points = 2000
    if not isinstance(freq_min, (int, float)):
        freq_min = 0.0
    if not isinstance(unit, str):
        unit = "accel"
    if not isinstance(hp_cutoff, (int, float)):
        hp_cutoff = 2.0

    samples, sample_rate = fetch_axis_samples(db, checkpoint_id, axis)
    n = len(samples)
    if n < 32:
        raise ValueError(f"Insufficient sample count ({n}) for FFT computation")

    # Time-domain RMS (in g)
    rms_g = float(np.sqrt(np.mean(np.square(samples))))

    # DC bias removal
    signal_centered = samples - np.mean(samples)

    # Window function selection with coherent gain normalization
    win_name = (window or "hann").lower().strip()
    if win_name in ("hamming", "hamm"):
        win = np.hamming(n)
    elif win_name in ("flattop", "flat_top", "flat"):
        win = sp_windows.flattop(n)
    elif win_name in ("blackman", "black"):
        win = np.blackman(n)
    elif win_name in ("rectangular", "rect", "uniform", "none"):
        win = np.ones(n, dtype=np.float64)
    else:
        win = np.hanning(n)

    win_corr = float(np.sum(win) / n)
    if win_corr == 0:
        win_corr = 1.0
    x_win = signal_centered * win

    # Real FFT
    freqs_full = np.fft.rfftfreq(n, d=1.0 / sample_rate)
    fft_vals = np.fft.rfft(x_win)
    
    # Magnitude in g Peak (single-sided spectrum)
    mag_g_peak = (np.abs(fft_vals) / (n * win_corr / 2.0)).astype(np.float64)
    if len(mag_g_peak) > 0:
        mag_g_peak[0] /= 2.0  # DC bin

    nyquist = sample_rate / 2.0
    max_limit = nyquist
    if freq_max is None or not isinstance(freq_max, (int, float)) or freq_max > max_limit:
        freq_max = max_limit
    if freq_min < 0:
        freq_min = 0.0
    if freq_max <= freq_min:
        freq_max = max_limit

    # Unit Conversion:
    # 1 g = 9806.65 mm/s^2
    two_pi_f = 2.0 * np.pi * np.maximum(freqs_full, 1.0)
    norm_unit = unit.lower().strip()

    if norm_unit in ("vel", "velocity", "mm/s", "mm/s rms"):
        # Velocity RMS = (g_peak * 9806.65 / 2*pi*f) / sqrt(2)
        magnitudes_full = (mag_g_peak * 9806.65 / two_pi_f) / np.sqrt(2.0)
        if hp_cutoff > 0:
            magnitudes_full[freqs_full < hp_cutoff] = 0.0
        effective_unit = "vel"
        valid_mags = magnitudes_full[freqs_full >= max(hp_cutoff, 0.5)]
        calculated_rms = float(np.sqrt(np.sum(np.square(valid_mags)))) if len(valid_mags) else rms_g
    elif norm_unit in ("disp", "displacement", "um", "microns"):
        # Displacement Peak-to-Peak (microns) = 2.0 * (g_peak * 9806.65 * 1000 / (2*pi*f)^2)
        magnitudes_full = 2.0 * (mag_g_peak * 9806.65 * 1000.0 / (two_pi_f ** 2))
        if hp_cutoff > 0:
            magnitudes_full[freqs_full < hp_cutoff] = 0.0
        effective_unit = "disp"
        valid_mags = magnitudes_full[freqs_full >= max(hp_cutoff, 0.5)]
        calculated_rms = float(np.max(valid_mags)) if len(valid_mags) else rms_g
    else:
        # Default Acceleration in g Peak
        magnitudes_full = mag_g_peak
        if hp_cutoff > 0:
            magnitudes_full[freqs_full < hp_cutoff] = 0.0
        effective_unit = "accel"
        calculated_rms = rms_g

    # Power Spectral Density (PSD) transformation if requested
    is_psd = (spectrum_type or "").lower().strip() == "psd"
    if is_psd:
        delta_f = max(sample_rate / max(n, 1), 0.001)
        if effective_unit == "vel":
            magnitudes_full = np.square(magnitudes_full) / delta_f
        elif effective_unit == "disp":
            magnitudes_full = np.square(magnitudes_full) / (8.0 * delta_f)
        else:
            magnitudes_full = np.square(magnitudes_full) / (2.0 * delta_f)

    # Amplitude scaling (linear vs dB)
    if (amp_scale or "").lower() == "db":
        magnitudes_full = 10.0 * np.log10(np.maximum(magnitudes_full, 1e-12)) if is_psd else 20.0 * np.log10(np.maximum(magnitudes_full, 1e-6))

    # Filter by frequency boundaries
    mask = (freqs_full >= freq_min) & (freqs_full <= freq_max)
    if not np.any(mask):
        mask = (freqs_full >= 0) & (freqs_full <= nyquist)

    freqs_filtered = freqs_full[mask]
    mags_filtered = magnitudes_full[mask]

    # Dominant peak search (ignore <= 2Hz DC shelf)
    search_mask = freqs_filtered >= max(freq_min, 2.0)
    if np.any(search_mask):
        valid_freqs = freqs_filtered[search_mask]
        valid_mags = mags_filtered[search_mask]
        dom_idx = int(np.argmax(valid_mags))
        dominant_freq = float(valid_freqs[dom_idx])
        dominant_amp = float(valid_mags[dom_idx])
    elif len(mags_filtered):
        dom_idx = int(np.argmax(mags_filtered))
        dominant_freq = float(freqs_filtered[dom_idx])
        dominant_amp = float(mags_filtered[dom_idx])
    else:
        dominant_freq = 0.0
        dominant_amp = 0.0

    # Downsample for high-performance chart rendering
    down_freqs, down_mags = downsample_spectrum(freqs_filtered, mags_filtered, max_points)

    # Optional bearing defect overlay data
    checkpoint = db.query(CheckpointModel).filter(CheckpointModel.id == checkpoint_id).first()
    master = db.query(MasterTableModel).filter(MasterTableModel.id == checkpoint.master_id).first() if checkpoint else None
    defect_info = None
    rpm = master.rpm if master else None
    if master and master.pitch_circle_diameter and master.ball_circle_diameter and master.no_of_balls:
        try:
            defect_info = calculate_defects(
                no_of_balls=master.no_of_balls,
                ball_circle_diameter=master.ball_circle_diameter,
                pitch_circle_diameter=master.pitch_circle_diameter,
                angle=master.angle or 0.0,
                rpm=rpm
            )
        except Exception:
            defect_info = None

    return {
        "checkpoint_id": checkpoint_id,
        "axis": axis.lower(),
        "sample_count": n,
        "rms": calculated_rms,
        "dominant_frequency_hz": round(dominant_freq, 2),
        "dominant_amplitude": dominant_amp,
        "sampling_rate_hz": sample_rate,
        "freq_min": float(freq_min),
        "freq_max": float(freq_max),
        "max_points": max_points,
        "point_count": len(down_freqs),
        "frequencies": [round(float(f), 3) for f in down_freqs],
        "magnitudes": [float(m) for m in down_mags],
        "unit": effective_unit,
        "rpm": rpm,
        "defect_frequencies": defect_info
    }


@router.get("/fft-plot/{checkpoint_id}", response_model=FftPlotResponse)
def get_fft_plot_data(
    checkpoint_id: int,
    axis: str = Query("z", description="Axis to plot: x, y, or z"),
    max_points: int = Query(2000, ge=10, le=20000, description="Max points in the plot series"),
    freq_min: float = Query(0.0, ge=0, description="Minimum frequency (Hz)"),
    freq_max: Optional[float] = Query(None, gt=0, description="Maximum frequency (Hz); defaults to Nyquist"),
    unit: str = Query("accel", description="Unit type: accel (g), vel (mm/s), or disp (um)"),
    window: str = Query("hann", description="Window function: hann, hamming, flattop, blackman, rectangular"),
    hp_cutoff: float = Query(2.0, ge=0, description="High-pass filter cutoff (Hz)"),
    amp_scale: str = Query("linear", description="Amplitude scale: linear or db"),
    spectrum_type: str = Query("fft", description="Spectrum type: fft or psd"),
    db: Session = Depends(get_db),
):
    """
    Get downsampled FFT/PSD spectrum for plotting a single checkpoint axis.
    Retrieves compressed waveform chunks or records, applies scientific windowing and unit integration.
    """
    if axis.lower() not in ("x", "y", "z"):
        if axis.upper() in ("ALL", "3-AXIS", "3AXIS", "A", "XYZ"):
            axis = "z"
        else:
            raise HTTPException(status_code=400, detail="Axis must be 'x', 'y', or 'z'")

    try:
        return compute_fft_plot_internal(
            db=db,
            checkpoint_id=checkpoint_id,
            axis=axis,
            max_points=max_points,
            freq_min=freq_min,
            freq_max=freq_max,
            unit=unit,
            window=window,
            hp_cutoff=hp_cutoff,
            amp_scale=amp_scale,
            spectrum_type=spectrum_type,
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"FFT plot calculation failed: {str(e)}")


@router.get("/fft-plot/recent-base/{master_id}", response_model=FftPlotResponse)
def get_recent_base_fft_plot(
    master_id: int,
    axis: str = Query("z", description="Axis to plot: x, y, or z"),
    max_points: int = Query(2000, ge=10, le=20000, description="Max points in the plot series"),
    freq_min: float = Query(0.0, ge=0, description="Minimum frequency (Hz)"),
    freq_max: Optional[float] = Query(None, gt=0, description="Maximum frequency (Hz); defaults to Nyquist"),
    unit: str = Query("accel", description="Unit type: accel, vel, or disp"),
    window: str = Query("hann", description="Window function: hann, hamming, flattop, blackman, rectangular"),
    hp_cutoff: float = Query(2.0, ge=0, description="High-pass filter cutoff (Hz)"),
    amp_scale: str = Query("linear", description="Amplitude scale: linear or db"),
    spectrum_type: str = Query("fft", description="Spectrum type: fft or psd"),
    db: Session = Depends(get_db),
):
    """
    Get downsampled FFT/PSD spectrum for plotting the most recent baseline checkpoint (is_base=True)
    associated with the given master_id.
    """
    if axis.lower() not in ("x", "y", "z"):
        if axis.upper() in ("ALL", "3-AXIS", "3AXIS", "A", "XYZ"):
            axis = "z"
        else:
            raise HTTPException(status_code=400, detail="Axis must be 'x', 'y', or 'z'")

    base_checkpoint = (
        db.query(CheckpointModel)
        .filter(CheckpointModel.master_id == master_id, CheckpointModel.is_base == True)
        .order_by(CheckpointModel.start.desc())
        .first()
    )

    if not base_checkpoint:
        raise HTTPException(
            status_code=404,
            detail=f"No baseline checkpoint found for master_id={master_id}. Designate a checkpoint as baseline first."
        )

    try:
        return compute_fft_plot_internal(
            db=db,
            checkpoint_id=base_checkpoint.id,
            axis=axis,
            max_points=max_points,
            freq_min=freq_min,
            freq_max=freq_max,
            unit=unit,
            window=window,
            hp_cutoff=hp_cutoff,
            amp_scale=amp_scale,
            spectrum_type=spectrum_type,
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Baseline FFT plot failed: {str(e)}")
