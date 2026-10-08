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
} from "@/services/api"

interface FleetOtaTabProps {
  searchQuery?: string
  onRefreshData?: () => void
}

// Full-scale accelerometer sensitivity lookup
const SENSITIVITY_BY_RANGE: Record<number, { label: string; mgLsb: string; desc: string }> = {
  2: { label: "0.061 mg/LSB", mgLsb: "0.061", desc: "Ultra-high precision · Low vibration" },
  4: { label: "0.122 mg/LSB", mgLsb: "0.122", desc: "Industrial standard · Balanced dynamics" },
  8: { label: "0.244 mg/LSB", mgLsb: "0.244", desc: "High dynamic load · Heavy machinery" },
  16: { label: "0.488 mg/LSB", mgLsb: "0.488", desc: "Extreme shock range · Impact & presses" },
}

const AXIS_OPTIONS = [
  { id: "X", label: "X-Axis", short: "X", title: "Transverse / Horizontal vibration axis" },
  { id: "Y", label: "Y-Axis", short: "Y", title: "Radial / Vertical vibration axis" },
  { id: "Z", label: "Z-Axis", short: "Z", title: "Axial / Thrust vibration axis (Default)" },
  { id: "ALL", label: "Tri-Axial", short: "ALL", title: "Simultaneous 3-Axis synchronous capture" },
]


