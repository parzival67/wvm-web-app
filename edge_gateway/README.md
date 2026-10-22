# WVM Industrial Edge Gateway - Deployment & Architecture Guide

## 1. Overview & Architecture

The **WVM Predictive Maintenance System** employs a distributed edge architecture designed to handle high-frequency vibration telemetry (26.6 kHz raw accelerometer triplets) and 1 Hz CT state monitoring across large industrial shopfloors.

```
                         [ Central Web Application ]
                             (FastAPI + React UI)
                                      │
                ┌─────────────────────┴─────────────────────┐
                ▼                                           ▼
   [ PostgreSQL / TimescaleDB ]                    [ Central MQTT Broker ]
     Host: 172.18.7.91:5432                           (Primary: cmf-25)
     DB: wvm_vibration_db                                   │
                ▲                                           │
                │ (Direct SQL Ingestion)                    │
───────────────┴───────────────────────────────────────────┴─────────────────
                      Plant Corporate LAN (172.18.x.x Ethernet)
───────────────┬───────────────────────────────────────────┬─────────────────
                │                                           │
      ┌─────────┴─────────┐                       ┌─────────┴─────────┐
      │ Data Aggregator 1 │                       │ Data Aggregator 2 │
      │   (cmf-25, Bay 1) │                       │   (cmf-24, Bay 2) │
      │ LAN: 172.18.101.64│                       │ LAN: 172.18.100.206│
      │ Role: PRIMARY     │                       │ Role: SECONDARY   │
      └─────────┬─────────┘                       └─────────┬─────────┘
                │                                           │
      Wi-Fi AP (10.42.0.1)                        Wi-Fi AP (10.42.0.1)
      [RF Bubble Bay 1]                           [RF Bubble Bay 2]
      ┌─────────┴─────────┐                       ┌─────────┴─────────┐
      │  ESP32 Sensors    │                       │  ESP32 Sensors    │
      │  Vibration & CT   │                       │  Vibration & CT   │
      └───────────────────┘                       └───────────────────┘
```

---

## 2. Gateway Roles

### Primary Gateway (e.g. `cmf-25`)
- **Location**: Central control room or Bay 1 (`172.18.101.64`).
- **MQTT Broker**: Runs Mosquitto as the **Master Central Broker** for the plant. Listens on `0.0.0.0:1883` with authenticated user accounts (`wvm_monitor`, `wvm_device`).
- **Wi-Fi AP**: Runs local RF hotspot bubble (`10.42.0.1`) for local sensor nodes.
- **Legacy NAT Redirection**: Automatically redirects incoming packets for `192.168.137.1:1883` to local Mosquitto `1883`.
- **Edge Aggregator Daemon**: Listens for UDP streaming on `12345`, runs autonomous 10-minute vibration burst scheduler, writes directly to TimescaleDB (`172.18.7.91:5432`).

### Secondary Gateway (e.g. `cmf-24`, `cmf-26`, `cmf-N`)
- **Location**: Distributed machine bays across the plant.
- **MQTT Broker**: Runs local Mosquitto broker with an **Automated Mosquitto Bridge** back to the Primary Gateway over plant Ethernet:
  - Bridges `wvm/#` (vibration sensor heartbeats, commands, OTA dispatch).
  - Bridges `state-node/#` (current transformer state node readings and thresholds).
  - Publishes retained bridge status to `wvm/aggregators/<gateway_id>/bridge_status` (`1` = Online, `0` = Offline).
- **Wi-Fi AP**: Runs local RF hotspot bubble (`10.42.0.1`) providing strong line-of-sight Wi-Fi within 15 meters of machinery.
- **Legacy NAT Redirection**: Persistent iptables rule ensuring legacy sensor nodes connect without reflash.
- **Edge Aggregator Daemon**: Autonomous scheduler and direct TimescaleDB ingestion.

---

## 3. Deployment Method A: Remote Over-the-Network (Recommended)

From the project root on your development machine or central server, use the unified CLI `deploy_gateway.py`.

### A1. Deploy / Update Primary Gateway (`cmf-25`)
```bash
python deploy_gateway.py --target cmf-25 --role primary
```

### A2. Deploy / Update Secondary Gateway (`cmf-24`)
```bash
python deploy_gateway.py --target cmf-24 --role secondary --primary-ip 172.18.101.64
```

### A3. Deploy a Brand-New Expansion Gateway (e.g. `cmf-26` on `172.18.101.66`)
```bash
python deploy_gateway.py --target 172.18.101.66 --id cmf-26 --role secondary --primary-ip 172.18.101.64 --password "<pi_password>"
```

### A4. Run Remote Health Diagnostics Across All Gateways
```bash
python deploy_gateway.py --diagnose --all
```

---

## 4. Deployment Method B: Standalone / Air-Gapped / USB Appliance

For shopfloors without workstation access, build a single self-contained deployment package:

### B1. Generate the Standalone Archive
```bash
python deploy_gateway.py --package
```
This produces `wvm-edge-gateway-v2.0.tar.gz` containing all installer scripts, service templates, network scripts, and source code.

### B2. Deploy on Target Raspberry Pi / Edge PC
Copy the archive to the Raspberry Pi (via SCP or USB stick), extract, and execute:

```bash
# 1. Extract archive
tar -xzf wvm-edge-gateway-v2.0.tar.gz
cd wvm-edge-gateway

# 2. Run installer (as root)
# If Primary Gateway:
sudo ./install.sh --role primary --gateway-id cmf-25

# If Secondary Gateway:
sudo ./install.sh --role secondary --gateway-id cmf-24 --primary-ip 172.18.101.64

# (Optional) If you also want the installer to configure the Wi-Fi Hotspot:
sudo ./install.sh --role secondary --gateway-id cmf-24 --primary-ip 172.18.101.64 --setup-hotspot --hotspot-ssid WINSDC-20
```

---

## 5. Built-in Systemd Services & Monitoring

Every edge gateway is managed by 3 self-healing systemd services:

| Service Name | Description | Restart Policy |
|---|---|---|
| `mosquitto.service` | MQTT message broker & inter-gateway bridge | Always |
| `wvm-aggregator.service` | Fast-API edge daemon, UDP ingestion & TimescaleDB writer | Always (5s delay) |
| `wvm-redirect.service` | Legacy NAT redirection (192.168.137.1 -> local 1883) | Oneshot (active) |

### Helpful Commands on the Gateway:
```bash
# Run comprehensive diagnostic suite
sudo /home/op/wvm_data_aggregator/healthcheck.sh

# Monitor live aggregator logs
journalctl -u wvm-aggregator -f

# Monitor Mosquitto logs
journalctl -u mosquitto -f

# Check connected Wi-Fi sensor clients
cat /var/lib/NetworkManager/dnsmasq-wlan0.leases
ip neigh show dev wlan0

# Sniff live MQTT messages
mosquitto_sub -h 127.0.0.1 -u wvm_monitor -P SMPM -t "#" -v
```
