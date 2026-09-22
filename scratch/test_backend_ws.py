import asyncio
import json
import websockets

async def test_backend_ws():
    # Test both /ws/live/1 and /api/ws/live/1
    for path in ["/ws/live/1", "/api/ws/live/1"]:
        uri = f"ws://127.0.0.1:8000{path}?axis=z"
        print(f"\n--- Testing {uri} ---")
        try:
            async with websockets.connect(uri) as ws:
                print("Connected successfully to backend WebSocket!")
                for i in range(3):
                    try:
                        msg = await asyncio.wait_for(ws.recv(), timeout=3.0)
                        data = json.loads(msg)
                        print(f"Message {i+1}: type={data.get('type')}, status={data.get('status')}, message={data.get('message')}")
                    except asyncio.TimeoutError:
                        print(f"Timeout waiting for message {i+1}")
                        break
        except Exception as e:
            print("Connection failed:", e)

if __name__ == "__main__":
    asyncio.run(test_backend_ws())
