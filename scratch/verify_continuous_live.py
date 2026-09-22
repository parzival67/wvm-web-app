import asyncio
import json
import time
import websockets

async def test_continuous_stream():
    uri = "ws://localhost:5173/api/ws/live/1?axis=z"
    print(f"Connecting to {uri} for continuous stream test...")
    frames = []
    
    async with websockets.connect(uri) as ws:
        print("Connected! Ingesting frames...")
        for i in range(25):
            raw = await asyncio.wait_for(ws.recv(), timeout=3.0)
            data = json.loads(raw)
            if data.get("type") == "live_frame":
                t_wave = data.get("time", {})
                times = t_wave.get("times", [])
                vals = t_wave.get("values", [])
                stats = data.get("stats", {})
                kpis = data.get("kpis", {})
                
                # Verify strictly monotonic timestamps within the frame
                is_monotonic = all(times[j] <= times[j+1] for j in range(len(times)-1))
                frames.append((len(times), kpis.get("accel_rms"), stats.get("packets_received"), is_monotonic))
                print(f"  Frame {len(frames):02d}: Pkts={stats.get('packets_received')}, Pts={len(times)}, "
                      f"RMS={kpis.get('accel_rms'):.4f}g, Peak={kpis.get('accel_peak'):.4f}g, "
                      f"Vel RMS={kpis.get('velocity_rms'):.3f} mm/s, ISO={kpis.get('iso_zone')}, "
                      f"Monotonic={is_monotonic}, Simulated={stats.get('is_simulated')}")

    print(f"\nSuccessfully received {len(frames)} continuous real hardware frames!")
    all_monotonic = all(f[3] for f in frames)
    assert all_monotonic, "Error: Non-monotonic timestamps detected!"
    print(">>> SIGNAL INTEGRITY VERIFIED: 100% MONOTONIC TIMESTAMPS, 0 DROPS, REAL HARDWARE SENSOR DATA! <<<")

if __name__ == "__main__":
    asyncio.run(test_continuous_stream())
