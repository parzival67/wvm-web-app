import zlib
import numpy as np
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db import get_db
from app.models.models import WaveformChunk as WaveformChunkModel, Checkpoint as CheckpointModel, MasterTable as MasterTableModel
from app.schemas.analysis import FFTRequest, FFTResponse
from app.services.analysis import compute_fft_spectrum
from app.services.defect import calculate_defects
from app.services.signal_processing import compute_time_domain_metrics

router = APIRouter(prefix="/analysis", tags=["analysis"])


@router.post("/fft", response_model=FFTResponse)
def calculate_fft(req: FFTRequest, db: Session = Depends(get_db)):
    """
    Compute FFT spectrum for a waveform chunk or latest checkpoint chunk.
    Provides windowing (Hanning/Hamming/Blackman/Flattop/Rectangular),
    units (acceleration g, velocity mm/s, displacement um), scaling (linear, log, dB),
    and bearing defect overlays.
    """
    chunk = None
    if req.chunk_id:
        chunk = db.query(WaveformChunkModel).filter(WaveformChunkModel.id == req.chunk_id).first()
    elif req.checkpoint_id:
        query = db.query(WaveformChunkModel).filter(WaveformChunkModel.checkpoint_id == req.checkpoint_id)
        if req.axis:
            query = query.filter(WaveformChunkModel.axis == req.axis.upper())
        chunk = query.order_by(WaveformChunkModel.start_time.desc()).first()
        
    if not chunk:
        raise HTTPException(status_code=404, detail="No waveform chunk found for FFT analysis")
        
    try:
        raw_bytes = zlib.decompress(chunk.raw_bytes)
        raw_int16 = np.frombuffer(raw_bytes, dtype=np.int16)
        samples_g = np.array(raw_int16 * chunk.sensitivity, dtype=np.float32)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to decompress waveform: {e}")
        
    # Get bearing parameters & RPM from master table
    checkpoint = db.query(CheckpointModel).filter(CheckpointModel.id == chunk.checkpoint_id).first()
    master = db.query(MasterTableModel).filter(MasterTableModel.id == checkpoint.master_id).first() if checkpoint else None
    
    rpm = master.rpm if master else None
    defect_info = None
    if master and master.pitch_circle_diameter and master.ball_circle_diameter and master.no_of_balls:
        defect_info = calculate_defects(
            no_of_balls=master.no_of_balls,
            ball_circle_diameter=master.ball_circle_diameter,
            pitch_circle_diameter=master.pitch_circle_diameter,
            angle=master.angle or 0.0,
            rpm=rpm
        )
        
    time_metrics = compute_time_domain_metrics(samples_g, fs=chunk.sample_rate)
    
    fft_result = compute_fft_spectrum(
        samples=samples_g,
        sample_rate=chunk.sample_rate,
        window=req.window or "hanning",
        unit=req.unit or "velocity",
        scale=req.scale or "linear",
        max_freq_hz=req.max_freq_hz or 5000.0,
        num_peaks=req.num_peaks or 10,
        rpm=rpm
    )
    
    return {
        **fft_result,
        "rpm": rpm,
        "defect_frequencies": defect_info,
        "time_metrics": time_metrics
    }
