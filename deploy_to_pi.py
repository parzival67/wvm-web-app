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


def main():
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    print(f"Connecting to {REMOTE_USER}@{REMOTE_HOST}...")
    client.connect(REMOTE_HOST, username=REMOTE_USER, password=REMOTE_PASS, timeout=10)
    print("Connected successfully!\n")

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
