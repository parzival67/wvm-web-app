import time
import json
import paho.mqtt.client as mqtt

responses = []

def on_connect(client, userdata, flags, rc):
    print("Connected to MQTT with rc:", rc)
    client.subscribe("wvm/#")
    time.sleep(0.5)
    print("Publishing command...")
    client.publish("wvm/WVM_NODE_1CDBD4450F24/command", "SMPM STATUS", qos=1)
    client.publish("wvm/WVM_NODE_1CDBD4450F24/command", "SMPM PING", qos=1)

def on_message(client, userdata, msg):
    print(f"[{msg.topic}]: {msg.payload.decode('utf-8', errors='ignore')}")
    responses.append((msg.topic, msg.payload.decode('utf-8', errors='ignore')))

client = mqtt.Client()
client.username_pw_set("wvm_monitor", "SMPM")
client.on_connect = on_connect
client.on_message = on_message

try:
    client.connect("172.18.101.64", 1883, 60)
    client.loop_start()
    time.sleep(5)
    client.loop_stop()
    client.disconnect()
except Exception as e:
    print("Error:", e)
print("Finished. Total responses:", len(responses))
