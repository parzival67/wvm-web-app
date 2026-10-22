#!/bin/bash
# =====================================================================
# WVM Industrial Edge Gateway - Automated Idempotent Installer
# Deploys Data Aggregator, Mosquitto (Broker/Bridge), Legacy Redirection,
# and Systemd Services for Primary or Secondary Gateways.
# =====================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Default Configuration
ROLE="secondary"
GATEWAY_ID="$(hostname)"
PRIMARY_IP="172.18.101.64"
PRIMARY_PORT="1883"
DB_URL="postgresql+psycopg2://postgres:postgres@172.18.7.91:5432/wvm_vibration_db"
MQTT_USER="wvm_monitor"
MQTT_PASS="SMPM"
DEVICE_USER="wvm_device"
DEVICE_PASS="SMPM"
INSTALL_DIR="/home/op/wvm_data_aggregator"
RUN_AS_USER="op"
HTTP_PORT="8000"
UDP_PORT="12345"
SETUP_HOTSPOT=false
HOTSPOT_SSID="WINSDC-20"
HOTSPOT_PASS="12345678"
SKIP_APT=false
SKIP_PIP=false

usage() {
    cat <<EOF
Usage: sudo ./install.sh [OPTIONS]

Options:
  --role <primary|secondary>   Gateway role (default: secondary)
                               - primary: Standalone master MQTT broker
                               - secondary: Local broker with auto-bridge to primary
  --gateway-id <id>            Unique identifier for this gateway (default: $(hostname))
  --primary-ip <ip>            IP address of Primary Gateway (default: 172.18.101.64)
  --primary-port <port>        MQTT port of Primary Gateway (default: 1883)
  --db-url <url>               TimescaleDB/PostgreSQL connection string
  --install-dir <dir>          Target installation directory (default: /home/op/wvm_data_aggregator)
  --user <user>                System user to run aggregator daemon (default: op)
  --setup-hotspot              Configure Wi-Fi AP hotspot (10.42.0.1) using NetworkManager
  --hotspot-ssid <ssid>        Hotspot SSID (default: WINSDC-20)
  --hotspot-pass <pass>        Hotspot WPA2 Password (default: 12345678)
  --skip-apt                   Skip apt-get package installation
  --skip-pip                   Skip pip dependency installation
  -h, --help                   Show this help message
EOF
    exit 0
}

# Parse Command-Line Arguments
while [[ $# -gt 0 ]]; do
    case "$1" in
        --role)
            ROLE="$2"; shift 2 ;;
        --gateway-id|--id)
            GATEWAY_ID="$2"; shift 2 ;;
        --primary-ip)
            PRIMARY_IP="$2"; shift 2 ;;
        --primary-port)
            PRIMARY_PORT="$2"; shift 2 ;;
        --db-url)
            DB_URL="$2"; shift 2 ;;
        --install-dir)
            INSTALL_DIR="$2"; shift 2 ;;
        --user)
            RUN_AS_USER="$2"; shift 2 ;;
        --setup-hotspot)
            SETUP_HOTSPOT=true; shift 1 ;;
        --hotspot-ssid)
            HOTSPOT_SSID="$2"; shift 2 ;;
        --hotspot-pass)
            HOTSPOT_PASS="$2"; shift 2 ;;
        --skip-apt)
            SKIP_APT=true; shift 1 ;;
        --skip-pip)
            SKIP_PIP=true; shift 1 ;;
        -h|--help)
            usage ;;
        *)
            echo "[ERROR] Unknown option: $1" >&2
            usage ;;
    esac
done

# Enforce Root
if [ "$(id -u)" -ne 0 ]; then
    echo "[ERROR] This installer must be run as root (or with sudo)." >&2
    exit 1
fi

echo "================================================================="
echo "       WVM INDUSTRIAL EDGE GATEWAY INSTALLATION                  "
echo "================================================================="
echo "Gateway ID  : ${GATEWAY_ID}"
echo "Role        : ${ROLE}"
if [ "${ROLE}" = "secondary" ]; then
    echo "Primary Host: ${PRIMARY_IP}:${PRIMARY_PORT}"
fi
echo "Install Dir : ${INSTALL_DIR}"
echo "Run User    : ${RUN_AS_USER}"
echo "Database    : ${DB_URL}"
echo "================================================================="
echo ""

# -----------------------------------------------------------------------------
# 1. System Package Prerequisites
# -----------------------------------------------------------------------------
if [ "${SKIP_APT}" = false ]; then
    echo ">>> [1/7] Installing system packages via apt..."
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -y
    apt-get install -y \
        mosquitto \
        mosquitto-clients \
        python3-venv \
        python3-pip \
        libpq-dev \
        iptables \
        curl \
        netcat-traditional \
        net-tools
    echo "[PASS] System packages installed."
else
    echo ">>> [1/7] Skipping apt-get (--skip-apt requested)."
