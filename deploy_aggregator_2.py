import os
import sys
import time
import posixpath
import paramiko

if sys.stdout.encoding != 'utf-8':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass

REMOTE_HOST = "172.18.100.206"
REMOTE_USER = "op"
REMOTE_PASS = "Cmti-cmf-24"
LOCAL_DATA_AGGREGATOR = r"d:\docs\PROJECTS\WVM\wvm-web-app\data_aggregator"
REMOTE_DIR = "/home/op/wvm_data_aggregator"

IGNORE_DIRS = {"__pycache__", "venv", ".git"}
IGNORE_FILES = {".env"}


def run_sudo(client, cmd, check=True):
    full_cmd = f"echo '{REMOTE_PASS}' | sudo -S {cmd}"
    stdin, stdout, stderr = client.exec_command(full_cmd)
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    clean_err = "\n".join([line for line in err.splitlines() if "password" not in line.lower() and line.strip()])
    if check and clean_err and ("error" in clean_err.lower() or "failed" in clean_err.lower()):
        print(f"[ERROR in cmd: {cmd}]\n{clean_err}")
    return out, clean_err


def sync_directory(sftp, local_path, remote_path):
    """Recursively upload files via SFTP."""
    for root, dirs, files in os.walk(local_path):
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
        rel_dir = os.path.relpath(root, local_path)
        current_remote_dir = remote_path if rel_dir == "." else posixpath.join(remote_path, rel_dir.replace("\\", "/"))

        try:
            sftp.stat(current_remote_dir)
        except IOError:
            print(f"Creating remote dir: {current_remote_dir}")
            sftp.mkdir(current_remote_dir)

        for f in files:
            if f in IGNORE_FILES or f.endswith(".pyc"):
                continue
            local_file = os.path.join(root, f)
            remote_file = posixpath.join(current_remote_dir, f)
            sftp.put(local_file, remote_file)


