import asyncio
import json
import time
import websockets
from sqlalchemy import create_engine, text

DB_URL = "postgresql+psycopg2://postgres:postgres@172.18.7.91:5432/wvm_vibration_db"

def get_row_counts():
    engine = create_engine(DB_URL)
    with engine.connect() as conn:
        cp_count = conn.execute(text("SELECT COUNT(*) FROM checkpoint")).scalar()
        chunk_count = conn.execute(text("SELECT COUNT(*) FROM waveform_chunk")).scalar()
        trend_count = conn.execute(text("SELECT COUNT(*) FROM trend_metric")).scalar()
    return cp_count, chunk_count, trend_count

async def test_live_stream_e2e():
    print("=== LIVE STREAMING SIGNAL INTEGRITY & ZERO PERSISTENCE VERIFICATION ===")
    
    # 1. Baseline DB counts
    cp0, chunk0, trend0 = get_row_counts()
    print(f"[DB BASELINE] Checkpoints: {cp0}, Chunks: {chunk0}, Trend Metrics: {trend0}")

    uri = "ws://localhost:5173/api/ws/live/1?axis=z"
    print(f"\n[WS CONNECT] Connecting to {uri}...")
    
    frames_received = 0
    statuses_received = 0
    t0 = time.time()
    
    async with websockets.connect(uri) as ws:
        print("[WS CONNECTED] Successfully established connection through Vite proxy -> Backend -> Edge Aggregator!")
        
        while time.time() - t0 < 6.0:
            try:
                raw_msg = await asyncio.wait_for(ws.recv(), timeout=2.0)
                msg = json.loads(raw_msg)
                msg_type = msg.get("type")
                if msg_type == "live_status":
                    statuses_received += 1
                    print(f"  [STATUS #{statuses_received}] Status: '{msg.get('status')}', Device: {msg.get('device_id')}, Message: '{msg.get('message')}'")
                elif msg_type == "live_frame":
                    frames_received += 1
                    fft = msg.get("fft", {})
                    t_wave = msg.get("time", {})
                    kpis = msg.get("kpis", {})
                    stats = msg.get("stats", {})
                    print(f"  [FRAME #{frames_received}] Axis: {msg.get('axis')}, Pkts: {stats.get('packets_received')}, "
                          f"Waveform Pts: {t_wave.get('point_count')}, Accel RMS: {kpis.get('accel_rms'):.4f}g, "
                          f"Dominant Freq: {fft.get('dominant_frequency_hz')} Hz, Simulated: {stats.get('is_simulated')}")
            except asyncio.TimeoutError:
                break

        # Test sending client action (set_axis to Y)
        print("\n[CLIENT COMMAND] Sending 'set_axis' action for axis 'y'...")
        await ws.send(json.dumps({"action": "set_axis", "axis": "y"}))
        await asyncio.sleep(0.5)

        # Receive next message to verify stream continues after axis change
        msg_after_axis = await asyncio.wait_for(ws.recv(), timeout=2.0)
        data_after = json.loads(msg_after_axis)
        print(f"[STREAM CONTINUITY] Received post-axis message: type={data_after.get('type')}, status={data_after.get('status')}")

    print("\n[WS CLOSED] Client closed connection cleanly.")
    time.sleep(1.5)

    # 2. Check DB counts after live session
    cp1, chunk1, trend1 = get_row_counts()
    print(f"[DB POST-SESSION] Checkpoints: {cp1} (diff: {cp1 - cp0}), Chunks: {chunk1} (diff: {chunk1 - chunk0}), Trends: {trend1} (diff: {trend1 - trend0})")

    assert cp1 == cp0, f"FAIL: Checkpoint table grew by {cp1 - cp0} rows during live stream!"
    assert chunk1 == chunk0, f"FAIL: Waveform chunk table grew by {chunk1 - chunk0} rows during live stream!"
    assert trend1 == trend0, f"FAIL: Trend metric table grew by {trend1 - trend0} rows during live stream!"
    print("\n>>> VERIFICATION PASSED: ZERO DATABASE PERSISTENCE INVARIANT STRICTLY MAINTAINED! <<<")

if __name__ == "__main__":
    asyncio.run(test_live_stream_e2e())
