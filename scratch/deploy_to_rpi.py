import os
import time
import paramiko

RPI_HOST = '172.18.101.64'
RPI_USER = 'op'
RPI_PASS = 'cmf-25'

files_to_sync = [
    (
        r'd:\docs\PROJECTS\WVM\wvm-web-app\data_aggregator\aggregator.py',
        '/home/op/wvm_data_aggregator/aggregator.py'
    ),
    (
        r'd:\docs\PROJECTS\WVM\wvm-web-app\data_aggregator\services\live_stream.py',
        '/home/op/wvm_data_aggregator/services/live_stream.py'
    ),
    (
        r'd:\docs\PROJECTS\WVM\wvm-web-app\data_aggregator\routers\stream_ws.py',
        '/home/op/wvm_data_aggregator/routers/stream_ws.py'
    ),
]

def main():
    print(f"[DEPLOY] Connecting to Raspberry Pi at {RPI_HOST}...")
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(RPI_HOST, username=RPI_USER, password=RPI_PASS, timeout=8)
    print("[DEPLOY] Connected!")

    sftp = ssh.open_sftp()
    for local_path, remote_path in files_to_sync:
        print(f"[DEPLOY] Uploading {os.path.basename(local_path)} -> {remote_path}...")
        sftp.put(local_path, remote_path)
    sftp.close()
    print("[DEPLOY] All files successfully uploaded!")

    print("[DEPLOY] Restarting wvm-aggregator.service on RPi...")
    cmd_restart = f'echo {RPI_PASS} | sudo -S systemctl restart wvm-aggregator.service'
    stdin, stdout, stderr = ssh.exec_command(cmd_restart)
    stdout.channel.recv_exit_status()
    time.sleep(2)

    print("[DEPLOY] Checking service status...")
    stdin, stdout, stderr = ssh.exec_command('systemctl is-active wvm-aggregator.service')
    is_active = stdout.read().decode('utf-8', errors='ignore').strip()
    print(f"Service status: {is_active}")

    print("\n[DEPLOY] Recent journal logs:")
    stdin, stdout, stderr = ssh.exec_command('journalctl -u wvm-aggregator.service -n 25 --no-pager')
    print(stdout.read().decode('utf-8', errors='ignore'))

    ssh.close()
    print("\n[DEPLOY] Deployment to Raspberry Pi complete!")

if __name__ == "__main__":
    main()
