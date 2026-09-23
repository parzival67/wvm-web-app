import asyncio
import json
import time
import urllib.request
import websockets

async def test_recording_flow():
    uri = "ws://127.0.0.1:8000/ws/live/1?axis=z"
    print(f"[TEST] Connecting to {uri}...")
    async with websockets.connect(uri) as ws:
        print("[TEST] Connected to Windows Live WS bridge!")
        
        # Wait until live frames are flowing from ESP32 node
        print("[TEST] Waiting for active live frames from ESP32 node...")
        frames_seen = 0
        for _ in range(25):
            msg = await asyncio.wait_for(ws.recv(), timeout=8)
            parsed = json.loads(msg)
            if parsed.get("type") == "live_frame":
                frames_seen += 1
                print(f"  Received live frame #{frames_seen} (RMS: {parsed.get('kpis', {}).get('accel_rms')} g)")
                if frames_seen >= 3:
                    break
            else:
                print(f"  Status: {parsed.get('status')} - {parsed.get('message')}")

        # Send start_recording action
        print("[TEST] Sending action: start_recording...")
        await ws.send(json.dumps({"action": "start_recording"}))

        cid = None
        # Collect messages while recording
        t0 = time.time()
        while time.time() - t0 < 3.0:
            msg = await asyncio.wait_for(ws.recv(), timeout=5)
            parsed = json.loads(msg)
            mtype = parsed.get("type")
            rec = parsed.get("recording")
            if mtype == "recording_started":
                cid = parsed.get("checkpoint_id")
                print(f"  >>> RECORDING STARTED! Checkpoint ID: {cid}")
            elif mtype == "live_frame":
                print(f"  [RECORDING] live_frame: rec={rec}, points={parsed.get('time', {}).get('point_count')}")
                if rec and rec.get("checkpoint_id"):
                    cid = rec.get("checkpoint_id")

        # Send stop_recording action
        print("[TEST] Sending action: stop_recording...")
        await ws.send(json.dumps({"action": "stop_recording", "reason": "user_stopped"}))

        stop_received = False
        t1 = time.time()
        while time.time() - t1 < 4.0 and not stop_received:
            msg = await asyncio.wait_for(ws.recv(), timeout=5)
            parsed = json.loads(msg)
            mtype = parsed.get("type")
            if mtype == "recording_stopped":
                stop_received = True
                print(f"  >>> RECORDING STOPPED! Checkpoint #{parsed.get('checkpoint_id')} | Duration: {parsed.get('duration')}s | Samples: {parsed.get('sample_count')}")
                print(f"  Metrics: {parsed.get('metrics')}")

    if cid:
        # Check DB record via backend API
        req = urllib.request.Request(f"http://127.0.0.1:8000/checkpoint/{cid}")
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode())
            print(f"[TEST] Verified Checkpoint #{cid} in DB: trigger_type={data.get('trigger_type')}, duration={data.get('duration')}, rms={data.get('accel_rms')}, name={data.get('name')}")

        # Test patching name
        print(f"[TEST] Updating name on Checkpoint #{cid}...")
        patch_req = urllib.request.Request(
            f"http://127.0.0.1:8000/checkpoint/{cid}",
            data=json.dumps({"name": "Test Verified Session"}).encode(),
            headers={"Content-Type": "application/json"},
            method="PATCH"
        )
        with urllib.request.urlopen(patch_req) as resp:
            data = json.loads(resp.read().decode())
            print(f"[TEST] Checkpoint #{cid} updated name: {data.get('name')}")

if __name__ == "__main__":
    asyncio.run(test_recording_flow())
