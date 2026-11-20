from sqlalchemy import Column, Integer, String, DateTime, Boolean, Float, ForeignKey, LargeBinary, JSON
from sqlalchemy.orm import relationship
from app.db import Base


class StateNode(Base):
    """
    ESP32-S3 Multi-Channel AC Current Monitor Node (SCT-013).
    Captures True-RMS spindle current at 5,000 smp/s, streams at 1 Hz over MQTT,
    and enables dry-run idle threshold triggering for vibration telemetry.
    """
    __tablename__ = 'state_node'

    id = Column(Integer, primary_key=True, index=True)
    device_id = Column(String(64), unique=True, nullable=False, index=True)  # MAC ID, e.g. "s3-a73c30"
    name = Column(String(100), nullable=True)                                # Friendly alias e.g. "Spindle Current Monitor"
    ip = Column(String(45), nullable=True)
    publish_interval_ms = Column(Integer, default=1000, nullable=True)
    channels_config = Column(JSON, nullable=True)                            # Dict of per-channel calibration & enable flags
    last_readings = Column(JSON, nullable=True)                              # Live True-RMS Amps e.g. {"ch0": 3.42, "ch2": 12.18}
    last_seen = Column(DateTime, nullable=True)
    is_online = Column(Boolean, default=False, nullable=True)
    created_at = Column(DateTime, nullable=True)

    # Relationships
    master_tables = relationship("MasterTable", back_populates="state_node")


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
    location = Column(String(150), nullable=True)  # Physical plant zone / shop-floor bay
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
    location = Column(String(150), nullable=True)          # Physical sensor location / shop-floor bay
    ball_circle_diameter = Column(Float, nullable=True)    # d (mm)
    pitch_circle_diameter = Column(Float, nullable=True)   # D (mm)
    no_of_balls = Column(Integer, nullable=True)           # N
    angle = Column(Float, nullable=True)                   # Contact angle theta (deg)
    rpm = Column(Float, nullable=True)                     # Nominal shaft speed (RPM)
    sample_interval_sec = Column(Integer, default=600, nullable=True)  # Sampling cycle interval (seconds)
    sample_duration_sec = Column(Integer, default=5, nullable=True)    # Burst duration (seconds)
    measurement_axis = Column(String(10), default="ALL", nullable=True)  # Axis: "ALL", "X", "Y", or "Z"
    accel_range_g = Column(Integer, default=4, nullable=True)          # Full-scale range: 2, 4, 8, 16 (±g)
    calibration_status = Column(String(30), default="CALIBRATED", nullable=True)  # CALIBRATED, PENDING, etc.
    calibration_offset_g = Column(Float, default=0.000, nullable=True)             # Net zero-offset in g
    last_calibrated_at = Column(DateTime, nullable=True)
    last_self_test_at = Column(DateTime, nullable=True)
    last_self_test_result = Column(String(50), default="PASSED", nullable=True)

    # Triggering Configuration (Interval vs. Current Threshold vs. Machining vs. Manual)
    trigger_mode = Column(String(64), default="interval", nullable=True)  # Comma-separated multi-select: "interval,threshold,manual"
    state_node_id = Column(String(64), ForeignKey('state_node.device_id', ondelete='SET NULL'), nullable=True)
    state_node_channel = Column(String(10), default="ch0", nullable=True) # "ch0", "ch1", "ch2", "ch3"
    idle_current = Column(Float, default=3.0, nullable=True)              # Target idle current (Amperes)
    idle_tolerance_pct = Column(Float, default=10.0, nullable=True)       # Idle tolerance percentage (e.g. 10.0%)
    idle_dwell_sec = Column(Float, default=3.0, nullable=True)            # Stable time required in window (seconds)
    idle_duration_sec = Column(Integer, default=5, nullable=True)         # Vibration recording duration during idle (seconds)
    idle_current_min = Column(Float, default=1.5, nullable=True)          # Lower limit of idle window (Amperes)
    idle_current_max = Column(Float, default=4.5, nullable=True)          # Upper limit of idle window (Amperes)
    cooldown_sec = Column(Integer, default=300, nullable=True)            # Cooldown between triggers (seconds)

    # Relationships
    machine = relationship("Machine", back_populates="master_tables")
    state_node = relationship("StateNode", back_populates="master_tables")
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

    # Trigger metadata tag & snapshot
    trigger_type = Column(String(20), default="interval", nullable=True, index=True)  # "interval", "threshold", "machining", "manual"
    trigger_details = Column(JSON, nullable=True)                                     # Runtime context e.g. {"current_a": 3.82, "node": "s3-a73c30"}
    name = Column(String(200), nullable=True)                                         # User-provided session name (manual captures)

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


