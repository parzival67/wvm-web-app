import React, { useState, useEffect, useMemo } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Machine,
  MasterTable,
  MasterTableCreate,
  DeviceNode,
  ConnectionTestResult,
  computeBearingDefectsLocally,
  api,
} from "@/services/api"
import {
  RefreshCw,
  Wifi,
  Battery,
  CheckCircle2,
  AlertCircle,
  Radio,
  Cpu,
  RotateCw,
  WifiOff,
} from "lucide-react"

interface SensorModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (data: MasterTableCreate, id?: number) => Promise<void>
  machines: Machine[]
  initialData?: MasterTable | null
  preselectedMachineId?: number
}

const MEASUREMENT_POINTS = [
  "Spindle DE (Drive End)",
  "Spindle NDE (Non-Drive End)",
  "Main Spindle Bearing",
  "Motor Drive End (DE)",
  "Motor Non-Drive End (NDE)",
  "X-Axis Ball Screw Bearing",
  "Y-Axis Ball Screw Bearing",
  "Z-Axis Ball Screw Bearing",
  "Gearbox Input Shaft",
  "Gearbox Output Shaft",
  "Custom / Other",
]

interface BearingPreset {
  name: string
  no_of_balls: number
  ball_circle_diameter: number
  pitch_circle_diameter: number
  angle: number
}

const BEARING_PRESETS: BearingPreset[] = [
  {
    name: "SKF 6205 (Deep Groove Spindle/Motor)",
    no_of_balls: 9,
    ball_circle_diameter: 7.94,
    pitch_circle_diameter: 39.04,
    angle: 0.0,
  },
  {
    name: "SKF 6206 (Deep Groove)",
    no_of_balls: 9,
    ball_circle_diameter: 9.53,
    pitch_circle_diameter: 46.5,
    angle: 0.0,
  },
  {
    name: "SKF 6208 (Deep Groove)",
    no_of_balls: 9,
    ball_circle_diameter: 12.7,
    pitch_circle_diameter: 60.0,
    angle: 0.0,
  },
  {
    name: "SKF 6308 (Heavy Duty)",
    no_of_balls: 8,
    ball_circle_diameter: 15.08,
    pitch_circle_diameter: 65.0,
    angle: 0.0,
  },
  {
    name: "NSK 7008 (High-Speed Angular Contact)",
    no_of_balls: 15,
    ball_circle_diameter: 9.52,
    pitch_circle_diameter: 54.0,
    angle: 15.0,
  },
  {
    name: "NSK 7206 (Angular Contact Spindle)",
    no_of_balls: 12,
    ball_circle_diameter: 9.53,
    pitch_circle_diameter: 46.5,
    angle: 25.0,
  },
  {
    name: "FAG NN3020 (Double-Row Cylindrical Roller)",
    no_of_balls: 24,
    ball_circle_diameter: 10.0,
    pitch_circle_diameter: 125.0,
    angle: 0.0,
  },
]

