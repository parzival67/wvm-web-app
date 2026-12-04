# WVM Deployment, Installation & Commissioning Guide

## 1. Architecture Overview (Hub-and-Spoke)

```text
          [ Central Server: 172.18.7.91 ]
   TimescaleDB (:5432) + Central Mosquitto (:1883) + Web App
                 ▲                        ▲
    MQTT Bridge  │ (out: telemetry)       │  MQTT Bridge
   (Wired eth0)  │ (in:  commands)        │  (Wired eth0)
                 ▼                        ▼
      [ cmf-25 (172.18.101.64) ]    [ cmf-24 (172.18.100.206) ]
       Local Mosquitto (:1883)       Local Mosquitto (:1883)
       wvm-aggregator (:8000)        wvm-aggregator (:8000)
            │ wlan0 (Hotspot)             │ wlan0 (Dedicated Router)
       [ 10.42.0.1/24 ]              [ 192.168.68.0/22 ]
```

* **Every Pi runs a local Mosquitto broker** (`127.0.0.1:1883`) bridged to `172.18.7.91:1883`.
* **Sensors connect only to their local Pi's broker** (works identically for Pi Hotspots and Dedicated Routers, and keeps local bursts running if the plant LAN drops).
* **Firmware (`v1.4.1+`):** `wvm-node-t` sensors auto-discover their local Pi's broker via UDP port `12344` (`WVM_BROKER:<ip>`), buffer 3-axis 26.67 kHz bursts in Octal PSRAM (`2,048` pkts ≈ `15.3s`), and stream losslessly over **TCP** (with UDP fallback) to the edge aggregator.

---

## 2. Central Server Setup (`172.18.7.91`)

1. **Mosquitto Broker (`/etc/mosquitto/conf.d/wvm.conf`):**
   ```conf
   listener 1883 0.0.0.0
   allow_anonymous false
   password_file /etc/mosquitto/passwd
   ```
   Create users (`wvm_device` and `wvm_monitor`, password `SMPM`):
   ```bash
   sudo mosquitto_passwd -b /etc/mosquitto/passwd wvm_device SMPM
   sudo mosquitto_passwd -b /etc/mosquitto/passwd wvm_monitor SMPM
   sudo systemctl restart mosquitto
   ```
2. **Firewall:** Allow TCP `1883` (MQTT) and `5432` (PostgreSQL/TimescaleDB) from all plant aggregator subnets.
3. **Backend Config:** Set `MQTT_BROKER=172.18.7.91` (or `127.0.0.1` when hosted on `172.18.7.91`) in `backend/.env` (default in `backend/app/config.py`).

---

## 3. Edge Aggregator Setup (Per Pi: `cmf-25`, `cmf-24`, `cmf-N`)

### A. Mosquitto & Directional Bridge
1. **Local Listener (`/etc/mosquitto/conf.d/wvm.conf`):** Same `listener 1883 0.0.0.0`, `allow_anonymous false`, `password_file /etc/mosquitto/passwd`.
2. **Bridge to Central (`/etc/mosquitto/conf.d/bridge_to_central.conf`):**
   Replace `<AGG_ID>` with `cmf-25`, `cmf-24`, etc.
   ```conf
   connection bridge-to-central
   address 172.18.7.91:1883
   remote_username wvm_monitor
   remote_password SMPM

   # Directional routing (prevents cross-Pi echoes)
   topic wvm/+/status out 0 "" ""
   topic state-node/+/readings out 0 "" ""
   topic state-node/+/status out 0 "" ""
   topic wvm/+/command in 0 "" ""
   topic wvm/+/config in 0 "" ""
   topic state-node/+/command in 0 "" ""
   topic state-node/+/config in 0 "" ""

   cleansession false
   clientid wvm-<AGG_ID>-bridge
   start_type automatic
   notifications true
   notification_topic wvm/aggregators/<AGG_ID>/bridge_status
   keepalive_interval 30
   restart_timeout 5
   ```
   Restart Mosquitto: `sudo systemctl restart mosquitto`

### B. Aggregator Environment (`/home/op/wvm_data_aggregator/.env`)
```env
DATABASE_URL=postgresql+psycopg2://postgres:postgres@172.18.7.91:5432/wvm_vibration_db
MQTT_BROKER=127.0.0.1
MQTT_PORT=1883
MQTT_USER=wvm_monitor
MQTT_PASSKEY=SMPM
BASE_UDP_PORT=12345
# Leave GATEWAY_IP empty so UDP target auto-detects per Wi-Fi interface (Hotspot or Router)
AUTO_SCHEDULER_ENABLED=true
MEASUREMENT_INTERVAL_SEC=600
SAMPLE_DURATION_SEC=5
MEASUREMENT_AXIS=ALL
AGGREGATOR_ID=<AGG_ID>
```
Deploy via `python deploy_to_pi.py` (`cmf-25`) or `python deploy_aggregator_2.py` (`cmf-24`).

### C. Wi-Fi Mode Requirements
* **Mode 1 — Pi Hotspot:** `wlan0` hosts `10.42.x.1/24`. No extra routing needed.
* **Mode 2 — Dedicated Wi-Fi Router (e.g. `cmf-24`):**
  1. Disable **AP / Client Isolation** on the router.
  2. Set a **static DHCP reservation** for the Pi's `wlan0` MAC on the router.
  3. Prevent `wlan0` from hijacking the `eth0` default route and disable Wi-Fi power-save on the Pi (eliminates 24 Mb/s rate drops):
     ```bash
     sudo nmcli connection modify "<WIFI_CON_NAME>" ipv4.never-default yes
     sudo nmcli connection up "<WIFI_CON_NAME>"
     printf "[connection]\nwifi.powersave = 2\n" | sudo tee /etc/NetworkManager/conf.d/wifi-powersave-off.conf
     sudo iwconfig wlan0 power off
     ```
  4. Ensure the Pi's `wlan0` and sensors share the same Wi-Fi subnet.

---

## 4. Commissioning & Verification Checklist

1. **Verify Bridges on `172.18.7.91`:**
   ```bash
   mosquitto_sub -h 172.18.7.91 -u wvm_monitor -P SMPM -t "wvm/aggregators/+/bridge_status" -v -C 2
   ```
   Expected: `wvm/aggregators/cmf-25/bridge_status 1` and `wvm/aggregators/cmf-24/bridge_status 1`.
2. **Verify Sensor Heartbeats Reaching Central Broker:**
   ```bash
   mosquitto_sub -h 172.18.7.91 -u wvm_monitor -P SMPM -t "wvm/+/status" -v -C 1
   ```
3. **Verify Aggregator Health & Isolation:**
   ```bash
   journalctl -u wvm-aggregator -n 30 --no-pager
   ```
   Confirm `MQTT Connected to broker 127.0.0.1:1883` and no cross-aggregator ingestion warnings.
4. **Verify Live Stream & Packet Integrity:**
   * Open the Web App -> **Vibration Workstation** -> select the sensor -> click **Go Live**.
   * Confirm 26.6 kHz FFT & time-domain waveforms update smoothly, and check `wvm-aggregator` logs for clean packet counts without sequence gaps.
