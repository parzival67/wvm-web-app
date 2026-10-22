# WVM Industrial Edge Gateway - Comprehensive Setup & Architecture Tutorial

> **Document Version:** 2.0  
> **Target Audience:** Automation Engineers, Site Reliability Engineers, Embedded & DevOps Teams  
> **Applies To:** Primary Gateway (`cmf-25`), Secondary Gateway (`cmf-24`), and Expansion Gateways (`cmf-26`, `cmf-N`)

---

## Table of Contents
1. [Executive Summary & System Architecture](#1-executive-summary--system-architecture)
2. [Hardware, OS, and Network Prerequisites](#2-hardware-os-and-network-prerequisites)
3. [Deployment Method A: Remote Automated Deployment (Recommended)](#3-deployment-method-a-remote-automated-deployment-recommended)
4. [Deployment Method B: Standalone / Air-Gapped / USB Deployment](#4-deployment-method-b-standalone--air-gapped--usb-deployment)
5. [Deep Dive: The 4 Core Edge Subsystems](#5-deep-dive-the-4-core-edge-subsystems)
   - [5.1 Mosquitto Broker & Multi-Gateway Bridging](#51-mosquitto-broker--multi-gateway-bridging)
   - [5.2 Wi-Fi RF Bubble (10.42.0.1 Subnet)](#52-wi-fi-rf-bubble-104201-subnet)
   - [5.3 Legacy Sensor NAT Redirection (192.168.137.1:1883)](#53-legacy-sensor-nat-redirection-19216813711883)
   - [5.4 Edge Aggregator Daemon & UDP Ingestion](#54-edge-aggregator-daemon--udp-ingestion)
6. [Web Application Integration](#6-web-application-integration)
7. [Operational Diagnostic & Troubleshooting Playbook](#7-operational-diagnostic--troubleshooting-playbook)
8. [Decommissioning & Re-Provisioning](#8-decommissioning--re-provisioning)

---

## 1. Executive Summary & System Architecture

High-frequency industrial vibration monitoring generates immense data volumes: a single tri-axial accelerometer sampled at **26.666 kHz (16-bit)** produces ~160 KB/sec of raw waveform triplets during a burst. In industrial plant environments, transmitting raw bursts over long-range Wi-Fi leads to high packet drops, RF interference from motors and VFDs, and battery drain.

The WVM architecture solves this by placing an **Edge Gateway (Raspberry Pi 4/5 or Industrial PC)** in each production bay. Each gateway creates a short-range, line-of-sight Wi-Fi bubble (< 15–20 meters) around machinery and connects back to the central server over wired plant Ethernet (172.18.x.x).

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
  ─────────────────┴───────────────────────────────────────────┴─────────────────
                         Plant Corporate LAN (172.18.x.x Ethernet)
  ─────────────────┬───────────────────────────────────────────┬─────────────────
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
         │   ESP32 Nodes     │                       │   ESP32 Nodes     │
         │  WVM_01 ... WVM_10│                       │  WVM_11 ... WVM_20│
         └───────────────────┘                       └───────────────────┘
```

### Gateway Role Classification

| Attribute | Primary Gateway (`cmf-25`) | Secondary Gateway (`cmf-24`, `cmf-26`, `cmf-N`) |
|---|---|---|
| **Role Type** | `primary` | `secondary` |
| **Plant IP** | `172.18.101.64` | `172.18.100.206` (or any static plant LAN IP) |
| **Mosquitto Broker** | Master central broker for the entire shopfloor | Local broker with automated Mosquitto Bridge to Primary |
| **Topic Routing** | Central distributor for all `wvm/#` and `state-node/#` topics | Bridges local bay messages to Primary; receives commands from Primary |
| **Wi-Fi Hotspot** | AP on `wlan0` (`10.42.0.1/24`, SSID: `WINSDC-20`) | AP on `wlan0` (`10.42.0.1/24`, SSID: `WINSDC-20` or custom) |
| **TimescaleDB Link** | Direct writer to `172.18.7.91:5432` | Direct writer to `172.18.7.91:5432` |
| **UDP Ingestion** | Listens on port `12345` for local bay sensors | Listens on port `12345` for local bay sensors |

---

## 2. Hardware, OS, and Network Prerequisites

### Hardware Requirements
- **Device:** Raspberry Pi 4 Model B (4 GB / 8 GB) or Raspberry Pi 5, or x86_64 Industrial Linux Box.
- **Storage:** MicroSD Card (Class 10 / A2) or NVMe SSD $\ge$ 32 GB.
- **Interfaces:**
  - `eth0`: Wired Ethernet interface connected to plant network (assigned a static IP in `172.18.x.x`).
  - `wlan0`: Built-in Wi-Fi interface operating in Access Point (AP) mode.

### Operating System
- **Supported Distributions:** Raspberry Pi OS (Bookworm / Bullseye 64-bit), Ubuntu Server 22.04 / 24.04 LTS (aarch64 or x86_64).
- **Default User:** `op` (or user specified with `--user`).

### Network Port Allocations
Ensure the following ports are open on the plant LAN between gateways and the central server:
- **Port 1883 (TCP):** Mosquitto MQTT broker and inter-gateway bridging.
- **Port 8000 (TCP):** Fast-API Edge Aggregator REST & WebSocket streaming proxy.
- **Port 5432 (TCP):** PostgreSQL / TimescaleDB on central server (`172.18.7.91`).
- **Port 12345 (UDP):** High-speed raw accelerometer data stream on the local Wi-Fi interface (`10.42.0.1`).

---

## 3. Deployment Method A: Remote Automated Deployment (Recommended)

This method deploys, provisions, or updates any gateway over SSH directly from your workstation or central server using `deploy_gateway.py`.

### Step 3.1: Navigate to the `edge_gateway/` Directory
```bash
cd d:\docs\PROJECTS\WVM\wvm-web-app\edge_gateway
```

### Step 3.2: Deploy or Update the Primary Gateway (`cmf-25`)
```bash
python deploy_gateway.py --target cmf-25 --role primary
```

### Step 3.3: Deploy or Update the Secondary Gateway (`cmf-24`)
```bash
python deploy_gateway.py --target cmf-24 --role secondary --primary-ip 172.18.101.64
```

### Step 3.4: Deploy a New Expansion Gateway (e.g. `cmf-26` on `172.18.101.66`)
```bash
python deploy_gateway.py --target 172.18.101.66 --id cmf-26 --role secondary --primary-ip 172.18.101.64 --password "<pi_sudo_password>"
```
*Optional flags:*
- `--setup-hotspot`: Automatically provisions the Wi-Fi AP using NetworkManager.
- `--hotspot-ssid "BAY3-WVM"`: Sets a custom bay SSID.
- `--skip-apt`: Skips apt-get package updates if packages are already installed (accelerates redeployment).
- `--skip-pip`: Skips pip dependency install if virtualenv already exists.

### Step 3.5: Run Remote Health Diagnostics Across All Gateways
```bash
python deploy_gateway.py --diagnose --all
```
This runs `healthcheck.sh` on every registered gateway, checks services, verifies database connectivity, inspects Mosquitto bridge status, lists connected Wi-Fi sensors, and sniffs live MQTT messages.

---

## 4. Deployment Method B: Standalone / Air-Gapped / USB Deployment

When deploying to a shopfloor machine with no direct SSH access from the workstation, use the self-contained deployment bundle:

### Step 4.1: Build the Standalone Bundle
Run the packaging command from the workstation:
```bash
cd d:\docs\PROJECTS\WVM\wvm-web-app\edge_gateway
python package.py
```
This generates:
```
edge_gateway/wvm-edge-gateway-v2.0.tar.gz
```

### Step 4.2: Copy Archive to Target Gateway
Copy `wvm-edge-gateway-v2.0.tar.gz` to the target Raspberry Pi via USB flash drive or SCP:
```bash
scp wvm-edge-gateway-v2.0.tar.gz op@<gateway_ip>:/home/op/
```

### Step 4.3: Extract and Run Installer on the Gateway
SSH into the Raspberry Pi (or open a local terminal) and run:
```bash
tar -xzf wvm-edge-gateway-v2.0.tar.gz
cd wvm-edge-gateway

# For Primary Gateway:
sudo ./install.sh --role primary --gateway-id cmf-25

# For Secondary Gateway (e.g. cmf-24):
sudo ./install.sh --role secondary --gateway-id cmf-24 --primary-ip 172.18.101.64

# For Secondary Gateway with Wi-Fi AP Hotspot setup:
sudo ./install.sh --role secondary --gateway-id cmf-26 --primary-ip 172.18.101.64 --setup-hotspot --hotspot-ssid WINSDC-20
```

---

## 5. Deep Dive: The 4 Core Edge Subsystems

### 5.1 Mosquitto Broker & Multi-Gateway Bridging

Every gateway runs a local Mosquitto broker listening on `0.0.0.0:1883` with password authentication:
- `wvm_device` / `SMPM` (used by ESP32 sensors)
- `wvm_monitor` / `SMPM` (used by backend, aggregators, and administrative bridges)

#### Secondary Bridge Configuration (`/etc/mosquitto/conf.d/bridge_to_primary.conf`)
Secondary gateways bridge topics bidirectionally with the Primary Gateway:
```conf
connection bridge-to-primary
address 172.18.101.64:1883
remote_username wvm_monitor
remote_password SMPM

# Bidirectional topic routing
topic wvm/# both 0 "" ""
topic state-node/# both 0 "" ""

cleansession false
clientid wvm-cmf-24-bridge
start_type automatic

# Dynamic bridge health notification
notifications true
notification_topic wvm/aggregators/cmf-24/bridge_status

keepalive_interval 30
restart_timeout 5
```
**Why this matters:**
- When an ESP32 node publishes `wvm/<device_id>/status` or a CT node publishes `state-node/<device_id>/readings` to `cmf-24`, the bridge forwards it to `cmf-25` instantly.
- When the Web App publishes a command (such as `wvm/<device_id>/command`), it routes to the correct bay gateway transparently.
- Mosquitto automatically publishes `1` to `wvm/aggregators/cmf-24/bridge_status` when connected, and `0` (retained LWT) if the plant LAN cable is disconnected.

---

### 5.2 Wi-Fi RF Bubble (10.42.0.1 Subnet)

The Wi-Fi Access Point is managed natively by NetworkManager.
To configure or verify the hotspot manually:
```bash
sudo ./setup_hotspot.sh "WINSDC-20" "12345678" "wlan0"
```
Under the hood, this executes:
```bash
nmcli connection add type wifi ifname wlan0 con-name Hotspot autoconnect yes ssid WINSDC-20 mode ap
nmcli connection modify Hotspot 802-11-wireless-security.key-mgmt wpa-psk 802-11-wireless-security.psk 12345678 ipv4.method shared
nmcli connection up Hotspot
```
- `ipv4.method shared` automatically binds `10.42.0.1/24` to `wlan0` and activates internal `dnsmasq` DHCP service allocating IPs from `10.42.0.10` to `10.42.0.254`.
- Because each bay has its own Wi-Fi domain, both Bay 1 and Bay 2 use `10.42.0.x` subnets without collision.

---

### 5.3 Legacy Sensor NAT Redirection (192.168.137.1:1883)

#### The Problem
Legacy ESP32 sensor firmware frequently has the MQTT broker IP hardcoded or provisioned in NVS as `192.168.137.1` (the default Windows Mobile Hotspot IP used during bench testing). When these sensors join the Raspberry Pi's `WINSDC-20` hotspot, they receive a `10.42.0.x` IP and transmit MQTT connection packets to `192.168.137.1:1883`. Because `192.168.137.1` does not exist on the Raspberry Pi, connection attempts silently time out.

#### The Permanent Solution
The installer deploys a persistent NAT redirection rule and systemd unit:
1. **iptables PREROUTING Rule:**
   ```bash
   iptables -t nat -A PREROUTING -d 192.168.137.1 -p tcp --dport 1883 -j REDIRECT --to-ports 1883
   ```
2. **Systemd Service (`/etc/systemd/system/wvm-redirect.service`):** Ensures the rule applies on boot.
3. **NetworkManager Dispatcher Hook (`/etc/NetworkManager/dispatcher.d/99-wvm-nat.sh`):** Ensures the rule is re-applied if NetworkManager flushes iptables when the Wi-Fi AP restarts.

*Result:* Any sensor sending packets to `192.168.137.1:1883` or `10.42.0.1:1883` connects instantly with zero sensor reflashing required.

---

### 5.4 Edge Aggregator Daemon & UDP Ingestion

The Edge Aggregator (`data_aggregator/`) is managed by `/etc/systemd/system/wvm-aggregator.service`.

#### Core Responsibilities:
1. **UDP Burst Ingestion:** Listens on `0.0.0.0:12345` for raw 26.666 kHz accelerometer packets. Each triplet (`X, Y, Z`) is validated, calibrated using sensor calibration offsets, and batched.
2. **Direct TimescaleDB Ingestion:** Writes waveforms into `waveform_chunk` and computes scalar metrics (Peak, RMS, Crest Factor, Kurtosis) into `trend_metric` table on `172.18.7.91:5432`.
3. **Autonomous 10-Minute Scheduler:** Reads active sensor assignments from PostgreSQL. Every 10 minutes, dispatches `START` command to local sensors, captures the 5-second burst, and stops the sensor.
4. **Subnet Isolation Guard:** Ignores foreign streaming packets originating outside the local bay Wi-Fi subnet (`10.42.0.x`).

---

## 6. Web Application Integration

Once an edge gateway is deployed:
1. Open the Web Application at `http://<server-ip>:5173`.
2. Navigate to **Configuration Studio** -> **Fleet OTA** -> click **Manage Gateways**.
3. Confirm the gateway is listed with its IP (`172.18.101.64` for `cmf-25`, `172.18.100.206` for `cmf-24`).
4. Click **Diagnostics**:
   - HTTP Port 8000: **Open (Green)**
   - MQTT Port 1883: **Open (Green)**
   - Bridge Link: **Active (Green)**
5. In **Asset Configuration**, any sensors connected to either gateway will appear in the **Sensor Assignment** dropdown and **Fleet OTA** overview.

---

## 7. Operational Diagnostic & Troubleshooting Playbook

### Diagnostic Checklist

Run the on-device diagnostic suite anytime:
```bash
sudo /home/op/wvm_data_aggregator/healthcheck.sh
```

| Symptom | Probable Cause | Verification & Fix |
|---|---|---|
| **Sensor connected to Wi-Fi but not discovered in Web UI** | Sensor publishing to legacy IP `192.168.137.1` and NAT rule missing | Run `sudo iptables -t nat -L PREROUTING -n -v`. If empty, run `sudo systemctl restart wvm-redirect`. |
| **Secondary Gateway sensors not appearing on Central Web UI** | Mosquitto bridge disconnected | Check `/etc/mosquitto/conf.d/bridge_to_primary.conf`. Verify ping to `172.18.101.64`. Restart Mosquitto: `sudo systemctl restart mosquitto`. |
| **`wvm-aggregator.service` in crash loop** | Database unreachable or `.env` misconfigured | Test DB socket: `nc -zv 172.18.7.91 5432`. Verify `DATABASE_URL` in `/home/op/wvm_data_aggregator/.env`. Check logs: `journalctl -u wvm-aggregator -n 30`. |
| **Wi-Fi Hotspot not broadcasting SSID** | Wi-Fi radio blocked or unmanaged | Run `nmcli radio wifi on`. Re-run hotspot script: `sudo /home/op/wvm_data_aggregator/setup_hotspot.sh WINSDC-20 12345678 wlan0`. |
| **UDP Data not being captured during burst** | UDP Port 12345 blocked or port conflict | Check socket: `ss -ulpn \| grep 12345`. Verify firewall: `sudo ufw status`. |

---

## 8. Decommissioning & Re-Provisioning

If a Raspberry Pi needs to be decommissioned, repurposed, or migrated to another bay:

```bash
cd /home/op/wvm-edge-gateway   # or extraction directory
sudo ./uninstall.sh
```

This safely:
- Stops and disables `wvm-aggregator.service` and `wvm-redirect.service`.
- Cleans up `/etc/systemd/system/wvm-*.service`.
- Cleans up `/etc/NetworkManager/dispatcher.d/99-wvm-nat.sh`.
- Cleans up Mosquitto bridge configs in `/etc/mosquitto/conf.d/`.
- Restores Mosquitto to standard configuration.
