import asyncio
import json
import websockets

async def test():
    async with websockets.connect('ws://172.18.101.64:8000/ws/live/WVM_NODE_1CDBD4450F24?axis=z') as ws:
        print('type:', type(ws))
        print('has closed:', hasattr(ws, 'closed'))
        print('attributes with close:', [a for a in dir(ws) if 'close' in a])
        await ws.send(json.dumps({"action": "set_axis", "axis": "y"}))
        print('send successful!')
        msg = await ws.recv()
        print('recv:', msg)

asyncio.run(test())
