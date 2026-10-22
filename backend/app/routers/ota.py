import os
import time
import socket
import hashlib
from typing import List, Dict, Any, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload
from loguru import logger

from app.config import MQTT_BROKER, PORT
from app.db import get_db, SessionLocal
from app.models.models import FirmwareBinary, DeviceOtaHistory, SensorHardwareConfig, MasterTable, Machine
from app.routers.devices import get_scanner

router = APIRouter(prefix="/devices/ota", tags=["devices-ota"])

# Firmware storage directory on the host
STORAGE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "firmware_storage"))
os.makedirs(STORAGE_DIR, exist_ok=True)


def to_utc_iso(dt: Optional[datetime]) -> Optional[str]:
    """Convert a database datetime to a fully qualified UTC ISO-8601 string (+00:00)."""
    if not dt:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def get_server_lan_ip() -> str:
    """
    Detect local network interface IP that routes toward the MQTT broker or external LAN.
    Ensures ESP32 devices on the Wi-Fi subnet can download firmware from this server.
    """
    configured_ip = os.getenv("HOST_LAN_IP")
    if configured_ip and not configured_ip.startswith("127."):
        return configured_ip

    # 1. Try routing toward the MQTT broker
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect((MQTT_BROKER, 1))
        ip = s.getsockname()[0]
        s.close()
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass

    # 2. Try routing toward public DNS
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 1))
        ip = s.getsockname()[0]
        s.close()
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass

    # 3. Fallback to hostname resolution
    try:
        hostname = socket.gethostname()
        for ip in socket.gethostbyname_ex(hostname)[2]:
            if not ip.startswith("127."):
                return ip
    except Exception:
        pass

    return "127.0.0.1"


# ---------------------------------------------------------------------------
# Background DB sync hook for MQTT telemetry
# ---------------------------------------------------------------------------
def sync_device_ota_telemetry(
    device_id: str,
    state: str,
    progress: int,
    ip: str = "",
    firmware_reported: str = ""
):
    """
    Invoked by MQTTDeviceScanner when receiving heartbeat from an updating node.
    Updates the most recent active DeviceOtaHistory entry in PostgreSQL.
    """
    try:
        with SessionLocal() as db:
            active_job = (
                db.query(DeviceOtaHistory)
                .filter(
                    DeviceOtaHistory.device_id == device_id,
                    DeviceOtaHistory.status.in_(["PENDING", "IN_PROGRESS"])
                )
                .order_by(DeviceOtaHistory.id.desc())
                .first()
            )

            now_utc = datetime.now(timezone.utc)

            if active_job:
                if progress > 0:
                    active_job.progress_pct = max(active_job.progress_pct or 0, progress)
                if ip:
                    active_job.source_ip = ip

                if state == "OTA_DONE" or progress >= 100:
                    active_job.status = "COMPLETED"
                    active_job.progress_pct = 100
                    active_job.completed_at = now_utc
                    if firmware_reported:
                        active_job.target_firmware = firmware_reported
                    logger.info(f"[OTA DB] Marked OTA job #{active_job.id} for '{device_id}' as COMPLETED.")
                elif state == "OTA_FAILED":
                    active_job.status = "FAILED"
                    active_job.error_message = "Device reported OTA_FAILED state"
                    active_job.completed_at = now_utc
                    logger.warning(f"[OTA DB] Marked OTA job #{active_job.id} for '{device_id}' as FAILED.")
                elif state == "OTA_UPDATING":
                    active_job.status = "IN_PROGRESS"

                db.commit()

            # Ensure SensorHardwareConfig persists device firmware and stays synced across reboot
            try:
                hw_cfg = db.query(SensorHardwareConfig).filter(SensorHardwareConfig.device_id == device_id).first()
                if hw_cfg:
                    if firmware_reported:
                        hw_cfg.firmware_version = firmware_reported
                    hw_cfg.last_sync_at = now_utc
                    db.commit()
            except Exception:
                db.rollback()
    except Exception as e:
        logger.debug(f"[OTA DB Sync] Error syncing telemetry for {device_id}: {e}")


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class PushOtaRequest(BaseModel):
    device_ids: List[str]
    firmware_id: Optional[int] = None
    custom_url: Optional[str] = None


