from typing import Optional, Dict, Any
from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class ChannelConfig(BaseModel):
    enabled: bool = True
    scale_factor: float = Field(0.030, description="Amps per mV (e.g. 0.030 for 30A/1V, 0.060 for 60A/1V)")
    bias_mv: float = Field(1650.0, description="Hardware DC offset in mV (default 1.65V)")
    noise_cutoff: float = Field(0.050, description="Noise floor cutoff in Amperes")
    idle_threshold: Optional[float] = Field(None, description="Idle threshold current in Amperes")
    production_threshold: Optional[float] = Field(None, description="Production threshold current in Amperes")


class StateNodeWifiConfig(BaseModel):
    ssid: Optional[str] = None
    password: Optional[str] = None


class StateNodeMqttConfig(BaseModel):
    uri: Optional[str] = None
    client_id: Optional[str] = None
    username: Optional[str] = ""
    password: Optional[str] = ""


class StateNodeRemoteConfig(BaseModel):
    """Schema for sending configuration to state-node/<device_id>/config/set"""
    device_id: Optional[str] = None
    publish_interval_ms: Optional[int] = Field(None, ge=100, le=60000)
    wifi: Optional[StateNodeWifiConfig] = None
    mqtt: Optional[StateNodeMqttConfig] = None
    channels: Optional[Dict[str, Dict[str, Any]]] = None


class StateNodeBase(BaseModel):
    device_id: str
    name: Optional[str] = None
    ip: Optional[str] = None
    publish_interval_ms: Optional[int] = 1000
    channels_config: Optional[Dict[str, Any]] = None


class StateNodeCreate(StateNodeBase):
    pass


class StateNodeUpdate(BaseModel):
    name: Optional[str] = None
    publish_interval_ms: Optional[int] = None
    channels_config: Optional[Dict[str, Any]] = None


class StateNode(StateNodeBase):
    id: int
    last_readings: Optional[Dict[str, float]] = None
    last_seen: Optional[datetime] = None
    is_online: bool = False
    created_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class StateNodeTelemetryPayload(BaseModel):
    device_id: str
    timestamp: Optional[int] = None
    channels: Dict[str, float] = {}
