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
  Clock,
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

  // Sampling schedule parameters
  const [sampleIntervalSec, setSampleIntervalSec] = useState<number>(initialData?.sample_interval_sec || 600)
  const [sampleDurationSec, setSampleDurationSec] = useState<number>(initialData?.sample_duration_sec || 5)
  const [measurementAxis, setMeasurementAxis] = useState<string>(initialData?.measurement_axis || "Z")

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
      if (initialData?.device_id && !devs.some((d) => d.device_id === initialData.device_id)) {
        devs.unshift({
          device_id: initialData.device_id,
          state: "OFFLINE",
          ip: "",
          rssi: 0,
          battery_v: 0,
        })
      }
      setAvailableDevices(devs)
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
      if (initialData?.device_id && !devs.some((d) => d.device_id === initialData.device_id)) {
        devs.unshift({
          device_id: initialData.device_id,
          state: "OFFLINE",
          ip: "",
          rssi: 0,
          battery_v: 0,
        })
      }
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
      setSampleIntervalSec(initialData.sample_interval_sec || 600)
      setSampleDurationSec(initialData.sample_duration_sec || 5)
      setMeasurementAxis(initialData.measurement_axis || "Z")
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
      setSampleIntervalSec(600)
      setSampleDurationSec(5)
      setMeasurementAxis("Z")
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
      sample_interval_sec: Number(sampleIntervalSec),
      sample_duration_sec: Number(sampleDurationSec),
      measurement_axis: measurementAxis,
    }

    try {
      await onSave(payload, initialData?.id)
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[880px] p-0 overflow-hidden rounded-lg border bg-background shadow-lg">
        {/* Title Header */}
        <DialogHeader className="px-5 py-3.5 bg-muted/40 border-b">
          <DialogTitle className="text-xs font-bold tracking-wider text-foreground flex items-center justify-between uppercase">
            <div className="flex items-center gap-2">
              <div className="h-6 w-6 rounded bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                <Radio className="h-3.5 w-3.5" />
              </div>
              <span>{initialData ? "Edit Sensor Mapping" : "Map Sensor Node to Machine"}</span>
            </div>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">

            {/* ===== LEFT COLUMN: Checkpoint Target & Bearing Geometry ===== */}
            <div className="space-y-3">
              {/* CARD 1: Checkpoint Target */}
              <div className="rounded-lg border bg-card overflow-hidden">
                <div className="bg-muted/40 px-3.5 py-2 border-b flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-xs font-semibold text-foreground">1. Checkpoint Target</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground font-mono">Location</span>
                </div>

                <div className="p-3.5 space-y-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Target Machine</Label>
                    <Select
                      value={String(machineId)}
                      onValueChange={(val) => setMachineId(Number(val))}
                    >
                      <SelectTrigger className="h-8 text-xs rounded-md shadow-none bg-background px-3">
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

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Measurement Point</Label>
                    <Select value={selectedPoint} onValueChange={setSelectedPoint}>
                      <SelectTrigger className="h-8 text-xs rounded-md shadow-none bg-background px-3">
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
                      <div className="space-y-1 pt-1">
                        <Label className="text-[11px] font-medium text-muted-foreground">
                          Custom Measurement Point Name
                        </Label>
                        <Input
                          placeholder="e.g. Spindle DE - Upper Bearing"
                          value={customPoint}
                          onChange={(e) => setCustomPoint(e.target.value)}
                          required
                          className="h-8 text-xs rounded-md shadow-none bg-background px-3"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* CARD 2: Bearing Geometry & Defect Frequencies */}
              <div className="rounded-lg border bg-card overflow-hidden">
                <div className="bg-muted/40 px-3.5 py-2 border-b flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <RotateCw className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-xs font-semibold text-foreground">2. Bearing Geometry &amp; Defect Frequencies</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground font-mono font-semibold">
                    1X = {((rpm || 1500) / 60).toFixed(1)} Hz
                  </span>
                </div>

                <div className="p-3.5 space-y-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Bearing Preset Catalog</Label>
                    <Select
                      value={selectedBearingPreset}
                      onValueChange={handleBearingPresetChange}
                    >
                      <SelectTrigger className="h-8 text-xs rounded-md shadow-none bg-background px-3">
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

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">Balls (N)</Label>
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
                        className="h-8 text-xs font-mono rounded-md shadow-none bg-background px-2.5"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">Ball d (mm)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={ballDiameter}
                        onChange={(e) => {
                          setBallDiameter(parseFloat(e.target.value) || 0)
                          setSelectedBearingPreset("Custom / Other")
                        }}
                        required
                        className="h-8 text-xs font-mono rounded-md shadow-none bg-background px-2.5"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">Pitch D (mm)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={pitchDiameter}
                        onChange={(e) => {
                          setPitchDiameter(parseFloat(e.target.value) || 0)
                          setSelectedBearingPreset("Custom / Other")
                        }}
                        required
                        className="h-8 text-xs font-mono rounded-md shadow-none bg-background px-2.5"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">Contact Angle θ (°)</Label>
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
                        className="h-8 text-xs font-mono rounded-md shadow-none bg-background px-2.5"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">Speed (RPM)</Label>
                      <Input
                        type="number"
                        step="1"
                        value={rpm}
                        onChange={(e) => setRpm(parseInt(e.target.value) || 0)}
                        required
                        className="h-8 text-xs font-mono rounded-md shadow-none bg-background px-2.5"
                      />
                    </div>
                  </div>

                  {/* Calculated ISO Characteristic Defect Preview Cards */}
                  {liveDefects && (
                    <div className="pt-2 border-t space-y-1.5">
                      <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        Characteristic Defect Orders &amp; Frequencies
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 font-mono text-center">
                        <div className="p-1.5 rounded-md bg-muted/40 border">
                          <span className="text-muted-foreground block text-[9px] font-semibold">BPFO</span>
                          <span className="font-bold text-foreground text-[11px]">
                            {liveDefects.bpfo_orders.toFixed(2)}X
                          </span>
                          <span className="text-muted-foreground block text-[9px]">
                            {liveDefects.bpfo_hz.toFixed(0)} Hz
                          </span>
                        </div>

                        <div className="p-1.5 rounded-md bg-muted/40 border">
                          <span className="text-muted-foreground block text-[9px] font-semibold">BPFI</span>
                          <span className="font-bold text-foreground text-[11px]">
                            {liveDefects.bpfi_orders.toFixed(2)}X
                          </span>
                          <span className="text-muted-foreground block text-[9px]">
                            {liveDefects.bpfi_hz.toFixed(0)} Hz
                          </span>
                        </div>

                        <div className="p-1.5 rounded-md bg-muted/40 border">
                          <span className="text-muted-foreground block text-[9px] font-semibold">BSF</span>
                          <span className="font-bold text-foreground text-[11px]">
                            {liveDefects.bsf_orders.toFixed(2)}X
                          </span>
                          <span className="text-muted-foreground block text-[9px]">
                            {liveDefects.bsf_hz.toFixed(0)} Hz
                          </span>
                        </div>

                        <div className="p-1.5 rounded-md bg-muted/40 border">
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
              <div className="rounded-lg border bg-card overflow-hidden">
                <div className="bg-muted/40 px-3.5 py-2 border-b flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Radio className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="text-xs font-semibold text-foreground whitespace-nowrap">
                      3. Sensor Node Discovery
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {(scanDone || availableDevices.length > 0 || mqttConnected !== null) && (
                      <span className="text-[10px] flex items-center gap-1 font-medium text-muted-foreground whitespace-nowrap shrink-0">
                        <span
                          className={`h-1.5 w-1.5 rounded-full shrink-0 ${mqttConnected === false ? "bg-amber-500" : "bg-emerald-500"
                            }`}
                        />
                        <span>
                          {mqttConnected === false
                            ? "MQTT offline"
                            : `MQTT • ${availableDevices.length} node${availableDevices.length !== 1 ? "s" : ""}`}
                        </span>
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleScanDiscovery}
                      disabled={scanning}
                      className="h-6 px-2 text-[10px] gap-1 rounded-md shadow-none shrink-0"
                    >
                      <RefreshCw className={`h-2.5 w-2.5 ${scanning ? "animate-spin" : ""}`} />
                      <span className="whitespace-nowrap">{scanning ? "Scanning..." : "Scan Fleet"}</span>
                    </Button>
                  </div>
                </div>

                <div className="p-3.5 space-y-3">
                  {/* Discovered available nodes list */}
                  <div className="space-y-1.5">
                    {availableDevices.length === 0 && !scanning ? (
                      <div className="py-6 px-3 text-center text-xs text-muted-foreground border rounded-md bg-muted/20">
                        <WifiOff className="h-5 w-5 mx-auto mb-1.5 opacity-40" />
                        <p className="font-medium text-foreground">No available nodes found</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {scanDone
                            ? "All nodes may already be mapped, or MQTT broker is waiting for heartbeat."
                            : "Click \"Scan Fleet\" to discover active wireless sensor nodes."
                          }
                        </p>
                      </div>
                    ) : scanning ? (
                      <div className="py-6 px-3 text-center text-xs text-muted-foreground border rounded-md bg-muted/20">
                        <RefreshCw className="h-5 w-5 mx-auto mb-1.5 animate-spin opacity-50 text-primary" />
                        Scanning MQTT broker for wireless nodes...
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-[150px] overflow-y-auto pr-0.5">
                        {availableDevices.map((dev) => {
                          const isSelected = deviceId === dev.device_id
                          const isOnline = dev.state === "ONLINE" || dev.state === "STREAMING" || (dev as any).online === true
                          return (
                            <div
                              key={dev.device_id}
                              onClick={() => {
                                if (isSelected) {
                                  setDeviceId("")
                                  setTestResult(null)
                                } else {
                                  setDeviceId(dev.device_id)
                                  setTestResult(null)
                                }
                              }}
                              className={`w-full p-2.5 rounded-md border transition-all cursor-pointer flex flex-col gap-2 ${isSelected
                                ? "bg-primary/5 border-primary ring-1 ring-primary/25 shadow-none"
                                : "bg-card hover:bg-muted/40 border-border/70 shadow-none"
                                }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="relative flex h-2 w-2 shrink-0">
                                    {isOnline ? (
                                      <>
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                                      </>
                                    ) : (
                                      <span className="relative inline-flex rounded-full h-2 w-2 bg-zinc-400" />
                                    )}
                                  </span>
                                  <span className="font-mono text-xs font-bold text-foreground truncate">
                                    {dev.device_id}
                                  </span>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {dev.ip && (
                                    <span className="text-[11px] font-mono text-muted-foreground">
                                      {dev.ip}
                                    </span>
                                  )}
                                  {dev.rssi != null && dev.rssi !== 0 && (
                                    <span className="flex items-center gap-1 text-[10px] text-muted-foreground font-mono">
                                      <Wifi className="h-2.5 w-2.5" />
                                      {dev.rssi} dBm
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Ping status next to Test Ping only */}
                              {isSelected && (
                                <div className="pt-2 border-t border-border/50 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    {testResult && (
                                      testResult.status === "connected" ? (
                                        <div className="flex items-center gap-1.5 text-[10px] text-emerald-600 dark:text-emerald-400 font-medium truncate">
                                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                                          <span>Online</span>
                                          {testResult.latency_ms > 0 && (
                                            <span className="font-mono text-muted-foreground">({testResult.latency_ms}ms)</span>
                                          )}
                                          {testResult.rssi !== 0 && (
                                            <span className="font-mono text-muted-foreground">{testResult.rssi}dBm</span>
                                          )}
                                          {testResult.battery_v > 0 && (
                                            <span className="font-mono text-muted-foreground">{testResult.battery_v}V</span>
                                          )}
                                        </div>
                                      ) : (
                                        <div className="flex items-center gap-1 text-[10px] text-destructive font-medium truncate">
                                          <AlertCircle className="h-3 w-3 shrink-0" />
                                          <span>Ping failed (unreachable)</span>
                                        </div>
                                      )
                                    )}
                                  </div>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      handleTestConnection()
                                    }}
                                    disabled={testingConnection}
                                    className="h-6 px-2 text-[10px] gap-1.5 rounded shadow-none shrink-0"
                                  >
                                    <Wifi className={`h-2.5 w-2.5 ${testingConnection ? "animate-pulse text-primary" : ""}`} />
                                    <span>{testingConnection ? "Pinging..." : "Test Ping"}</span>
                                  </Button>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* CARD 4: Sampling Schedule & Edge Automation */}
              <div className="rounded-lg border bg-card overflow-hidden">
                <div className="bg-muted/40 px-3.5 py-2 border-b flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-xs font-semibold text-foreground">4. Automated Sampling Schedule</span>
                  </div>
                </div>

                <div className="p-3.5 space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">Interval</Label>
                      <Select
                        value={String(sampleIntervalSec)}
                        onValueChange={(val) => setSampleIntervalSec(Number(val))}
                      >
                        <SelectTrigger className="h-8 text-xs rounded-md shadow-none bg-background px-2.5">
                          <SelectValue placeholder="Interval" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="60" className="text-xs">1 min</SelectItem>
                          <SelectItem value="300" className="text-xs">5 mins</SelectItem>
                          <SelectItem value="600" className="text-xs">10 mins (Std)</SelectItem>
                          <SelectItem value="900" className="text-xs">15 mins</SelectItem>
                          <SelectItem value="1800" className="text-xs">30 mins</SelectItem>
                          <SelectItem value="3600" className="text-xs">1 hour</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">Duration</Label>
                      <Select
                        value={String(sampleDurationSec)}
                        onValueChange={(val) => setSampleDurationSec(Number(val))}
                      >
                        <SelectTrigger className="h-8 text-xs rounded-md shadow-none bg-background px-2.5">
                          <SelectValue placeholder="Duration" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="3" className="text-xs">3 sec</SelectItem>
                          <SelectItem value="5" className="text-xs">5 sec (Std)</SelectItem>
                          <SelectItem value="10" className="text-xs">10 sec</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">Axis</Label>
                      <Select
                        value={measurementAxis}
                        onValueChange={setMeasurementAxis}
                      >
                        <SelectTrigger className="h-8 text-xs rounded-md shadow-none bg-background px-2.5">
                          <SelectValue placeholder="Axis" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Z" className="text-xs">Z (Vertical)</SelectItem>
                          <SelectItem value="X" className="text-xs">X (Radial)</SelectItem>
                          <SelectItem value="Y" className="text-xs">Y (Axial)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <p className="text-[10px] text-muted-foreground leading-tight">
                    The edge aggregator triggers this sensor every {sampleIntervalSec >= 60 ? `${sampleIntervalSec / 60} minutes` : `${sampleIntervalSec} seconds`} for {sampleDurationSec}s on axis {measurementAxis}.
                  </p>
                </div>
              </div>
            </div>

          </div>

          <DialogFooter className="pt-3 border-t flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
              className="text-xs rounded-md h-8 px-4 shadow-none"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="text-xs font-semibold rounded-md h-8 px-5 shadow-none"
            >
              {submitting ? "Saving..." : initialData ? "Update Mapping" : "Save Sensor Mapping"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
