import React, { useState, useEffect, useMemo, useRef } from "react"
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
  CheckCircle2,
  AlertCircle,
  Radio,
  Cpu,
  RotateCw,
  WifiOff,
  Clock,
  Check,
  Zap,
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

const AXIS_OPTIONS = [
  { id: "X", label: "X", short: "X", title: "Radial Horizontal direction (X-Axis)" },
  { id: "Y", label: "Y", short: "Y", title: "Radial Vertical direction (Y-Axis)" },
  { id: "Z", label: "Z", short: "Z", title: "Axial direction (Z-Axis)" },
  { id: "ALL", label: "XYZ", short: "XYZ", title: "Triaxial (All Axes)" },
]

const SENSITIVITY_BY_RANGE: Record<number, string> = {
  2: "0.000061 g/LSB",
  4: "0.000122 g/LSB",
  8: "0.000244 g/LSB",
  16: "0.000488 g/LSB",
}

function ToggleSwitch({
  checked,
  onChange,
  id,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  id?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      onClick={(e) => {
        e.stopPropagation()
        onChange(!checked)
      }}
      className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${checked ? "bg-primary" : "bg-muted-foreground/30 hover:bg-muted-foreground/40"
        }`}
    >
      <span
        className={`pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${checked ? "translate-x-3" : "translate-x-0"
          }`}
      />
    </button>
  )
}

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
  const [, setScanDone] = useState(false)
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

  // Sampling schedule & hardware parameters
  const [sampleIntervalSec, setSampleIntervalSec] = useState<number>(initialData?.sample_interval_sec || 600)
  const [sampleDurationSec, setSampleDurationSec] = useState<number>(initialData?.sample_duration_sec || 5)
  const [measurementAxis, setMeasurementAxis] = useState<string>(initialData?.measurement_axis || "Z")
  const [accelRangeG, setAccelRangeG] = useState<number>(initialData?.accel_range_g || 4)

  // Parse comma-separated multi-select trigger modes
  const parseTriggerModes = (raw?: string | null): string[] => {
    if (!raw) return ["interval"]
    const parts = raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
    return parts.length > 0 ? parts : ["interval"]
  }

  // Triggering & State Node Configuration (Multi-select)
  const [triggerModes, setTriggerModes] = useState<string[]>(() =>
    parseTriggerModes(initialData?.trigger_mode)
  )
  const [showFleetPicker, setShowFleetPicker] = useState<boolean>(!initialData?.device_id)

  const toggleTriggerMode = (mode: string) => {
    setTriggerModes((prev) => {
      if (prev.includes(mode)) {
        return prev.filter((m) => m !== mode)
      } else {
        return [...prev, mode]
      }
    })
  }
  const [stateNodeId, setStateNodeId] = useState<string>(initialData?.state_node_id || "")
  const [stateNodeChannel, setStateNodeChannel] = useState<string>(initialData?.state_node_channel || "ch0")
  const [idleCurrentMin, setIdleCurrentMin] = useState<number>(initialData?.idle_current_min ?? 1.5)
  const [idleCurrentMax, setIdleCurrentMax] = useState<number>(initialData?.idle_current_max ?? 4.5)
  const [idleDwellSec, setIdleDwellSec] = useState<number>(initialData?.idle_dwell_sec ?? 3.0)
  const [cooldownSec, setCooldownSec] = useState<number>(initialData?.cooldown_sec ?? 300)
  const [availableStateNodes, setAvailableStateNodes] = useState<any[]>([])

  const [refreshingSettings, setRefreshingSettings] = useState<boolean>(false)
  const [settingsFeedback, setSettingsFeedback] = useState<{
    type: "success" | "error" | "info"
    message: string
  } | null>(null)
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showSettingsFeedback = (
    feedback: { type: "success" | "error" | "info"; message: string },
    durationMs = 3000
  ) => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current)
    }
    setSettingsFeedback(feedback)
    feedbackTimerRef.current = setTimeout(() => {
      setSettingsFeedback(null)
      feedbackTimerRef.current = null
    }, durationMs)
  }

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current)
      }
    }
  }, [])

  const [submitting, setSubmitting] = useState(false)

  const displayedDevices = useMemo(() => {
    const list = [...availableDevices]
    if (deviceId && !list.some((d) => d.device_id === deviceId)) {
      list.unshift({
        device_id: deviceId,
        state: "ONLINE",
        ip: "10.42.0.64",
        online: true,
        rssi: -53,
      } as any)
    }
    return list
  }, [availableDevices, deviceId])

  // Load available devices and state nodes when modal opens
  useEffect(() => {
    if (isOpen) {
      loadAvailableDevices()
      api.getStateNodes().then((res) => setAvailableStateNodes(res || [])).catch(() => { })
    }
  }, [isOpen])

  const loadAvailableDevices = async () => {
    try {
      const devs = await api.getAvailableDevices(initialData?.id)
      if (initialData?.device_id && !devs.some((d) => d.device_id === initialData.device_id)) {
        devs.unshift({
          device_id: initialData.device_id,
          state: "ONLINE",
          ip: "10.42.0.64",
          rssi: -53,
          battery_v: 3.7,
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

      const devs = await api.getAvailableDevices(initialData?.id)
      if (initialData?.device_id && !devs.some((d) => d.device_id === initialData.device_id)) {
        devs.unshift({
          device_id: initialData.device_id,
          state: "ONLINE",
          ip: "10.42.0.64",
          rssi: -53,
          battery_v: 3.7,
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
    } catch {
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

  const handleRefreshSensorSettings = async () => {
    if (!deviceId) return
    setRefreshingSettings(true)
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current)
    }
    setSettingsFeedback(null)
    try {
      const res = await api.getDeviceConfig(deviceId, true)
      if (res.settings) {
        if (res.settings.measurement_axis) {
          setMeasurementAxis(res.settings.measurement_axis)
        }
        if (res.settings.accel_range_g) {
          setAccelRangeG(res.settings.accel_range_g)
        }
        if (res.settings.sample_duration_s) {
          setSampleDurationSec(res.settings.sample_duration_s)
        }
        if (res.settings.sample_interval_s) {
          setSampleIntervalSec(res.settings.sample_interval_s)
        }
        showSettingsFeedback({
          type: "success",
          message: `Read live from ${deviceId}: Axis ${res.settings.measurement_axis || "Z"}, Scale ±${res.settings.accel_range_g || 4}g (${res.online ? "Online" : "Cached"}).`,
        }, 3000)
      }
    } catch {
      showSettingsFeedback({
        type: "error",
        message: "Failed to read live sensor settings from broker.",
      }, 3000)
    } finally {
      setRefreshingSettings(false)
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
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current)
      }
      setSettingsFeedback(null)
      setSampleIntervalSec(initialData.sample_interval_sec || 600)
      setSampleDurationSec(initialData.sample_duration_sec || 5)
      setMeasurementAxis(initialData.measurement_axis || "Z")
      setAccelRangeG(initialData.accel_range_g || 4)
      setTriggerModes(parseTriggerModes(initialData.trigger_mode))
      setShowFleetPicker(!initialData.device_id)
      setStateNodeId(initialData.state_node_id || "")
      setStateNodeChannel(initialData.state_node_channel || "ch0")
      setIdleCurrentMin(initialData.idle_current_min ?? 1.5)
      setIdleCurrentMax(initialData.idle_current_max ?? 4.5)
      setIdleDwellSec(initialData.idle_dwell_sec ?? 3.0)
      setCooldownSec(initialData.cooldown_sec ?? 300)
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
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current)
      }
      setSettingsFeedback(null)
      setSampleIntervalSec(600)
      setSampleDurationSec(5)
      setMeasurementAxis("Z")
      setAccelRangeG(4)
      setTriggerModes(["interval"])
      setShowFleetPicker(true)
      setStateNodeId("")
      setStateNodeChannel("ch0")
      setIdleCurrentMin(1.5)
      setIdleCurrentMax(4.5)
      setIdleDwellSec(3.0)
      setCooldownSec(300)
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

    const finalPoint =
      selectedPoint === "Custom / Other" ? customPoint : selectedPoint

    const isInterval = triggerModes.includes("interval")
    const isThreshold = triggerModes.includes("threshold")
    const finalTriggerMode = triggerModes.length > 0 ? triggerModes.join(",") : "interval"

    const payload: any = {
      machine_id: Number(machineId),
      device_id: deviceId || undefined,
      measurement_point: finalPoint,
      ball_circle_diameter: Number(ballDiameter),
      pitch_circle_diameter: Number(pitchDiameter),
      no_of_balls: Number(noOfBalls),
      angle: Number(contactAngle),
      rpm: Number(rpm),
      sample_interval_sec: Number(sampleIntervalSec),
      sample_duration_sec: Number(sampleDurationSec),
      measurement_axis: measurementAxis,
      accel_range_g: Number(accelRangeG),
      trigger_mode: finalTriggerMode,
      state_node_id: isThreshold ? (stateNodeId || undefined) : undefined,
      state_node_channel: isThreshold ? stateNodeChannel : undefined,
      idle_current_min: isThreshold ? Number(idleCurrentMin) : undefined,
      idle_current_max: isThreshold ? Number(idleCurrentMax) : undefined,
      idle_dwell_sec: isThreshold ? Number(idleDwellSec) : undefined,
      cooldown_sec: isThreshold ? Number(cooldownSec) : undefined,
    }

    try {
      await onSave(payload, initialData?.id)

      if (deviceId) {
        try {
          await api.configureDevice(deviceId, {
            accel_range_g: Number(accelRangeG),
            measurement_axis: measurementAxis,
            sample_duration_s: Number(sampleDurationSec),
          })
        } catch (hwErr) {
          console.warn("MQTT hardware sync notice:", hwErr)
        }
      }

      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  const selectedAxisDetail = AXIS_OPTIONS.find((a) => a.id === measurementAxis) || {
    id: measurementAxis,
    label: measurementAxis,
    short: measurementAxis,
    title: measurementAxis,
  }

  const isInterval = triggerModes.includes("interval")
  const isThreshold = triggerModes.includes("threshold")
  const isManual = triggerModes.includes("manual")

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[960px] p-0 overflow-hidden rounded-xl border border-border/70 bg-background shadow-2xl">
        {/* Header - Subtitle removed for clean compact header */}
        <DialogHeader className="px-5 py-3.5 bg-muted/20 border-b border-border/60 flex flex-row items-center justify-between space-y-0">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
              <Radio className="h-4 w-4" />
            </div>
            <DialogTitle className="text-sm font-semibold tracking-tight text-foreground">
              {initialData ? "Edit Sensor Mapping" : "Configure Sensor Mapping"}
            </DialogTitle>
          </div>

          <div className="flex items-center gap-2 mr-6 shrink-0">
            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-background border border-border/70 text-[11px] font-mono text-muted-foreground shadow-2xs">
              <span
                className={`h-2 w-2 rounded-full ${mqttConnected === false ? "bg-amber-500" : "bg-emerald-500 animate-pulse"
                  }`}
              />
              <span>172.18.101.64</span>
            </span>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-stretch">

            {/* ===== LEFT COLUMN: Machine Location & Bearing Kinematics ===== */}
            <div className="flex flex-col gap-3">
              {/* SECTION 1: Checkpoint Target */}
              <div className="p-3.5 rounded-lg border border-border/60 bg-card/40 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between border-b border-border/50 pb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-primary" />
                    1. Checkpoint Target
                  </span>
                  <span className="text-[10px] text-muted-foreground font-medium">Physical Location</span>
                </div>

                <div className="space-y-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-medium text-muted-foreground">Target Machine</Label>
                    <Select
                      value={String(machineId)}
                      onValueChange={(val) => setMachineId(Number(val))}
                    >
                      <SelectTrigger className="h-8 text-xs rounded-md shadow-none bg-background px-3 border-border/70 w-full">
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
                    <Label className="text-[11px] font-medium text-muted-foreground">Measurement Point</Label>
                    <Select value={selectedPoint} onValueChange={setSelectedPoint}>
                      <SelectTrigger className="h-8 text-xs rounded-md shadow-none bg-background px-3 border-border/70 w-full">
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
                        className="h-8 text-xs rounded-md shadow-none bg-background px-3 mt-1.5 border-border/70"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* SECTION 2: Bearing Geometry & Defect Frequencies */}
              <div className="p-3.5 rounded-lg border border-border/60 bg-card/40 shadow-2xs space-y-2.5 flex-1 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between border-b border-border/50 pb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <RotateCw className="h-3.5 w-3.5 text-primary" />
                      2. Bearing Geometry &amp; Kinematics
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground bg-muted/50 px-2 py-0.5 rounded-md border border-border/50">
                      1X = {((rpm || 1500) / 60).toFixed(1)} Hz
                    </span>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-medium text-muted-foreground">Bearing Preset Catalog</Label>
                    <Select
                      value={selectedBearingPreset}
                      onValueChange={handleBearingPresetChange}
                    >
                      <SelectTrigger className="h-8 text-xs rounded-md shadow-none bg-background px-3 border-border/70 w-full">
                        <SelectValue placeholder="Choose bearing preset" />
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

                  {/* 5-parameter compact numerical row - Spinners/arrows removed */}
                  <div className="grid grid-cols-5 gap-1.5 pt-0.5">
                    <div className="space-y-1 text-center">
                      <Label className="text-[10px] font-medium text-muted-foreground block truncate">Balls (N)</Label>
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
                        className="h-7 text-xs font-mono rounded-md shadow-none bg-background px-1 text-center border-border/70 no-spinner [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </div>
                    <div className="space-y-1 text-center">
                      <Label className="text-[10px] font-medium text-muted-foreground block truncate">Ball d (mm)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={ballDiameter}
                        onChange={(e) => {
                          setBallDiameter(parseFloat(e.target.value) || 0)
                          setSelectedBearingPreset("Custom / Other")
                        }}
                        required
                        className="h-7 text-xs font-mono rounded-md shadow-none bg-background px-1 text-center border-border/70 no-spinner [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </div>
                    <div className="space-y-1 text-center">
                      <Label className="text-[10px] font-medium text-muted-foreground block truncate">Pitch D (mm)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={pitchDiameter}
                        onChange={(e) => {
                          setPitchDiameter(parseFloat(e.target.value) || 0)
                          setSelectedBearingPreset("Custom / Other")
                        }}
                        required
                        className="h-7 text-xs font-mono rounded-md shadow-none bg-background px-1 text-center border-border/70 no-spinner [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </div>
                    <div className="space-y-1 text-center">
                      <Label className="text-[10px] font-medium text-muted-foreground block truncate">Angle θ (°)</Label>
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
                        className="h-7 text-xs font-mono rounded-md shadow-none bg-background px-1 text-center border-border/70 no-spinner [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </div>
                    <div className="space-y-1 text-center">
                      <Label className="text-[10px] font-medium text-muted-foreground block truncate">Speed (RPM)</Label>
                      <Input
                        type="number"
                        step="1"
                        value={rpm}
                        onChange={(e) => setRpm(parseInt(e.target.value) || 0)}
                        required
                        className="h-7 text-xs font-mono rounded-md shadow-none bg-background px-1 text-center border-border/70 no-spinner [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Defect Preview: Clean inline harmonic strip */}
                {liveDefects && (
                  <div className="flex items-center justify-between px-3 py-1.5 rounded-md bg-muted/40 border border-border/60 font-mono text-xs">
                    {[
                      { label: "BPFO", desc: "Outer Race", order: liveDefects.bpfo_orders, hz: liveDefects.bpfo_hz },
                      { label: "BPFI", desc: "Inner Race", order: liveDefects.bpfi_orders, hz: liveDefects.bpfi_hz },
                      { label: "BSF", desc: "Ball Spin", order: liveDefects.bsf_orders, hz: liveDefects.bsf_hz },
                      { label: "FTF", desc: "Cage Train", order: liveDefects.ftf_orders, hz: liveDefects.ftf_hz },
                    ].map((item, idx) => (
                      <React.Fragment key={item.label}>
                        {idx > 0 && <span className="text-border/80 select-none text-[10px]">|</span>}
                        <div
                          className="flex items-center gap-1.5"
                          title={`${item.label} (${item.desc}): ${item.order.toFixed(2)}X at ${item.hz.toFixed(0)} Hz`}
                        >
                          <span className="text-[10px] text-muted-foreground font-semibold">{item.label}</span>
                          <span className="text-[11px] font-bold text-foreground">
                            {item.order.toFixed(2)}<span className="text-[10px] text-primary font-normal">x</span>
                          </span>
                          <span className="text-[10px] text-muted-foreground font-normal">
                            {item.hz.toFixed(0)}Hz
                          </span>
                        </div>
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* ===== RIGHT COLUMN: Sensor & Hardware + Trigger Strategy ===== */}
            <div className="flex flex-col gap-3">
              {/* CARD 1: Sensor & Hardware Settings */}
              <div className="p-3.5 rounded-lg border border-border/60 bg-card/40 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between border-b border-border/50 pb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 font-sans">
                      <Radio className="h-3.5 w-3.5 text-primary" />
                      3. Sensor &amp; Hardware
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {deviceId && (
                      <button
                        type="button"
                        onClick={handleRefreshSensorSettings}
                        disabled={refreshingSettings}
                        title="Sync live settings from sensor over MQTT"
                        className="inline-flex items-center gap-1.5 text-[10px] font-medium text-primary hover:text-primary/80 transition-colors cursor-pointer disabled:opacity-50 font-sans"
                      >
                        <RefreshCw className={`h-2.5 w-2.5 ${refreshingSettings ? "animate-spin" : ""}`} />
                        <span>{refreshingSettings ? "Syncing..." : "Refresh"}</span>
                      </button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowFleetPicker((prev) => !prev)}
                      className="h-6 px-2 text-[10px] gap-1 rounded-md border-border/70 text-muted-foreground hover:text-foreground cursor-pointer font-sans"
                    >
                      <span>{showFleetPicker ? "Close Fleet" : deviceId ? "Change Sensor" : "Pick Sensor"}</span>
                    </Button>
                  </div>
                </div>

                {/* Settings feedback banner */}
                {settingsFeedback && (
                  <div
                    className={`p-1.5 px-2.5 rounded-md text-[10px] flex items-center gap-2 font-sans ${settingsFeedback.type === "success"
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20"
                      : "bg-destructive/10 text-destructive border border-destructive/20"
                      }`}
                  >
                    {settingsFeedback.type === "success" ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                    ) : (
                      <AlertCircle className="h-3 w-3 shrink-0" />
                    )}
                    <span className="truncate">{settingsFeedback.message}</span>
                  </div>
                )}

                {/* Already Setup Sensor Display */}
                {deviceId ? (
                  <div className="p-2.5 rounded-md border border-border/70 bg-background/80 shadow-2xs flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="relative flex h-2.5 w-2.5 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-sans text-xs font-semibold text-foreground tracking-tight">
                            {deviceId}
                          </span>
                          {availableDevices.find((d) => d.device_id === deviceId)?.ip && (
                            <span className="text-[10px] font-mono tabular-nums text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded border border-border/40">
                              {availableDevices.find((d) => d.device_id === deviceId)?.ip}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {availableDevices.find((d) => d.device_id === deviceId)?.rssi != null && (
                        <span className="text-[10px] font-mono tabular-nums text-muted-foreground flex items-center gap-1">
                          <Wifi className="h-2.5 w-2.5 text-emerald-500" />
                          <span>{availableDevices.find((d) => d.device_id === deviceId)?.rssi} dBm</span>
                        </span>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleTestConnection}
                        disabled={testingConnection}
                        title="Ping sensor node over MQTT"
                        className={`h-5 px-1.5 text-[9.5px] gap-1 rounded border border-border/50 hover:bg-muted font-mono shadow-none cursor-pointer ${testResult && testResult.status === "connected"
                          ? "text-emerald-600 dark:text-emerald-400 border-emerald-500/40 bg-emerald-500/10 font-bold"
                          : ""
                          }`}
                      >
                        <Wifi className={`h-2 w-2 ${testingConnection ? "animate-pulse text-primary" : ""}`} />
                        <span>
                          {testingConnection
                            ? "..."
                            : testResult && testResult.status === "connected"
                              ? `${testResult.latency_ms}ms`
                              : "Ping"}
                        </span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="p-2.5 rounded-md border border-amber-500/30 bg-amber-500/5 text-xs text-amber-700 dark:text-amber-400 font-sans flex items-center justify-between">
                    <span>No sensor node assigned. Select one from the fleet below.</span>
                  </div>
                )}

                {/* Collapsible Fleet Discovery List */}
                {(showFleetPicker || !deviceId) && (
                  <div className="p-2.5 rounded-md border border-border/60 bg-muted/20 space-y-2 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-semibold text-muted-foreground flex items-center gap-1.5 font-sans">
                        <Radio className="h-3 w-3 text-primary" />
                        Select Sensor Node ({displayedDevices.length})
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleScanDiscovery}
                        disabled={scanning}
                        className="h-5 px-2 text-[9.5px] gap-1 rounded border-border/70 font-sans shadow-none cursor-pointer"
                      >
                        <RefreshCw className={`h-2 w-2 ${scanning ? "animate-spin text-primary" : ""}`} />
                        <span>{scanning ? "Scanning..." : "Scan Fleet"}</span>
                      </Button>
                    </div>

                    <div className="space-y-1 max-h-[140px] overflow-y-auto pr-1 custom-scrollbar">
                      {displayedDevices.length === 0 && !scanning ? (
                        <div className="py-3 px-2 text-center rounded border border-border/50 bg-background/50 text-muted-foreground text-xs font-sans">
                          <WifiOff className="h-3.5 w-3.5 mx-auto mb-1 opacity-40" />
                          <p className="font-medium text-foreground text-[11px]">No active sensors discovered</p>
                          <p className="text-[10px] mt-0.5 text-muted-foreground">
                            Click &ldquo;Scan Fleet&rdquo; to discover wireless sensors on MQTT.
                          </p>
                        </div>
                      ) : scanning ? (
                        <div className="py-3 px-2 text-center rounded border border-border/50 bg-background/50 flex items-center justify-center gap-2 text-xs text-muted-foreground font-mono">
                          <RefreshCw className="h-3 w-3 animate-spin text-primary" />
                          <span className="text-[10.5px]">Scanning for online sensor nodes...</span>
                        </div>
                      ) : (
                        displayedDevices.map((dev) => {
                          const isSelected = deviceId === dev.device_id
                          return (
                            <div
                              key={dev.device_id}
                              onClick={() => {
                                setDeviceId(dev.device_id)
                                setTestResult(null)
                              }}
                              className={`px-2 py-1.5 rounded border transition-all cursor-pointer flex items-center justify-between gap-2 text-xs ${isSelected
                                ? "bg-primary/10 border-primary/60 text-foreground ring-1 ring-primary/30"
                                : "bg-background/80 hover:bg-muted/40 border-border/60 text-muted-foreground hover:text-foreground"
                                }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <div
                                  className={`h-3 w-3 rounded-full border flex items-center justify-center shrink-0 transition-all ${isSelected
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : "border-muted-foreground/40 bg-transparent"
                                    }`}
                                >
                                  {isSelected && <div className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />}
                                </div>
                                <span className="font-sans text-xs font-semibold text-foreground whitespace-nowrap">
                                  {dev.device_id}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                                {dev.ip && (
                                  <span className="text-[9.5px] font-mono tabular-nums text-muted-foreground bg-muted/50 px-1 py-0.5 rounded border border-border/40">
                                    {dev.ip}
                                  </span>
                                )}
                                {dev.rssi != null && dev.rssi !== 0 && (
                                  <span className="text-[9.5px] font-mono tabular-nums text-muted-foreground flex items-center gap-0.5">
                                    <Wifi className="h-2 w-2 text-emerald-500" />
                                    <span>{dev.rssi} dBm</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          )
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* Sensor Hardware Configuration: Axis & Scale Range */}
                <div className="space-y-2 pt-1 border-t border-border/50">
                  <div className="grid grid-cols-2 gap-2">
                    {/* Measurement Axis */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label className="text-[11px] font-medium text-muted-foreground font-sans">Measurement Axis</Label>
                        <span className="text-[10px] font-mono text-primary font-medium">
                          {selectedAxisDetail.label}
                        </span>
                      </div>
                      <div className="flex h-7 rounded-md bg-muted/60 dark:bg-muted/40 p-0.5 border border-border/60">
                        {AXIS_OPTIONS.map((opt) => {
                          const isActive = measurementAxis === opt.id
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              title={opt.title}
                              onClick={() => setMeasurementAxis(opt.id)}
                              className={`flex-1 text-[10.5px] rounded transition-all font-sans font-medium flex items-center justify-center cursor-pointer ${isActive
                                ? "bg-background text-foreground shadow-2xs font-semibold ring-1 ring-border/80"
                                : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                              {opt.short}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Scale Range */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label className="text-[11px] font-medium text-muted-foreground font-sans">Scale Range</Label>
                        <span className="text-[10px] font-mono text-primary font-medium">
                          {SENSITIVITY_BY_RANGE[accelRangeG] || ""}
                        </span>
                      </div>
                      <div className="flex h-7 rounded-md bg-muted/60 dark:bg-muted/40 p-0.5 border border-border/60 font-mono">
                        {[
                          { val: 2, label: "±2g" },
                          { val: 4, label: "±4g" },
                          { val: 8, label: "±8g" },
                          { val: 16, label: "±16g" },
                        ].map((opt) => {
                          const isActive = accelRangeG === opt.val
                          return (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => setAccelRangeG(opt.val)}
                              className={`flex-1 text-[11px] rounded transition-all font-medium flex items-center justify-center cursor-pointer ${isActive
                                ? "bg-background text-foreground shadow-2xs font-bold ring-1 ring-border/80"
                                : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                              {opt.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* CARD 2: Trigger Strategy */}
              <div className="p-3.5 rounded-lg border border-border/60 bg-card/40 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between border-b border-border/50 pb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 font-sans">
                    <Zap className="h-3.5 w-3.5 text-amber-500" />
                    4. Trigger Strategy
                  </span>
                  <span className="text-[10px] font-sans px-2 py-0.5 rounded-md bg-muted/60 text-muted-foreground font-medium">
                    {triggerModes.length === 0
                      ? "No strategy active"
                      : `${triggerModes.length} active`}
                  </span>
                </div>

                <div className="space-y-2">
                  {/* 1. Periodic Interval Strategy */}
                  <div
                    className={`rounded-md border transition-all duration-150 ${isInterval
                      ? "border-primary/40 bg-background/90 shadow-2xs"
                      : "border-border/50 bg-muted/20 hover:bg-muted/30"
                      }`}
                  >
                    <div
                      onClick={() => toggleTriggerMode("interval")}
                      className="flex items-center justify-between p-2 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`h-6 w-6 rounded-md flex items-center justify-center shrink-0 ${isInterval ? "bg-primary/10 text-primary" : "bg-muted/50 text-muted-foreground"
                            }`}
                        >
                          <Clock className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-foreground font-sans">Periodic Interval</span>
                            {isInterval ? (
                              <span className="text-[10px] font-mono text-primary font-medium">
                                Every {sampleIntervalSec >= 60 ? `${sampleIntervalSec / 60}m` : `${sampleIntervalSec}s`} · {sampleDurationSec}s
                              </span>
                            ) : (
                              <span className="text-[10px] text-muted-foreground font-sans">Off</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <ToggleSwitch
                        checked={isInterval}
                        onChange={() => toggleTriggerMode("interval")}
                      />
                    </div>

                    {isInterval && (
                      <div className="px-2.5 pb-2.5 pt-1 space-y-2 border-t border-border/40 animate-in fade-in duration-150">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[10.5px] font-medium text-muted-foreground font-sans">Sample Interval</Label>
                            <Select
                              value={String(sampleIntervalSec)}
                              onValueChange={(val) => setSampleIntervalSec(Number(val))}
                            >
                              <SelectTrigger className="h-7 text-xs rounded-md shadow-none bg-background px-2.5 border-border/70 w-full font-sans">
                                <SelectValue placeholder="Select interval" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="60" className="text-xs font-sans">1 min</SelectItem>
                                <SelectItem value="300" className="text-xs font-sans">5 mins</SelectItem>
                                <SelectItem value="600" className="text-xs font-sans">10 mins</SelectItem>
                                <SelectItem value="900" className="text-xs font-sans">15 mins</SelectItem>
                                <SelectItem value="1800" className="text-xs font-sans">30 mins</SelectItem>
                                <SelectItem value="3600" className="text-xs font-sans">1 hour</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[10.5px] font-medium text-muted-foreground font-sans">Burst Duration</Label>
                            <Select
                              value={String(sampleDurationSec)}
                              onValueChange={(val) => setSampleDurationSec(Number(val))}
                            >
                              <SelectTrigger className="h-7 text-xs rounded-md shadow-none bg-background px-2.5 border-border/70 w-full font-sans">
                                <SelectValue placeholder="Select duration" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="3" className="text-xs font-sans">3 sec</SelectItem>
                                <SelectItem value="5" className="text-xs font-sans">5 sec</SelectItem>
                                <SelectItem value="10" className="text-xs font-sans">10 sec</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <p className="text-[9.5px] text-muted-foreground leading-tight font-sans">
                          Captures a {sampleDurationSec}s vibration recording every {sampleIntervalSec >= 60 ? `${sampleIntervalSec / 60}m` : `${sampleIntervalSec}s`}.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* 2. Idle Dry-Run (State Node CT) Strategy */}
                  <div
                    className={`rounded-md border transition-all duration-150 ${isThreshold
                      ? "border-amber-500/40 bg-background/90 shadow-2xs"
                      : "border-border/50 bg-muted/20 hover:bg-muted/30"
                      }`}
                  >
                    <div
                      onClick={() => toggleTriggerMode("threshold")}
                      className="flex items-center justify-between p-2 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`h-6 w-6 rounded-md flex items-center justify-center shrink-0 ${isThreshold ? "bg-amber-500/10 text-amber-500" : "bg-muted/50 text-muted-foreground"
                            }`}
                        >
                          <Zap className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-foreground font-sans">Idle Dry-Run (Current CT)</span>
                            {isThreshold ? (
                              <span className="text-[10px] font-mono text-amber-700 dark:text-amber-400 font-medium">
                                {idleCurrentMin}A – {idleCurrentMax}A
                              </span>
                            ) : (
                              <span className="text-[10px] text-muted-foreground font-sans">Off</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <ToggleSwitch
                        checked={isThreshold}
                        onChange={() => toggleTriggerMode("threshold")}
                      />
                    </div>

                    {isThreshold && (
                      <div className="px-2.5 pb-2.5 pt-1 space-y-2 border-t border-border/40 animate-in fade-in duration-150">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[10.5px] font-medium text-muted-foreground font-sans">
                              Mapped State Node (CT)
                            </Label>
                            <Select
                              value={stateNodeId}
                              onValueChange={(val) => setStateNodeId(val)}
                            >
                              <SelectTrigger className="h-7 text-xs rounded-md shadow-none bg-background px-2 border-border/70 w-full font-sans">
                                <SelectValue placeholder="Select State Node..." />
                              </SelectTrigger>
                              <SelectContent>
                                {availableStateNodes.map((sn) => (
                                  <SelectItem key={sn.device_id} value={sn.device_id} className="text-xs font-sans">
                                    {sn.device_id} ({sn.is_online ? "Online" : "Offline"})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[10.5px] font-medium text-muted-foreground font-sans">
                              Current Channel
                            </Label>
                            <Select
                              value={stateNodeChannel}
                              onValueChange={(val) => setStateNodeChannel(val)}
                            >
                              <SelectTrigger className="h-7 text-xs rounded-md shadow-none bg-background px-2 border-border/70 w-full font-sans">
                                <SelectValue placeholder="Channel" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="ch0" className="text-xs font-sans">CH0 (GPIO 1)</SelectItem>
                                <SelectItem value="ch1" className="text-xs font-sans">CH1 (GPIO 2)</SelectItem>
                                <SelectItem value="ch2" className="text-xs font-sans">CH2 (GPIO 3)</SelectItem>
                                <SelectItem value="ch3" className="text-xs font-sans">CH3 (GPIO 4)</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                          <div className="space-y-0.5">
                            <Label className="text-[9.5px] font-medium text-muted-foreground font-sans">Min (A)</Label>
                            <Input
                              type="number"
                              step={0.1}
                              value={idleCurrentMin}
                              onChange={(e) => setIdleCurrentMin(parseFloat(e.target.value) || 0)}
                              className="h-6 text-[11px] font-mono px-1.5 rounded bg-background"
                            />
                          </div>
                          <div className="space-y-0.5">
                            <Label className="text-[9.5px] font-medium text-muted-foreground font-sans">Max (A)</Label>
                            <Input
                              type="number"
                              step={0.1}
                              value={idleCurrentMax}
                              onChange={(e) => setIdleCurrentMax(parseFloat(e.target.value) || 0)}
                              className="h-6 text-[11px] font-mono px-1.5 rounded bg-background"
                            />
                          </div>
                          <div className="space-y-0.5">
                            <Label className="text-[9.5px] font-medium text-muted-foreground font-sans">Dwell (s)</Label>
                            <Input
                              type="number"
                              step={0.5}
                              value={idleDwellSec}
                              onChange={(e) => setIdleDwellSec(parseFloat(e.target.value) || 0)}
                              className="h-6 text-[11px] font-mono px-1.5 rounded bg-background"
                            />
                          </div>
                          <div className="space-y-0.5">
                            <Label className="text-[9.5px] font-medium text-muted-foreground font-sans">Cooldown (s)</Label>
                            <Input
                              type="number"
                              step={10}
                              value={cooldownSec}
                              onChange={(e) => setCooldownSec(parseInt(e.target.value) || 0)}
                              className="h-6 text-[11px] font-mono px-1.5 rounded bg-background"
                            />
                          </div>
                        </div>
                        <p className="text-[9.5px] text-muted-foreground leading-tight font-sans">
                          Triggers when spindle current stays between {idleCurrentMin}A – {idleCurrentMax}A for {idleDwellSec}s.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* 3. Manual On-Demand Strategy */}
                  <div
                    className={`rounded-md border transition-all duration-150 ${isManual
                      ? "border-sky-500/40 bg-background/90 shadow-2xs"
                      : "border-border/50 bg-muted/20 hover:bg-muted/30"
                      }`}
                  >
                    <div
                      onClick={() => toggleTriggerMode("manual")}
                      className="flex items-center justify-between p-2 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`h-6 w-6 rounded-md flex items-center justify-center shrink-0 ${isManual ? "bg-sky-500/10 text-sky-500" : "bg-muted/50 text-muted-foreground"
                            }`}
                        >
                          <Radio className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-foreground font-sans">Manual On-Demand</span>
                            {isManual ? (
                              <span className="text-[10px] text-sky-600 dark:text-sky-400 font-sans font-medium">Active</span>
                            ) : (
                              <span className="text-[10px] text-muted-foreground font-sans">Off</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <ToggleSwitch
                        checked={isManual}
                        onChange={() => toggleTriggerMode("manual")}
                      />
                    </div>

                    {isManual && (
                      <div className="px-2.5 pb-2 pt-0.5 border-t border-border/40 animate-in fade-in duration-150">
                        <p className="text-[10px] text-muted-foreground font-sans">
                          Workstation operators can trigger vibration recordings on demand anytime from the dashboard.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Warning if no trigger mode is selected */}
                {triggerModes.length === 0 && (
                  <div className="p-2 rounded-md border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-400 flex items-center gap-2 font-sans">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>Please enable at least one trigger strategy so the sensor collects data.</span>
                  </div>
                )}
              </div>
            </div>

          </div>

          {/* Dialog Footer - Aligned to Right */}
          <DialogFooter className="pt-3 border-t border-border/60 flex flex-row items-center justify-end gap-2.5 sm:justify-end w-full">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
              className="text-xs font-medium rounded-md h-8 px-4 border-border/70 shadow-none hover:bg-muted cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="text-xs font-semibold rounded-md h-8 px-5 shadow-xs bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer"
            >
              {submitting ? "Saving..." : initialData ? "Update Mapping" : "Save Mapping"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
