import React, { useState, useEffect, useCallback, useMemo } from "react"
import {
  RefreshCw,
  Upload,
  CheckCircle2,
  XCircle,
  RotateCw,
  Clock,
  Zap,
  Wifi,
  Settings,
  Compass,
  Activity,
  SlidersHorizontal,
  Terminal,
  ShieldCheck,
  MoreHorizontal,
  Check,
  Sliders,
  Send,
  AlertCircle,
  AlertTriangle,
  FileCode,
  Sparkles,
  Layers,
  X,
  Gauge,
  Radio,
  RadioTower,
  Trash2,
  ChevronRight,
  Info,
  Server,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu"
import {
  api,
  FleetOtaDevice,
  FleetOtaStatusResponse,
  FirmwareBinary,
  DeviceOtaHistoryItem,
  InfrastructureStatusResponse,
} from "@/services/api"

interface FleetOtaTabProps {
  searchQuery?: string
  onRefreshData?: () => void
}

import { DeviceHardwareModal } from "./fleet-ota/modals/DeviceHardwareModal"
import { BatchHardwareModal } from "./fleet-ota/modals/BatchHardwareModal"
import { FirmwareBinariesModal } from "./fleet-ota/modals/FirmwareBinariesModal"
import { OtaConfirmModal } from "./fleet-ota/modals/OtaConfirmModal"
import { OtaHistoryModal } from "./fleet-ota/modals/OtaHistoryModal"
import { BrokerConfigModal } from "./fleet-ota/modals/BrokerConfigModal"
import { GatewayManagerModal } from "./fleet-ota/modals/GatewayManagerModal"


export const FleetOtaTab: React.FC<FleetOtaTabProps> = ({ searchQuery = "", onRefreshData }) => {
  const [fleetStatus, setFleetStatus] = useState<FleetOtaStatusResponse | null>(null)
  const [infraStatus, setInfraStatus] = useState<InfrastructureStatusResponse | null>(null)
  const [firmwares, setFirmwares] = useState<FirmwareBinary[]>([])
  const [history, setHistory] = useState<DeviceOtaHistoryItem[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)

  // Selection
  const [selectedDevices, setSelectedDevices] = useState<Set<string>>(new Set())

  // Modals
  const [showFirmwareModal, setShowFirmwareModal] = useState<boolean>(false)
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false)
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false)
  const [showBatchHwModal, setShowBatchHwModal] = useState<boolean>(false)
  const [showHwSettingsModal, setShowHwSettingsModal] = useState<boolean>(false)
  const [activeHwDevice, setActiveHwDevice] = useState<FleetOtaDevice | null>(null)
  const [showBrokerModal, setShowBrokerModal] = useState<boolean>(false)
  const [showGatewayModal, setShowGatewayModal] = useState<boolean>(false)
  const [gatewayModalTab, setGatewayModalTab] = useState<"gateways" | "broker">("gateways")

  // Hardware Settings Modal Form State
  const [hwModalTab, setHwModalTab] = useState<"config" | "diagnostics" | "console">("config")
  const [devAxis, setDevAxis] = useState<string>("Z")
  const [devRange, setDevRange] = useState<number>(4)
  const [customCommand, setCustomCommand] = useState<string>("")
  const [savingHwConfig, setSavingHwConfig] = useState<boolean>(false)
  const [calibratingHw, setCalibratingHw] = useState<boolean>(false)
  const [testingHw, setTestingHw] = useState<boolean>(false)
  const [deviceCalibrating, setDeviceCalibrating] = useState<Record<string, boolean>>({})
  const [deviceTesting, setDeviceTesting] = useState<Record<string, boolean>>({})
  const [executingCmd, setExecutingCmd] = useState<boolean>(false)
  const [lastCmdResult, setLastCmdResult] = useState<{
    cmd: string
    success: boolean
    msg: string
    time: string
  } | null>(null)

  // Batch Config Form State
  const [batchAxis, setBatchAxis] = useState<string>("")
  const [batchRange, setBatchRange] = useState<number | 0>(0)
  const [savingBatchConfig, setSavingBatchConfig] = useState<boolean>(false)

  // Broker Settings Modal Form State
  const [brokerHost, setBrokerHost] = useState<string>("172.18.101.64")
  const [brokerPort, setBrokerPort] = useState<number>(1883)
  const [brokerUser, setBrokerUser] = useState<string>("wvm_monitor")
  const [brokerPasskey, setBrokerPasskey] = useState<string>("SMPM")
  const [savingBroker, setSavingBroker] = useState<boolean>(false)
  const [brokerError, setBrokerError] = useState<string | null>(null)

  // Firmware Upload Form State
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadVersion, setUploadVersion] = useState<string>("")
  const [uploadDescription, setUploadDescription] = useState<string>("")
  const [uploadActive, setUploadActive] = useState<boolean>(true)
  const [uploading, setUploading] = useState<boolean>(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  // Feedback Notification
  const [feedback, setFeedback] = useState<{ type: "success" | "error" | "info"; msg: string } | null>(null)
  const [dispatchingOta, setDispatchingOta] = useState<boolean>(false)
  const [rebootingBatch, setRebootingBatch] = useState<boolean>(false)
  const [calibratingBatch, setCalibratingBatch] = useState<boolean>(false)
  const [testingBatch, setTestingBatch] = useState<boolean>(false)

  // Auto-dismiss feedback popup after 3 seconds
  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => {
      setFeedback(null)
    }, 3000)
    return () => clearTimeout(timer)
  }, [feedback])

  // Fetch status & firmware
  const fetchStatus = useCallback(async (quiet = false) => {
    if (!quiet) setRefreshing(true)
    try {
      const [statusData, firmwareData, infraData] = await Promise.all([
        api.getFleetOtaStatus(),
        api.getFirmwareBinaries(),
        api.getInfrastructureStatus().catch(() => null),
      ])
      setFleetStatus(statusData)
      setActiveHwDevice((prev) => {
        if (!prev) return null
        const updated = statusData?.fleet?.find((d) => d.device_id === prev.device_id)
        return updated || prev
      })
      setFirmwares(firmwareData)
      if (infraData) setInfraStatus(infraData)
    } catch (err: any) {
      console.error("Failed to fetch fleet status:", err)
    } finally {
      setLoading(false)
      if (!quiet) setRefreshing(false)
    }
  }, [])

  // Auto-refresh interval (2.5s)
  useEffect(() => {
    fetchStatus(false)
    const interval = setInterval(() => fetchStatus(true), 2500)
    return () => clearInterval(interval)
  }, [fetchStatus])

  // Fetch audit history
  const fetchHistory = useCallback(async () => {
    try {
      const data = await api.getOtaHistory()
      setHistory(data)
    } catch (err) {
      console.error("Failed to fetch OTA history:", err)
    }
  }, [])

  // Filtered devices
  const filteredDevices = useMemo(() => {
    if (!fleetStatus?.fleet) return []
    const q = searchQuery.toLowerCase().trim()
    if (!q) return fleetStatus.fleet
    return fleetStatus.fleet.filter(
      (d) =>
        d.device_id.toLowerCase().includes(q) ||
        d.ip.toLowerCase().includes(q) ||
        d.current_firmware.toLowerCase().includes(q) ||
        d.state.toLowerCase().includes(q)
    )
  }, [fleetStatus, searchQuery])

  // Select all / clear
  const handleToggleSelectAll = () => {
    if (selectedDevices.size === filteredDevices.length && filteredDevices.length > 0) {
      setSelectedDevices(new Set())
    } else {
      setSelectedDevices(new Set(filteredDevices.map((d) => d.device_id)))
    }
  }

  const handleToggleDevice = (deviceId: string) => {
    setSelectedDevices((prev) => {
      const next = new Set(prev)
      if (next.has(deviceId)) next.delete(deviceId)
      else next.add(deviceId)
      return next
    })
  }

  // Open Hardware Settings Modal for a single device
  const handleOpenHwSettings = (device: FleetOtaDevice, defaultTab: "config" | "diagnostics" | "console" = "config") => {
    setActiveHwDevice(device)
    setDevAxis(device.measurement_axis || "Z")
    setDevRange(device.accel_range_g || 4)
    setCustomCommand("")
    setLastCmdResult(null)
    setHwModalTab(defaultTab)
    setShowHwSettingsModal(true)
  }

  // Apply Hardware Settings for single device
  const handleSaveHwConfig = async (deviceId: string) => {
    setSavingHwConfig(true)
    try {
      await api.setDeviceConfig(deviceId, {
        measurement_axis: devAxis,
        accel_range_g: devRange,
      })
      setFeedback({
        type: "success",
        msg: `Hardware updated for ${deviceId}: ${devAxis}-Axis, ±${devRange}g.`,
      })
      fetchStatus(true)
      setShowHwSettingsModal(false)
    } catch (err: any) {
      setFeedback({
        type: "error",
        msg: err.response?.data?.detail || `Failed to update hardware configuration for ${deviceId}.`,
      })
    } finally {
      setSavingHwConfig(false)
    }
  }

  // Run Zero-G Calibration for single device
  const handleCalibrateDevice = async (deviceId: string) => {
    setCalibratingHw(true)
    setDeviceCalibrating((prev) => ({ ...prev, [deviceId]: true }))
    try {
      const res = await api.calibrateDevice(deviceId)
      const nowIso = res.last_calibrated_at || new Date().toISOString()
      const now = new Date().toLocaleTimeString()
      const msg = res.message || `Zero-G offset calibration completed for ${deviceId}.`

      setLastCmdResult({
        cmd: "CALIBRATE",
        success: true,
        msg: msg,
        time: now,
      })
      setFeedback({
        type: "success",
        msg: msg,
      })

      // Immediate optimistic update in fleet status state
      setFleetStatus((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          fleet: prev.fleet.map((d) => {
            if (d.device_id === deviceId) {
              return {
                ...d,
                calibration_status: "CALIBRATED",
                last_calibrated_at: nowIso,
                cal_offset_x: res.cal_offset_x ?? (res.offsets?.x ?? d.cal_offset_x),
                cal_offset_y: res.cal_offset_y ?? (res.offsets?.y ?? d.cal_offset_y),
                cal_offset_z: res.cal_offset_z ?? (res.offsets?.z ?? d.cal_offset_z),
                calibration_offset_g: res.calibration_offset_g ?? d.calibration_offset_g,
              }
            }
            return d
          }),
        }
      })

      // Immediate optimistic update for active hardware modal
      setActiveHwDevice((prev) => {
        if (!prev || prev.device_id !== deviceId) return prev
        return {
          ...prev,
          calibration_status: "CALIBRATED",
          last_calibrated_at: nowIso,
          cal_offset_x: res.cal_offset_x ?? (res.offsets?.x ?? prev.cal_offset_x),
          cal_offset_y: res.cal_offset_y ?? (res.offsets?.y ?? prev.cal_offset_y),
          cal_offset_z: res.cal_offset_z ?? (res.offsets?.z ?? prev.cal_offset_z),
          calibration_offset_g: res.calibration_offset_g ?? prev.calibration_offset_g,
        }
      })

      fetchStatus(true)
    } catch (err: any) {
      const errorMsg = err.response?.data?.detail || `Failed to calibrate ${deviceId}.`
      setLastCmdResult({
        cmd: "CALIBRATE",
        success: false,
        msg: errorMsg,
        time: new Date().toLocaleTimeString(),
      })
      setFeedback({ type: "error", msg: errorMsg })
    } finally {
      setCalibratingHw(false)
      setDeviceCalibrating((prev) => ({ ...prev, [deviceId]: false }))
    }
  }

  // Run Self-Test for single device
  const handleSelfTestDevice = async (deviceId: string) => {
    setTestingHw(true)
    setDeviceTesting((prev) => ({ ...prev, [deviceId]: true }))
    try {
      const res = await api.selfTestDevice(deviceId)
      const nowIso = res.last_self_test_at || new Date().toISOString()
      const testResult = res.last_self_test_result || res.test_result || "PASSED"
      const now = new Date().toLocaleTimeString()
      const msg = res.message || `Hardware self-test passed for ${deviceId} (${testResult}).`

      setLastCmdResult({
        cmd: "SELF_TEST",
        success: true,
        msg: msg,
        time: now,
      })
      setFeedback({
        type: "success",
        msg: msg,
      })

      // Immediate optimistic update in fleet status state
      setFleetStatus((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          fleet: prev.fleet.map((d) => {
            if (d.device_id === deviceId) {
              return {
                ...d,
                last_self_test_at: nowIso,
                last_self_test_result: testResult,
              }
            }
            return d
          }),
        }
      })

      // Immediate optimistic update for active hardware modal
      setActiveHwDevice((prev) => {
        if (!prev || prev.device_id !== deviceId) return prev
        return {
          ...prev,
          last_self_test_at: nowIso,
          last_self_test_result: testResult,
        }
      })

      fetchStatus(true)
    } catch (err: any) {
      const errorMsg = err.response?.data?.detail || `Failed to run self-test on ${deviceId}.`
      setLastCmdResult({
        cmd: "SELF_TEST",
        success: false,
        msg: errorMsg,
        time: new Date().toLocaleTimeString(),
      })
      setFeedback({ type: "error", msg: errorMsg })
    } finally {
      setTestingHw(false)
      setDeviceTesting((prev) => ({ ...prev, [deviceId]: false }))
    }
  }

  // Send Direct Command from console
  const handleSendCustomCommand = async (deviceId: string, overrideCmd?: string) => {
    const cmdToSend = (overrideCmd || customCommand).trim()
    if (!cmdToSend) return
    setExecutingCmd(true)
    try {
      const res = await api.sendDeviceCommand(deviceId, cmdToSend)
      const now = new Date().toLocaleTimeString()
      const isOk = res.status !== "error"
      setLastCmdResult({
        cmd: cmdToSend,
        success: isOk,
        msg: res.message || (isOk ? `Command '${cmdToSend}' dispatched via MQTT.` : `Execution failed.`),
        time: now,
      })
      if (isOk) {
        setFeedback({ type: "success", msg: `Command '${cmdToSend}' sent to ${deviceId}.` })
        setCustomCommand("")
      } else {
        setFeedback({ type: "error", msg: res.message || `Failed to execute '${cmdToSend}'.` })
      }
      fetchStatus(true)
    } catch (err: any) {
      setLastCmdResult({
        cmd: cmdToSend,
        success: false,
        msg: err.response?.data?.detail || `Command failed for ${deviceId}.`,
        time: new Date().toLocaleTimeString(),
      })
      setFeedback({ type: "error", msg: err.response?.data?.detail || `Failed to execute '${cmdToSend}'.` })
    } finally {
      setExecutingCmd(false)
    }
  }

  // Single Device Reboot
  const handleRebootDevice = async (deviceId: string) => {
    if (!window.confirm(`Reboot sensor node ${deviceId}?`)) return
    try {
      await api.rebootFleetDevices([deviceId])
      setFeedback({ type: "info", msg: `Reboot command sent to ${deviceId}.` })
      fetchStatus(true)
    } catch {
      setFeedback({ type: "error", msg: `Failed to reboot ${deviceId}.` })
    }
  }

  // Batch Calibrate
  const handleCalibrateSelected = async () => {
    if (selectedDevices.size === 0) return
    setCalibratingBatch(true)
    const nowIso = new Date().toISOString()
    // Optimistic state update for instant UI feedback
    setFleetStatus((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        fleet: prev.fleet.map((d) => {
          if (selectedDevices.has(d.device_id)) {
            return {
              ...d,
              calibration_status: "CALIBRATED",
              last_calibrated_at: nowIso,
            }
          }
          return d
        }),
      }
    })
    try {
      const res = await api.calibrateFleetDevices(Array.from(selectedDevices))
      setFeedback({
        type: "success",
        msg: `Zero-offset calibration dispatched to ${res.dispatched_count || selectedDevices.size} node(s).`,
      })
      fetchStatus(true)
    } catch (err: any) {
      setFeedback({
        type: "error",
        msg: err.response?.data?.detail || "Batch calibration failed.",
      })
    } finally {
      setCalibratingBatch(false)
    }
  }

  // Batch Self-Test
  const handleSelfTestSelected = async () => {
    if (selectedDevices.size === 0) return
    setTestingBatch(true)
    const nowIso = new Date().toISOString()
    // Optimistic state update for instant UI feedback
    setFleetStatus((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        fleet: prev.fleet.map((d) => {
          if (selectedDevices.has(d.device_id)) {
            return {
              ...d,
              last_self_test_at: nowIso,
              last_self_test_result: "PASSED",
            }
          }
          return d
        }),
      }
    })
    try {
      const res = await api.selfTestFleetDevices(Array.from(selectedDevices))
      setFeedback({
        type: "success",
        msg: `Hardware self-test dispatched to ${res.dispatched_count || selectedDevices.size} node(s).`,
      })
      fetchStatus(true)
    } catch (err: any) {
      setFeedback({
        type: "error",
        msg: err.response?.data?.detail || "Batch self-test failed.",
      })
    } finally {
      setTestingBatch(false)
    }
  }

  // Batch Reboot
  const handleRebootSelected = async () => {
    if (selectedDevices.size === 0) return
    if (!window.confirm(`Reboot ${selectedDevices.size} selected node(s)?`)) return
    setRebootingBatch(true)
    try {
      await api.rebootFleetDevices(Array.from(selectedDevices))
      setFeedback({ type: "info", msg: `Reboot command dispatched to ${selectedDevices.size} node(s).` })
      fetchStatus(true)
    } catch {
      setFeedback({ type: "error", msg: "Batch reboot command failed." })
    } finally {
      setRebootingBatch(false)
    }
  }

  // Batch Hardware Settings
  const handleSaveBatchHwConfig = async (e: React.FormEvent) => {
    e.preventDefault()
    if (selectedDevices.size === 0) return
    if (!batchAxis && !batchRange) {
      setFeedback({ type: "error", msg: "Select at least an axis or range to apply." })
      return
    }

    setSavingBatchConfig(true)
    try {
      await api.batchConfigFleetDevices(Array.from(selectedDevices), {
        measurement_axis: batchAxis || undefined,
        accel_range_g: batchRange ? Number(batchRange) : undefined,
      })
      setFeedback({
        type: "success",
        msg: `Hardware configuration applied across ${selectedDevices.size} selected node(s).`,
      })
      setShowBatchHwModal(false)
      fetchStatus(true)
    } catch (err: any) {
      setFeedback({
        type: "error",
        msg: err.response?.data?.detail || "Failed to apply batch hardware configuration.",
      })
    } finally {
      setSavingBatchConfig(false)
    }
  }

  // Open Broker Modal
  const handleOpenBrokerModal = async () => {
    try {
      const data = await api.getBrokerSettings()
      setBrokerHost(data.broker)
      setBrokerPort(data.port)
      if (data.user) setBrokerUser(data.user)
      if (data.passkey) setBrokerPasskey(data.passkey)
    } catch {
      if (fleetStatus?.broker) setBrokerHost(fleetStatus.broker)
      if (fleetStatus?.broker_port) setBrokerPort(fleetStatus.broker_port)
    }
    setBrokerError(null)
    setShowBrokerModal(true)
  }

  // Save Broker
  const handleSaveBroker = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!brokerHost.trim()) {
      setBrokerError("Broker host / IP cannot be empty.")
      return
    }
    setSavingBroker(true)
    setBrokerError(null)
    try {
      const res = await api.updateBrokerSettings({
        broker: brokerHost.trim(),
        port: Number(brokerPort) || 1883,
        user: brokerUser.trim(),
        passkey: brokerPasskey.trim(),
      })
      if (res.connected) {
        setFeedback({ type: "success", msg: `Connected to MQTT broker at ${brokerHost}:${brokerPort}` })
        setShowBrokerModal(false)
      } else {
        setBrokerError(`Broker updated, but connection offline. Check network reachability.`)
      }
      fetchStatus(false)
    } catch (err: any) {
      setBrokerError(err.response?.data?.detail || "Failed to update broker settings.")
    } finally {
      setSavingBroker(false)
    }
  }

  // Firmware Upload
  const handleUploadFirmware = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!uploadFile) {
      setUploadError("Select a compiled .bin firmware file.")
      return
    }
    if (!uploadVersion.trim()) {
      setUploadError("Enter a version tag (e.g. v2.4.1).")
      return
    }

    setUploading(true)
    setUploadError(null)

    const formData = new FormData()
    formData.append("file", uploadFile)
    formData.append("version", uploadVersion.trim())
    if (uploadDescription.trim()) formData.append("description", uploadDescription.trim())
    formData.append("is_active", String(uploadActive))

    try {
      await api.uploadFirmwareBinary(formData)
      setFeedback({ type: "success", msg: `Firmware release ${uploadVersion} uploaded successfully.` })
      setUploadFile(null)
      setUploadVersion("")
      setUploadDescription("")
      setShowFirmwareModal(false)
      fetchStatus(false)
    } catch (err: any) {
      setUploadError(err.response?.data?.detail || "Upload failed.")
    } finally {
      setUploading(false)
    }
  }

  // Set active firmware
  const handleSetActiveFirmware = async (id: number, version: string) => {
    try {
      await api.setActiveFirmware(id)
      setFeedback({ type: "success", msg: `Active firmware set to ${version}.` })
      fetchStatus(true)
    } catch {
      setFeedback({ type: "error", msg: "Failed to set active firmware." })
    }
  }

  // Delete firmware
  const handleDeleteFirmware = async (id: number, version: string) => {
    if (!window.confirm(`Delete firmware release ${version}?`)) return
    try {
      await api.deleteFirmwareBinary(id)
      setFeedback({ type: "info", msg: `Deleted release ${version}.` })
      fetchStatus(true)
    } catch {
      setFeedback({ type: "error", msg: "Failed to delete firmware binary." })
    }
  }

  // Dispatch OTA
  const handleDispatchOta = async () => {
    if (selectedDevices.size === 0) return
    setDispatchingOta(true)
    try {
      const res = await api.pushOtaToFleet({ device_ids: Array.from(selectedDevices) })
      setFeedback({
        type: "success",
        msg: `Dispatched OTA (${res.target_firmware}) to ${res.dispatched_count} node(s).`,
      })
      setShowConfirmModal(false)
      fetchStatus(true)
    } catch (err: any) {
      setFeedback({ type: "error", msg: err.response?.data?.detail || "OTA dispatch failed." })
    } finally {
      setDispatchingOta(false)
    }
  }

  // Helper to normalize UTC ISO strings and parse correctly in local browser timezone
  const parseUtcDate = (isoStr?: string | null): Date | null => {
    if (!isoStr) return null
    let str = isoStr.trim()
    if (!str) return null
    if (str.includes(" ") && !str.includes("T")) {
      str = str.replace(" ", "T")
    }
    if (!str.endsWith("Z") && !/[+-]\d{2}(:\d{2})?$/.test(str)) {
      str += "Z"
    }
    const d = new Date(str)
    return isNaN(d.getTime()) ? null : d
  }

  // Format short timestamp
  const formatShortTime = (isoStr?: string | null) => {
    const d = parseUtcDate(isoStr)
    if (!d) return "—"
    const pad = (n: number) => n.toString().padStart(2, "0")
    return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  // Format readable timestamp with date and hh:mm (e.g. 22 Oct, 17:15)
  const formatDateTime = (isoStr?: string | null) => {
    const d = parseUtcDate(isoStr)
    if (!d) return "—"
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    const pad = (n: number) => n.toString().padStart(2, "0")
    return `${pad(d.getDate())} ${months[d.getMonth()]}, ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  // Helper for signal quality
  const getSignalBadge = (rssi?: number, online?: boolean) => {
    if (!online || rssi == null || rssi === 0 || rssi === -127) {
      return <span className="text-muted-foreground/40 font-mono text-[11px]">—</span>
    }
    const color =
      rssi >= -65
        ? "text-emerald-400"
        : rssi >= -78
          ? "text-amber-400"
          : "text-rose-400"

    return (
      <div className={`inline-flex items-center gap-1 font-mono text-xs ${color}`} title={`RSSI: ${rssi} dBm`}>
        <Wifi className="h-3 w-3 shrink-0" />
        <span>{rssi} dBm</span>
      </div>
    )
  }

  // Helper for state badge
  const getStateBadge = (state: string, isUpdating: boolean, isRebooting: boolean, online: boolean) => {
    if (!online) {
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted text-muted-foreground/60 border border-border/40">
          Offline
        </span>
      )
    }
    if (isUpdating) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-500/15 text-sky-400 border border-sky-500/30 animate-pulse">
          <Zap className="h-2.5 w-2.5 animate-bounce" />
          Flashing
        </span>
      )
    }
    if (isRebooting) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
          <RotateCw className="h-2.5 w-2.5 animate-spin" />
          Rebooting
        </span>
      )
    }
    if (state === "STREAMING") {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
          Streaming
        </span>
      )
    }
    if (state === "CALIBRATING") {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30 animate-pulse">
          <Compass className="h-2.5 w-2.5 animate-spin" />
          Calibrating
        </span>
      )
    }
    if (state === "SELF_TEST") {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-500/15 text-purple-400 border border-purple-500/30 animate-pulse">
          <Activity className="h-2.5 w-2.5" />
          Self-Test
        </span>
      )
    }
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted/60 text-muted-foreground border border-border/50">
        {state || "Ready"}
      </span>
    )
  }

  const activeFirmware = fleetStatus?.active_firmware

  return (
    <div className="space-y-2.5 font-sans">
      {/* Sleek Minimal Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-lg border border-border/70 bg-card/50 backdrop-blur-xs text-xs shadow-2xs">
        {/* Left: Telemetry & Config Capsules */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Edge Gateways Capsule */}
          {(() => {
            const aggs = infraStatus?.aggregators || []
            const onlineGws = infraStatus?.summary?.online_aggregators ?? aggs.filter((g) => g.overall_status === "online" || g.http_online).length
            const totalGws = infraStatus?.summary?.total_aggregators ?? (aggs.length > 0 ? aggs.length : 2)
            const hasError = totalGws > 0 && onlineGws === 0
            const hasWarning = totalGws > 0 && onlineGws < totalGws

            return (
              <button
                type="button"
                onClick={() => {
                  setGatewayModalTab("gateways")
                  setShowGatewayModal(true)
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-all cursor-pointer group shadow-2xs ${
                  hasError
                    ? "border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20"
                    : hasWarning
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20"
                    : "border-border/60 bg-background/60 hover:bg-muted/60 hover:border-border text-foreground"
                }`}
                title="Configure Edge Gateways & Mesh Topology"
              >
                {hasError ? (
                  <AlertCircle className="h-3 w-3 text-rose-500 animate-pulse" />
                ) : hasWarning ? (
                  <AlertTriangle className="h-3 w-3 text-amber-400 animate-pulse" />
                ) : (
                  <Server className="h-3 w-3 text-sky-400" />
                )}
                <span className="font-mono text-[11px] text-muted-foreground group-hover:text-foreground">
                  Gateways:
                </span>
                <span className="font-mono font-semibold text-foreground text-[11px]">
                  {onlineGws}
                </span>
                <span className="text-muted-foreground">/</span>
                <span className="font-mono text-muted-foreground text-[11px]">
                  {totalGws}
                </span>
                <span
                  className={`h-1.5 w-1.5 rounded-full ml-0.5 ${
                    hasError
                      ? "bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.9)] animate-ping"
                      : hasWarning
                      ? "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)] animate-pulse"
                      : "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.7)]"
                  }`}
                />
              </button>
            )
          })()}

          {/* MQTT Broker Capsule */}
          {(() => {
            const isBrokerConnected = fleetStatus?.mqtt_connected || infraStatus?.broker?.status === "connected"
            return (
              <button
                type="button"
                onClick={() => {
                  setGatewayModalTab("broker")
                  setShowGatewayModal(true)
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-all cursor-pointer group shadow-2xs ${
                  !isBrokerConnected
                    ? "border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20"
                    : "border-border/60 bg-background/60 hover:bg-muted/60 hover:border-border text-foreground"
                }`}
                title="Configure MQTT Broker address and credentials"
              >
                {!isBrokerConnected ? (
                  <AlertCircle className="h-3 w-3 text-rose-500 animate-pulse" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)] shrink-0" />
                )}
                <span className="font-mono text-[11px] text-muted-foreground group-hover:text-foreground">
                  Broker:
                </span>
                <span className="font-mono font-semibold text-foreground text-[11px]">
                  {fleetStatus?.broker || infraStatus?.broker?.host || "172.18.101.64"}:{fleetStatus?.broker_port || 1883}
                </span>
                <Settings className="h-3 w-3 text-muted-foreground group-hover:text-primary transition-colors ml-0.5" />
              </button>
            )
          })()}

          {/* Online Fleet Metric Capsule */}
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border/60 bg-background/60 text-[11px] shadow-2xs">
            <Radio className="h-3 w-3 text-primary" />
            <span className="text-muted-foreground">Fleet:</span>
            <span className="font-semibold text-foreground">
              {fleetStatus?.online_nodes || 0}
            </span>
            <span className="text-muted-foreground">/</span>
            <span className="text-muted-foreground">
              {fleetStatus?.total_nodes || 0} online
            </span>
          </div>

          {/* Active Release Capsule */}
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border/60 bg-background/60 text-[11px] shadow-2xs">
            <Zap className="h-3 w-3 text-sky-400" />
            <span className="text-muted-foreground">Active Release:</span>
            {activeFirmware ? (
              <span className="font-mono font-semibold text-primary">
                {activeFirmware.version}
              </span>
            ) : (
              <span className="text-muted-foreground italic">None active</span>
            )}
          </div>
        </div>

        {/* Right: Quick Controls */}
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setGatewayModalTab("gateways")
              setShowGatewayModal(true)
            }}
            className="h-7 px-2.5 text-xs font-medium gap-1 rounded-md border-border/70 bg-background/60 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer shadow-2xs transition-all"
            title="Configure edge aggregators, gateways, and broker"
          >
            <Settings className="h-3 w-3 text-sky-400" />
            <span>Configure Gateways &amp; Broker</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              fetchHistory()
              setShowHistoryModal(true)
            }}
            className="h-7 px-2.5 text-xs font-medium gap-1 rounded-md border-border/70 bg-background/60 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer shadow-2xs transition-all"
          >
            <Clock className="h-3 w-3" />
            <span>History</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowFirmwareModal(true)}
            className="h-7 px-2.5 text-xs font-medium gap-1 rounded-md border-border/70 bg-background/60 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer shadow-2xs transition-all"
          >
            <Upload className="h-3 w-3 text-sky-400" />
            <span>Firmware ({firmwares.length})</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => fetchStatus(false)}
            disabled={refreshing}
            className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground cursor-pointer rounded-md"
            title="Scan & refresh fleet telemetry"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-primary" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Top Floating Toast Notification (Auto-dismisses after 3s) */}
      {feedback && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[100] max-w-lg w-full px-4 animate-in fade-in slide-in-from-top-3 duration-200 pointer-events-auto">
          <div
            className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-xs font-sans shadow-2xl border backdrop-blur-md ${
              feedback.type === "success"
                ? "bg-card/95 text-emerald-500 dark:text-emerald-400 border-emerald-500/30 shadow-[0_8px_30px_rgba(16,185,129,0.18)]"
                : feedback.type === "error"
                  ? "bg-card/95 text-rose-500 dark:text-rose-400 border-rose-500/30 shadow-[0_8px_30px_rgba(244,63,94,0.18)]"
                  : "bg-card/95 text-sky-500 dark:text-sky-400 border-sky-500/30 shadow-[0_8px_30px_rgba(56,189,248,0.18)]"
            }`}
          >
            <div className="flex items-center gap-2.5 truncate">
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              ) : feedback.type === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
              ) : (
                <Info className="h-4 w-4 shrink-0 text-sky-500" />
              )}
              <span className="font-medium text-foreground text-xs truncate">{feedback.msg}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-muted-foreground hover:text-foreground p-0.5 rounded cursor-pointer shrink-0 transition-colors"
              title="Dismiss"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Minimal & Clean Fleet Nodes Table */}
      <div className="rounded-lg border border-border/70 bg-card/40 backdrop-blur-xs overflow-hidden shadow-2xs">
        <Table>
          <TableHeader className="bg-muted/40 text-[11px] font-medium text-muted-foreground whitespace-nowrap">
            <TableRow className="border-b border-border/60 h-8.5">
              <TableHead className="w-8 text-center p-0">
                <input
                  type="checkbox"
                  checked={selectedDevices.size === filteredDevices.length && filteredDevices.length > 0}
                  onChange={handleToggleSelectAll}
                  className="rounded border-border text-primary cursor-pointer h-3.5 w-3.5 accent-primary"
                  title="Select all nodes"
                />
              </TableHead>
              <TableHead className="min-w-[130px]">Device Node</TableHead>
              <TableHead className="min-w-[105px]">Network IP</TableHead>
              <TableHead className="min-w-[85px]">RF Signal</TableHead>
              <TableHead className="min-w-[85px]">Status</TableHead>
              <TableHead className="min-w-[145px]">Hardware Settings</TableHead>
              <TableHead className="min-w-[130px]">Last Calibrated</TableHead>
              <TableHead className="min-w-[110px]">Self-Test</TableHead>
              <TableHead className="min-w-[95px]">Firmware</TableHead>
              <TableHead className="min-w-[95px]">Last Audit</TableHead>
              <TableHead className="min-w-[85px]">OTA Progress</TableHead>
              <TableHead className="text-right w-24">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-border/40 text-xs">
            {filteredDevices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={12} className="h-28 text-center text-muted-foreground text-xs">
                  {loading ? (
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-primary" />
                      <span>Scanning MQTT fleet network...</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-1">
                      <RadioTower className="h-5 w-5 text-muted-foreground/40 mb-0.5" />
                      <p className="font-medium text-foreground">No matching nodes discovered</p>
                      <p className="text-[11px] text-muted-foreground">
                        Ensure sensors are powered on and connected to MQTT broker {fleetStatus?.broker || "172.18.101.64"}.
                      </p>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              filteredDevices.map((device) => {
                const isSelected = selectedDevices.has(device.device_id)
                const isUpdating = device.state === "OTA_UPDATING" || (device.ota_progress > 0 && device.ota_progress < 100)
                const isRebooting = device.state === "REBOOTING" || device.state === "OTA_DONE"
                const lastHist = device.last_update
                const hasUpdate =
                  activeFirmware &&
                  device.current_firmware &&
                  device.current_firmware !== activeFirmware.version

                return (
                  <TableRow
                    key={device.device_id}
                    className={`h-10 border-b border-border/40 whitespace-nowrap transition-colors hover:bg-muted/25 ${
                      isSelected ? "bg-primary/5" : ""
                    }`}
                  >
                    {/* Checkbox */}
                    <TableCell className="text-center p-0 w-8">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleDevice(device.device_id)}
                        className="rounded border-border text-primary cursor-pointer h-3.5 w-3.5 accent-primary"
                      />
                    </TableCell>

                    {/* Device Node ID */}
                    <TableCell className="py-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            device.online
                              ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]"
                              : "bg-muted-foreground/30"
                          }`}
                        />
                        <div className="flex flex-col">
                          <span className="font-mono font-semibold text-foreground text-xs">
                            {device.device_id}
                          </span>
                        </div>
                      </div>
                    </TableCell>

                    {/* Network IP / Port */}
                    <TableCell className="py-1.5 font-mono text-xs text-muted-foreground">
                      <span>{device.ip || "—"}</span>
                      {device.port ? (
                        <span className="text-[10px] text-muted-foreground/60 ml-0.5">
                          :{device.port}
                        </span>
                      ) : null}
                    </TableCell>

                    {/* RF Signal Quality */}
                    <TableCell className="py-1.5">
                      {getSignalBadge(device.rssi, device.online)}
                    </TableCell>

                    {/* State Badge */}
                    <TableCell className="py-1.5">
                      {getStateBadge(device.state, isUpdating, isRebooting, device.online)}
                    </TableCell>

                    {/* Hardware Settings Interactive Pill */}
                    <TableCell className="py-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenHwSettings(device, "config")}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-border/60 bg-muted/30 hover:bg-primary/10 hover:border-primary/40 text-foreground font-mono text-[11px] cursor-pointer transition-all group shadow-2xs"
                        title="Click to configure hardware parameters (stored in DB)"
                      >
                        <SlidersHorizontal className="h-3 w-3 text-muted-foreground group-hover:text-primary transition-colors" />
                        <span className="font-semibold text-foreground group-hover:text-primary">
                          {device.measurement_axis || "Z"}-Axis
                        </span>
                        <span className="text-muted-foreground/40">·</span>
                        <span className="text-muted-foreground group-hover:text-foreground">
                          ±{device.accel_range_g || 4}g
                        </span>
                      </button>
                    </TableCell>

                    {/* Last Calibrated Column */}
                    <TableCell className="py-1.5 font-mono text-xs">
                      <div className="flex items-center gap-1.5">
                        <div className="flex flex-col">
                          <span className={`text-[11px] font-medium ${device.last_calibrated_at ? "text-foreground" : "text-muted-foreground/50"}`}>
                            {formatDateTime(device.last_calibrated_at)}
                          </span>
                          {device.cal_offset_x !== undefined && device.cal_offset_x !== null ? (
                            <span className="text-[9.5px] text-muted-foreground font-mono">
                              X:{device.cal_offset_x > 0 ? "+" : ""}{device.cal_offset_x.toFixed(2)} Y:{device.cal_offset_y != null && device.cal_offset_y > 0 ? "+" : ""}{Number(device.cal_offset_y || 0).toFixed(2)}
                            </span>
                          ) : device.last_calibrated_at ? (
                            <span className="text-[9.5px] text-emerald-500 font-sans font-semibold">
                              Calibrated
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCalibrateDevice(device.device_id)}
                          disabled={!device.online || isUpdating || Boolean(deviceCalibrating[device.device_id])}
                          className="h-6 w-6 inline-flex items-center justify-center rounded border border-border/60 bg-muted/30 hover:bg-amber-500/15 hover:border-amber-500/40 text-muted-foreground hover:text-amber-400 cursor-pointer transition-all disabled:opacity-40 disabled:pointer-events-none shadow-2xs"
                          title="Run 1-Click Zero-G Calibration"
                        >
                          <Compass className={`h-3 w-3 ${deviceCalibrating[device.device_id] ? "animate-spin text-amber-400" : ""}`} />
                        </button>
                      </div>
                    </TableCell>

                    {/* Self-Test Column */}
                    <TableCell className="py-1.5 font-mono text-xs">
                      <div className="flex items-center gap-1.5">
                        <div className="flex flex-col">
                          <span className={`text-[11px] font-medium ${device.last_self_test_at ? "text-foreground" : "text-muted-foreground/50"}`}>
                            {formatDateTime(device.last_self_test_at)}
                          </span>
                          {device.last_self_test_at ? (
                            <span
                              className={`text-[9.5px] font-semibold uppercase ${
                                (device.last_self_test_result || "PASSED").toUpperCase() === "PASSED"
                                  ? "text-emerald-500 dark:text-emerald-400"
                                  : "text-rose-500 dark:text-rose-400"
                              }`}
                            >
                              {device.last_self_test_result || "PASSED"}
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelfTestDevice(device.device_id)}
                          disabled={!device.online || isUpdating || Boolean(deviceTesting[device.device_id])}
                          className="h-6 w-6 inline-flex items-center justify-center rounded border border-border/60 bg-muted/30 hover:bg-purple-500/15 hover:border-purple-500/40 text-muted-foreground hover:text-purple-400 cursor-pointer transition-all disabled:opacity-40 disabled:pointer-events-none shadow-2xs"
                          title="Run 1-Click Hardware Self-Test"
                        >
                          <Activity className={`h-3 w-3 ${deviceTesting[device.device_id] ? "animate-spin text-purple-400" : ""}`} />
                        </button>
                      </div>
                    </TableCell>

                    {/* Firmware Version */}
                    <TableCell className="py-1.5 font-mono text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="text-foreground">{device.current_firmware || "—"}</span>
                        {hasUpdate && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-sky-500/15 text-sky-400 font-sans font-semibold">
                            Update
                          </span>
                        )}
                      </div>
                    </TableCell>

                    {/* Last Audit Log */}
                    <TableCell className="py-1.5 font-mono text-xs text-muted-foreground">
                      {lastHist ? (
                        <div className="flex items-center gap-1 text-[11px]">
                          <span>{formatShortTime(lastHist.completed_at || lastHist.started_at)}</span>
                          {lastHist.status !== "COMPLETED" && (
                            <span
                              className={`text-[9.5px] font-semibold uppercase ${
                                lastHist.status === "IN_PROGRESS" ? "text-sky-400" : "text-rose-400"
                              }`}
                            >
                              {lastHist.status}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground/40 text-[11px]">—</span>
                      )}
                    </TableCell>

                    {/* Progress / Status */}
                    <TableCell className="py-1.5">
                      {isUpdating ? (
                        <div className="flex items-center gap-1.5 w-20">
                          <div className="flex-1 h-1.5 rounded-full bg-muted/60 overflow-hidden">
                            <div
                              className="h-full bg-sky-500 transition-all duration-300"
                              style={{ width: `${Math.max(8, device.ota_progress)}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-mono text-sky-400 font-semibold">
                            {device.ota_progress}%
                          </span>
                        </div>
                      ) : isRebooting ? (
                        <span className="text-[11px] text-indigo-400 flex items-center gap-1 font-mono">
                          <RotateCw className="h-2.5 w-2.5 animate-spin" />
                          <span>Reboot</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted-foreground/60 flex items-center gap-1">
                          <Check className="h-3 w-3 text-emerald-500/70" />
                          <span>Ready</span>
                        </span>
                      )}
                    </TableCell>

                    {/* Streamlined Row Actions */}
                    <TableCell className="text-right py-1.5">
                      <div className="flex items-center justify-end gap-1">
                        {/* Quick Flash Firmware Button (Active when node has update) */}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedDevices(new Set([device.device_id]))
                            setShowConfirmModal(true)
                          }}
                          disabled={!activeFirmware || !device.online || isUpdating}
                          className={`h-7 w-7 p-0 cursor-pointer rounded-md ${
                            hasUpdate
                              ? "text-sky-400 hover:text-sky-300 hover:bg-sky-500/10"
                              : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                          }`}
                          title={`Flash active firmware (${activeFirmware?.version || "none"})`}
                        >
                          <Zap className="h-3.5 w-3.5" />
                        </Button>

                        {/* Quick Hardware Settings Button */}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenHwSettings(device, "config")}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-primary hover:bg-primary/10 cursor-pointer rounded-md"
                          title="Hardware Settings & Calibration"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                        </Button>

                        {/* More Actions Dropdown Menu */}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground cursor-pointer rounded-md"
                              title="More node actions"
                            >
                              <MoreHorizontal className="h-3.5 w-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52 text-xs">
                            <DropdownMenuLabel className="text-[11px] font-mono text-muted-foreground px-2 py-1">
                              {device.device_id} Actions
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />

                            <DropdownMenuItem
                              onClick={() => handleCalibrateDevice(device.device_id)}
                              disabled={!device.online || isUpdating}
                              className="cursor-pointer gap-2"
                            >
                              <Compass className="h-3.5 w-3.5 text-amber-400" />
                              <span>Zero-G Calibration</span>
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => handleSelfTestDevice(device.device_id)}
                              disabled={!device.online || isUpdating}
                              className="cursor-pointer gap-2"
                            >
                              <Activity className="h-3.5 w-3.5 text-purple-400" />
                              <span>Transducer Self-Test</span>
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => handleOpenHwSettings(device, "console")}
                              className="cursor-pointer gap-2"
                            >
                              <Terminal className="h-3.5 w-3.5 text-sky-400" />
                              <span>Command Console</span>
                            </DropdownMenuItem>

                            <DropdownMenuSeparator />

                            <DropdownMenuItem
                              onClick={() => handleRebootDevice(device.device_id)}
                              disabled={!device.online || isUpdating}
                              className="cursor-pointer gap-2 text-rose-400 focus:text-rose-400"
                            >
                              <RotateCw className="h-3.5 w-3.5" />
                              <span>Reboot Sensor Node</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>

        {/* Minimal Floating Multi-Selection Action Bar */}
        {selectedDevices.size > 0 && (
          <div className="px-4 py-2 border-t border-border/70 bg-card/95 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 text-xs animate-in fade-in duration-150">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-foreground">
                {selectedDevices.size} node(s) selected
              </span>
              <button
                type="button"
                onClick={() => setSelectedDevices(new Set())}
                className="text-xs text-muted-foreground hover:text-foreground cursor-pointer underline ml-1"
              >
                Clear
              </button>
            </div>

            <div className="flex items-center gap-2">
              {/* Batch Hardware Settings */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setBatchAxis("")
                  setBatchRange(0)
                  setShowBatchHwModal(true)
                }}
                className="h-7 px-3 text-xs text-foreground border-border/70 bg-background hover:bg-muted cursor-pointer shadow-2xs gap-1.5"
                title="Configure measurement axis and full-scale range across selected nodes"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
                <span>Hardware Settings</span>
              </Button>

              {/* Batch Diagnostics Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-3 text-xs text-foreground border-border/70 bg-background hover:bg-muted cursor-pointer shadow-2xs gap-1"
                  >
                    <Activity className="h-3.5 w-3.5 text-amber-400" />
                    <span>Diagnostics</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48 text-xs">
                  <DropdownMenuItem
                    onClick={handleCalibrateSelected}
                    disabled={calibratingBatch}
                    className="cursor-pointer gap-2"
                  >
                    <Compass className="h-3.5 w-3.5 text-amber-400" />
                    <span>Zero-G Calibration ({selectedDevices.size})</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={handleSelfTestSelected}
                    disabled={testingBatch}
                    className="cursor-pointer gap-2"
                  >
                    <Activity className="h-3.5 w-3.5 text-purple-400" />
                    <span>Hardware Self-Test ({selectedDevices.size})</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Batch Reboot */}
              <Button
                variant="outline"
                size="sm"
                onClick={handleRebootSelected}
                disabled={rebootingBatch}
                className="h-7 px-2.5 text-xs text-rose-400 border-rose-500/30 hover:bg-rose-500/10 cursor-pointer shadow-2xs gap-1"
              >
                <RotateCw className={`h-3 w-3 ${rebootingBatch ? "animate-spin" : ""}`} />
                <span>Reboot</span>
              </Button>

              {/* Batch Flash Active Firmware */}
              <Button
                variant="default"
                size="sm"
                onClick={() => setShowConfirmModal(true)}
                disabled={!activeFirmware || dispatchingOta}
                className="h-7 px-3.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs gap-1.5"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>Flash {activeFirmware?.version || "Release"}</span>
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODALS: Hardware, Batch, Firmware, Confirm, History, Broker               */}
      {/* ========================================================================= */}
      <DeviceHardwareModal
        isOpen={showHwSettingsModal}
        onClose={() => setShowHwSettingsModal(false)}
        activeHwDevice={activeHwDevice}
        hwModalTab={hwModalTab}
        onChangeHwModalTab={setHwModalTab}
        devAxis={devAxis}
        onChangeDevAxis={setDevAxis}
        devRange={devRange}
        onChangeDevRange={setDevRange}
        savingHwConfig={savingHwConfig}
        onSaveHwConfig={handleSaveHwConfig}
        calibratingHw={calibratingHw}
        onCalibrateDevice={handleCalibrateDevice}
        testingHw={testingHw}
        onSelfTestDevice={handleSelfTestDevice}
        lastCmdResult={lastCmdResult}
        customCommand={customCommand}
        onChangeCustomCommand={setCustomCommand}
        executingCmd={executingCmd}
        onSendCustomCommand={handleSendCustomCommand}
      />

      <BatchHardwareModal
        isOpen={showBatchHwModal}
        onClose={() => setShowBatchHwModal(false)}
        selectedDevices={selectedDevices}
        batchAxis={batchAxis}
        onChangeBatchAxis={setBatchAxis}
        batchRange={batchRange}
        onChangeBatchRange={setBatchRange}
        savingBatchConfig={savingBatchConfig}
        onSaveBatchHwConfig={handleSaveBatchHwConfig}
      />

      <FirmwareBinariesModal
        isOpen={showFirmwareModal}
        onClose={() => setShowFirmwareModal(false)}
        uploadFile={uploadFile}
        onChangeUploadFile={setUploadFile}
        uploadVersion={uploadVersion}
        onChangeUploadVersion={setUploadVersion}
        uploadActive={uploadActive}
        onChangeUploadActive={setUploadActive}
        uploading={uploading}
        uploadError={uploadError}
        onUploadFirmware={handleUploadFirmware}
        firmwares={firmwares}
        onSetActiveFirmware={handleSetActiveFirmware}
        onDeleteFirmware={handleDeleteFirmware}
      />

      <OtaConfirmModal
        isOpen={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        activeFirmware={activeFirmware}
        selectedDevices={selectedDevices}
        dispatchingOta={dispatchingOta}
        onDispatchOta={handleDispatchOta}
      />

      <OtaHistoryModal
        isOpen={showHistoryModal}
        onClose={() => setShowHistoryModal(false)}
        history={history}
        formatShortTime={formatShortTime}
      />

      <GatewayManagerModal
        isOpen={showGatewayModal}
        onClose={() => setShowGatewayModal(false)}
        onUpdated={() => fetchStatus(false)}
        onFeedback={(fb) => setFeedback(fb)}
        defaultTab={gatewayModalTab}
      />
    </div>
  )
}
