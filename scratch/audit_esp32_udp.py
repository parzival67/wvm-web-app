import paramiko

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect('172.18.101.64', username='op', password='cmf-25', timeout=5)

remote_script = """
import socket
import struct
import time

PORT = 13000
sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
sock.bind(("", 13005))
sock.settimeout(3.0)

# Connect to MQTT and send START to 13005
import paho.mqtt.client as mqtt
client = mqtt.Client()
client.username_pw_set("wvm_monitor", "SMPM")
client.connect("127.0.0.1", 1883, 60)
client.loop_start()

time.sleep(0.2)
client.publish("wvm/WVM_NODE_1CDBD4450F24/command", "SMPM SET_AXIS Z", qos=1)
time.sleep(0.1)
client.publish("wvm/WVM_NODE_1CDBD4450F24/command", "SMPM SET_FS 4", qos=1)
time.sleep(0.1)
client.publish("wvm/WVM_NODE_1CDBD4450F24/command", "SMPM START 10.42.0.1:13005", qos=1)

print("[SNIFFER] Dispatched START to 10.42.0.1:13005. Collecting 300 packets (~11.5s of audio-rate vibration)...")

STRUCT_2063 = struct.Struct("<I1024hHQB")

packets = []
start_t = time.time()
while len(packets) < 300 and time.time() - start_t < 15:
    try:
        data, addr = sock.recvfrom(4096)
        if len(data) == 2063:
            unpacked = STRUCT_2063.unpack(data)
            packets.append(unpacked)
    except socket.timeout:
        break

client.publish("wvm/WVM_NODE_1CDBD4450F24/command", "SMPM STOP", qos=1)
client.loop_stop()
client.disconnect()
sock.close()

print(f"[SNIFFER] Captured {len(packets)} packets.")
if not packets:
    print("NO PACKETS RECEIVED")
    exit(0)

seqs = [p[0] for p in packets]
fs_vals = [p[1025] for p in packets]
hw_times = [p[1026] for p in packets]
axes = [chr(p[1027]) if 32 <= p[1027] <= 126 else str(p[1027]) for p in packets]

print(f"Sample Seqs: {seqs[:10]} ... {seqs[-10:]}")
print(f"Sample HW Times (us): {hw_times[:5]}")
print(f"Axes: {set(axes)}, FS values: {set(fs_vals)}")

# Analyze Sequence gaps
seq_diffs = []
gaps = []
for i in range(1, len(seqs)):
    diff = (seqs[i] - seqs[i-1]) & 0xFFFFFFFF
    seq_diffs.append(diff)
    if diff != 1:
        gaps.append((i, seqs[i-1], seqs[i], diff))

print(f"Total Sequence Transitions: {len(seq_diffs)}")
print(f"Identical Seqs (diff==0): {seq_diffs.count(0)}")
print(f"Strict In-Order Seqs (diff==1): {seq_diffs.count(1)}")
print(f"Out-of-Order / Missing Seqs (diff != 1): {len(gaps)}")
if gaps:
    print(f"Gaps detail: {gaps[:10]}")

# Analyze HW timestamp deltas
hw_diffs = []
for i in range(1, len(hw_times)):
    hw_diffs.append(hw_times[i] - hw_times[i-1])

if hw_diffs:
    import numpy as np
    hw_arr = np.array(hw_diffs)
    print(f"HW Time Delta us: mean={np.mean(hw_arr):.1f}us, min={np.min(hw_arr)}us, max={np.max(hw_arr)}us")
    print(f"Expected HW Delta: {1024 / 26666.666 * 1e6:.1f}us")

# Check sample values in first 5 packets
import numpy as np
for idx in [0, 50, 100, 200, min(299, len(packets)-1)]:
    raw_s = np.array(packets[idx][1:1025], dtype=np.int16)
    g_s = raw_s * 0.000122
    print(f"Pkt #{idx} (seq={packets[idx][0]}): min={np.min(g_s):.4f}g, max={np.max(g_s):.4f}g, RMS={np.sqrt(np.mean(g_s**2)):.4f}g")
"""

sftp = ssh.open_sftp()
with sftp.file('/home/op/audit_udp.py', 'w') as f:
    f.write(remote_script)
sftp.close()

stdin, stdout, stderr = ssh.exec_command('/home/op/wvm_data_aggregator/venv/bin/python /home/op/audit_udp.py')
out = stdout.read().decode('utf-8', errors='ignore')
err = stderr.read().decode('utf-8', errors='ignore')
print("--- REMOTE STDOUT ---")
print(out)
if err:
    print("--- REMOTE STDERR ---")
    print(err)

ssh.close()
