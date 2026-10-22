#!/bin/bash
# =====================================================================
# WVM Edge Gateway - Comprehensive On-Device Diagnostic & Health Check
# =====================================================================

set -u

echo "================================================================="
echo "       WVM INDUSTRIAL EDGE GATEWAY HEALTH DIAGNOSTIC            "
echo "================================================================="
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "Hostname : $(hostname)"
echo "Kernel   : $(uname -r) ($(uname -m))"
echo "Uptime   : $(uptime -p 2>/dev/null || uptime)"
echo ""

# 1. Network Interfaces
echo "--- [1] Network Interfaces ---"
ip -brief addr 2>/dev/null || ifconfig -s 2>/dev/null
echo ""

# 2. Hotspot & Connected Sensor Nodes
echo "--- [2] Hotspot & Connected Sensor Nodes (wlan0) ---"
if command -v nmcli &>/dev/null; then
    HS_STATE=$(nmcli -t -f GENERAL.STATE con show Hotspot 2>/dev/null || echo "not-configured")
    echo "NetworkManager Hotspot State: ${HS_STATE}"
fi

echo "Current DHCP Leases (dnsmasq / NetworkManager):"
LEASES_FOUND=0
for f in /var/lib/NetworkManager/dnsmasq-wlan0.leases /var/lib/misc/dnsmasq.leases; do
    if [ -f "$f" ] && [ -s "$f" ]; then
        cat "$f"
        LEASES_FOUND=1
    fi
done
if [ "$LEASES_FOUND" -eq 0 ]; then
    echo "  (No active leases in lease files)"
fi

echo "Connected Wi-Fi Clients (ARP table on wlan0):"
ip neigh show dev wlan0 2>/dev/null || arp -a 2>/dev/null | grep wlan0 || echo "  (None)"
echo ""

# 3. Mosquitto MQTT Broker
echo "--- [3] Mosquitto MQTT Broker ---"
MOSQ_STATUS=$(systemctl is-active mosquitto 2>/dev/null || echo "inactive")
echo "Mosquitto Service: ${MOSQ_STATUS}"
if command -v ss &>/dev/null; then
    echo "Listening Port 1883:"
    ss -tulpn 2>/dev/null | grep 1883 || echo "  Port 1883 not listening!"
    echo "Active TCP MQTT Connections:"
    ss -tn 2>/dev/null | grep 1883 || echo "  (No active connections)"
fi
echo ""

# 4. Mosquitto Bridge Status (if configured)
echo "--- [4] Mosquitto Gateway Bridge Status ---"
BRIDGE_CONF="/etc/mosquitto/conf.d/bridge_to_primary.conf"
if [ ! -f "$BRIDGE_CONF" ]; then
    BRIDGE_CONF="/etc/mosquitto/conf.d/bridge_to_agg1.conf"
fi

if [ -f "$BRIDGE_CONF" ]; then
    REMOTE_ADDR=$(grep "^address" "$BRIDGE_CONF" | awk '{print $2}')
    echo "Configured Bridge Address: ${REMOTE_ADDR}"
    if [ -n "$REMOTE_ADDR" ]; then
        HOST_IP=$(echo "$REMOTE_ADDR" | cut -d':' -f1)
        PORT_NUM=$(echo "$REMOTE_ADDR" | cut -d':' -f2)
        if command -v nc &>/dev/null; then
            if nc -z -w 2 "$HOST_IP" "$PORT_NUM" 2>/dev/null; then
                echo "  [PASS] Primary Broker TCP port ${PORT_NUM} is reachable."
            else
                echo "  [FAIL] Cannot connect to Primary Broker at ${REMOTE_ADDR}."
            fi
        fi
    fi
else
    echo "  (This node is configured as a standalone / Primary Gateway)"
fi
echo ""

# 5. Legacy IP Redirection (192.168.137.1)
echo "--- [5] Legacy Sensor NAT Redirection (192.168.137.1:1883) ---"
REDIRECT_SVC=$(systemctl is-enabled wvm-redirect.service 2>/dev/null || echo "not-found")
echo "wvm-redirect.service: ${REDIRECT_SVC}"
if iptables -t nat -C PREROUTING -d 192.168.137.1 -p tcp --dport 1883 -j REDIRECT --to-ports 1883 2>/dev/null; then
    echo "  [PASS] iptables PREROUTING redirection rule is ACTIVE."
else
    echo "  [WARNING] iptables redirection rule is MISSING! Legacy nodes with 192.168.137.1 will fail to connect."
fi
echo ""

# 6. Central Database Connectivity
echo "--- [6] TimescaleDB PostgreSQL Connectivity ---"
DB_HOST="172.18.7.91"
DB_PORT=5432
if command -v nc &>/dev/null; then
    if nc -z -w 2 "$DB_HOST" "$DB_PORT" 2>/dev/null; then
        echo "  [PASS] TimescaleDB at ${DB_HOST}:${DB_PORT} is REACHABLE."
    else
        echo "  [FAIL] Cannot reach TimescaleDB at ${DB_HOST}:${DB_PORT}."
    fi
else
    echo "  (nc tool not found, skipping socket probe)"
fi
echo ""

# 7. WVM Aggregator Service
echo "--- [7] WVM Aggregator Daemon Service ---"
AGG_STATUS=$(systemctl is-active wvm-aggregator 2>/dev/null || echo "inactive")
echo "wvm-aggregator.service: ${AGG_STATUS}"
if [ "$AGG_STATUS" = "active" ]; then
    if command -v curl &>/dev/null; then
        HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8000/docs 2>/dev/null || echo "000")
        echo "Local API Health (http://127.0.0.1:8000/docs): HTTP ${HTTP_CODE}"
    fi
    echo "UDP Port 12345 Ingestion Socket:"
    ss -ulpn 2>/dev/null | grep 12345 || echo "  (Port 12345 not found in ss)"
fi
echo ""

# 8. Live MQTT Topic Sniffer (3 seconds)
echo "--- [8] Live MQTT Topic Activity (3s Sample) ---"
if command -v mosquitto_sub &>/dev/null; then
    timeout 3 mosquitto_sub -h 127.0.0.1 -u wvm_monitor -P SMPM -t "#" -v 2>/dev/null || true
else
    echo "mosquitto_sub not installed."
fi

echo ""
echo "================================================================="
echo "                    DIAGNOSTIC COMPLETE                          "
echo "================================================================="