export const FleetOtaTab: React.FC<FleetOtaTabProps> = ({ searchQuery = "", onRefreshData }) => {
  const [fleetStatus, setFleetStatus] = useState<FleetOtaStatusResponse | null>(null)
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

  // Hardware Settings Modal Form State
  const [hwModalTab, setHwModalTab] = useState<"config" | "diagnostics" | "console">("config")
  const [devAxis, setDevAxis] = useState<string>("Z")
  const [devRange, setDevRange] = useState<number>(4)
  const [customCommand, setCustomCommand] = useState<string>("")
  const [savingHwConfig, setSavingHwConfig] = useState<boolean>(false)
  const [calibratingHw, setCalibratingHw] = useState<boolean>(false)
  const [testingHw, setTestingHw] = useState<boolean>(false)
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

  // Fetch status & firmware
  const fetchStatus = useCallback(async (quiet = false) => {
    if (!quiet) setRefreshing(true)
    try {
      const [statusData, firmwareData] = await Promise.all([
        api.getFleetOtaStatus(),
        api.getFirmwareBinaries(),
      ])
      setFleetStatus(statusData)
      setFirmwares(firmwareData)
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
        msg: `Hardware updated for ${deviceId}: ${devAxis}-Axis, ±${devRange}g (${SENSITIVITY_BY_RANGE[devRange]?.label || ""}).`,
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
    try {
      await api.calibrateDevice(deviceId)
      const now = new Date().toLocaleTimeString()
      setLastCmdResult({
        cmd: "CALIBRATE",
        success: true,
        msg: `Zero-offset trim dispatched. Device is sampling gravitational DC bias.`,
        time: now,
      })
      setFeedback({
        type: "success",
        msg: `Zero-G offset calibration initiated for ${deviceId}.`,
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
    }
  }

  // Run Self-Test for single device
  const handleSelfTestDevice = async (deviceId: string) => {
    setTestingHw(true)
    try {
      await api.selfTestDevice(deviceId)
      const now = new Date().toLocaleTimeString()
      setLastCmdResult({
        cmd: "SELF_TEST",
        success: true,
        msg: `Electrostatic proof-mass deflection initiated. Silicon response verified.`,
        time: now,
      })
      setFeedback({
        type: "success",
        msg: `Hardware self-test initiated for ${deviceId}.`,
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

  // Format short timestamp
  const formatShortTime = (isoStr?: string | null) => {
    if (!isoStr) return "—"
    try {
      const d = new Date(isoStr)
      if (isNaN(d.getTime())) return "—"
      const pad = (n: number) => n.toString().padStart(2, "0")
      return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
    } catch {
      return "—"
    }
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
        {/* Left: Telemetry Capsules */}
        <div className="flex flex-wrap items-center gap-2">
          {/* MQTT Broker Capsule */}
          <button
            type="button"
            onClick={handleOpenBrokerModal}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border/60 bg-background/60 hover:bg-muted/60 hover:border-border transition-all text-foreground cursor-pointer group shadow-2xs"
            title="Configure MQTT Broker address and credentials"
          >
            <span
              className={`h-2 w-2 rounded-full shrink-0 transition-all ${
                fleetStatus?.mqtt_connected
                  ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]"
                  : "bg-rose-500"
              }`}
            />
            <span className="font-mono text-[11px] text-muted-foreground group-hover:text-foreground">
              Broker:
            </span>
            <span className="font-mono font-semibold text-foreground text-[11px]">
              {fleetStatus?.broker || "172.18.101.64"}:{fleetStatus?.broker_port || 1883}
            </span>
            <Settings className="h-3 w-3 text-muted-foreground group-hover:text-primary transition-colors ml-0.5" />
          </button>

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

      {/* Discrete Notification Bar */}
      {feedback && (
        <div
          className={`flex items-center justify-between px-3 py-1.5 rounded-md text-xs border transition-all ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
              : feedback.type === "error"
                ? "bg-rose-500/10 border-rose-500/30 text-rose-400"
                : "bg-sky-500/10 border-sky-500/30 text-sky-400"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : feedback.type === "error" ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Info className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="font-medium">{feedback.msg}</span>
          </div>
          <button
            onClick={() => setFeedback(null)}
            className="text-muted-foreground hover:text-foreground ml-3 cursor-pointer p-0.5"
            title="Dismiss"
          >
            <X className="h-3 w-3" />
          </button>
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
              <TableHead className="min-w-[95px]">Firmware</TableHead>
              <TableHead className="min-w-[95px]">Last Audit</TableHead>
              <TableHead className="min-w-[85px]">OTA Progress</TableHead>
              <TableHead className="text-right w-24">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-border/40 text-xs">
            {filteredDevices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="h-28 text-center text-muted-foreground text-xs">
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
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-border/60 bg-muted/30 hover:bg-primary/10 hover:border-primary/40 text-foreground font-mono text-[11px] cursor-pointer transition-all group shadow-2xs"
                        title="Click to configure hardware parameters, calibration and direct commands"
                      >
                        <SlidersHorizontal className="h-3 w-3 text-muted-foreground group-hover:text-primary transition-colors" />
                        <span className="font-semibold text-foreground group-hover:text-primary">
                          {device.measurement_axis || "Z"}-Axis
                        </span>
                        <span className="text-muted-foreground/40">·</span>
                        <span className="text-muted-foreground group-hover:text-foreground">
                          ±{device.accel_range_g || 4}g
                        </span>
                        <span className="text-[9.5px] px-1 py-0.2 rounded bg-muted/60 text-muted-foreground/80 font-sans ml-0.5">
                          {SENSITIVITY_BY_RANGE[device.accel_range_g || 4]?.mgLsb}
                        </span>
                      </button>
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
                          <span
                            className={`text-[9.5px] font-semibold uppercase ${
                              lastHist.status === "COMPLETED"
                                ? "text-emerald-400"
                                : lastHist.status === "IN_PROGRESS"
                                  ? "text-sky-400"
                                  : "text-rose-400"
                            }`}
                          >
                            {lastHist.status === "COMPLETED" ? "OK" : lastHist.status}
                          </span>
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
      {/* IMPROVED MINIMAL & CLEAN: HARDWARE SETTINGS MODAL                         */}
      {/* ========================================================================= */}
      {showHwSettingsModal && activeHwDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-lg bg-card border border-border/80 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header & Hero Device Information */}
            <div className="p-4 border-b border-border/60 bg-muted/20 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-primary/10 text-primary border border-primary/20">
                    <SlidersHorizontal className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm text-foreground tracking-tight">
                      Hardware Settings
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Transducer configuration, offset trim &amp; hardware commands
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHwSettingsModal(false)}
                  className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                  title="Close modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Node Identity Hero Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 px-3 py-1.5 rounded-lg bg-background/70 border border-border/50 text-[11px] font-mono">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      activeHwDevice.online
                        ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]"
                        : "bg-muted-foreground/40"
                    }`}
                  />
                  <span className="font-bold text-foreground">{activeHwDevice.device_id}</span>
                  <span className="text-muted-foreground/60">·</span>
                  <span className="text-muted-foreground">{activeHwDevice.ip || "No IP"}</span>
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <span>State: <strong className="text-foreground">{activeHwDevice.state}</strong></span>
                  <span className="text-muted-foreground/60">·</span>
                  <span>FW: <strong className="text-primary">{activeHwDevice.current_firmware}</strong></span>
                </div>
              </div>

              {/* Clean Segmented Tab Switcher */}
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-muted/60 border border-border/60 text-xs">
                <button
                  type="button"
                  onClick={() => setHwModalTab("config")}
                  className={`flex-1 py-1 px-2.5 rounded-md font-medium transition-all text-center cursor-pointer ${
                    hwModalTab === "config"
                      ? "bg-background text-foreground font-semibold shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Configuration
                </button>
                <button
                  type="button"
                  onClick={() => setHwModalTab("diagnostics")}
                  className={`flex-1 py-1 px-2.5 rounded-md font-medium transition-all text-center cursor-pointer ${
                    hwModalTab === "diagnostics"
                      ? "bg-background text-foreground font-semibold shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Calibration &amp; Tests
                </button>
                <button
                  type="button"
                  onClick={() => setHwModalTab("console")}
                  className={`flex-1 py-1 px-2.5 rounded-md font-medium transition-all text-center cursor-pointer ${
                    hwModalTab === "console"
                      ? "bg-background text-foreground font-semibold shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Command Console
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              {/* TAB 1: Hardware Configuration (Axis & Full-Scale Range) */}
              {hwModalTab === "config" && (
                <div className="space-y-4">
                  {/* Axis Selector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-foreground">
                        Measurement Axis
                      </label>
                      <span className="text-[10.5px] text-muted-foreground font-mono">
                        Command: SET_AXIS {devAxis}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {AXIS_OPTIONS.map((opt) => {
                        const isSelected = devAxis === opt.id
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDevAxis(opt.id)}
                            title={opt.title}
                            className={`py-2 px-2 rounded-lg border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                              isSelected
                                ? "bg-primary text-primary-foreground border-primary shadow-xs"
                                : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                            }`}
                          >
                            <span className="font-mono font-bold text-xs">{opt.short}</span>
                            <span
                              className={`text-[9.5px] ${
                                isSelected ? "text-primary-foreground/80" : "text-muted-foreground"
                              }`}
                            >
                              {opt.id === "ALL" ? "Tri-Axial" : "Single"}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Range Selector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-foreground">
                        Full-Scale Range (g)
                      </label>
                      <span className="text-[10.5px] text-muted-foreground font-mono">
                        Sensitivity: {SENSITIVITY_BY_RANGE[devRange]?.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {[2, 4, 8, 16].map((scale) => {
                        const isSelected = devRange === scale
                        const spec = SENSITIVITY_BY_RANGE[scale]
                        return (
                          <button
                            key={scale}
                            type="button"
                            onClick={() => setDevRange(scale)}
                            title={spec?.desc}
                            className={`py-2 px-2 rounded-lg border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                              isSelected
                                ? "bg-primary text-primary-foreground border-primary shadow-xs"
                                : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                            }`}
                          >
                            <span className="font-mono font-bold text-xs">±{scale}g</span>
                            <span
                              className={`text-[9.5px] font-mono ${
                                isSelected ? "text-primary-foreground/80" : "text-muted-foreground"
                              }`}
                            >
                              {spec?.mgLsb} mg
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Transducer Specs Strip */}
                  <div className="p-2.5 rounded-lg bg-muted/20 border border-border/60 grid grid-cols-3 gap-2 text-center text-[10.5px]">
                    <div>
                      <span className="text-muted-foreground block text-[10px]">Sampling Rate</span>
                      <span className="font-mono font-semibold text-foreground">26,666 Hz</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[10px]">ADC Resolution</span>
                      <span className="font-mono font-semibold text-foreground">16-Bit Dynamic</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[10px]">Max Shock Limit</span>
                      <span className="font-mono font-semibold text-foreground">10,000 g</span>
                    </div>
                  </div>

                  {/* Apply Configuration Action */}
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowHwSettingsModal(false)}
                      className="h-8 px-3 text-xs cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleSaveHwConfig(activeHwDevice.device_id)}
                      disabled={savingHwConfig}
                      className="h-8 px-4 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs gap-1.5"
                    >
                      {savingHwConfig ? (
                        <>
                          <RotateCw className="h-3 w-3 animate-spin" />
                          <span>Applying...</span>
                        </>
                      ) : (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Apply Hardware Settings</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              )}

              {/* TAB 2: Hardware Calibration & Transducer Diagnostics */}
              {hwModalTab === "diagnostics" && (
                <div className="space-y-3">
                  {/* Zero-G Calibration Card */}
                  <div className="p-3 rounded-lg bg-muted/20 border border-border/60 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-foreground text-xs">
                        <Compass className="h-3.5 w-3.5 text-amber-400" />
                        <span>Zero-G Offset Calibration</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Measures and nulls static gravitational bias and mechanical mounting tilt
                        across accelerometer channels. Transducer must be at rest during calibration.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleCalibrateDevice(activeHwDevice.device_id)}
                      disabled={calibratingHw}
                      className="h-7 px-3 text-xs shrink-0 border-amber-500/30 text-amber-400 hover:bg-amber-500/10 cursor-pointer shadow-2xs gap-1"
                    >
                      <Compass className={`h-3 w-3 ${calibratingHw ? "animate-spin" : ""}`} />
                      <span>{calibratingHw ? "Calibrating..." : "Calibrate"}</span>
                    </Button>
                  </div>

                  {/* Transducer Self-Test Card */}
                  <div className="p-3 rounded-lg bg-muted/20 border border-border/60 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-foreground text-xs">
                        <Activity className="h-3.5 w-3.5 text-purple-400" />
                        <span>MEMS Transducer Self-Test</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Electrostatically deflects internal MEMS proof mass fingers to verify
                        mechanical suspension integrity, signal path wiring, and silicon health.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleSelfTestDevice(activeHwDevice.device_id)}
                      disabled={testingHw}
                      className="h-7 px-3 text-xs shrink-0 border-purple-500/30 text-purple-400 hover:bg-purple-500/10 cursor-pointer shadow-2xs gap-1"
                    >
                      <Activity className={`h-3 w-3 ${testingHw ? "animate-spin" : ""}`} />
                      <span>{testingHw ? "Testing..." : "Run Test"}</span>
                    </Button>
                  </div>

                  {/* Status / Output Feedback */}
                  {lastCmdResult && (
                    <div
                      className={`p-2.5 rounded-lg border text-xs space-y-0.5 ${
                        lastCmdResult.success
                          ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                          : "bg-rose-500/10 border-rose-500/20 text-rose-400"
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[10.5px]">
                        <span>Command: {lastCmdResult.cmd}</span>
                        <span>{lastCmdResult.time}</span>
                      </div>
                      <p className="text-[11px] leading-snug">{lastCmdResult.msg}</p>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Direct Hardware Command Console */}
              {hwModalTab === "console" && (
                <div className="space-y-3">

                  {/* Custom Command Input */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-foreground block">
                      Custom MQTT Command String
                    </label>
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="text"
                        placeholder="e.g. CALIBRATE, REBOOT, SET_FS 8, PING..."
                        value={customCommand}
                        onChange={(e) => setCustomCommand(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSendCustomCommand(activeHwDevice.device_id)
                        }}
                        className="h-8 text-xs font-mono bg-background"
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleSendCustomCommand(activeHwDevice.device_id)}
                        disabled={executingCmd || !customCommand.trim()}
                        className="h-8 px-3 text-xs shrink-0 cursor-pointer gap-1"
                      >
                        <Send className="h-3 w-3" />
                        <span>Send</span>
                      </Button>
                    </div>
                  </div>

                  {/* Console Execution Result */}
                  {lastCmdResult && (
                    <div
                      className={`p-2.5 rounded-lg border text-xs space-y-1 font-mono ${
                        lastCmdResult.success
                          ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                          : "bg-rose-500/10 border-rose-500/20 text-rose-400"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span>Last Dispatch: {lastCmdResult.cmd}</span>
                        <span>{lastCmdResult.time}</span>
                      </div>
                      <p className="text-[11px] font-sans text-foreground/90">{lastCmdResult.msg}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* BATCH HARDWARE SETTINGS MODAL                                            */}
      {/* ========================================================================= */}
      {showBatchHwModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-sm bg-card border border-border/80 rounded-xl shadow-2xl p-4 space-y-3.5 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-primary/10 text-primary">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm text-foreground">
                    Batch Hardware Settings
                  </h3>
                  <p className="text-[10.5px] text-muted-foreground">
                    Applying to <strong className="text-foreground">{selectedDevices.size}</strong> selected node(s)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBatchHwModal(false)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBatchHwConfig} className="space-y-3.5">
              {/* Batch Axis */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground block">
                  Measurement Axis
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {["X", "Y", "Z", "ALL"].map((axis) => (
                    <button
                      key={axis}
                      type="button"
                      onClick={() => setBatchAxis((prev) => (prev === axis ? "" : axis))}
                      className={`h-7.5 rounded-md text-xs font-mono font-semibold transition-all cursor-pointer ${
                        batchAxis === axis
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "bg-muted/20 border border-border/60 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {axis}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] text-muted-foreground block">
                  {batchAxis ? `Target axis: ${batchAxis}` : "Unselected (keep existing)"}
                </span>
              </div>

              {/* Batch Range */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground block">
                  Full-Scale Range (g)
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {[2, 4, 8, 16].map((scale) => (
                    <button
                      key={scale}
                      type="button"
                      onClick={() => setBatchRange((prev) => (prev === scale ? 0 : scale))}
                      className={`h-7.5 rounded-md text-xs font-mono font-semibold transition-all cursor-pointer ${
                        batchRange === scale
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "bg-muted/20 border border-border/60 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      ±{scale}g
                    </button>
                  ))}
                </div>
                <span className="text-[10px] text-muted-foreground block">
                  {batchRange ? `Target range: ±${batchRange}g` : "Unselected (keep existing)"}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowBatchHwModal(false)}
                  className="h-7 px-3 text-xs cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingBatchConfig || (!batchAxis && !batchRange)}
                  className="h-7 px-3.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs"
                >
                  {savingBatchConfig ? "Applying..." : `Apply to ${selectedDevices.size} Node(s)`}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* FIRMWARE RELEASES MODAL                                                   */}
      {/* ========================================================================= */}
      {showFirmwareModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-lg bg-card border border-border/80 rounded-xl shadow-2xl p-4 space-y-3.5 max-h-[85vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-sky-500/10 text-sky-400">
                  <Upload className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm text-foreground">
                    Firmware Release Management
                  </h3>
                  <p className="text-[10.5px] text-muted-foreground">
                    Compile binary upload, SHA-256 verification &amp; active deployment targets
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFirmwareModal(false)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Upload Area */}
            <form onSubmit={handleUploadFirmware} className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                    Compiled Binary (.bin)
                  </label>
                  <Input
                    type="file"
                    accept=".bin"
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    className="h-7 text-xs bg-background p-1"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                    Release Version Tag
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. v2.4.1"
                    value={uploadVersion}
                    onChange={(e) => setUploadVersion(e.target.value)}
                    className="h-7 text-xs bg-background font-mono"
                  />
                </div>
              </div>

              {uploadError && (
                <div className="text-rose-400 text-[11px] flex items-center gap-1.5">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-1.5 text-muted-foreground cursor-pointer text-[11px]">
                  <input
                    type="checkbox"
                    checked={uploadActive}
                    onChange={(e) => setUploadActive(e.target.checked)}
                    className="rounded border-border text-primary cursor-pointer h-3.5 w-3.5 accent-primary"
                  />
                  <span>Mark as active fleet release</span>
                </label>

                <Button
                  type="submit"
                  size="sm"
                  disabled={uploading}
                  className="h-7 px-3.5 text-xs bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs gap-1"
                >
                  {uploading ? (
                    <>
                      <RotateCw className="h-3 w-3 animate-spin" />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="h-3 w-3" />
                      <span>Upload Binary</span>
                    </>
                  )}
                </Button>
              </div>
            </form>

            {/* Releases Repository List */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                Firmware Library ({firmwares.length})
              </span>

              {firmwares.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted-foreground border border-dashed border-border rounded-lg">
                  No firmware binaries uploaded yet.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                  {firmwares.map((fw) => (
                    <div
                      key={fw.id}
                      className={`p-2.5 rounded-lg border flex items-center justify-between text-xs transition-colors ${
                        fw.is_active
                          ? "bg-primary/5 border-primary/40 shadow-2xs"
                          : "bg-muted/10 border-border/50"
                      }`}
                    >
                      <div className="flex items-center gap-2 font-mono">
                        <span className="font-bold text-foreground text-xs">{fw.version}</span>
                        {fw.is_active && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-primary/20 text-primary font-semibold font-sans">
                            ACTIVE
                          </span>
                        )}
                        <span className="text-muted-foreground text-[11px]">
                          ({fw.file_size_mb} MB)
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!fw.is_active && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleSetActiveFirmware(fw.id, fw.version)}
                            className="h-6 px-2 text-[11px] cursor-pointer"
                          >
                            Set Active
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteFirmware(fw.id, fw.version)}
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-rose-400 cursor-pointer rounded"
                          title="Delete firmware binary"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* CONFIRM FIRMWARE FLASH DIALOG                                             */}
      {/* ========================================================================= */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-sm bg-card border border-border/80 rounded-xl shadow-2xl p-4 space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-sky-500/10 text-sky-400">
                <Zap className="h-4 w-4" />
              </div>
              <h3 className="font-semibold text-sm text-foreground">
                Confirm Firmware Flash
              </h3>
            </div>

            <p className="text-muted-foreground leading-relaxed">
              Dispatch firmware release <strong className="font-mono text-foreground">{activeFirmware?.version}</strong> over-the-air to{" "}
              <strong className="text-foreground">{selectedDevices.size}</strong> target device(s)?
            </p>

            <div className="p-2 rounded-lg bg-muted/30 border border-border/60 text-[11px] text-muted-foreground font-mono max-h-24 overflow-y-auto">
              Targets: {Array.from(selectedDevices).join(", ")}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowConfirmModal(false)}
                className="h-7 px-3 text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                variant="default"
                size="sm"
                onClick={handleDispatchOta}
                disabled={dispatchingOta}
                className="h-7 px-3.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs gap-1"
              >
                {dispatchingOta ? (
                  <>
                    <RotateCw className="h-3 w-3 animate-spin" />
                    <span>Flashing...</span>
                  </>
                ) : (
                  <>
                    <Zap className="h-3 w-3" />
                    <span>Flash OTA Now</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* OTA AUDIT HISTORY MODAL                                                   */}
      {/* ========================================================================= */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-2xl bg-card border border-border/80 rounded-xl shadow-2xl p-4 space-y-3 max-h-[80vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <h3 className="font-semibold text-sm text-foreground">
                  OTA Deployment Audit History
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg border border-border/60 overflow-hidden">
              <Table>
                <TableHeader className="bg-muted/30 text-[11px] text-muted-foreground">
                  <TableRow className="h-8">
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Target Device</TableHead>
                    <TableHead>Target Release</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="text-xs font-mono">
                  {history.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-20 text-center text-muted-foreground text-xs font-sans">
                        No historical deployments recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    history.map((h) => (
                      <TableRow key={h.id} className="h-8.5">
                        <TableCell className="text-muted-foreground text-[11px]">
                          {formatShortTime(h.completed_at || h.started_at)}
                        </TableCell>
                        <TableCell className="font-semibold text-foreground">
                          {h.device_id}
                        </TableCell>
                        <TableCell className="text-sky-400">
                          {h.target_firmware || "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground text-[11px]">
                          {h.duration_sec != null ? `${h.duration_sec}s` : "—"}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`text-[10px] font-semibold uppercase px-1.5 py-0.2 rounded ${
                              h.status === "COMPLETED"
                                ? "bg-emerald-500/15 text-emerald-400"
                                : h.status === "IN_PROGRESS"
                                  ? "bg-sky-500/15 text-sky-400"
                                  : "bg-rose-500/15 text-rose-400"
                            }`}
                          >
                            {h.status}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MQTT BROKER CONFIGURATION MODAL                                           */}
      {/* ========================================================================= */}
      {showBrokerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-card border border-border/80 rounded-xl shadow-2xl p-4 space-y-3.5 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-primary/10 text-primary">
                  <Settings className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm text-foreground">
                    MQTT Broker Configuration
                  </h3>
                  <p className="text-[10.5px] text-muted-foreground">
                    Telemetry network credentials and connection gateway
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBrokerModal(false)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBroker} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground block">
                    Broker Host / IP
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. 172.18.101.64"
                    value={brokerHost}
                    onChange={(e) => setBrokerHost(e.target.value)}
                    className="h-7.5 text-xs font-mono bg-background"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground block">
                    Port
                  </label>
                  <Input
                    type="number"
                    placeholder="1883"
                    value={brokerPort}
                    onChange={(e) => setBrokerPort(Number(e.target.value))}
                    className="h-7.5 text-xs font-mono bg-background"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground block">
                    MQTT Username
                  </label>
                  <Input
                    type="text"
                    placeholder="wvm_monitor"
                    value={brokerUser}
                    onChange={(e) => setBrokerUser(e.target.value)}
                    className="h-7.5 text-xs font-mono bg-background"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground block">
                    Passkey / Password
                  </label>
                  <Input
                    type="password"
                    placeholder="SMPM"
                    value={brokerPasskey}
                    onChange={(e) => setBrokerPasskey(e.target.value)}
                    className="h-7.5 text-xs font-mono bg-background"
                  />
                </div>
              </div>

              {brokerError && (
                <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px] flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{brokerError}</span>
                </div>
              )}

              <div className="p-2.5 rounded-lg bg-muted/20 border border-border/60 text-[10.5px] text-muted-foreground leading-relaxed">
                Re-connecting to the broker will automatically re-subscribe all fleet nodes,
                current state monitors, and vibration streaming channels.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowBrokerModal(false)}
                  className="h-7.5 px-3 text-xs cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingBroker}
                  className="h-7.5 px-3.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs gap-1.5"
                >
                  {savingBroker ? (
                    <>
                      <RotateCw className="h-3 w-3 animate-spin" />
                      <span>Connecting...</span>
                    </>
                  ) : (
                    <span>Apply &amp; Connect</span>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
