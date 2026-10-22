#!/bin/bash
# =====================================================================
# WVM Industrial Edge Gateway - Uninstaller / Decommissioning Script
# =====================================================================

set -u

if [ "$(id -u)" -ne 0 ]; then
    echo "[ERROR] This uninstaller must be run as root (or with sudo)." >&2
    exit 1
fi

echo "Stopping and disabling WVM edge services..."
systemctl stop wvm-aggregator.service 2>/dev/null || true
systemctl disable wvm-aggregator.service 2>/dev/null || true
rm -f /etc/systemd/system/wvm-aggregator.service

systemctl stop wvm-redirect.service 2>/dev/null || true
systemctl disable wvm-redirect.service 2>/dev/null || true
rm -f /etc/systemd/system/wvm-redirect.service

rm -f /etc/NetworkManager/dispatcher.d/99-wvm-nat.sh
rm -f /etc/mosquitto/conf.d/bridge_to_primary.conf
rm -f /etc/mosquitto/conf.d/bridge_to_agg1.conf
rm -f /etc/mosquitto/conf.d/wvm.conf

systemctl daemon-reload
systemctl restart mosquitto 2>/dev/null || true

echo "Cleaned up systemd services and Mosquitto bridge configs."
echo "Application directory in /home/op/wvm_data_aggregator was preserved."
echo "To completely purge, run: rm -rf /home/op/wvm_data_aggregator"
