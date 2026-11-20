"""
WebSocket Router for Live Vibration Streaming (Windows Backend Proxy).
Proxies real-time streaming directly from the Edge Data Aggregator on the Raspberry Pi
(172.18.101.64:8000), where the ESP32 node is physically routable on 10.42.0.1.
Guarantees 100% signal integrity, zero synthetic data fallback, and zero database mutations.
"""
import json
import asyncio
import websockets
from typing import Optional, Dict, Any
from datetime import datetime, timezone
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from loguru import logger

from app.config import (
    AGGREGATOR_WS_URL,
    AGGREGATOR_HTTP_URL,
    AGGREGATOR_1_WS_URL,
    AGGREGATOR_2_WS_URL,
)
from app.db import SessionLocal
from app.models.models import MasterTable as MasterTableModel
from app.services.state_node_manager import get_state_node_manager

router = APIRouter(prefix="/ws", tags=["live-stream"])


def get_device_id_for_master(master_id: int) -> Optional[str]:
    """Resolve physical ESP32 node device_id from master_table record."""
    db = SessionLocal()
    try:
        master = db.query(MasterTableModel).filter(MasterTableModel.id == master_id).first()
        if master and master.device_id and master.device_id.strip():
            return master.device_id.strip()
        return None
    except Exception as e:
        logger.warning(f"[WS Proxy #{master_id}] Error resolving device_id: {e}")
        return None
    finally:
        db.close()


async def sort_gateways_for_device(candidates: list, device_id: str) -> list:
    """
    Sort candidate gateways so the gateway hosting/discovering the device is probed first.
    Queries http://{host}:{port}/devices concurrently with a 0.8s timeout.
    Prioritizes gateways where the node is on the local subnet and online.
    """
    import urllib.request
    loop = asyncio.get_running_loop()

    def _probe_one(ws_base: str) -> float:
        try:
            http_base = ws_base.replace("ws://", "http://").replace("wss://", "https://")
            req = urllib.request.Request(f"{http_base}/devices", headers={"User-Agent": "WVM-Proxy"})
            with urllib.request.urlopen(req, timeout=0.8) as resp:
                devices = json.loads(resp.read().decode("utf-8"))
                for d in devices:
                    if d.get("device_id") == device_id:
                        is_local = d.get("local_subnet", False)
                        is_online = d.get("online", False)
                        if is_local and is_online:
                            return 0.0  # Absolute top priority: hosting on local subnet and online
                        elif is_local:
                            return 10.0  # Local subnet, awaiting reconnect
                        elif is_online:
                            return 100.0  # Bridged over MQTT from another gateway
                        return float(d.get("last_seen_sec_ago", 999999.0)) + 500.0
        except Exception:
            pass
        return 999999.0

    async def _async_probe(cand):
        ws_base, name = cand
        score = await loop.run_in_executor(None, _probe_one, ws_base)
        return score, cand

    try:
        tasks = [_async_probe(c) for c in candidates]
        results = await asyncio.gather(*tasks, return_exceptions=True)
        scored = []
        for r in results:
            if isinstance(r, tuple):
                scored.append(r)
        if scored:
            scored.sort(key=lambda x: x[0])
            return [cand for _, cand in scored]
    except Exception as e:
        logger.warning(f"Error sorting gateways for device {device_id}: {e}")
    return candidates