def main():
    print(f"Connecting to {REMOTE_USER}@{REMOTE_HOST}...")
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(REMOTE_HOST, username=REMOTE_USER, password=REMOTE_PASS, timeout=15)
    print("Connected successfully!\n")

    # Step 1: Mosquitto configuration with authentication and bridge
    print("=== 1. Configuring Mosquitto on cmf-24 ===")
    
    # 1a. Password file for wvm_device and wvm_monitor
    run_sudo(client, "touch /etc/mosquitto/passwd")
    run_sudo(client, "mosquitto_passwd -b /etc/mosquitto/passwd wvm_device SMPM")
    run_sudo(client, "mosquitto_passwd -b /etc/mosquitto/passwd wvm_monitor SMPM")
    print("Mosquitto user accounts created.")

    # 1b. /etc/mosquitto/conf.d/wvm.conf
    wvm_conf = """# Listen on port 1883 for all network interfaces (LAN + WiFi AP)
listener 1883 0.0.0.0
allow_anonymous false
password_file /etc/mosquitto/passwd
"""
    run_sudo(client, f"bash -c 'cat > /etc/mosquitto/conf.d/wvm.conf << \"EOF\"\n{wvm_conf}\nEOF'")
    print("Created /etc/mosquitto/conf.d/wvm.conf")

    # 1c. /etc/mosquitto/conf.d/bridge_to_central.conf
    bridge_conf = """# =====================================================================
# WVM Multi-Aggregator Topology: Edge Gateway Mosquitto Bridge (cmf-24)
# Forwards local sensor packets to Central Server (172.18.7.91) and receives commands.
# =====================================================================

connection bridge-to-central
address 172.18.7.91:1883
remote_username wvm_monitor
remote_password SMPM

# Directional topic routing (prevents cross-aggregator echoes)
topic wvm/+/status out 0 "" ""
topic state-node/+/readings out 0 "" ""
topic state-node/+/status out 0 "" ""
topic wvm/+/command in 0 "" ""
topic wvm/+/config in 0 "" ""
topic state-node/+/command in 0 "" ""
topic state-node/+/config in 0 "" ""

# Persistent session & unique bridge identity
cleansession false
clientid wvm-cmf-24-bridge
start_type automatic

# Dynamic bridge health notification
notifications true
notification_topic wvm/aggregators/cmf-24/bridge_status

# Keepalive & auto-reconnect on LAN disruption
keepalive_interval 30
restart_timeout 5
"""
    run_sudo(client, "rm -f /etc/mosquitto/conf.d/bridge_to_primary.conf /etc/mosquitto/conf.d/bridge_to_agg1.conf")
    run_sudo(client, f"bash -c 'cat > /etc/mosquitto/conf.d/bridge_to_central.conf << \"EOF\"\n{bridge_conf}\nEOF'")
    print("Created /etc/mosquitto/conf.d/bridge_to_central.conf")

    # Restart mosquitto
    run_sudo(client, "systemctl restart mosquitto")
    time.sleep(2)
    stdin, stdout, stderr = client.exec_command("systemctl is-active mosquitto")
    print("Mosquitto status:", stdout.read().decode().strip())

    # Step 2: Sync wvm_data_aggregator files
    print(f"\n=== 2. Syncing files to {REMOTE_DIR} ===")
    stdin, stdout, stderr = client.exec_command(f"mkdir -p {REMOTE_DIR}")
    stdout.channel.recv_exit_status()

    sftp = client.open_sftp()
    try:
        sync_directory(sftp, LOCAL_DATA_AGGREGATOR, REMOTE_DIR)
        print("Sync completed successfully!\n")
    finally:
        sftp.close()

    # Step 3: Write .env file
    env_content = """DATABASE_URL=postgresql+psycopg2://postgres:postgres@172.18.7.91:5432/wvm_vibration_db
MQTT_BROKER=127.0.0.1
MQTT_PORT=1883
MQTT_USER=wvm_monitor
MQTT_PASSKEY=SMPM
BASE_UDP_PORT=12345
AUTO_SCHEDULER_ENABLED=true
MEASUREMENT_INTERVAL_SEC=600
SAMPLE_DURATION_SEC=5
MEASUREMENT_AXIS=ALL
AGGREGATOR_ID=cmf-24
"""
    stdin, stdout, stderr = client.exec_command(f"cat > {REMOTE_DIR}/.env << 'EOF'\n{env_content}\nEOF")
    stdout.channel.recv_exit_status()
    print("Created .env on cmf-24.")

    # Step 4: Python virtual environment
    print("\n=== 3. Setting up Python venv on cmf-24 ===")
    stdin, stdout, stderr = client.exec_command(f"test -d {REMOTE_DIR}/venv")
    if stdout.channel.recv_exit_status() != 0:
        print("Creating virtual environment...")
        run_sudo(client, "apt-get update -y && apt-get install -y python3-venv python3-pip libpq-dev")
        stdin, stdout, stderr = client.exec_command(f"python3 -m venv {REMOTE_DIR}/venv")
        stdout.channel.recv_exit_status()
        print("venv created.")

    print("Installing requirements.txt...")
    stdin, stdout, stderr = client.exec_command(f"{REMOTE_DIR}/venv/bin/pip install -U pip wheel")
    stdout.channel.recv_exit_status()
    stdin, stdout, stderr = client.exec_command(f"{REMOTE_DIR}/venv/bin/pip install -r {REMOTE_DIR}/requirements.txt")
    out = stdout.read().decode("utf-8", errors="replace")
    print("pip install completed.")

    # Step 5: Systemd service installation
    print("\n=== 4. Setting up systemd service ===")
    service_content = f"""[Unit]
Description=WVM Industrial Vibration Edge Aggregator Daemon (Aggregator 2)
After=network.target mosquitto.service
Requires=mosquitto.service

[Service]
Type=simple
User={REMOTE_USER}
WorkingDirectory={REMOTE_DIR}
ExecStart={REMOTE_DIR}/venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000
Restart=always
RestartSec=5
EnvironmentFile={REMOTE_DIR}/.env
Environment=PYTHONUNBUFFERED=1

[Install]
WantedBy=multi-user.target
"""
    run_sudo(client, f"bash -c 'cat > /etc/systemd/system/wvm-aggregator.service << \"EOF\"\n{service_content}\nEOF'")
    run_sudo(client, "systemctl daemon-reload")
    run_sudo(client, "systemctl enable wvm-aggregator")
    run_sudo(client, "systemctl restart wvm-aggregator")
    time.sleep(3)

    stdin, stdout, stderr = client.exec_command("systemctl status wvm-aggregator.service --no-pager")
    print(stdout.read().decode("utf-8", errors="replace"))

    client.close()
    print("\nAll done on cmf-24!")


if __name__ == "__main__":
    main()