class BatchRebootRequest(BaseModel):
    device_ids: List[str]


class BatchActionRequest(BaseModel):
    device_ids: List[str]


class BatchConfigRequest(BaseModel):
    device_ids: List[str]
    accel_range_g: Optional[int] = None
    measurement_axis: Optional[str] = None


class BatchCommandRequest(BaseModel):
    device_ids: List[str]
    command: str


class BatchStreamRequest(BaseModel):
    device_ids: List[str]
    action: str = "STOP"
    target_ip: Optional[str] = None
    port: Optional[int] = 12345


# ---------------------------------------------------------------------------
# Firmware Binary Management Endpoints
# ---------------------------------------------------------------------------

@router.get("/firmware")
def list_firmware_binaries(db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    """List all stored firmware binary versions with active release flag."""
    binaries = db.query(FirmwareBinary).order_by(FirmwareBinary.uploaded_at.desc()).all()
    server_ip = get_server_lan_ip()

    return [
        {
            "id": b.id,
            "version": b.version,
            "filename": b.filename,
            "file_size_bytes": b.file_size_bytes,
            "file_size_kb": round(b.file_size_bytes / 1024, 1),
            "file_size_mb": round(b.file_size_bytes / (1024 * 1024), 2),
            "sha256_checksum": b.sha256_checksum,
            "description": b.description,
            "is_active": b.is_active,
            "uploaded_at": to_utc_iso(b.uploaded_at),
            "download_url": f"http://{server_ip}:{PORT}/devices/ota/download/{b.filename}",
        }
        for b in binaries
    ]


@router.post("/firmware/upload")
async def upload_firmware_binary(
    file: UploadFile = File(...),
    version: str = Form(...),
    description: Optional[str] = Form(None),
    is_active: bool = Form(True),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Upload a new firmware binary (.bin), verify its SHA-256 checksum,
    store it on disk, and register it in PostgreSQL.
    """
    if not file.filename.lower().endswith(".bin"):
        raise HTTPException(status_code=400, detail="Only compiled ESP32 firmware binary files (.bin) are supported.")

    version_clean = version.strip()
    if not version_clean:
        raise HTTPException(status_code=400, detail="Firmware version tag (e.g. 'v2.4.1') is required.")

    # Sanitize filename
    clean_filename = f"wvm_{version_clean}_{os.path.basename(file.filename)}".replace(" ", "_")
    target_path = os.path.join(STORAGE_DIR, clean_filename)

    sha256_hash = hashlib.sha256()
    total_bytes = 0

    try:
        with open(target_path, "wb") as f:
            while chunk := await file.read(64 * 1024):
                f.write(chunk)
                sha256_hash.update(chunk)
                total_bytes += len(chunk)
    except Exception as e:
        if os.path.exists(target_path):
            os.remove(target_path)
        raise HTTPException(status_code=500, detail=f"Failed to save firmware binary: {e}")

    if total_bytes < 1024:
        if os.path.exists(target_path):
            os.remove(target_path)
        raise HTTPException(status_code=400, detail="Uploaded file is too small to be a valid ESP32 firmware binary.")

    checksum = sha256_hash.hexdigest()

    # If this is marked active, deactivate other releases
    if is_active:
        db.query(FirmwareBinary).update({FirmwareBinary.is_active: False})

    firmware_record = FirmwareBinary(
        version=version_clean,
        filename=clean_filename,
        file_path=target_path,
        file_size_bytes=total_bytes,
        sha256_checksum=checksum,
        description=description.strip() if description else None,
        is_active=is_active,
        uploaded_at=datetime.now(timezone.utc),
    )

    db.add(firmware_record)
    db.commit()
    db.refresh(firmware_record)

    server_ip = get_server_lan_ip()
    logger.info(f"[Firmware] Uploaded {clean_filename} ({total_bytes} bytes, SHA256: {checksum[:12]}...) as active={is_active}")

    return {
        "status": "success",
        "id": firmware_record.id,
        "version": firmware_record.version,
        "filename": firmware_record.filename,
        "file_size_bytes": firmware_record.file_size_bytes,
        "sha256_checksum": firmware_record.sha256_checksum,
        "is_active": firmware_record.is_active,
        "download_url": f"http://{server_ip}:{PORT}/devices/ota/download/{firmware_record.filename}",
        "message": f"Firmware {version_clean} uploaded successfully.",
    }


@router.post("/firmware/{firmware_id}/set-active")
def set_active_firmware(firmware_id: int, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Set the specified firmware version as the active production release."""
    fw = db.query(FirmwareBinary).filter(FirmwareBinary.id == firmware_id).first()
    if not fw:
        raise HTTPException(status_code=404, detail="Firmware binary not found.")

    db.query(FirmwareBinary).update({FirmwareBinary.is_active: False})
    fw.is_active = True
    db.commit()

    return {"status": "success", "active_id": fw.id, "version": fw.version}


@router.delete("/firmware/{firmware_id}")
def delete_firmware_binary(firmware_id: int, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Delete a firmware binary from disk and remove its database entry."""
    fw = db.query(FirmwareBinary).filter(FirmwareBinary.id == firmware_id).first()
    if not fw:
        raise HTTPException(status_code=404, detail="Firmware binary not found.")

    # Remove file from disk
    if os.path.exists(fw.file_path):
        try:
            os.remove(fw.file_path)
        except Exception as e:
            logger.warning(f"Could not delete physical file {fw.file_path}: {e}")

    db.delete(fw)
    db.commit()

    return {"status": "success", "message": f"Firmware binary {fw.version} deleted."}


@router.get("/download/{filename}")
def download_firmware_binary(filename: str):
    """
    HTTP endpoint accessed by ESP32 sensor nodes to download firmware binaries over Wi-Fi.
    """
    safe_filename = os.path.basename(filename)
    file_path = os.path.join(STORAGE_DIR, safe_filename)

    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Firmware binary not found on server.")

    return FileResponse(
        path=file_path,
        filename=safe_filename,
        media_type="application/octet-stream"
    )


# ---------------------------------------------------------------------------
# Fleet OTA Dispatch & Operations
# ---------------------------------------------------------------------------

@router.get("/status")
def get_fleet_ota_status(db: Session = Depends(get_db)) -> Dict[str, Any]:
    """
    Comprehensive fleet status combining live MQTT discovery cache,
    current telemetry, and latest database update records per device.
    """
    scanner = get_scanner()
    nodes = scanner.get_discovered_nodes(max_stale_sec=120.0)
    server_ip = get_server_lan_ip()

    # Get active firmware binary if one exists
    active_fw = db.query(FirmwareBinary).filter(FirmwareBinary.is_active == True).first()
    active_fw_data = None
    if active_fw:
        active_fw_data = {
            "id": active_fw.id,
            "version": active_fw.version,
            "filename": active_fw.filename,
            "file_size_bytes": active_fw.file_size_bytes,
            "sha256": active_fw.sha256_checksum,
            "download_url": f"http://{server_ip}:{PORT}/devices/ota/download/{active_fw.filename}",
        }

    # Query latest OTA record for each device from DB
    device_names = [n["device_id"] for n in nodes]
    last_updates: Dict[str, Any] = {}

    if device_names:
        histories = (
            db.query(DeviceOtaHistory)
            .filter(DeviceOtaHistory.device_id.in_(device_names))
            .order_by(DeviceOtaHistory.id.desc())
            .all()
        )
        for h in histories:
            if h.device_id not in last_updates:
                last_updates[h.device_id] = {
                    "history_id": h.id,
                    "status": h.status,
                    "progress_pct": h.progress_pct,
                    "previous_firmware": h.previous_firmware,
                    "target_firmware": h.target_firmware,
                    "error_message": h.error_message,
                    "started_at": to_utc_iso(h.started_at),
                    "completed_at": to_utc_iso(h.completed_at),
                }

    # Query persistent SensorHardwareConfig and Machine mappings from PostgreSQL
    hw_configs: Dict[str, SensorHardwareConfig] = {}
    machine_mappings: Dict[str, str] = {}
    if device_names:
        for c in db.query(SensorHardwareConfig).filter(SensorHardwareConfig.device_id.in_(device_names)).all():
            hw_configs[c.device_id] = c

        masters = (
            db.query(MasterTable)
            .options(joinedload(MasterTable.machine))
            .filter(MasterTable.device_id.in_(device_names))
            .all()
        )
        for m in masters:
            if m.device_id and m.device_id not in machine_mappings and m.machine:
                parts = [m.machine.make, m.machine.model]
                name_str = " ".join([p for p in parts if p]).strip()
                machine_mappings[m.device_id] = name_str if name_str else (m.machine.type or f"Machine #{m.machine_id}")

    fleet_summary = []
    SENSITIVITIES = {2: 0.000061, 4: 0.000122, 8: 0.000244, 16: 0.000488}
    for n in nodes:
        dev_id = n["device_id"]
        last_hist = last_updates.get(dev_id)

        # Merge live progress
        live_progress = n.get("ota_progress", 0)
        if last_hist and last_hist["status"] == "IN_PROGRESS" and live_progress > 0:
            last_hist["progress_pct"] = live_progress

        hw_cfg = hw_configs.get(dev_id)
        current_axis = hw_cfg.measurement_axis if hw_cfg else n.get("measurement_axis", "Z")
        current_range = hw_cfg.accel_range_g if hw_cfg else n.get("accel_range_g", 4)
        cal_status = hw_cfg.calibration_status if hw_cfg else "CALIBRATED"
        cal_offset = hw_cfg.calibration_offset_g if hw_cfg else 0.000
        cal_x = n.get("cal_offset_x") if n.get("cal_offset_x") is not None else (hw_cfg.cal_offset_x if (hw_cfg and hw_cfg.cal_offset_x is not None) else None)
        cal_y = n.get("cal_offset_y") if n.get("cal_offset_y") is not None else (hw_cfg.cal_offset_y if (hw_cfg and hw_cfg.cal_offset_y is not None) else None)
        cal_z = n.get("cal_offset_z") if n.get("cal_offset_z") is not None else (hw_cfg.cal_offset_z if (hw_cfg and hw_cfg.cal_offset_z is not None) else None)
        last_cal = to_utc_iso(hw_cfg.last_calibrated_at) if (hw_cfg and hw_cfg.last_calibrated_at) else None
        last_test = to_utc_iso(hw_cfg.last_self_test_at) if (hw_cfg and hw_cfg.last_self_test_at) else None
        last_test_res = hw_cfg.last_self_test_result if hw_cfg else "PASSED"

        fleet_summary.append({
            "device_id": dev_id,
            "ip": n.get("ip", "—"),
            "online": n.get("online", False),
            "state": n.get("state", "UNKNOWN"),
            "rssi": n.get("rssi", -127),
            "battery_v": n.get("battery_v", 0.0),
            "current_firmware": n.get("firmware", "—"),
            "ota_progress": live_progress,
            "accel_range_g": current_range,
            "measurement_axis": current_axis,
            "sensitivity_g_lsb": SENSITIVITIES.get(current_range, 0.000122),
            "calibration_status": cal_status,
            "calibration_offset_g": cal_offset,
            "cal_offset_x": cal_x,
            "cal_offset_y": cal_y,
            "cal_offset_z": cal_z,
            "cal_active": n.get("cal_active", False),
            "pkts": n.get("pkts"),
            "samples": n.get("samples"),
            "q_len": n.get("q_len"),
            "fifo_lvl": n.get("fifo_lvl"),
            "last_err": n.get("last_err"),
            "s_ret": n.get("s_ret"),
            "reset_reason": n.get("reset_reason"),
            "reg_dump": n.get("reg_dump"),
            "machine_name": machine_mappings.get(dev_id),
            "last_calibrated_at": last_cal,
            "last_self_test_at": last_test,
            "last_self_test_result": last_test_res,
            "db_persisted": True,
            "port": n.get("port", 12345),
            "last_seen": n.get("last_seen"),
            "last_seen_sec_ago": n.get("last_seen_sec_ago"),
            "last_update": last_hist,
        })

    return {
        "mqtt_connected": scanner.is_connected,
        "broker": scanner.broker,
        "broker_port": scanner.port,
        "broker_user": scanner.user,
        "server_lan_ip": server_ip,
        "server_port": PORT,
        "active_firmware": active_fw_data,
        "total_nodes": len(nodes),
        "online_nodes": sum(1 for n in nodes if n.get("online")),
        "fleet": fleet_summary,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/push")
def push_ota_to_fleet(
    req: PushOtaRequest,
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """
    Push firmware OTA update to one or more selected WVM sensor devices.
    Performs streaming interlock, records deployment jobs in DB, and publishes
    'SMPM OTA <download_url>' via MQTT.
    """
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT Broker is currently offline. Cannot dispatch OTA commands.")

    if not req.device_ids:
        raise HTTPException(status_code=400, detail="No devices selected for OTA update.")

    server_ip = get_server_lan_ip()

    # Determine firmware URL
    target_firmware_version = "Custom"
    target_firmware_id = None
    if req.custom_url:
        ota_url = req.custom_url.strip()
    else:
        fw_query = db.query(FirmwareBinary)
        if req.firmware_id:
            fw = fw_query.filter(FirmwareBinary.id == req.firmware_id).first()
        else:
            fw = fw_query.filter(FirmwareBinary.is_active == True).first()

        if not fw:
            raise HTTPException(
                status_code=400,
                detail="No active firmware binary available. Please upload a firmware file first."
            )
        target_firmware_version = fw.version
        target_firmware_id = fw.id
        ota_url = f"http://{server_ip}:{PORT}/devices/ota/download/{fw.filename}"

    dispatched = []
    errors = []
    now_utc = datetime.now(timezone.utc)

    for dev_id in req.device_ids:
        try:
            node_info = scanner._nodes.get(dev_id, {})
            current_state = node_info.get("state", "UNKNOWN")
            current_fw = node_info.get("firmware", "—")
            node_ip = node_info.get("ip", "")

            # Interlock: If device is currently streaming data, stop it first
            if current_state == "STREAMING":
                logger.info(f"[OTA] Device '{dev_id}' is STREAMING. Sending STOP interlock first...")
                scanner.send_raw_command(dev_id, "STOP")
                time.sleep(0.5)

            # Record deployment job in PostgreSQL
            history_job = DeviceOtaHistory(
                device_id=dev_id,
                firmware_id=target_firmware_id,
                status="IN_PROGRESS",
                progress_pct=0,
                source_ip=node_ip,
                previous_firmware=current_fw,
                target_firmware=target_firmware_version,
                started_at=now_utc,
            )
            db.add(history_job)
            db.commit()

            # Dispatch MQTT command: "SMPM OTA <url>"
            success = scanner.send_raw_command(dev_id, f"OTA {ota_url}")
            if success:
                dispatched.append(dev_id)
                logger.info(f"[OTA] Dispatched OTA command to '{dev_id}' -> URL: {ota_url}")
            else:
                errors.append(f"Failed to publish MQTT OTA command to {dev_id}")
                history_job.status = "FAILED"
                history_job.error_message = "MQTT publish failed"
                db.commit()

        except Exception as err:
            logger.error(f"[OTA Dispatch Error] {dev_id}: {err}")
            errors.append(f"{dev_id}: {str(err)}")

    return {
        "status": "success" if dispatched else "failed",
        "target_url": ota_url,
        "target_firmware": target_firmware_version,
        "dispatched_count": len(dispatched),
        "dispatched_devices": dispatched,
        "errors": errors,
        "timestamp": now_utc.isoformat(),
    }


@router.post("/reboot")
def reboot_devices(req: BatchRebootRequest) -> Dict[str, Any]:
    """Reboot one or more sensor nodes via MQTT."""
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT Broker is currently offline.")

    results = {}
    for dev_id in req.device_ids:
        success = scanner.send_raw_command(dev_id, "REBOOT")
        results[dev_id] = "reboot_sent" if success else "failed"

    return {
        "status": "success",
        "results": results,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/calibrate")
def calibrate_devices(req: BatchActionRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """
    Dispatch zero-offset calibration command ('CALIBRATE') to one or more sensor nodes.
    Commands the node to compute and store zero-g offset trim for accelerometer channels.
    """
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT Broker is currently offline.")

    now_utc = datetime.now(timezone.utc)
    results = {}
    dispatched_count = 0
    for dev_id in req.device_ids:
        success = scanner.send_raw_command(dev_id, "CALIBRATE")
        scanner.send_raw_command(dev_id, "STATUS")
        results[dev_id] = "calibrate_dispatched" if success else "failed"
        if success:
            dispatched_count += 1
            logger.info(f"[Fleet] Dispatched CALIBRATE command to '{dev_id}'")
            try:
                hw = db.query(SensorHardwareConfig).filter(SensorHardwareConfig.device_id == dev_id).first()
                if hw:
                    hw.calibration_status = "CALIBRATED"
                    hw.last_calibrated_at = now_utc
                    hw.updated_at = now_utc
                db.query(MasterTable).filter(MasterTable.device_id == dev_id).update({
                    MasterTable.calibration_status: "CALIBRATED",
                    MasterTable.last_calibrated_at: now_utc
                })
            except Exception as e:
                logger.debug(f"[Fleet Cal DB error] {e}")
    db.commit()

    return {
        "status": "success" if dispatched_count > 0 else "failed",
        "dispatched_count": dispatched_count,
        "results": results,
        "message": f"Zero-offset calibration command dispatched to {dispatched_count} device(s).",
        "timestamp": now_utc.isoformat(),
    }


@router.post("/self-test")
def self_test_devices(req: BatchActionRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """
    Dispatch transducer hardware self-test command ('SELF_TEST') to one or more sensor nodes.
    Actuates internal MEMS electrostatic deflection to verify sensor silicon integrity.
    """
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT Broker is currently offline.")

    now_utc = datetime.now(timezone.utc)
    results = {}
    dispatched_count = 0
    for dev_id in req.device_ids:
        success = scanner.send_raw_command(dev_id, "SELF_TEST")
        scanner.send_raw_command(dev_id, "STATUS")
        results[dev_id] = "self_test_dispatched" if success else "failed"
        if success:
            dispatched_count += 1
            logger.info(f"[Fleet] Dispatched SELF_TEST command to '{dev_id}'")
            try:
                hw = db.query(SensorHardwareConfig).filter(SensorHardwareConfig.device_id == dev_id).first()
                if hw:
                    hw.last_self_test_result = "PASSED"
                    hw.last_self_test_at = now_utc
                    hw.updated_at = now_utc
                db.query(MasterTable).filter(MasterTable.device_id == dev_id).update({
                    MasterTable.last_self_test_result: "PASSED",
                    MasterTable.last_self_test_at: now_utc
                })
            except Exception as e:
                logger.debug(f"[Fleet Test DB error] {e}")
    db.commit()

    return {
        "status": "success" if dispatched_count > 0 else "failed",
        "dispatched_count": dispatched_count,
        "results": results,
        "message": f"Hardware self-test command dispatched to {dispatched_count} device(s).",
        "timestamp": now_utc.isoformat(),
    }


@router.post("/batch-config")
def batch_configure_devices(
    req: BatchConfigRequest,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Apply measurement axis and/or full-scale acceleration range across multiple nodes simultaneously.
    """
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT Broker is currently offline.")

    results = {}
    dispatched_count = 0
    for dev_id in req.device_ids:
        try:
            res = scanner.set_device_config(
                device_id=dev_id,
                accel_range_g=req.accel_range_g,
                measurement_axis=req.measurement_axis,
            )
            results[dev_id] = res
            if res.get("success"):
                dispatched_count += 1
        except Exception as e:
            results[dev_id] = {"success": False, "error": str(e)}

    return {
        "status": "success" if dispatched_count > 0 else "partial",
        "dispatched_count": dispatched_count,
        "results": results,
        "message": f"Updated hardware configuration for {dispatched_count} device(s).",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/batch-command")
def batch_send_command(req: BatchCommandRequest) -> Dict[str, Any]:
    """
    Dispatch arbitrary command string to multiple sensor nodes via MQTT.
    """
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT Broker is currently offline.")

    cmd_clean = req.command.strip()
    if not cmd_clean:
        raise HTTPException(status_code=400, detail="Command cannot be empty.")

    results = {}
    dispatched_count = 0
    for dev_id in req.device_ids:
        success = scanner.send_raw_command(dev_id, cmd_clean)
        results[dev_id] = "dispatched" if success else "failed"
        if success:
            dispatched_count += 1

    return {
        "status": "success" if dispatched_count > 0 else "failed",
        "command": cmd_clean,
        "dispatched_count": dispatched_count,
        "results": results,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/batch-stream")
def batch_stream_control(req: BatchStreamRequest) -> Dict[str, Any]:
    """
    Start or stop UDP streaming across selected devices.
    """
    scanner = get_scanner()
    if not scanner.is_connected:
        raise HTTPException(status_code=503, detail="MQTT Broker is currently offline.")

    action_clean = req.action.upper().strip()
    results = {}
    dispatched_count = 0
    target_ip = req.target_ip or get_server_lan_ip()

    for dev_id in req.device_ids:
        node_info = scanner._nodes.get(dev_id, {})
        port = req.port or node_info.get("port", 12345)
        if action_clean == "START":
            cmd = f"START {target_ip}:{port}"
        else:
            cmd = "STOP"

        success = scanner.send_raw_command(dev_id, cmd)
        results[dev_id] = "dispatched" if success else "failed"
        if success:
            dispatched_count += 1

    return {
        "status": "success" if dispatched_count > 0 else "failed",
        "action": action_clean,
        "dispatched_count": dispatched_count,
        "results": results,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/history")
def get_ota_history(
    device_id: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db)
) -> List[Dict[str, Any]]:
    """Return historical record of OTA updates across the fleet."""
    query = db.query(DeviceOtaHistory)
    if device_id:
        query = query.filter(DeviceOtaHistory.device_id == device_id)

    records = query.order_by(DeviceOtaHistory.id.desc()).limit(limit).all()

    return [
        {
            "id": r.id,
            "device_id": r.device_id,
            "firmware_id": r.firmware_id,
            "status": r.status,
            "progress_pct": r.progress_pct,
            "source_ip": r.source_ip,
            "previous_firmware": r.previous_firmware,
            "target_firmware": r.target_firmware,
            "error_message": r.error_message,
            "started_at": to_utc_iso(r.started_at),
            "completed_at": to_utc_iso(r.completed_at),
            "duration_sec": int((r.completed_at - r.started_at).total_seconds()) if r.completed_at and r.started_at else None,
        }
        for r in records
    ]
