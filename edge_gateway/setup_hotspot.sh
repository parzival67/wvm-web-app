#!/bin/bash
# =====================================================================
# WVM Edge Gateway - Wi-Fi Access Point Hotspot Setup Script
# Uses NetworkManager to create/update an AP with 10.42.0.1 subnet.
# =====================================================================

set -euo pipefail

SSID="${1:-WINSDC-20}"
PASSWORD="${2:-12345678}"
IFACE="${3:-wlan0}"
CON_NAME="Hotspot"

echo "[Hotspot] Setting up Wi-Fi AP '${SSID}' on interface '${IFACE}'..."

# Verify nmcli exists
if ! command -v nmcli &>/dev/null; then
    echo "[ERROR] NetworkManager (nmcli) is required but not installed." >&2
    exit 1
fi

# Ensure Wi-Fi is enabled
nmcli radio wifi on || true

# Remove existing Hotspot connection if present
if nmcli -t -f NAME connection show | grep -qx "${CON_NAME}"; then
    echo "[Hotspot] Removing previous '${CON_NAME}' connection..."
    nmcli connection delete "${CON_NAME}" || true
fi

# Create new AP connection
echo "[Hotspot] Creating new AP connection '${CON_NAME}' (SSID: ${SSID})..."
nmcli connection add \
    type wifi \
    ifname "${IFACE}" \
    con-name "${CON_NAME}" \
    autoconnect yes \
    ssid "${SSID}" \
    mode ap

# Configure WPA2-PSK security and shared IPv4 (10.42.0.1 with DHCP)
nmcli connection modify "${CON_NAME}" \
    802-11-wireless-security.key-mgmt wpa-psk \
    802-11-wireless-security.proto rsn \
    802-11-wireless-security.pairwise ccmp \
    802-11-wireless-security.group ccmp \
    802-11-wireless-security.psk "${PASSWORD}" \
    ipv4.method shared \
    ipv6.method ignore

# Activate the connection
echo "[Hotspot] Activating hotspot '${CON_NAME}'..."
nmcli connection up "${CON_NAME}"

echo "[Hotspot] Access Point activated successfully!"
nmcli -p connection show "${CON_NAME}" | grep -E 'connection.id|802-11-wireless.ssid|IP4.ADDRESS'
