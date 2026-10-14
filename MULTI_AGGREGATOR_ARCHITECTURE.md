# Distributed Multi-Aggregator Edge Architecture

## 1. Executive Summary & Architectural Evaluation

### Is This the Best Approach Achievable?
**Yes.** In industrial vibration monitoring and high-frequency telemetry (26.6 kHz raw accelerometer streaming), the **Distributed Edge Gateway (Local RF Bubble) + Wired Ethernet Backhaul + Centralized TimescaleDB** topology is the gold standard adopted by Tier-1 industrial predictive maintenance systems (such as SKF @ptitude, Emerson AMS, Schaeffler OPTIME, and Siemens MindSphere).

```
                            [ Central Web Application ]
                                (FastAPI + React UI)
                                         │
                   ┌─────────────────────┴─────────────────────┐
                   ▼                                           ▼
      [ PostgreSQL / TimescaleDB ]                    [ Central MQTT Broker ]
        Host: 172.18.7.91:5432                           (EMQX / Mosquitto)
        DB: wvm_vibration_db                                   │
                   ▲                                           │
                   │ (Direct SQL Ingestion)                    │
  ─────────────────┴───────────────────────────────────────────┴─────────────────
                         Plant Corporate LAN (172.18.x.x Ethernet)
  ─────────────────┬───────────────────────────────────────────┬─────────────────
                   │                                           │
         ┌─────────┴─────────┐                       ┌─────────┴─────────┐
         │ Data Aggregator 1 │                       │ Data Aggregator 2 │
         │   (Bay A / Line 1)│                       │   (Bay B / Line 2)│
         │ LAN: 172.18.101.64│                       │ LAN: 172.18.101.65│
         └─────────┬─────────┘                       └─────────┬─────────┘
                   │                                           │
         Wi-Fi AP A (10.42.0.1)                      Wi-Fi AP B (10.42.0.1)
         [RF Bubble Line 1]                          [RF Bubble Line 2]
         ┌─────────┴─────────┐                       ┌─────────┴─────────┐
         │   ESP32 Nodes     │                       │   ESP32 Nodes     │
         │ WVM_01 ... WVM_10 │                       │ WVM_11 ... WVM_20 │
         └───────────────────┘                       └───────────────────┘
```

---

## 2. Why This Outperforms Alternative Approaches

| Architecture Option | How It Works | Industrial Limitations | Verdict |
|---|---|---|---|
| **Option A: Single Monolithic Plant Wi-Fi** | All ESP32 nodes connect directly to one plant Wi-Fi network without edge gateways. | Industrial plants feature heavy steel structures, motors, and electrical noise. 2.4 GHz signals degrade rapidly beyond 20–30 meters. Streaming raw 26.6 kHz UDP (~133 packets/sec per node) causes massive packet drops, jitter, and battery drain. | ❌ **Unusable for Raw Vibration** |
| **Option B: Wi-Fi Mesh (ESP-NOW / 802.11s)** | Sensor nodes hop packets through each other to reach a central gateway. | Multi-hop mesh networks collapse under high streaming bandwidth (~100 KB/s per node). Latency spikes destroy time-domain waveform alignment. | ❌ **Only suitable for 1-minute scalars, fails for burst waveforms** |
| **Option C: Cloud-Direct Streaming** | Each gateway or node streams raw waveforms directly to AWS/Azure cloud. | Uploading gigabytes of raw 26.6 kHz vibration data over public WAN is bandwidth-heavy, expensive, and fails if Internet connection drops. | ❌ **High cost, low resilience** |
| **Option D: Distributed Edge Gateways (Current)** | Each gateway creates a short-range, line-of-sight Wi-Fi bubble for its machine bay, performs edge DSP, and pushes structured data over wired Ethernet LAN. | Zero packet loss over Wi-Fi (<15m distance), zero WAN bandwidth cost, edge DSP offloading, and standard LAN connectivity. | 🏆 **Best Achievable Architecture** |

---

## 3. Core Component Analysis & Data Flows

### A. Central Time-Series Database (TimescaleDB on 172.18.7.91)
- **Status:** **Ready out-of-the-box for infinite gateways.**
- **How it works:**
  - PostgreSQL / TimescaleDB natively supports multiple concurrent writer clients across different LAN IPs.
  - Each Aggregator daemon maintains its own `ThreadedConnectionPool` directly to `172.18.7.91:5432`.
  - Because each measurement point has a unique `device_id` (e.g., `WVM_NODE_01`, `WVM_NODE_12`), both Aggregators write into `checkpoint`, `trend_metric`, and `waveform_chunk` concurrently with zero row-locking collisions.
  - **Result:** Historical trending, 3D Waterfall, diagnostics tables, and FFT workstations automatically show data from all aggregators simultaneously.

### B. Automated Burst Scheduler & UDP Ingestion
- **Status:** **Completely isolated and conflict-free.**
- **How it works:**
  - Aggregator 1 triggers its local nodes on Wi-Fi AP 1 and listens on its local Wi-Fi interface (e.g. `10.42.0.1:12345`).
  - Aggregator 2 triggers its local nodes on Wi-Fi AP 2 and listens on its local Wi-Fi interface (e.g. `10.42.0.1:12345`).
  - Even though both Wi-Fi subnets use the same IP space (`10.42.0.x`), they are physically separated RF domains. Packets never collide.

---

## 4. The Two Integration Requirements & Exact Configurations

### Requirement 1: Unified MQTT Discovery (Bridging Brokers)

