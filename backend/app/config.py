import os
from urllib.parse import quote_plus
from dotenv import load_dotenv

# Load environment variables from .env in working directory (supports PyInstaller sidecar)
_cwd_env = os.path.join(os.getcwd(), ".env")
if os.path.isfile(_cwd_env):
    load_dotenv(_cwd_env, override=True)
else:
    load_dotenv()

# =====================================================================
# WVM WEB APPLICATION & PREDICTIVE MAINTENANCE BACKEND CONFIG
# =====================================================================

def _resolve_database_url() -> str:
    db_host = os.getenv("DB_HOST")
    if db_host:
        db_port = os.getenv("DB_PORT", "5432")
        db_name = os.getenv("DB_NAME", "wvm_vibration_db")
        db_user = quote_plus(os.getenv("DB_USER", "postgres"))
        db_pass = quote_plus(os.getenv("DB_PASSWORD", "postgres"))
        return f"postgresql+psycopg2://{db_user}:{db_pass}@{db_host}:{db_port}/{db_name}"
    return os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg2://postgres:postgres@172.18.7.91:5432/wvm_vibration_db"
    )

# PostgreSQL / TimescaleDB connection URL (matching data_aggregator)
DATABASE_URL = _resolve_database_url()

# API Server Settings
HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "8000"))
DEBUG = os.getenv("DEBUG", "true").lower() in ("true", "1", "yes")

# MQTT Settings for hardware trigger & status (Central Broker on 172.18.7.91)
MQTT_BROKER = os.getenv("MQTT_BROKER", "172.18.7.91")
MQTT_PORT = int(os.getenv("MQTT_PORT", "1883"))
MQTT_USER = os.getenv("MQTT_USER", "wvm_monitor")
MQTT_PASSKEY = os.getenv("MQTT_PASSKEY", "SMPM")

# Vibration Sensor Burst Defaults
DEFAULT_SAMPLE_RATE = float(os.getenv("DEFAULT_SAMPLE_RATE", "26666.666"))
DEFAULT_BURST_DURATION = float(os.getenv("DEFAULT_BURST_DURATION", "5.0"))
DEFAULT_SENSITIVITY = float(os.getenv("DEFAULT_SENSITIVITY", "0.000122"))

# Edge Gateway Data Aggregator URLs (Multi-Aggregator Topology - Option 1)
AGGREGATOR_1_HTTP_URL = os.getenv("AGGREGATOR_1_HTTP_URL", "http://172.18.101.64:8000")
AGGREGATOR_1_WS_URL = os.getenv("AGGREGATOR_1_WS_URL", "ws://172.18.101.64:8000")
AGGREGATOR_1_HOST = os.getenv("AGGREGATOR_1_HOST", "172.18.101.64")
AGGREGATOR_1_MQTT_PORT = int(os.getenv("AGGREGATOR_1_MQTT_PORT", "1883"))

AGGREGATOR_2_HTTP_URL = os.getenv("AGGREGATOR_2_HTTP_URL", "http://172.18.100.206:8000")
AGGREGATOR_2_WS_URL = os.getenv("AGGREGATOR_2_WS_URL", "ws://172.18.100.206:8000")
AGGREGATOR_2_HOST = os.getenv("AGGREGATOR_2_HOST", "172.18.100.206")
AGGREGATOR_2_MQTT_PORT = int(os.getenv("AGGREGATOR_2_MQTT_PORT", "1883"))

# Legacy backwards-compatibility
AGGREGATOR_HTTP_URL = AGGREGATOR_1_HTTP_URL
AGGREGATOR_WS_URL = AGGREGATOR_1_WS_URL

AGGREGATOR_CONFIGS = [
    {
        "id": "cmf-25",
        "name": "Data Aggregator 1 (cmf-25)",
        "role": "primary",
        "host": AGGREGATOR_1_HOST,
        "http_url": AGGREGATOR_1_HTTP_URL,
        "ws_url": AGGREGATOR_1_WS_URL,
        "mqtt_port": AGGREGATOR_1_MQTT_PORT,
        "wifi_ap_ip": "10.42.0.1",
        "location": "Bay 1 / Machine Cell 1",
    },
    {
        "id": "cmf-24",
        "name": "Data Aggregator 2 (cmf-24)",
        "role": "secondary",
        "host": AGGREGATOR_2_HOST,
        "http_url": AGGREGATOR_2_HTTP_URL,
        "ws_url": AGGREGATOR_2_WS_URL,
        "mqtt_port": AGGREGATOR_2_MQTT_PORT,
        "wifi_ap_ip": "10.42.0.1",
        "location": "Bay 2 / Machine Cell 2",
    },
]