fi

# Ensure user exists
if ! id "${RUN_AS_USER}" &>/dev/null; then
    echo "[INFO] Creating user '${RUN_AS_USER}'..."
    useradd -m -s /bin/bash "${RUN_AS_USER}"
fi

# -----------------------------------------------------------------------------
# 2. Mosquitto Broker & Bridge Configuration
# -----------------------------------------------------------------------------
echo ">>> [2/7] Configuring Mosquitto MQTT Broker..."
mkdir -p /etc/mosquitto/conf.d

# Setup password file
touch /etc/mosquitto/passwd
mosquitto_passwd -b /etc/mosquitto/passwd "${DEVICE_USER}" "${DEVICE_PASS}"
mosquitto_passwd -b /etc/mosquitto/passwd "${MQTT_USER}" "${MQTT_PASS}"
chmod 700 /etc/mosquitto/passwd
chown mosquitto:mosquitto /etc/mosquitto/passwd 2>/dev/null || chown root:root /etc/mosquitto/passwd
echo "  Mosquitto user accounts (${DEVICE_USER}, ${MQTT_USER}) updated."

# Install base configuration
cp "${SCRIPT_DIR}/templates/mosquitto_wvm.conf" /etc/mosquitto/conf.d/wvm.conf

# Setup or remove Bridge configuration based on role
BRIDGE_FILE="/etc/mosquitto/conf.d/bridge_to_primary.conf"
# Clean up any legacy bridge filename
rm -f /etc/mosquitto/conf.d/bridge_to_agg1.conf

if [ "${ROLE}" = "secondary" ]; then
    echo "  Configuring secondary bridge to Primary Gateway (${PRIMARY_IP}:${PRIMARY_PORT})..."
    sed \
        -e "s|__PRIMARY_HOST__|${PRIMARY_IP}|g" \
        -e "s|__PRIMARY_PORT__|${PRIMARY_PORT}|g" \
        -e "s|__BRIDGE_USER__|${MQTT_USER}|g" \
        -e "s|__BRIDGE_PASS__|${MQTT_PASS}|g" \
        -e "s|__GATEWAY_ID__|${GATEWAY_ID}|g" \
        "${SCRIPT_DIR}/templates/mosquitto_bridge.conf" > "${BRIDGE_FILE}"
    chmod 644 "${BRIDGE_FILE}"
else
    echo "  Primary role: removing any secondary bridge configurations..."
    rm -f "${BRIDGE_FILE}"
fi

systemctl daemon-reload
systemctl enable mosquitto
systemctl restart mosquitto
sleep 1
if systemctl is-active --quiet mosquitto; then
    echo "[PASS] Mosquitto is active and listening on port 1883."
else
    echo "[ERROR] Mosquitto failed to start. Check 'journalctl -u mosquitto -n 20'" >&2
    exit 1
fi

# -----------------------------------------------------------------------------
# 3. Legacy IP NAT Redirection (192.168.137.1 -> Local 1883)
# -----------------------------------------------------------------------------
echo ">>> [3/7] Setting up persistent Legacy IP Redirection..."
mkdir -p /etc/NetworkManager/dispatcher.d

# Install systemd one-shot service
cp "${SCRIPT_DIR}/templates/wvm-redirect.service" /etc/systemd/system/wvm-redirect.service
systemctl daemon-reload
systemctl enable wvm-redirect.service
systemctl start wvm-redirect.service

# Install NetworkManager dispatcher hook for hot-reconnect persistence
cp "${SCRIPT_DIR}/templates/99-wvm-nat.sh" /etc/NetworkManager/dispatcher.d/99-wvm-nat.sh
chmod +x /etc/NetworkManager/dispatcher.d/99-wvm-nat.sh

# Apply rule immediately
/usr/sbin/iptables -t nat -C PREROUTING -d 192.168.137.1 -p tcp --dport 1883 -j REDIRECT --to-ports 1883 2>/dev/null || \
/usr/sbin/iptables -t nat -A PREROUTING -d 192.168.137.1 -p tcp --dport 1883 -j REDIRECT --to-ports 1883
echo "[PASS] Legacy NAT redirection configured (192.168.137.1:1883 -> 1883)."

# -----------------------------------------------------------------------------
# 4. Optional Wi-Fi Hotspot Setup
# -----------------------------------------------------------------------------
if [ "${SETUP_HOTSPOT}" = true ]; then
    echo ">>> [4/7] Configuring Wi-Fi Access Point Hotspot..."
    if [ -f "${SCRIPT_DIR}/setup_hotspot.sh" ]; then
        bash "${SCRIPT_DIR}/setup_hotspot.sh" "${HOTSPOT_SSID}" "${HOTSPOT_PASS}" "wlan0"
    else
        echo "[WARN] setup_hotspot.sh not found, skipping hotspot setup."
    fi
