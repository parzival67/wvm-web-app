import time
import json
import asyncio
from typing import Dict, Set
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from loguru import logger

from services.live_stream import live_stream_manager

router = APIRouter(prefix="/ws", tags=["websocket"])


class ConnectionManager:
    """Legacy connection manager for periodic broadcast notifications from aggregator."""
    def __init__(self):
        self.active_connections: Dict[str, Set[WebSocket]] = {}

    async def connect(self, device_id: str, websocket: WebSocket):
        await websocket.accept()
        if device_id not in self.active_connections:
            self.active_connections[device_id] = set()
        self.active_connections[device_id].add(websocket)
        logger.info(f"WebSocket client connected to periodic stream of '{device_id}'")

    def disconnect(self, device_id: str, websocket: WebSocket):
        if device_id in self.active_connections:
            self.active_connections[device_id].discard(websocket)
            if not self.active_connections[device_id]:
                del self.active_connections[device_id]
        logger.info(f"WebSocket client disconnected from '{device_id}'")

    async def broadcast_to_device(self, device_id: str, message: dict):
        if device_id in self.active_connections:
            dead_sockets = set()
            for connection in self.active_connections[device_id]:
                try:
                    await connection.send_json(message)
                except Exception:
                    dead_sockets.add(connection)
            for dead in dead_sockets:
                self.active_connections[device_id].discard(dead)


ws_manager = ConnectionManager()


@router.websocket("/live/{device_id}")
async def websocket_live_stream(
    websocket: WebSocket,
    device_id: str,
    axis: str = Query("z", description="Measurement axis: x, y, or z")
):
    """
    Real-time WebSocket feed for live FFT, spectrum, and time-domain waveform streaming.
    Ingests live 26.666 kHz UDP packets from ESP32 node via Edge Gateway WiFi interface (10.42.0.1).
    Decimates with peak preservation and broadcasts directly to WebSocket clients.
    Zero DB writes.
    """
    await websocket.accept()
    loop = asyncio.get_running_loop()
    clean_device_id = device_id.strip()
    session = live_stream_manager.get_or_create_session(device_id=clean_device_id, axis=axis, loop=loop)
    session.subscribers.add(websocket)
    logger.info(f"[Edge WS Live #{clean_device_id}] Client connected. Streaming on axis {session.axis} (UDP Port: {session.udp_port})...")

    try:
        while True:
            text = await websocket.receive_text()
            if text == "ping":
                await websocket.send_text("pong")
                continue

            try:
                cmd = json.loads(text)
                action = cmd.get("action")
                if action == "set_axis":
                    new_axis = cmd.get("axis", "z")
                    session.set_axis(new_axis)
                    logger.info(f"[Edge WS Live #{clean_device_id}] Switched live axis to {session.axis}")
                elif action == "pause":
                    session.paused = True
                elif action == "resume":
                    session.paused = False
            except Exception:
                pass

    except WebSocketDisconnect:
        logger.info(f"[Edge WS Live #{clean_device_id}] Client disconnected.")
    except Exception as e:
        logger.warning(f"[Edge WS Live #{clean_device_id}] WebSocket error: {e}")
    finally:
        live_stream_manager.remove_subscriber(clean_device_id, websocket)


@router.get("/live-status/{device_id}")
async def get_live_stream_status(device_id: str):
    """Returns status of the active live streaming session on the Edge Gateway."""
    clean_device_id = device_id.strip()
    session = live_stream_manager._sessions.get(clean_device_id)
    if not session or session.stop_event.is_set():
        return {
            "is_active": False,
            "device_id": clean_device_id
        }
    
    return {
        "is_active": True,
        "device_id": clean_device_id,
        "axis": session.axis,
        "port": session.udp_port,
        "subscribers": len(session.subscribers),
        "packet_count": session.packet_count,
        "elapsed_sec": int(time.time() - session.start_time)
    }
