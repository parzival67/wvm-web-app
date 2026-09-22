import asyncio
import json
import websockets
import numpy as np

async def audit_live_stream():
    uri = "ws://127.0.0.1:8000/ws/live/1?axis=z"
    print(f"[AUDIT] Connecting to {uri}...")
    
    async with websockets.connect(uri, open_timeout=10) as ws:
        print("[AUDIT] Connected! Receiving frames...")
        frames_collected = 0
        last_times = None
        last_packet_count = None
        
        while frames_collected < 15:
            msg = await ws.recv()
            data = json.loads(msg)
            msg_type = data.get("type")
            
            if msg_type == "live_status":
                print(f"[AUDIT STATUS] {data.get('status')} - {data.get('message')}")
                continue
                
            if msg_type == "live_frame":
                frames_collected += 1
                t_obj = data.get("time", {})
                times = t_obj.get("times", [])
                values = t_obj.get("values", [])
                stats = data.get("stats", {})
                kpis = data.get("kpis", {})
                
                pkt_cnt = stats.get("packets_received", 0)
                pkt_delta = (pkt_cnt - last_packet_count) if last_packet_count is not None else 0
                last_packet_count = pkt_cnt
                
                n_pts = len(values)
                t_start = times[0] if times else 0
                t_end = times[-1] if times else 0
                t_span = t_end - t_start
                
                # Check for NaNs, Infs
                v_arr = np.array(values, dtype=np.float64)
                has_nan = np.isnan(v_arr).any()
                has_inf = np.isinf(v_arr).any()
                val_min = float(np.min(v_arr)) if n_pts > 0 else 0
                val_max = float(np.max(v_arr)) if n_pts > 0 else 0
                val_rms = float(np.sqrt(np.mean(v_arr**2))) if n_pts > 0 else 0
                
                # Check time monotonicity and diffs
                t_arr = np.array(times, dtype=np.float64)
                dt_arr = np.diff(t_arr) if len(t_arr) > 1 else np.array([])
                dt_min = float(np.min(dt_arr)) if len(dt_arr) > 0 else 0
                dt_max = float(np.max(dt_arr)) if len(dt_arr) > 0 else 0
                is_monotonic = bool(np.all(dt_arr > 0)) if len(dt_arr) > 0 else True
                
                print(f"--- Frame #{frames_collected} ---")
                print(f"  Packets received: {pkt_cnt} (+{pkt_delta} pkts)")
                print(f"  Points in frame: {n_pts}")
                print(f"  Time span: [{t_start:.4f}s .. {t_end:.4f}s] (span={t_span:.4f}s, monotonic={is_monotonic})")
                print(f"  Delta t min={dt_min*1000:.3f}ms, max={dt_max*1000:.3f}ms")
                print(f"  Signal range: [{val_min:.4f}g .. {val_max:.4f}g], RMS={val_rms:.4f}g, (NaN={has_nan}, Inf={has_inf})")
                print(f"  KPIs: Accel RMS={kpis.get('accel_rms')}, Vel RMS={kpis.get('velocity_rms')}, Dom Freq={kpis.get('dominant_frequency_hz')} Hz")
                
                if last_times is not None:
                    print(f"  Compare to prev frame: prev t_start={last_times[0]:.4f}s, curr t_start={t_start:.4f}s")
                last_times = times

if __name__ == "__main__":
    asyncio.run(audit_live_stream())