@router.websocket("/live/{master_id}")
async def websocket_live_stream(
    websocket: WebSocket,
    master_id: int,
    axis: str = Query("z", description="Measurement axis: x, y, or z"),
    fft_lines: Optional[int] = Query(None, description="Number of FFT spectral lines"),
    window: Optional[str] = Query(None, description="FFT window function"),
    hp_cutoff: Optional[float] = Query(None, description="High-pass filter cutoff Hz")
):
    """
    Transparent WebSocket bridge to the Edge Gateway Data Aggregator.
    Relays genuine ~4-5 Hz FFT spectra and time waveforms from the ESP32 node.
    Zero DB mutations. Zero synthetic data.
    """
    await websocket.accept()
    device_id = get_device_id_for_master(master_id)
    if not device_id:
        await websocket.send_json({
            "type": "live_status",
            "status": "node_not_configured",
            "message": f"No vibration sensor node mapped to Measurement Point #{master_id}. Please assign a Device ID in Master Configuration.",
            "device_id": None,
            "master_id": master_id
        })
        await asyncio.sleep(1.0)
        await websocket.close(code=1008, reason="No sensor node mapped")
        return

    q_parts = [f"axis={axis.lower()}"]
    if fft_lines is not None:
        q_parts.append(f"fft_lines={fft_lines}")
    if window is not None:
        q_parts.append(f"window={window}")
    if hp_cutoff is not None:
        q_parts.append(f"hp_cutoff={hp_cutoff}")
    candidates = []
    try:
        db = SessionLocal()
        from app.models.models import EdgeGateway
        db_gateways = db.query(EdgeGateway).filter(EdgeGateway.is_enabled == True).all()
        for gw in db_gateways:
            candidates.append((f"ws://{gw.host}:{gw.http_port}", gw.name))
        db.close()
    except Exception as e:
        logger.warning(f"[WS Live #{master_id}] Error reading gateways from DB: {e}")

    if not candidates:
        candidates = [
            (AGGREGATOR_1_WS_URL, "Data Aggregator 1 (cmf-25)"),
            (AGGREGATOR_2_WS_URL, "Data Aggregator 2 (cmf-24)"),
        ]

    unique_candidates = []
    seen_urls = set()
    for ws_base, name in candidates:
        if ws_base not in seen_urls:
            unique_candidates.append((ws_base, name))
            seen_urls.add(ws_base)

    # Sort candidates so the gateway actively observing this device is probed first
    try:
        unique_candidates = await sort_gateways_for_device(unique_candidates, device_id)
        logger.info(f"[WS Live #{master_id}] Ordered gateway candidates: {[c[1] for c in unique_candidates]}")
    except Exception as sort_err:
        logger.debug(f"[WS Live #{master_id}] Note during candidate sort: {sort_err}")

    upstream_ws = None
    connected_gateway_name = None
    stop_event = asyncio.Event()

    try:
        # Establish upstream connection to whichever Edge Aggregator is serving this node
        for ws_base, name in unique_candidates:
            upstream_url = f"{ws_base}/ws/live/{device_id}?" + "&".join(q_parts)
            try:
                logger.info(f"[WS Live #{master_id}] Probing {name} at {upstream_url}...")
                await websocket.send_json({
                    "type": "live_status",
                    "status": "connecting_aggregator",
                    "message": f"Connecting to {name} for device '{device_id}'...",
                    "device_id": device_id,
                    "master_id": master_id,
                    "aggregator": name
                })
                candidate_ws = await asyncio.wait_for(
                    websockets.connect(upstream_url, ping_interval=20, ping_timeout=20),
                    timeout=3.5
                )

                # Verify gateway connection and monitor for genuine packet flow
                candidate_verified = False
                staged_messages = []
                probe_start = asyncio.get_event_loop().time()
                is_last_candidate = (ws_base == unique_candidates[-1][0])

                while (asyncio.get_event_loop().time() - probe_start) < (1.0 if not is_last_candidate else 3.0):
                    try:
                        msg = await asyncio.wait_for(candidate_ws.recv(), timeout=0.8)
                        payload = json.loads(msg) if isinstance(msg, str) else {}
                        if payload.get("status") == "node_not_on_gateway":
                            logger.warning(f"[WS Live #{master_id}] {name} rejected: device not on its local subnet. Failing over...")
                            break
                        staged_messages.append(msg)
                        if payload.get("type") == "live_frame" or payload.get("packets_received", 0) > 0:
                            candidate_verified = True
                            break
                    except asyncio.TimeoutError:
                        break
                    except websockets.ConnectionClosed:
                        logger.warning(f"[WS Live #{master_id}] {name} closed connection during probe.")
                        break

                if not candidate_verified and not is_last_candidate and candidate_ws.close_code is None:
                    # Gateway accepted but has not received any packets from node within timeout
                    logger.warning(f"[WS Live #{master_id}] {name} in waiting state with 0 packets. Trying next candidate...")
                    await candidate_ws.close()
                    continue

                if candidate_ws.close_code is not None:
                    continue

                upstream_ws = candidate_ws
                connected_gateway_name = name
                for staged in staged_messages:
                    await websocket.send_text(staged)
                logger.info(f"[WS Live #{master_id}] Successfully connected to {name}.")
                break
            except Exception as conn_err:
                logger.warning(f"[WS Live #{master_id}] Could not connect to {name} ({conn_err}). Trying next aggregator...")

        if not upstream_ws:
            raise ConnectionError(f"Device '{device_id}' is not currently reachable on Aggregator 1 or Aggregator 2.")


        # Forward task: Aggregator -> Client
        async def forward_upstream_to_client():
            try:
                async for message in upstream_ws:
                    if stop_event.is_set():
                        break
                    await websocket.send_text(message)
            except (websockets.ConnectionClosed, asyncio.CancelledError):
                pass
            except Exception as e:
                logger.warning(f"[WS Live #{master_id}] Error receiving from aggregator: {e}")
            finally:
                stop_event.set()

        # Forward task: Client -> Aggregator
        async def forward_client_to_upstream():
            try:
                while not stop_event.is_set():
                    text = await websocket.receive_text()
                    if text == "ping":
                        await websocket.send_text("pong")
                        continue
                    if upstream_ws and upstream_ws.close_code is None:
                        await upstream_ws.send(text)
            except (WebSocketDisconnect, asyncio.CancelledError):
                pass
            except Exception as e:
                logger.warning(f"[WS Live #{master_id}] Error reading from client: {e}")
            finally:
                stop_event.set()

        # Run both bidirectional forwarders concurrently
        fwd_task1 = asyncio.create_task(forward_upstream_to_client())
        fwd_task2 = asyncio.create_task(forward_client_to_upstream())

        # Wait until either side disconnects
        done, pending = await asyncio.wait(
            [fwd_task1, fwd_task2],
            return_when=asyncio.FIRST_COMPLETED
        )
        for task in pending:
            task.cancel()

    except WebSocketDisconnect:
        logger.info(f"[WS Live #{master_id}] Browser client disconnected.")
    except Exception as err:
        logger.error(f"[WS Live #{master_id}] Failed to bridge to Edge Aggregator ({upstream_url}): {err}")
        try:
            await websocket.send_json({
                "type": "live_status",
                "status": "aggregator_unavailable",
                "message": f"Unable to bridge to Edge Aggregator at {AGGREGATOR_WS_URL}: {err}",
                "device_id": device_id,
                "master_id": master_id
            })
        except Exception:
            pass
    finally:
        stop_event.set()
        if upstream_ws:
            try:
                await upstream_ws.close()
                logger.info(f"[WS Live #{master_id}] Closed upstream connection to Edge Aggregator.")
            except Exception:
                pass


