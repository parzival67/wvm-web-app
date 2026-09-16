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

def main():
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    print(f"Connecting to {REMOTE_USER}@{REMOTE_HOST}...")
    client.connect(REMOTE_HOST, username=REMOTE_USER, password=REMOTE_PASS, timeout=10)
    print("Connected successfully!\n")

    # 1. Restart systemd service with sudo
    print("=== Restarting wvm-aggregator.service ===")
    stdin, stdout, stderr = client.exec_command("echo cmf-25 | sudo -S systemctl restart wvm-aggregator")
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    if err and "password" not in err.lower():
        print("Restart error:", err)
    time.sleep(3.0)

    # 2. Check service status
    print("=== Service Status ===")
    stdin, stdout, stderr = client.exec_command("systemctl status wvm-aggregator.service --no-pager")
    status_text = stdout.read().decode("utf-8", errors="replace").strip()
    print(status_text)
    print()

    # 3. Check latest journal logs
    print("=== Latest Service Logs ===")
    stdin, stdout, stderr = client.exec_command("journalctl -u wvm-aggregator.service -n 30 --no-pager")
    logs_text = stdout.read().decode("utf-8", errors="replace").strip()
    print(logs_text)
    print()

    client.close()

if __name__ == "__main__":
    main()
