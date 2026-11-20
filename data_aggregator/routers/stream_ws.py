import time
import json
import asyncio
from typing import Dict, Set, Optional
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
    axis: str = Query("z", description="Measurement axis: x, y, or z"),
    fft_lines: Optional[int] = Query(None, description="Number of FFT spectral lines"),
    window: Optional[str] = Query(None, description="FFT window function"),
    hp_cutoff: Optional[float] = Query(None, description="High-pass filter cutoff Hz")
):
    """
    Real-time WebSocket feed for live FFT, spectrum, and time-domain waveform streaming.
    Ingests live 26.666 kHz UDP packets from ESP32 node via Edge Gateway WiFi interface (10.42.0.1).
    Decimates with peak preservation and broadcasts directly to WebSocket clients.
    Zero DB writes.
    """
    clean_device_id = device_id.strip()

    # Pre-check: Ensure device belongs to this gateway's network if discovered
    try:
        from routers.devices import get_aggregator
        agg = get_aggregator()
        if agg and hasattr(agg, "discovered_nodes"):
            with agg.nodes_lock:
                node_info = agg.discovered_nodes.get(clean_device_id)
                if node_info:
                    node_ip = node_info.get("ip")
                    from aggregator import is_node_on_local_subnet
                    if node_ip and not is_node_on_local_subnet(node_ip):
                        logger.warning(
                            f"[Edge WS Live #{clean_device_id}] Node IP {node_ip} is NOT on this gateway's local subnet (bridged node). Rejecting connection so client routes to hosting gateway."
                        )
                        await websocket.accept()
                        await websocket.send_json({
                            "type": "live_status",
                            "status": "node_not_on_gateway",
                            "message": f"Device '{clean_device_id}' ({node_ip}) is not attached to this gateway's local subnet.",
                            "device_id": clean_device_id
                        })
                        await asyncio.sleep(0.05)
                        await websocket.close(code=1008, reason="Device not on this gateway subnet")
                        return
    except Exception as check_err:
        logger.debug(f"[Edge WS Live #{clean_device_id}] Subnet pre-check note: {check_err}")

    await websocket.accept()
    loop = asyncio.get_running_loop()
    session = live_stream_manager.get_or_create_session(device_id=clean_device_id, axis=axis, loop=loop)
    if fft_lines is not None or window is not None or hp_cutoff is not None:
        session.set_dsp_params(fft_lines=fft_lines, window=window, hp_cutoff=hp_cutoff)
    session.subscribers.add(websocket)
    session.trigger_node_stream()
    logger.info(f"[Edge WS Live #{clean_device_id}] Client connected. Streaming on axis {session.axis} (UDP Port: {session.udp_port}, Lines: {session.fft_lines}, Window: {session.window_function})...")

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
                elif action == "set_dsp_params":
                    session.set_dsp_params(
                        fft_lines=cmd.get("fft_lines"),
                        window=cmd.get("window"),
                        hp_cutoff=cmd.get("hp_cutoff")
                    )
                elif action == "pause":
                    session.paused = True
                elif action == "resume":
                    session.paused = False
                elif action == "start_recording":
                    logger.info(f"[Edge WS Live #{clean_device_id}] Starting manual recording session...")
                    res = session.start_recording()
                    await websocket.send_text(json.dumps(res))
                elif action == "stop_recording":
                    logger.info(f"[Edge WS Live #{clean_device_id}] Stopping manual recording session...")
                    res = session.stop_recording(reason=cmd.get("reason", "user_stopped"))
                    if res:
                        await websocket.send_text(json.dumps(res))
            except Exception as cmd_err:
                logger.warning(f"[Edge WS Live #{clean_device_id}] Command parsing/execution error: {cmd_err}")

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
