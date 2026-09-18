from sqlalchemy import Column, Integer, String, DateTime, Boolean, Float, ForeignKey, LargeBinary
from sqlalchemy.orm import relationship
from app.db import Base


class Machine(Base):
    __tablename__ = 'machine'

    id = Column(Integer, primary_key=True, index=True)
    type = Column(String, nullable=True)           # Machine Type (e.g. CNC Mill, Grinder, Lathe)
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
    master_tables = relationship("MasterTable", back_populates="machine", cascade="all, delete-orphan")


class MasterTable(Base):
    __tablename__ = 'master_table'

    id = Column(Integer, primary_key=True, index=True)
    machine_id = Column(Integer, ForeignKey('machine.id'), nullable=False)
    device_id = Column(String, nullable=True, index=True)  # Hardware MAC/Node ID, e.g. WVM_NODE_01
    measurement_point = Column(String, nullable=True)      # e.g. Spindle DE, Motor NDE, Gearbox Drive
    ball_circle_diameter = Column(Float, nullable=True)    # d (mm)
    pitch_circle_diameter = Column(Float, nullable=True)   # D (mm)
    no_of_balls = Column(Integer, nullable=True)           # N
    angle = Column(Float, nullable=True)                   # Contact angle theta (deg)
    rpm = Column(Float, nullable=True)                     # Nominal shaft speed (RPM)
    sample_interval_sec = Column(Integer, default=600, nullable=True)  # Sampling cycle interval (seconds)
    sample_duration_sec = Column(Integer, default=5, nullable=True)    # Burst duration (seconds)
    measurement_axis = Column(String(10), default="Z", nullable=True)  # Axis: "Z", "X", or "Y"
    accel_range_g = Column(Integer, default=4, nullable=True)          # Full-scale range: 2, 4, 8, 16 (±g)

    # Relationships
    machine = relationship("Machine", back_populates="master_tables")
    checkpoints = relationship("Checkpoint", back_populates="master_table", cascade="all, delete-orphan")


class Checkpoint(Base):
    __tablename__ = 'checkpoint'

    id = Column(Integer, primary_key=True, index=True)
    master_id = Column(Integer, ForeignKey('master_table.id'), nullable=False, index=True)
    start = Column(DateTime, nullable=True, index=True)
    end = Column(DateTime, nullable=True)
    duration = Column(Float, nullable=True)
    is_base = Column(Boolean, default=False, index=True)
    axis = Column(String(10), nullable=True)
    accel_rms = Column(Float, nullable=True)
    accel_peak = Column(Float, nullable=True)
    accel_p2p = Column(Float, nullable=True)
    crest_factor = Column(Float, nullable=True)
    kurtosis = Column(Float, nullable=True)
    velocity_rms = Column(Float, nullable=True)
    iso_zone = Column(String(10), nullable=True)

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