else
    echo ">>> [4/7] Skipping Hotspot AP configuration (run with --setup-hotspot to enable)."
fi

# -----------------------------------------------------------------------------
# 5. Application Files & Python Virtual Environment
# -----------------------------------------------------------------------------
echo ">>> [5/7] Deploying Data Aggregator Application & Python venv..."
mkdir -p "${INSTALL_DIR}"

# If bundled src/ exists, copy it in
if [ -d "${SCRIPT_DIR}/src" ] && [ "$(ls -A "${SCRIPT_DIR}/src")" ]; then
    echo "  Syncing application code from package src/..."
    cp -r "${SCRIPT_DIR}/src/"* "${INSTALL_DIR}/"
fi

if [ -f "${SCRIPT_DIR}/healthcheck.sh" ]; then
    cp "${SCRIPT_DIR}/healthcheck.sh" "${INSTALL_DIR}/healthcheck.sh"
    chmod +x "${INSTALL_DIR}/healthcheck.sh"
fi

chown -R "${RUN_AS_USER}:${RUN_AS_USER}" "${INSTALL_DIR}"

# Virtual Environment
VENV_DIR="${INSTALL_DIR}/venv"
if [ ! -d "${VENV_DIR}" ]; then
    echo "  Creating Python virtual environment in ${VENV_DIR}..."
    su - "${RUN_AS_USER}" -c "python3 -m venv '${VENV_DIR}'"
fi

if [ "${SKIP_PIP}" = false ]; then
    if [ -f "${INSTALL_DIR}/requirements.txt" ]; then
        echo "  Installing Python dependencies from requirements.txt..."
        su - "${RUN_AS_USER}" -c "'${VENV_DIR}/bin/pip' install -U pip wheel"
        su - "${RUN_AS_USER}" -c "'${VENV_DIR}/bin/pip' install -r '${INSTALL_DIR}/requirements.txt'"
        echo "[PASS] Python dependencies installed."
    fi
else
    echo "  Skipping pip install (--skip-pip requested)."
fi

# -----------------------------------------------------------------------------
# 6. Environment Configuration (.env)
# -----------------------------------------------------------------------------
echo ">>> [6/7] Writing Environment Configuration (.env)..."
ENV_FILE="${INSTALL_DIR}/.env"
cat > "${ENV_FILE}" <<EOF
# WVM Industrial Edge Aggregator Configuration
# Generated automatically on $(date -u '+%Y-%m-%d %H:%M:%S UTC')

DATABASE_URL=${DB_URL}
MQTT_BROKER=127.0.0.1
MQTT_PORT=1883
MQTT_USER=${MQTT_USER}
MQTT_PASSKEY=${MQTT_PASS}
BASE_UDP_PORT=${UDP_PORT}
AUTO_SCHEDULER_ENABLED=true
MEASUREMENT_INTERVAL_SEC=600
SAMPLE_DURATION_SEC=5
MEASUREMENT_AXIS=Z
AGGREGATOR_ID=${GATEWAY_ID}
ROLE=${ROLE}
PRIMARY_GATEWAY_IP=${PRIMARY_IP}
EOF

chown "${RUN_AS_USER}:${RUN_AS_USER}" "${ENV_FILE}"
chmod 600 "${ENV_FILE}"
echo "[PASS] .env file configured."

# -----------------------------------------------------------------------------
# 7. Systemd Service Deployment
# -----------------------------------------------------------------------------
echo ">>> [7/7] Installing wvm-aggregator.service..."
SERVICE_FILE="/etc/systemd/system/wvm-aggregator.service"

sed \
    -e "s|__USER__|${RUN_AS_USER}|g" \
    -e "s|__INSTALL_DIR__|${INSTALL_DIR}|g" \
    -e "s|__PORT__|${HTTP_PORT}|g" \
    -e "s|__GATEWAY_ID__|${GATEWAY_ID}|g" \
    "${SCRIPT_DIR}/templates/wvm-aggregator.service" > "${SERVICE_FILE}"

chmod 644 "${SERVICE_FILE}"
systemctl daemon-reload
systemctl enable wvm-aggregator
systemctl restart wvm-aggregator
sleep 2

if systemctl is-active --quiet wvm-aggregator; then
    echo "[PASS] wvm-aggregator.service is active and running!"
else
    echo "[ERROR] wvm-aggregator failed to start. Logs:"
    journalctl -u wvm-aggregator -n 25 --no-pager
    exit 1
fi

echo ""
echo "================================================================="
echo "   INSTALLATION COMPLETED SUCCESSFULLY!                         "
echo "================================================================="
echo "Run healthcheck anytime with: sudo ${SCRIPT_DIR}/healthcheck.sh"
echo "Check daemon logs with      : journalctl -u wvm-aggregator -f"
echo "Check broker logs with      : journalctl -u mosquitto -f"
echo "================================================================="