class FirmwareBinary(Base):
    """
    Stored firmware binary files for WVM sensor nodes with SHA-256 validation.
    """
    __tablename__ = 'firmware_binary'

    id = Column(Integer, primary_key=True, index=True)
    version = Column(String(50), nullable=False)
    filename = Column(String(255), nullable=False)
    file_path = Column(String(500), nullable=False)
    file_size_bytes = Column(Integer, nullable=False)
    sha256_checksum = Column(String(64), nullable=False)
    description = Column(String(500), nullable=True)
    is_active = Column(Boolean, default=True)
    uploaded_at = Column(DateTime, nullable=False)

    # Relationships
    ota_histories = relationship("DeviceOtaHistory", back_populates="firmware", cascade="all, delete-orphan")


class DeviceOtaHistory(Base):
    """
    Historical record of firmware OTA deployment attempts per device.
    Tracks status, live progress, source IP, previous and target firmware versions.
    """
    __tablename__ = 'device_ota_history'

    id = Column(Integer, primary_key=True, index=True)
    device_id = Column(String(64), nullable=False, index=True)
    firmware_id = Column(Integer, ForeignKey('firmware_binary.id', ondelete='SET NULL'), nullable=True)
    status = Column(String(30), default='PENDING', nullable=False)  # PENDING, IN_PROGRESS, COMPLETED, FAILED, CANCELLED
    progress_pct = Column(Integer, default=0)
    source_ip = Column(String(45), nullable=True)
    previous_firmware = Column(String(50), nullable=True)
    target_firmware = Column(String(50), nullable=True)
    error_message = Column(String(500), nullable=True)
    started_at = Column(DateTime, nullable=False)
    completed_at = Column(DateTime, nullable=True)

    # Relationships
    firmware = relationship("FirmwareBinary", back_populates="ota_histories")


class EdgeGateway(Base):
    """
    Configurable Edge Data Aggregator gateway on plant network (Option 1 Distributed Topology).
    Fully manageable from frontend UI with custom IPs, ports, subnets, and roles.
    """
    __tablename__ = 'edge_gateway'

    id = Column(Integer, primary_key=True, index=True)
    gateway_id = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=False)
    role = Column(String(30), default="secondary", nullable=False)  # "primary" | "secondary"
    host = Column(String(100), nullable=False)
    http_port = Column(Integer, default=8000, nullable=False)
    mqtt_port = Column(Integer, default=1883, nullable=False)
    wifi_ap_ip = Column(String(50), default="10.42.0.1", nullable=True)
    location = Column(String(150), nullable=True)
    is_enabled = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, nullable=True)


class SensorHardwareConfig(Base):
    """
    Persistent hardware telemetry & calibration configuration per sensor node.
    Persists across OTA updates, device reboots, and network disconnects.
    Authoritative store for transducer axis, range, sensitivity, zero-g calibration offset, and health tests.
    """
    __tablename__ = 'sensor_hardware_config'

    id = Column(Integer, primary_key=True, index=True)
    device_id = Column(String(64), unique=True, nullable=False, index=True)
    measurement_axis = Column(String(10), default="ALL", nullable=False)   # "ALL", "X", "Y", "Z"
    accel_range_g = Column(Integer, default=4, nullable=False)          # 2, 4, 8, 16 (±g)
    sampling_rate_hz = Column(Float, default=26666.67, nullable=False)
    sensitivity_g_lsb = Column(Float, default=0.000122, nullable=False)
    sample_duration_s = Column(Float, default=5.0, nullable=True)
    sample_interval_s = Column(Integer, default=600, nullable=True)

    # Calibration & Diagnostics persistence
    calibration_status = Column(String(30), default="CALIBRATED", nullable=False)  # "CALIBRATED", "ZERO_OFFSET_APPLIED", "PENDING"
    calibration_offset_g = Column(Float, default=0.000, nullable=False)           # Net zero-offset in g (e.g. 0.000 g)
    cal_offset_x = Column(Float, default=0.000, nullable=True)
    cal_offset_y = Column(Float, default=0.000, nullable=True)
    cal_offset_z = Column(Float, default=0.000, nullable=True)
    last_calibrated_at = Column(DateTime, nullable=True)
    last_self_test_at = Column(DateTime, nullable=True)
    last_self_test_result = Column(String(50), default="PASSED", nullable=True)

    # Firmware & Sync state
    firmware_version = Column(String(50), nullable=True)
    last_sync_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, nullable=True)


class PhysicalLocation(Base):
    """
    Physical plant zone / shop-floor bay mapped with an Edge Data Aggregator.
    Persisted in database for User Configuration and Machine Mapping.
    """
    __tablename__ = 'physical_location'

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False, index=True)
    description = Column(String(255), nullable=True)
    aggregator_id = Column(String(64), nullable=True)
    aggregator_name = Column(String(100), nullable=True)
    created_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, nullable=True)


