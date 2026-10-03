import React, { useState, useEffect, useCallback, useMemo } from "react"
import {
  RefreshCw,
  Upload,
  CheckCircle2,
  XCircle,
  RotateCw,
  HardDrive,
  Copy,
  Check,
  Trash2,
  AlertTriangle,
  Clock,
  Zap,
  Radio,
  Battery,
  Wifi,
  ExternalLink,
  Settings,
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

  // Broker Settings Modal
  const [showBrokerModal, setShowBrokerModal] = useState<boolean>(false)
  const [brokerHost, setBrokerHost] = useState<string>("172.18.101.64")
  const [brokerPort, setBrokerPort] = useState<number>(1883)
  const [brokerUser, setBrokerUser] = useState<string>("wvm_monitor")
  const [brokerPasskey, setBrokerPasskey] = useState<string>("SMPM")
  const [savingBroker, setSavingBroker] = useState<boolean>(false)
  const [brokerError, setBrokerError] = useState<string | null>(null)

  // Upload Form
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadVersion, setUploadVersion] = useState<string>("")
  const [uploadDescription, setUploadDescription] = useState<string>("")
  const [uploadActive, setUploadActive] = useState<boolean>(true)
  const [uploading, setUploading] = useState<boolean>(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  // Feedback & State
  const [feedback, setFeedback] = useState<{ type: "success" | "error" | "info"; msg: string } | null>(null)
  const [dispatchingOta, setDispatchingOta] = useState<boolean>(false)
  const [rebooting, setRebooting] = useState<boolean>(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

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

  // Auto-refresh interval (2s)
  useEffect(() => {
    fetchStatus(false)
    const interval = setInterval(() => fetchStatus(true), 2000)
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

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 1500)
  }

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

  // Open Broker Modal with latest values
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

  // Update & Connect Broker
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
        setBrokerError(`Broker updated to ${brokerHost}:${brokerPort}, but connection is currently offline. Ensure broker is reachable.`)
      }
      fetchStatus(false)
    } catch (err: any) {
      setBrokerError(err.response?.data?.detail || "Failed to update broker settings.")
    } finally {
      setSavingBroker(false)
    }
  }

  // Upload
  const handleUploadFirmware = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!uploadFile) {
      setUploadError("Select a .bin firmware file.")
      return
    }
    if (!uploadVersion.trim()) {
      setUploadError("Enter a version tag (e.g., v2.4.1).")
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
      setFeedback({ type: "success", msg: `Firmware ${uploadVersion} uploaded.` })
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

  // Set active
  const handleSetActive = async (id: number, version: string) => {
    try {
      await api.setActiveFirmware(id)
      setFeedback({ type: "success", msg: `Active firmware set to ${version}.` })
      fetchStatus(true)
    } catch {
      setFeedback({ type: "error", msg: "Failed to set active firmware." })
    }
  }

  // Delete
  const handleDeleteFirmware = async (id: number, version: string) => {
    if (!window.confirm(`Delete firmware ${version}?`)) return
    try {
      await api.deleteFirmwareBinary(id)
      setFeedback({ type: "info", msg: `Deleted ${version}.` })
      fetchStatus(true)
    } catch {
      setFeedback({ type: "error", msg: "Failed to delete firmware." })
    }
  }

  // Push OTA
  const handleDispatchOta = async () => {
    if (selectedDevices.size === 0) return
    setDispatchingOta(true)
    try {
      const res = await api.pushOtaToFleet({ device_ids: Array.from(selectedDevices) })
      setFeedback({
        type: "success",
        msg: `Dispatched OTA (${res.target_firmware}) to ${res.dispatched_count} device(s).`,
      })
      setShowConfirmModal(false)
      fetchStatus(true)
    } catch (err: any) {
      setFeedback({ type: "error", msg: err.response?.data?.detail || "OTA dispatch failed." })
    } finally {
      setDispatchingOta(false)
    }
  }

  // Reboot
  const handleRebootSelected = async () => {
    if (selectedDevices.size === 0) return
    if (!window.confirm(`Reboot ${selectedDevices.size} selected device(s)?`)) return
    setRebooting(true)
    try {
      await api.rebootFleetDevices(Array.from(selectedDevices))
      setFeedback({ type: "info", msg: `Reboot sent to ${selectedDevices.size} device(s).` })
      fetchStatus(true)
    } catch {
      setFeedback({ type: "error", msg: "Reboot command failed." })
    } finally {
      setRebooting(false)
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

  const activeFirmware = fleetStatus?.active_firmware

  return (
    <div className="space-y-2">
      {/* Sleek Minimal Toolbar */}
      <div className="flex items-center justify-between gap-3 px-3 py-1.5 rounded-lg border border-border/70 bg-card/40 text-xs">
        {/* Left: Concise Inline Telemetry */}
        <div className="flex items-center gap-3 text-muted-foreground">
          {/* Broker Status & Quick Settings Button */}
          <button
            type="button"
            onClick={handleOpenBrokerModal}
            className="flex items-center gap-1.5 font-medium px-2 py-0.5 rounded-md hover:bg-muted/60 transition-colors cursor-pointer group text-xs border border-transparent hover:border-border/60"
            title="Configure MQTT broker address and credentials"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                fleetStatus?.mqtt_connected ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]" : "bg-rose-500"
              }`}
            />
            <span className="text-foreground group-hover:text-primary transition-colors font-mono font-medium">
              Broker: {fleetStatus?.broker || "172.18.101.64"}:{fleetStatus?.broker_port || 1883}
            </span>
            <Settings className="h-3 w-3 text-muted-foreground group-hover:text-primary transition-colors ml-0.5" />
          </button>

          <span className="text-border">|</span>

          {/* Node Count */}
          <div className="flex items-center gap-1 font-medium">
            <span className="text-foreground font-semibold">{fleetStatus?.online_nodes || 0}</span>
            <span>of {fleetStatus?.total_nodes || 0} online</span>
          </div>

          <span className="text-border">|</span>

          {/* Active Firmware Pill */}
          <div className="flex items-center gap-1 font-medium">
            <span>Active Release:</span>
            {activeFirmware ? (
              <span className="font-semibold text-primary font-mono">{activeFirmware.version}</span>
            ) : (
              <span className="text-muted-foreground italic">None</span>
            )}
          </div>
        </div>

        {/* Right: Compact Action Buttons */}
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              fetchHistory()
              setShowHistoryModal(true)
            }}
            className="h-7 px-2.5 text-xs font-medium gap-1 rounded-md border-border/70 bg-background/60 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <Clock className="h-3 w-3" />
            <span>History</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowFirmwareModal(true)}
            className="h-7 px-2.5 text-xs font-medium gap-1 rounded-md border-border/70 bg-background/60 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <Upload className="h-3 w-3 text-sky-400" />
            <span>Releases ({firmwares.length})</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => fetchStatus(false)}
            disabled={refreshing}
            className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
            title="Refresh status"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin text-sky-400" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Discrete Notification Bar (Auto-dismissable) */}
      {feedback && (
        <div
          className={`flex items-center justify-between px-3 py-1.5 rounded-md text-xs border ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
              : feedback.type === "error"
              ? "bg-rose-500/10 border-rose-500/30 text-rose-400"
              : "bg-sky-500/10 border-sky-500/30 text-sky-400"
          }`}
        >
          <span className="font-medium">{feedback.msg}</span>
          <button
            onClick={() => setFeedback(null)}
            className="text-muted-foreground hover:text-foreground ml-2 cursor-pointer font-bold"
          >
            ×
          </button>
        </div>
      )}

      {/* Clean Compact Table (Single Row Per Device) */}
      <div className="rounded-lg border border-border/70 bg-card/30 overflow-hidden">
        <Table>
          <TableHeader className="bg-muted/30 text-[11px] font-medium text-muted-foreground whitespace-nowrap">
            <TableRow className="border-b border-border/60 h-8">
              <TableHead className="w-8 text-center p-0">
                <input
                  type="checkbox"
                  checked={selectedDevices.size === filteredDevices.length && filteredDevices.length > 0}
                  onChange={handleToggleSelectAll}
                  className="rounded border-border text-primary cursor-pointer h-3.5 w-3.5"
                />
              </TableHead>
              <TableHead className="min-w-[140px]">Node ID</TableHead>
              <TableHead className="min-w-[110px]">IP Address</TableHead>
              <TableHead className="min-w-[85px]">RSSI</TableHead>
              <TableHead className="min-w-[80px]">State</TableHead>
              <TableHead className="min-w-[100px]">Firmware</TableHead>
              <TableHead className="min-w-[130px]">Last Update</TableHead>
              <TableHead className="min-w-[110px]">Progress</TableHead>
              <TableHead className="text-right w-16">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-border/40 text-xs">
            {filteredDevices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="h-24 text-center text-muted-foreground text-xs">
                  {loading ? (
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-sky-400" />
                      <span>Scanning MQTT fleet...</span>
                    </div>
                  ) : (
                    <span>No active WVM nodes discovered on broker.</span>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              filteredDevices.map((device) => {
                const isSelected = selectedDevices.has(device.device_id)
                const isUpdating = device.state === "OTA_UPDATING" || (device.ota_progress > 0 && device.ota_progress < 100)
                const isRebooting = device.state === "REBOOTING" || device.state === "OTA_DONE"
                const lastHist = device.last_update

                // RSSI styling
                const rssi = device.rssi
                const signalColor =
                  rssi > -65 ? "text-emerald-400" : rssi > -78 ? "text-amber-400" : "text-rose-400"

                return (
                  <TableRow
                    key={device.device_id}
                    className={`h-9 border-b border-border/40 whitespace-nowrap transition-colors hover:bg-muted/20 ${
                      isSelected ? "bg-primary/5" : ""
                    }`}
                  >
                    {/* Checkbox */}
                    <TableCell className="text-center p-0 w-8">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleDevice(device.device_id)}
                        className="rounded border-border text-primary cursor-pointer h-3.5 w-3.5"
                      />
                    </TableCell>

                    {/* Node ID (Single line with status dot) */}
                    <TableCell className="py-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                            device.online
                              ? "bg-emerald-500 shadow-[0_0_5px_rgba(16,185,129,0.8)]"
                              : "bg-muted-foreground/30"
                          }`}
                        />
                        <span className="font-mono font-medium text-foreground text-xs">
                          {device.device_id}
                        </span>
                      </div>
                    </TableCell>

                    {/* IP Address (Dedicated Column) */}
                    <TableCell className="py-1 font-mono text-xs text-muted-foreground">
                      {device.ip || "—"}
                    </TableCell>

                    {/* RSSI (Dedicated Column) */}
                    <TableCell className="py-1 font-mono text-xs">
                      {device.online && device.rssi ? (
                        <div className={`flex items-center gap-1 ${signalColor}`}>
                          <Wifi className="h-3 w-3 shrink-0" />
                          <span>{device.rssi} dBm</span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </TableCell>

                    {/* State (Single line) */}
                    <TableCell className="py-1">
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.2 rounded-xs uppercase tracking-wide inline-block ${
                          isUpdating
                            ? "bg-sky-500/20 text-sky-400 animate-pulse"
                            : isRebooting
                            ? "bg-indigo-500/20 text-indigo-400 animate-pulse"
                            : device.state === "STREAMING"
                            ? "bg-emerald-500/20 text-emerald-400"
                            : device.online
                            ? "bg-muted text-muted-foreground"
                            : "text-muted-foreground/50"
                        }`}
                      >
                        {isUpdating ? "Flashing" : isRebooting ? "Rebooting" : device.state}
                      </span>
                    </TableCell>

                    {/* Firmware (Single line) */}
                    <TableCell className="py-1 font-mono text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="text-foreground">{device.current_firmware || "—"}</span>
                        {activeFirmware && device.current_firmware && device.current_firmware !== activeFirmware.version && (
                          <span className="text-[9.5px] px-1 py-0.2 rounded bg-amber-500/15 text-amber-400 font-sans font-medium">
                            New
                          </span>
                        )}
                      </div>
                    </TableCell>

                    {/* Last Update in DB (Single line) */}
                    <TableCell className="py-1 font-mono text-xs text-muted-foreground">
                      {lastHist ? (
                        <div className="flex items-center gap-1.5">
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
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </TableCell>

                    {/* Progress / Status (Single line) */}
                    <TableCell className="py-1">
                      {isUpdating ? (
                        <div className="flex items-center gap-1.5 w-24">
                          <div className="flex-1 h-1.5 rounded-full bg-muted/60 overflow-hidden">
                            <div
                              className="h-full bg-sky-500 transition-all duration-300"
                              style={{ width: `${Math.max(5, device.ota_progress)}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-mono text-sky-400 font-semibold">{device.ota_progress}%</span>
                        </div>
                      ) : isRebooting ? (
                        <span className="text-[11px] text-indigo-400 flex items-center gap-1">
                          <RotateCw className="h-3 w-3 animate-spin shrink-0" />
                          <span>Rebooting</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted-foreground/60">Ready</span>
                      )}
                    </TableCell>

                    {/* Actions (Single line) */}
                    <TableCell className="text-right py-1">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedDevices(new Set([device.device_id]))
                            setShowConfirmModal(true)
                          }}
                          disabled={!activeFirmware || !device.online || isUpdating}
                          className="h-6 w-6 p-0 text-sky-400 hover:text-sky-300 hover:bg-sky-500/10 cursor-pointer rounded"
                          title="Flash active firmware"
                        >
                          <Zap className="h-3 w-3" />
                        </Button>

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            if (!window.confirm(`Reboot ${device.device_id}?`)) return
                            await api.rebootFleetDevices([device.device_id])
                            setFeedback({ type: "info", msg: `Reboot sent to ${device.device_id}.` })
                            fetchStatus(true)
                          }}
                          disabled={!device.online || isUpdating}
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer rounded"
                          title="Reboot"
                        >
                          <RotateCw className="h-3 w-3" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>

        {/* Floating Minimal Action Bar */}
        {selectedDevices.size > 0 && (
          <div className="px-3 py-2 border-t border-border/70 bg-card/90 backdrop-blur-xs flex items-center justify-between text-xs">
            <span className="text-muted-foreground font-medium">
              <span className="font-semibold text-foreground">{selectedDevices.size}</span> node(s) selected
            </span>

            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedDevices(new Set())}
                className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Clear
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleRebootSelected}
                disabled={rebooting}
                className="h-7 px-2.5 text-xs text-rose-400 border-border/70 hover:bg-rose-500/10 cursor-pointer"
              >
                <RotateCw className={`h-3 w-3 mr-1 ${rebooting ? "animate-spin" : ""}`} />
                <span>Reboot</span>
              </Button>

              <Button
                variant="default"
                size="sm"
                onClick={() => setShowConfirmModal(true)}
                disabled={!activeFirmware || dispatchingOta}
                className="h-7 px-3 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer"
              >
                <Zap className="h-3 w-3 mr-1" />
                <span>Flash {activeFirmware?.version || ""}</span>
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Firmware Releases Modal (Clean & Compact) */}
      {showFirmwareModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-card border border-border/80 rounded-lg shadow-xl p-4 space-y-3 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <span className="font-semibold text-sm text-foreground">Firmware Releases</span>
              <button
                onClick={() => setShowFirmwareModal(false)}
                className="text-muted-foreground hover:text-foreground text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Upload Area */}
            <form onSubmit={handleUploadFirmware} className="p-3 rounded-md bg-muted/20 border border-border/60 space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-muted-foreground text-[11px] block mb-0.5">Binary (.bin)</label>
                  <Input
                    type="file"
                    accept=".bin"
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    className="h-7 text-xs bg-background p-1"
                  />
                </div>
                <div>
                  <label className="text-muted-foreground text-[11px] block mb-0.5">Version</label>
                  <Input
                    type="text"
                    placeholder="e.g. v2.4.1"
                    value={uploadVersion}
                    onChange={(e) => setUploadVersion(e.target.value)}
                    className="h-7 text-xs bg-background"
                  />
                </div>
              </div>

              {uploadError && <div className="text-rose-400 text-[11px]">{uploadError}</div>}

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-1.5 text-muted-foreground cursor-pointer text-[11px]">
                  <input
                    type="checkbox"
                    checked={uploadActive}
                    onChange={(e) => setUploadActive(e.target.checked)}
                    className="rounded border-border text-primary cursor-pointer h-3 w-3"
                  />
                  <span>Set as active</span>
                </label>

                <Button
                  type="submit"
                  size="sm"
                  disabled={uploading}
                  className="h-7 px-3 text-xs bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer"
                >
                  {uploading ? "Uploading..." : "Upload Release"}
                </Button>
              </div>
            </form>

            {/* Release List */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Releases ({firmwares.length})
              </span>

              {firmwares.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted-foreground border border-dashed border-border rounded-md">
                  No releases uploaded yet.
                </div>
              ) : (
                <div className="space-y-1 max-h-52 overflow-y-auto">
                  {firmwares.map((fw) => (
                    <div
                      key={fw.id}
                      className={`p-2 rounded-md border flex items-center justify-between text-xs ${
                        fw.is_active ? "bg-primary/5 border-primary/30" : "bg-muted/10 border-border/50"
                      }`}
                    >
                      <div className="flex items-center gap-2 font-mono">
                        <span className="font-bold text-foreground">{fw.version}</span>
                        {fw.is_active && (
                          <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-primary/20 text-primary font-semibold">
                            ACTIVE
                          </span>
                        )}
                        <span className="text-muted-foreground text-[11px]">({fw.file_size_mb} MB)</span>
                      </div>

                      <div className="flex items-center gap-1">
                        {!fw.is_active && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleSetActive(fw.id, fw.version)}
                            className="h-6 px-2 text-[11px] cursor-pointer"
                          >
                            Set Active
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteFirmware(fw.id, fw.version)}
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-rose-400 cursor-pointer"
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

      {/* Confirmation Dialog (Clean & Minimal) */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-card border border-border/80 rounded-lg shadow-xl p-4 space-y-3 text-xs">
            <span className="font-semibold text-sm text-foreground block">
              Confirm Firmware Flash
            </span>

            <p className="text-muted-foreground">
              Push release <span className="font-semibold font-mono text-foreground">{activeFirmware?.version}</span> to{" "}
              <span className="font-semibold text-foreground">{selectedDevices.size}</span> device(s)?
            </p>

            <div className="p-2 rounded bg-muted/30 border border-border/60 text-[11px] text-muted-foreground font-mono">
              Targets: {Array.from(selectedDevices).join(", ")}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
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
                className="h-7 px-3 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer"
              >
                {dispatchingOta ? "Flashing..." : "Flash Now"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* History Dialog */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-card border border-border/80 rounded-lg shadow-xl p-4 space-y-3 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <span className="font-semibold text-sm text-foreground">OTA Deployment History</span>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="text-muted-foreground hover:text-foreground text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="rounded-md border border-border/60 overflow-hidden">
              <Table>
                <TableHeader className="bg-muted/20 text-[11px] text-muted-foreground">
                  <TableRow className="h-7">
                    <TableHead>Time</TableHead>
                    <TableHead>Device</TableHead>
                    <TableHead>Target</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="text-xs font-mono">
                  {history.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="h-20 text-center text-muted-foreground text-xs font-sans">
                        No historical deployments recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    history.map((h) => (
                      <TableRow key={h.id} className="h-8">
                        <TableCell className="text-muted-foreground text-[11px]">
                          {formatShortTime(h.completed_at || h.started_at)}
                        </TableCell>
                        <TableCell className="font-semibold text-foreground">{h.device_id}</TableCell>
                        <TableCell className="text-sky-400">{h.target_firmware || "—"}</TableCell>
                        <TableCell>
                          <span
                            className={
                              h.status === "COMPLETED"
                                ? "text-emerald-400"
                                : h.status === "IN_PROGRESS"
                                ? "text-sky-400"
                                : "text-rose-400"
                            }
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

      {/* Broker Configuration Modal (Clean & Compact) */}
      {showBrokerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-card border border-border/80 rounded-lg shadow-xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <div className="flex items-center gap-1.5 font-semibold text-sm text-foreground">
                <Settings className="h-4 w-4 text-sky-400" />
                <span>MQTT Broker Configuration</span>
              </div>
              <button
                onClick={() => setShowBrokerModal(false)}
                className="text-muted-foreground hover:text-foreground text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveBroker} className="space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1">
                  <label className="text-muted-foreground text-[11px] block">Broker Host / IP</label>
                  <Input
                    type="text"
                    placeholder="e.g. 172.18.101.64"
                    value={brokerHost}
                    onChange={(e) => setBrokerHost(e.target.value)}
                    className="h-7 text-xs font-mono bg-background"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-muted-foreground text-[11px] block">Port</label>
                  <Input
                    type="number"
                    placeholder="1883"
                    value={brokerPort}
                    onChange={(e) => setBrokerPort(Number(e.target.value))}
                    className="h-7 text-xs font-mono bg-background"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-muted-foreground text-[11px] block">MQTT Username</label>
                  <Input
                    type="text"
                    placeholder="wvm_monitor"
                    value={brokerUser}
                    onChange={(e) => setBrokerUser(e.target.value)}
                    className="h-7 text-xs font-mono bg-background"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-muted-foreground text-[11px] block">Passkey / Password</label>
                  <Input
                    type="password"
                    placeholder="SMPM"
                    value={brokerPasskey}
                    onChange={(e) => setBrokerPasskey(e.target.value)}
                    className="h-7 text-xs font-mono bg-background"
                  />
                </div>
              </div>

              {brokerError && (
                <div className="p-2 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px]">
                  {brokerError}
                </div>
              )}

              <div className="p-2 rounded bg-muted/30 border border-border/60 text-[10.5px] text-muted-foreground">
                Connecting to a different broker will automatically re-subscribe all fleet nodes and current state monitors.
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowBrokerModal(false)}
                  className="h-7 px-3 text-xs cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingBroker}
                  className="h-7 px-3.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs"
                >
                  {savingBroker ? (
                    <>
                      <RotateCw className="h-3 w-3 animate-spin mr-1" />
                      <span>Connecting...</span>
                    </>
                  ) : (
                    <span>Apply & Connect</span>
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