@router.get("/live-status/{master_id}")
async def get_live_stream_status(master_id: int):
    """Returns whether live stream is reachable on Edge Aggregator."""
    import httpx
    device_id = get_device_id_for_master(master_id)
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.get(f"{AGGREGATOR_HTTP_URL}/ws/live-status/{device_id}")
            if resp.status_code == 200:
                data = resp.json()
                data["master_id"] = master_id
                return data
    except Exception as e:
        logger.debug(f"Could not reach Edge Aggregator status endpoint: {e}")
        
    return {
        "is_active": False,
        "master_id": master_id,
        "device_id": device_id,
        "aggregator_url": AGGREGATOR_HTTP_URL
    }


@router.websocket("/state-node/{device_id}")
async def websocket_state_node_stream(websocket: WebSocket, device_id: str):
    """
    Real-time WebSocket stream for True-RMS AC Current readings from ESP32-S3 State Nodes.
    Broadcasts 1 Hz True-RMS Amperes per channel with sub-millisecond dispatch over MQTT.
    """
    await websocket.accept()
    manager = get_state_node_manager()
    loop = asyncio.get_running_loop()
    queue = asyncio.Queue()

    def on_reading(dev_id: str, channels: Dict[str, float], payload: Dict[str, Any]):
        if dev_id == device_id or device_id == "all":
            loop.call_soon_threadsafe(
                queue.put_nowait,
                {
                    "type": "state_node_reading",
                    "device_id": dev_id,
                    "channels": channels,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "is_online": True,
                }
            )

    manager.register_readings_listener(on_reading)

    try:
        # Immediately push cached node reading if available
        curr_node = manager.get_node(device_id)
        if curr_node:
            await websocket.send_json({
                "type": "state_node_reading",
                "device_id": device_id,
                "channels": curr_node.get("last_readings") or {},
                "timestamp": curr_node.get("last_seen"),
                "is_online": curr_node.get("is_online", False),
            })

        while True:
            get_msg_task = asyncio.create_task(queue.get())
            recv_task = asyncio.create_task(websocket.receive_text())
            done, pending = await asyncio.wait([get_msg_task, recv_task], return_when=asyncio.FIRST_COMPLETED)
            for p in pending:
                p.cancel()

            if recv_task in done:
                try:
                    text = recv_task.result()
                    if text == "ping":
                        await websocket.send_text("pong")
                except WebSocketDisconnect:
                    break
            if get_msg_task in done:
                msg = get_msg_task.result()
                await websocket.send_json(msg)

    except WebSocketDisconnect:
        pass
    except Exception as e:
        logger.debug(f"[WS StateNode #{device_id}] Error: {e}")
    finally:
        manager.unregister_readings_listener(on_reading)