export const SensorModal: React.FC<SensorModalProps> = ({
  isOpen,
  onClose,
  onSave,
  machines,
  initialData,
  preselectedMachineId,
}) => {
  const [machineId, setMachineId] = useState<number>(
    initialData?.machine_id || preselectedMachineId || (machines[0]?.id ?? 1)
  )

  const [deviceId, setDeviceId] = useState(initialData?.device_id || "")
  const [availableDevices, setAvailableDevices] = useState<DeviceNode[]>([])
  const [scanning, setScanning] = useState(false)
  const [scanDone, setScanDone] = useState(false)
  const [mqttConnected, setMqttConnected] = useState<boolean | null>(null)
  const [testingConnection, setTestingConnection] = useState(false)
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null)

  const [selectedPoint, setSelectedPoint] = useState("Spindle DE (Drive End)")
  const [customPoint, setCustomPoint] = useState("")

  const [selectedBearingPreset, setSelectedBearingPreset] = useState<string>("SKF 6205 (Deep Groove Spindle/Motor)")
  const [noOfBalls, setNoOfBalls] = useState<number>(9)
  const [ballDiameter, setBallDiameter] = useState<number>(7.94)
  const [pitchDiameter, setPitchDiameter] = useState<number>(39.04)
  const [contactAngle, setContactAngle] = useState<number>(0.0)
  const [rpm, setRpm] = useState<number>(1480)

  const [submitting, setSubmitting] = useState(false)

  // Load available (unmapped) devices when modal opens
  useEffect(() => {
    if (isOpen) {
      loadAvailableDevices()
    }
  }, [isOpen])

  const loadAvailableDevices = async () => {
    try {
      const devs = await api.getAvailableDevices(initialData?.id)
      setAvailableDevices(devs)
      // If editing and current device is not in the available list, it should be added
      // (the backend handles this via exclude_sensor_id)
    } catch (err) {
      console.error("Failed to load available devices:", err)
    }
  }

  const handleScanDiscovery = async () => {
    setScanning(true)
    setScanDone(false)
    setTestResult(null)
    try {
      const res = await api.discoverDevices(3.0)
      setMqttConnected(res.mqtt_connected ?? null)

      // After discovery, reload available (unmapped) devices
      const devs = await api.getAvailableDevices(initialData?.id)
      setAvailableDevices(devs)
      setScanDone(true)
    } catch (err) {
      console.error("Discovery scan error:", err)
      setScanDone(true)
    } finally {
      setScanning(false)
    }
  }

  const handleTestConnection = async () => {
    if (!deviceId) return
    setTestingConnection(true)
    try {
      const res = await api.testDeviceConnection(deviceId)
      setTestResult(res)
    } catch (err) {
      setTestResult({
        status: "error",
        device_id: deviceId,
        latency_ms: 0,
        battery_v: 0,
        battery_percent: 0,
        rssi: 0,
        signal_quality: "Unreachable",
        message: `Unable to ping node '${deviceId}'. Check edge network.`,
      })
    } finally {
      setTestingConnection(false)
    }
  }

  const handleBearingPresetChange = (val: string) => {
    setSelectedBearingPreset(val)
    const preset = BEARING_PRESETS.find((b) => b.name === val)
    if (preset) {
      setNoOfBalls(preset.no_of_balls)
      setBallDiameter(preset.ball_circle_diameter)
      setPitchDiameter(preset.pitch_circle_diameter)
      setContactAngle(preset.angle)
    }
  }

  useEffect(() => {
    if (initialData) {
      setMachineId(initialData.machine_id)
      setDeviceId(initialData.device_id || "")

      if (MEASUREMENT_POINTS.includes(initialData.measurement_point || "")) {
        setSelectedPoint(initialData.measurement_point || "Spindle DE (Drive End)")
        setCustomPoint("")
      } else {
        setSelectedPoint("Custom / Other")
        setCustomPoint(initialData.measurement_point || "")
      }

      setNoOfBalls(initialData.no_of_balls || 9)
      setBallDiameter(initialData.ball_circle_diameter || 7.94)
      setPitchDiameter(initialData.pitch_circle_diameter || 39.04)
      setContactAngle(initialData.angle ?? 0.0)
      setRpm(initialData.rpm || 1480)

      const match = BEARING_PRESETS.find(
        (b) =>
          b.no_of_balls === initialData.no_of_balls &&
          Math.abs(b.ball_circle_diameter - (initialData.ball_circle_diameter || 0)) < 0.1 &&
          Math.abs(b.pitch_circle_diameter - (initialData.pitch_circle_diameter || 0)) < 0.5
      )
      if (match) {
        setSelectedBearingPreset(match.name)
      } else {
        setSelectedBearingPreset("Custom / Other")
      }

      setTestResult(null)
      setScanDone(false)
    } else {
      setMachineId(preselectedMachineId || (machines[0]?.id ?? 1))
      setDeviceId("")
      setSelectedPoint("Spindle DE (Drive End)")
      setCustomPoint("")

      const defaultPreset = BEARING_PRESETS[0]
      setSelectedBearingPreset(defaultPreset.name)
      setNoOfBalls(defaultPreset.no_of_balls)
      setBallDiameter(defaultPreset.ball_circle_diameter)
      setPitchDiameter(defaultPreset.pitch_circle_diameter)
      setContactAngle(defaultPreset.angle)
      setRpm(1480)
      setTestResult(null)
      setScanDone(false)
    }
  }, [initialData, preselectedMachineId, isOpen, machines])

  const liveDefects = useMemo(() => {
    if (
      !noOfBalls ||
      !ballDiameter ||
      !pitchDiameter ||
      contactAngle === null ||
      contactAngle === undefined ||
      !rpm
    ) {
      return null
    }
    return computeBearingDefectsLocally({
      no_of_balls: noOfBalls,
      ball_circle_diameter: ballDiameter,
      pitch_circle_diameter: pitchDiameter,
      angle: contactAngle,
      rpm,
    })
  }, [noOfBalls, ballDiameter, pitchDiameter, contactAngle, rpm])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)

    const finalPoint = selectedPoint === "Custom / Other" ? customPoint : selectedPoint

    const payload: MasterTableCreate = {
      machine_id: machineId,
      device_id: deviceId.trim().toUpperCase() || undefined,
      measurement_point: finalPoint.trim(),
      no_of_balls: Number(noOfBalls),
      ball_circle_diameter: Number(ballDiameter),
      pitch_circle_diameter: Number(pitchDiameter),
      angle: Number(contactAngle),
      rpm: Number(rpm),
    }

    try {
      await onSave(payload, initialData?.id)
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  const selectedNodeObj = availableDevices.find((d) => d.device_id === deviceId)

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[900px] p-0 overflow-hidden rounded-md border bg-background shadow-lg">
        {/* Title Header */}
        <DialogHeader className="px-4 py-3 bg-muted/60 border-b">
          <DialogTitle className="text-xs font-bold tracking-wide text-foreground flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-5 w-5 rounded bg-background border flex items-center justify-center text-muted-foreground">
                <Radio className="h-3 w-3" />
              </div>
              <span className="uppercase">{initialData ? "Edit Sensor Mapping" : "Map Sensor Node to Machine"}</span>
            </div>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">

            {/* ===== LEFT COLUMN: Checkpoint Target & Bearing Geometry ===== */}
            <div className="space-y-3">
              {/* CARD 1: Checkpoint Target */}
              <div className="rounded-md border bg-card overflow-hidden">
                <div className="bg-muted/50 px-3 py-1.5 border-b flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-xs font-semibold text-foreground">1. Checkpoint Target</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground font-mono">Location</span>
                </div>

                <div className="p-3 space-y-2.5">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Target Machine</Label>
                    <Select
                      value={String(machineId)}
                      onValueChange={(val) => setMachineId(Number(val))}
                    >
                      <SelectTrigger className="h-7 text-xs rounded-[3px]">
                        <SelectValue placeholder="Select target machine" />
                      </SelectTrigger>
                      <SelectContent>
                        {machines.map((m) => (
                          <SelectItem key={m.id} value={String(m.id)} className="text-xs">
                            {m.type} - {m.make} {m.model} (#{m.id})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Measurement Point</Label>
                    <Select value={selectedPoint} onValueChange={setSelectedPoint}>
                      <SelectTrigger className="h-7 text-xs rounded-[3px]">
                        <SelectValue placeholder="Select measurement point" />
                      </SelectTrigger>
                      <SelectContent>
                        {MEASUREMENT_POINTS.map((pt) => (
                          <SelectItem key={pt} value={pt} className="text-xs">
                            {pt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {selectedPoint === "Custom / Other" && (
                      <Input
                        placeholder="e.g. Spindle DE - Upper Bearing"
                        value={customPoint}
                        onChange={(e) => setCustomPoint(e.target.value)}
                        required
                        className="h-7 text-xs rounded-[3px] mt-1"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* CARD 2: Bearing Geometry & Defect Frequencies */}
              <div className="rounded-md border bg-card overflow-hidden">
                <div className="bg-muted/50 px-3 py-1.5 border-b flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <RotateCw className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-xs font-semibold text-foreground">2. Bearing Geometry &amp; Defect Frequencies</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground font-mono font-semibold">
                    1X = {((rpm || 1500) / 60).toFixed(1)} Hz
                  </span>
                </div>

                <div className="p-3 space-y-2.5">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Bearing Preset Catalog</Label>
                    <Select
                      value={selectedBearingPreset}
                      onValueChange={handleBearingPresetChange}
                    >
                      <SelectTrigger className="h-7 text-xs rounded-[3px]">
                        <SelectValue placeholder="Choose standard bearing preset" />
                      </SelectTrigger>
                      <SelectContent>
                        {BEARING_PRESETS.map((b) => (
                          <SelectItem key={b.name} value={b.name} className="text-xs">
                            {b.name}
                          </SelectItem>
                        ))}
                        <SelectItem value="Custom / Other" className="text-xs">
                          Custom Bearing Parameters...
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="space-y-0.5">
                      <Label className="text-[10px] text-muted-foreground">Balls (N)</Label>
                      <Input
                        type="number"
                        min="1"
                        max="64"
                        value={noOfBalls}
                        onChange={(e) => {
                          setNoOfBalls(parseInt(e.target.value) || 0)
                          setSelectedBearingPreset("Custom / Other")
                        }}
                        required
                        className="h-6 text-xs font-mono rounded-[3px] px-1.5"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <Label className="text-[10px] text-muted-foreground">Ball d (mm)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={ballDiameter}
                        onChange={(e) => {
                          setBallDiameter(parseFloat(e.target.value) || 0)
                          setSelectedBearingPreset("Custom / Other")
                        }}
                        required
                        className="h-6 text-xs font-mono rounded-[3px] px-1.5"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <Label className="text-[10px] text-muted-foreground">Pitch D (mm)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={pitchDiameter}
                        onChange={(e) => {
                          setPitchDiameter(parseFloat(e.target.value) || 0)
                          setSelectedBearingPreset("Custom / Other")
                        }}
                        required
                        className="h-6 text-xs font-mono rounded-[3px] px-1.5"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="space-y-0.5">
                      <Label className="text-[10px] text-muted-foreground">Contact Angle θ (°)</Label>
                      <Input
                        type="number"
                        step="0.1"
                        min="0"
                        max="45"
                        value={contactAngle}
                        onChange={(e) => {
                          setContactAngle(parseFloat(e.target.value) || 0)
                          setSelectedBearingPreset("Custom / Other")
                        }}
                        required
                        className="h-6 text-xs font-mono rounded-[3px] px-1.5"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <Label className="text-[10px] text-muted-foreground">Speed (RPM)</Label>
                      <Input
                        type="number"
                        step="1"
                        value={rpm}
                        onChange={(e) => setRpm(parseInt(e.target.value) || 0)}
                        required
                        className="h-6 text-xs font-mono rounded-[3px] px-1.5"
                      />
                    </div>
                  </div>

                  {/* Calculated ISO Characteristic Defect Preview Cards */}
                  {liveDefects && (
                    <div className="pt-2 border-t space-y-1.5">
                      <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        Characteristic Defect Orders & Frequencies
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 font-mono text-center">
                        <div className="p-1.5 rounded bg-muted/50 border">
                          <span className="text-muted-foreground block text-[9px] font-semibold">BPFO</span>
                          <span className="font-bold text-foreground text-[11px]">
                            {liveDefects.bpfo_orders.toFixed(2)}X
                          </span>
                          <span className="text-muted-foreground block text-[9px]">
                            {liveDefects.bpfo_hz.toFixed(0)} Hz
                          </span>
                        </div>

                        <div className="p-1.5 rounded bg-muted/50 border">
                          <span className="text-muted-foreground block text-[9px] font-semibold">BPFI</span>
                          <span className="font-bold text-foreground text-[11px]">
                            {liveDefects.bpfi_orders.toFixed(2)}X
                          </span>
                          <span className="text-muted-foreground block text-[9px]">
                            {liveDefects.bpfi_hz.toFixed(0)} Hz
                          </span>
                        </div>

                        <div className="p-1.5 rounded bg-muted/50 border">
                          <span className="text-muted-foreground block text-[9px] font-semibold">BSF</span>
                          <span className="font-bold text-foreground text-[11px]">
                            {liveDefects.bsf_orders.toFixed(2)}X
                          </span>
                          <span className="text-muted-foreground block text-[9px]">
                            {liveDefects.bsf_hz.toFixed(0)} Hz
                          </span>
                        </div>

                        <div className="p-1.5 rounded bg-muted/50 border">
                          <span className="text-muted-foreground block text-[9px] font-semibold">FTF</span>
                          <span className="font-bold text-foreground text-[11px]">
                            {liveDefects.ftf_orders.toFixed(2)}X
                          </span>
                          <span className="text-muted-foreground block text-[9px]">
                            {liveDefects.ftf_hz.toFixed(0)} Hz
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* ===== RIGHT COLUMN: Device Discovery & Node Binding ===== */}
            <div className="space-y-3">
              <div className="rounded-md border bg-card overflow-hidden">
                <div className="bg-muted/50 px-3 py-1.5 border-b flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Radio className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-xs font-semibold text-foreground">3. Sensor Node Discovery</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleScanDiscovery}
                    disabled={scanning}
                    className="h-5 px-1.5 text-[10px] gap-1 rounded-[2px]"
                  >
                    <RefreshCw className={`h-2.5 w-2.5 ${scanning ? "animate-spin" : ""}`} />
                    <span>{scanning ? "Scanning..." : "Scan Fleet"}</span>
                  </Button>
                </div>

                <div className="p-3 space-y-2.5">
                  {/* MQTT connection status */}
                  {scanDone && (
                    <div className={`px-2 py-1 rounded-[3px] text-[10px] flex items-center gap-1.5 border ${mqttConnected
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                      : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                      }`}>
                      {mqttConnected ? (
                        <>
                          <Wifi className="h-2.5 w-2.5 shrink-0" />
                          <span>MQTT connected — {availableDevices.length} available node{availableDevices.length !== 1 ? "s" : ""} found</span>
                        </>
                      ) : (
                        <>
                          <WifiOff className="h-2.5 w-2.5 shrink-0" />
                          <span>MQTT broker offline - no nodes discovered</span>
                        </>
                      )}
                    </div>
                  )}

                  {/* Discovered available nodes list */}
                  <div className="space-y-1">

                    {availableDevices.length === 0 && !scanning ? (
                      <div className="py-4 text-center text-[11px] text-muted-foreground border rounded-[3px] bg-muted/20">
                        <WifiOff className="h-4 w-4 mx-auto mb-1 opacity-40" />
                        {scanDone
                          ? "No available nodes found. All nodes may be mapped or MQTT broker is offline."
                          : "Click \"Scan Fleet\" to discover sensor nodes on the network."
                        }
                      </div>
                    ) : scanning ? (
                      <div className="py-4 text-center text-[11px] text-muted-foreground border rounded-[3px] bg-muted/20">
                        <RefreshCw className="h-4 w-4 mx-auto mb-1 animate-spin opacity-40" />
                        Scanning MQTT network for sensor nodes...
                      </div>
                    ) : (
                      <div className="space-y-1 max-h-[200px] overflow-y-auto">
                        {availableDevices.map((dev) => {
                          const isSelected = deviceId === dev.device_id
                          const isOnline = dev.state === "ONLINE" || dev.state === "STREAMING" || (dev as any).online === true
                          return (
                            <button
                              key={dev.device_id}
                              type="button"
                              onClick={() => {
                                setDeviceId(dev.device_id)
                                setTestResult(null)
                              }}
                              className={`w-full text-left px-2.5 py-1.5 rounded-[3px] border transition-colors cursor-pointer flex items-center justify-between gap-2 ${isSelected
                                ? "bg-primary/10 border-primary/40 ring-1 ring-primary/20"
                                : "bg-card hover:bg-muted/40 border-border/60"
                                }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`relative flex h-2 w-2 shrink-0`}>
                                  {isOnline ? (
                                    <>
                                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                                    </>
                                  ) : (
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-zinc-400" />
                                  )}
                                </span>
                                <span className="font-mono text-xs font-semibold text-foreground truncate">
                                  {dev.device_id}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {dev.ip && (
                                  <span className="text-[10px] font-mono text-muted-foreground">
                                    {dev.ip}
                                  </span>
                                )}
                                {dev.rssi != null && dev.rssi !== 0 && (
                                  <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground">
                                    <Wifi className="h-2.5 w-2.5" />
                                    {dev.rssi}
                                  </span>
                                )}
                                {isSelected && (
                                  <CheckCircle2 className="h-3 w-3 text-primary shrink-0" />
                                )}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {/* Selected node info & Test Ping */}
                  {deviceId && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t">
                      <div className="flex items-center gap-2 text-[10px] font-mono min-w-0">
                        <span className="text-foreground font-medium truncate">
                          Selected: {deviceId}
                        </span>
                        {selectedNodeObj?.ip && (
                          <span className="text-muted-foreground shrink-0">
                            ({selectedNodeObj.ip})
                          </span>
                        )}
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleTestConnection}
                        disabled={testingConnection || !deviceId}
                        className="h-6 px-2 text-[10px] gap-1 rounded-[2px] shrink-0"
                      >
                        <Wifi className={`h-2.5 w-2.5 ${testingConnection ? "animate-pulse" : ""}`} />
                        <span>{testingConnection ? "Pinging..." : "Test Ping"}</span>
                      </Button>
                    </div>
                  )}

                  {/* Test result banner */}
                  {testResult && (
                    <div
                      className={`p-1.5 rounded-[3px] text-[11px] flex items-center justify-between border ${testResult.status === "connected"
                        ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                        : "bg-destructive/10 text-destructive border-destructive/30"
                        }`}
                    >
                      <div className="flex items-center gap-1.5">
                        {testResult.status === "connected" ? (
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                        ) : (
                          <AlertCircle className="h-3 w-3 shrink-0" />
                        )}
                        <span className="truncate max-w-[260px]">{testResult.message}</span>
                      </div>
                      {testResult.status === "connected" && (
                        <div className="flex items-center gap-1.5 text-[9px] font-mono shrink-0">
                          {testResult.latency_ms > 0 && <span>{testResult.latency_ms}ms</span>}
                          {testResult.battery_v > 0 && (
                            <span className="flex items-center gap-0.5">
                              <Battery className="h-2.5 w-2.5" />
                              {testResult.battery_v}V
                            </span>
                          )}
                          {testResult.rssi !== 0 && (
                            <span className="flex items-center gap-0.5">
                              <Wifi className="h-2.5 w-2.5" />
                              {testResult.rssi}dBm
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

          </div>

          <DialogFooter className="pt-2 border-t flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
              className="text-xs rounded-[3px] h-7 px-3"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="text-xs font-semibold rounded-[3px] h-7 px-4 shadow-xs"
            >
              {submitting ? "Saving..." : initialData ? "Update Mapping" : "Save Sensor Mapping"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
