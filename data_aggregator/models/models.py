from sqlalchemy import Column, Integer, String, DateTime, Boolean, Float, ForeignKey, LargeBinary, JSON
from sqlalchemy.orm import relationship
from db import Base


class Machine(Base):
    __tablename__ = 'machine'

    id = Column(Integer, primary_key=True, index=True)
    work_center_id = Column(String, nullable=True)
    type = Column(String, nullable=True)
    make = Column(String, nullable=True)
    model = Column(String, nullable=True)
    year_of_installation = Column(Integer, nullable=True)
    cnc_controller = Column(String, nullable=True)
    cnc_controller_service = Column(String, nullable=True)
    remarks = Column(String, nullable=True)
    calibration_date = Column(DateTime, nullable=True)
    calibration_due_date = Column(DateTime, nullable=True)
    password = Column(String, nullable=True)
    user_id = Column(Integer, nullable=True)

    # Relationships
    master_tables = relationship("MasterTable", back_populates="machine")


class MasterTable(Base):
    __tablename__ = 'master_table'

    id = Column(Integer, primary_key=True, index=True)
    machine_id = Column(Integer, ForeignKey('machine.id'), nullable=False)
    device_id = Column(String, nullable=True, index=True)
    measurement_point = Column(String, nullable=True)
    location = Column(String(150), nullable=True)
    ball_circle_diameter = Column(Float, nullable=True)
    pitch_circle_diameter = Column(Float, nullable=True)
    no_of_balls = Column(Integer, nullable=True)
    angle = Column(Float, nullable=True)
    rpm = Column(Float, nullable=True)
    sample_interval_sec = Column(Integer, default=600, nullable=True)
    sample_duration_sec = Column(Integer, default=5, nullable=True)
    measurement_axis = Column(String(10), default="ALL", nullable=True)
    accel_range_g = Column(Integer, default=4, nullable=True)

    # Triggering Configuration
    trigger_mode = Column(String(64), default="interval", nullable=True)
    state_node_id = Column(String(64), nullable=True)
    state_node_channel = Column(String(10), default="ch0", nullable=True)
    idle_current = Column(Float, default=3.0, nullable=True)
    idle_tolerance_pct = Column(Float, default=10.0, nullable=True)
    idle_dwell_sec = Column(Float, default=3.0, nullable=True)
    idle_duration_sec = Column(Integer, default=5, nullable=True)
    idle_current_min = Column(Float, default=1.5, nullable=True)
    idle_current_max = Column(Float, default=4.5, nullable=True)
    cooldown_sec = Column(Integer, default=300, nullable=True)

    # Relationships
    machine = relationship("Machine", back_populates="master_tables")
    checkpoints = relationship("Checkpoint", back_populates="master_table")


class Checkpoint(Base):
    __tablename__ = 'checkpoint'

    id = Column(Integer, primary_key=True, index=True)
    master_id = Column(Integer, ForeignKey('master_table.id'), nullable=False)
    start = Column(DateTime, nullable=True)
    end = Column(DateTime, nullable=True)
    duration = Column(Float, nullable=True)
    is_base = Column(Boolean, default=False)
    axis = Column(String(10), nullable=True)
    accel_rms = Column(Float, nullable=True)
    accel_peak = Column(Float, nullable=True)
    accel_p2p = Column(Float, nullable=True)
    crest_factor = Column(Float, nullable=True)
    kurtosis = Column(Float, nullable=True)
    velocity_rms = Column(Float, nullable=True)
    iso_zone = Column(String(10), nullable=True)

    # Trigger Status & Context
    trigger_type = Column(String(20), default="interval", nullable=True)
    trigger_details = Column(JSON, nullable=True)
    name = Column(String(200), nullable=True)  # User-provided session name (manual captures)

    # Relationships
    master_table = relationship("MasterTable", back_populates="checkpoints")
    records = relationship("Record", back_populates="checkpoint", cascade="all, delete-orphan")
    trend_metrics = relationship("TrendMetric", back_populates="checkpoint", cascade="all, delete-orphan")
    waveform_chunks = relationship("WaveformChunk", back_populates="checkpoint", cascade="all, delete-orphan")


class TrendMetric(Base):
    """
    Tier 1 Storage: 1-second statistical metrics for long-term trending,
    ISO 10816/20816 condition monitoring, and alerting.
    """
    __tablename__ = 'trend_metric'

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    checkpoint_id = Column(Integer, ForeignKey('checkpoint.id', ondelete='CASCADE'), nullable=False, index=True)
    timestamp = Column(DateTime, nullable=False, index=True)
    axis = Column(String(1), nullable=False)  # 'X', 'Y', or 'Z'
    
    # Time-Domain Acceleration Metrics (g)
    accel_rms = Column(Float(precision=24), nullable=False)
    accel_peak = Column(Float(precision=24), nullable=False)
    accel_p2p = Column(Float(precision=24), nullable=False)
    crest_factor = Column(Float(precision=24), nullable=False)
    kurtosis = Column(Float(precision=24), nullable=False)
    
    # ISO 10816 Vibration Severity Metrics (mm/s RMS)
    velocity_rms = Column(Float(precision=24), nullable=False)
    iso_zone = Column(String(1), nullable=False)  # 'A', 'B', 'C', or 'D'

    # Relationships
    checkpoint = relationship("Checkpoint", back_populates="trend_metrics")


class WaveformChunk(Base):
    """
    Tier 2 Storage: Compressed contiguous time-domain waveform blocks
    stored as binary BYTEA for fast retrieval and on-demand FFT / defect analysis.
    """
    __tablename__ = 'waveform_chunk'

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    checkpoint_id = Column(Integer, ForeignKey('checkpoint.id', ondelete='CASCADE'), nullable=False, index=True)
    axis = Column(String(1), nullable=False)
    start_time = Column(DateTime, nullable=False, index=True)
    sample_rate = Column(Float, nullable=False, default=26666.666)
    sample_count = Column(Integer, nullable=False)
    sensitivity = Column(Float, nullable=False, default=0.000122)
    compression = Column(String(16), nullable=False, default='zlib')
    
    # Compressed raw binary samples (int16 array or float32 array)
    raw_bytes = Column(LargeBinary, nullable=False)

    # Relationships
    checkpoint = relationship("Checkpoint", back_populates="waveform_chunks")


class Record(Base):
    """
    Legacy row-per-sample storage (maintained for backwards compatibility).
    """
    __tablename__ = 'record'

    checkpoint_id = Column(Integer, ForeignKey('checkpoint.id', ondelete='CASCADE'), primary_key=True)
    timestamp = Column(DateTime, primary_key=True)
    
    x = Column(Float(precision=24), nullable=True)
    y = Column(Float(precision=24), nullable=True)
    z = Column(Float(precision=24), nullable=True)

    checkpoint = relationship("Checkpoint", back_populates="records")
