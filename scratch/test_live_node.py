import asyncio
import json
import websockets

async def test():
    uri = 'ws://localhost:5173/api/ws/live/1?axis=z'
    print(f'Connecting to {uri}...')
    async with websockets.connect(uri) as ws:
        print('Connected!')
        for i in range(20):
            msg = await asyncio.wait_for(ws.recv(), timeout=3.0)
            data = json.loads(msg)
            print(f"Msg {i+1}: type={data.get('type')}, status={data.get('status')}, packets={data.get('packets_received') or data.get('stats', {}).get('packets_received')}")
            if data.get('type') == 'live_frame':
                print('  >>> REAL HARDWARE LIVE FRAME RECEIVED! <<<')
                print('  Point count:', data.get('time', {}).get('point_count'))
                print('  Accel RMS:', data.get('kpis', {}).get('accel_rms'))
                print('  Dominant freq:', data.get('kpis', {}).get('dominant_frequency_hz'))
                print('  Pkts received:', data.get('stats', {}).get('packets_received'))
                print('  Is simulated:', data.get('stats', {}).get('is_simulated'))
                break

if __name__ == '__main__':
    asyncio.run(test())
