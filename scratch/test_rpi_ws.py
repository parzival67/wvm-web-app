import asyncio
import json
import websockets

async def test_edge_ws():
    uri = "ws://172.18.101.64:8000/ws/live/WVM_NODE_1CDBD4450F24?axis=z"
    print(f"Connecting to {uri}...")
    try:
        async with websockets.connect(uri) as ws:
            print("Connected successfully to Edge Aggregator WebSocket!")
            # Receive up to 3 messages or timeout
            for i in range(3):
                try:
                    msg = await asyncio.wait_for(ws.recv(), timeout=2.0)
                    data = json.loads(msg)
                    print(f"Frame {i+1} received: type={data.get('type')}, status={data.get('status')}, packets={data.get('packets_received') or data.get('stats', {}).get('packets_received')}")
                    if data.get("type") == "live_frame":
                        print("Real live_frame content:", {
                            "point_count": data.get("time", {}).get("point_count"),
                            "rms": data.get("time", {}).get("rms"),
                            "dominant_freq": data.get("fft", {}).get("dominant_frequency_hz")
                        })
                except asyncio.TimeoutError:
                    print(f"Frame {i+1} timeout")
                    break
    except Exception as e:
        print("Connection failed:", e)

if __name__ == "__main__":
    asyncio.run(test_edge_ws())
