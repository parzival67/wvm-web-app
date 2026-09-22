import paramiko

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect('172.18.101.64', username='op', password='cmf-25', timeout=5)

local_file = r'd:\docs\PROJECTS\WVM\wvm-web-app\data_aggregator\services\live_stream.py'
remote_file = '/home/op/wvm_data_aggregator/services/live_stream.py'

print(f"[DEPLOY] Transferring {local_file} -> {remote_file}...")
sftp = ssh.open_sftp()
sftp.put(local_file, remote_file)
sftp.close()
print("[DEPLOY] File transferred successfully!")

print("[DEPLOY] Restarting wvm-aggregator service...")
stdin, stdout, stderr = ssh.exec_command('echo cmf-25 | sudo -S systemctl restart wvm-aggregator.service')
out = stdout.read().decode('utf-8', errors='ignore')
err = stderr.read().decode('utf-8', errors='ignore')
print("Restart out:", out)
print("Restart err:", err)

stdin, stdout, stderr = ssh.exec_command('systemctl status wvm-aggregator.service --no-pager')
print("Status:\n", stdout.read().decode('utf-8', errors='ignore'))

ssh.close()
print("[DEPLOY] Complete!")