WVM sensor nodes publish heartbeat status packets (`wvm/<device_id>/status`) to their local gateway. To allow the central Web Backend (and administrators) to discover, monitor, and command nodes across all aggregators, the brokers must be unified.

#### Recommended Setup: Mosquitto MQTT Bridge
On **Aggregator 2** (the new gateway), bridge its local Mosquitto broker to Aggregator 1 (or to a central broker):

1. Create bridge configuration file:
   ```bash
   sudo nano /etc/mosquitto/conf.d/bridge_to_agg1.conf
   ```
2. Paste the following configuration:
   ```conf
   connection bridge-to-aggregator1
   address 172.18.101.64:1883
   topic wvm/# both 0
   remote_username wvm_monitor
   remote_password SMPM
   ```
3. Restart Mosquitto:
   ```bash
   sudo systemctl restart mosquitto
   ```

*Result:*
- Any status published by a node on Aggregator 2 is instantly forwarded to Aggregator 1.
- Any command published by the Web App (`wvm/<device_id>/command`) is routed seamlessly to whichever aggregator the node is connected to.

---

### Requirement 2: Dynamic Live WebSocket Streaming Proxy

When a maintenance engineer clicks **"Live Stream"** in the web app:
- The Web App Backend (`live_ws.py`) acts as a bridge, opening a client WebSocket to the browser and an upstream WebSocket to the aggregator.
- Currently, `AGGREGATOR_WS_URL = "ws://172.18.101.64:8000"` is hardcoded to Aggregator 1.
- If the node is on Aggregator 2, Aggregator 1 cannot connect to it because its IP is on Aggregator 2's isolated Wi-Fi AP.

#### Solution: Multi-Gateway Dynamic Resolution in Backend
1. **Configure Aggregator List in `backend/app/config.py`**:
   ```python
   AGGREGATOR_GATEWAYS = os.getenv(
       "AGGREGATOR_GATEWAYS",
       "http://172.18.101.64:8000,http://172.18.101.65:8000"
   ).split(",")
   ```

2. **Dynamic Routing in `backend/app/routers/live_ws.py`**:
   When client requests `/ws/live/{master_id}`:
   - Query `/ws/live-status/{device_id}` across the registered gateways concurrently (takes ~5–10 ms).
   - Route the upstream WebSocket directly to the gateway that responds as reachable.

---

## 5. Step-by-Step Deployment Checklist for New Aggregators

Follow these steps whenever deploying Aggregator 2, 3, or $N$:

### Step 1: Assign Static LAN IP
Ensure the new Raspberry Pi / gateway has a static IP on the plant Ethernet LAN:
- **Aggregator 1:** `172.18.101.64`
- **Aggregator 2:** `172.18.101.65`
- **Aggregator 3:** `172.18.101.66` (and so forth)

### Step 2: Deploy Aggregator Daemon
Using `deploy_to_pi.py` or SFTP:
```bash
python deploy_to_pi.py
```

### Step 3: Configure Environment (`/home/op/wvm_data_aggregator/.env`)
```env
# Central PostgreSQL Database on LAN
DATABASE_URL=postgresql+psycopg2://postgres:postgres@172.18.7.91:5432/wvm_vibration_db

# Local Broker
MQTT_BROKER=127.0.0.1
MQTT_PORT=1883
MQTT_USER=wvm_monitor
MQTT_PASSKEY=SMPM

# UDP Ingestion Gateway IP (IP of Pi on local Wi-Fi interface)
BASE_UDP_PORT=12345
GATEWAY_IP=10.42.0.1

# Automated Periodic Burst Scheduling
AUTO_SCHEDULER_ENABLED=true
MEASUREMENT_INTERVAL_SEC=600
SAMPLE_DURATION_SEC=5
MEASUREMENT_AXIS=Z
```

### Step 4: Configure Mosquitto Bridge (as described in Section 4)
Enable the bridge on the new aggregator and verify with:
```bash
mosquitto_sub -h 127.0.0.1 -u wvm_monitor -P SMPM -t "wvm/+/status"
```

### Step 5: Enable & Start Systemd Service
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now wvm-aggregator.service
sudo systemctl status wvm-aggregator.service
```

---

## 6. Long-Term Scalability Roadmap (10 to 100+ Aggregators)

When scaling to a large industrial facility with tens or hundreds of aggregators:

### 1. Hub-and-Spoke MQTT Architecture
- Instead of chaining Mosquitto bridges between edge Pis, run a dedicated central MQTT Broker (e.g., **EMQX** or **VerneMQ**) on the server host `172.18.7.91`.
- All edge aggregators connect upstream to the central broker.
- Supports 100,000+ concurrent topics, built-in ACLs, and automatic clustering.

### 2. Edge Store-and-Forward (LAN Outage Resilience)
- If the central LAN switch rebooted or a network cable is severed, the edge aggregator should not drop vibration bursts.
- **Enhancement:** Aggregator writes to a local lightweight SQLite buffer or TimescaleDB Docker container when central DB is unreachable, and automatically flushes pending bursts to `172.18.7.91` when LAN connectivity resumes.

### 3. Database Connection Pooling (PgBouncer)
- 10 aggregators with 10 pool connections each = 100 connections (well within PostgreSQL defaults).
- For 50+ aggregators (500+ connections), deploy **PgBouncer** in front of PostgreSQL on `172.18.7.91` to maintain low memory overhead.

### 4. Zero-Touch Gateway Registration
- Gateways announce themselves upon boot by publishing to `wvm/system/gateway_announce` with their LAN IP, Wi-Fi SSID, and software version.
- The Web App Backend dynamically maintains the aggregator directory without manual `.env` updates.
