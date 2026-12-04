import os
import sys
import paramiko
import posixpath
import time

if sys.stdout.encoding != 'utf-8':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass

REMOTE_HOST = "cmf-25"
REMOTE_USER = "op"
REMOTE_PASS = "cmf-25"
LOCAL_DATA_AGGREGATOR = r"d:\docs\PROJECTS\WVM\wvm-web-app\data_aggregator"
REMOTE_DIR = "/home/op/wvm_data_aggregator"

IGNORE_DIRS = {"__pycache__", "venv", ".git"}
IGNORE_FILES = {".env"}  # Keep remote .env


def sync_directory(sftp, local_path, remote_path):
    """Recursively upload files via SFTP."""
    for root, dirs, files in os.walk(local_path):
        # Filter ignored directories
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]

        rel_dir = os.path.relpath(root, local_path)
        if rel_dir == ".":
            current_remote_dir = remote_path
        else:
            current_remote_dir = posixpath.join(remote_path, rel_dir.replace("\\", "/"))

        # Ensure remote directory exists
        try:
            sftp.stat(current_remote_dir)
        except IOError:
            print(f"Creating remote dir: {current_remote_dir}")
            sftp.mkdir(current_remote_dir)

        # Upload files
        for f in files:
            if f in IGNORE_FILES or f.endswith(".pyc"):
                continue
            local_file = os.path.join(root, f)
            remote_file = posixpath.join(current_remote_dir, f)
            
            print(f"Uploading: {rel_dir}/{f} -> {remote_file}")
            sftp.put(local_file, remote_file)


def run_sudo(client, cmd):
    full_cmd = f"echo '{REMOTE_PASS}' | sudo -S {cmd}"
    stdin, stdout, stderr = client.exec_command(full_cmd)
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    clean_err = "\n".join([l for l in err.splitlines() if "password" not in l.lower() and l.strip()])
    if clean_err and ("error" in clean_err.lower() or "failed" in clean_err.lower()):
        print(f"[ERROR in cmd: {cmd}]\n{clean_err}")
    return out, clean_err


def main():
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    print(f"Connecting to {REMOTE_USER}@{REMOTE_HOST}...")
    client.connect(REMOTE_HOST, username=REMOTE_USER, password=REMOTE_PASS, timeout=10)
    print("Connected successfully!\n")

    # 0. Configure Mosquitto Bridge to Central Server (172.18.7.91)
    print("=== Configuring Mosquitto Bridge to 172.18.7.91 on cmf-25 ===")
    bridge_conf = """# =====================================================================
# WVM Multi-Aggregator Topology: Edge Gateway Mosquitto Bridge (cmf-25)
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
clientid wvm-cmf-25-bridge
start_type automatic

# Dynamic bridge health notification
notifications true
notification_topic wvm/aggregators/cmf-25/bridge_status

# Keepalive & auto-reconnect on LAN disruption
keepalive_interval 30
restart_timeout 5
"""
    run_sudo(client, "rm -f /etc/mosquitto/conf.d/bridge_to_primary.conf /etc/mosquitto/conf.d/bridge_to_agg1.conf")
    run_sudo(client, f"bash -c 'cat > /etc/mosquitto/conf.d/bridge_to_central.conf << \"EOF\"\n{bridge_conf}\nEOF'")
    run_sudo(client, "systemctl restart mosquitto")
    time.sleep(1.5)
    _, out, _ = client.exec_command("systemctl is-active mosquitto")
    print("Mosquitto status:", out.read().decode().strip())

    # 1. SFTP Synchronization
    print(f"=== Syncing files to {REMOTE_DIR} ===")
    sftp = client.open_sftp()
    try:
        sync_directory(sftp, LOCAL_DATA_AGGREGATOR, REMOTE_DIR)
        print("Sync completed successfully!\n")
    finally:
        sftp.close()

    # 2. Restart systemd service with sudo
    print("=== Restarting wvm-aggregator.service ===")
    stdin, stdout, stderr = client.exec_command("echo cmf-25 | sudo -S systemctl restart wvm-aggregator")
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    if err and "password" not in err.lower():
        print("Restart output/error:", err)
    time.sleep(3.0)

    # 3. Check service status
    print("=== Service Status ===")
    stdin, stdout, stderr = client.exec_command("systemctl status wvm-aggregator.service --no-pager")
    status_text = stdout.read().decode("utf-8", errors="replace").strip()
    # Print safe ascii / replace to avoid windows cp1252 console issues
    print(status_text.encode("ascii", errors="replace").decode())
    print()

    # 4. Check latest journal logs
    print("=== Latest Service Logs ===")
    stdin, stdout, stderr = client.exec_command("journalctl -u wvm-aggregator.service -n 30 --no-pager")
    logs_text = stdout.read().decode("utf-8", errors="replace").strip()
    print(logs_text.encode("ascii", errors="replace").decode())
    print()

    client.close()


if __name__ == "__main__":
    main()
