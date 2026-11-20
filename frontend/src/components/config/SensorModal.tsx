import React, { useState, useEffect, useMemo, useRef, useCallback } from "react"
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
  WifiOff,
  Clock,
  Check,
  Zap,
  X,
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

  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "success" | "error">("idle")
  const [saveConfirmation, setSaveConfirmation] = useState<string | null>(null)
  const saveConfirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [bearingModel, setBearingModel] = useState<string>("SKF 6205")
  const [noOfBalls, setNoOfBalls] = useState<number>(9)
  const [ballDiameter, setBallDiameter] = useState<number>(7.94)
  const [pitchDiameter, setPitchDiameter] = useState<number>(39.04)
  const [contactAngle, setContactAngle] = useState<number>(0.0)
  const [rpm, setRpm] = useState<number>(1480)
  const [showBearing, setShowBearing] = useState<boolean>(false)

  // Sampling schedule & hardware parameters
  const [sampleIntervalSec, setSampleIntervalSec] = useState<number>(initialData?.sample_interval_sec || 600)
  const [sampleDurationSec, setSampleDurationSec] = useState<number>(initialData?.sample_duration_sec || 5)
  const [measurementAxis, setMeasurementAxis] = useState<string>(initialData?.measurement_axis || "ALL")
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
  const [activeTab, setActiveTab] = useState<"target" | "hardware" | "triggers">("target")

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
  const [idleCurrent, setIdleCurrent] = useState<number>(
    initialData?.idle_current ?? (initialData?.idle_current_min && initialData?.idle_current_max ? Number(((initialData.idle_current_min + initialData.idle_current_max) / 2).toFixed(2)) : 3.0)
  )
  const [idleTolerancePct, setIdleTolerancePct] = useState<number>(initialData?.idle_tolerance_pct ?? 10.0)
  const [idleDwellSec, setIdleDwellSec] = useState<number>(initialData?.idle_dwell_sec ?? 3.0)
  const [idleDurationSec, setIdleDurationSec] = useState<number>(initialData?.idle_duration_sec ?? (initialData?.sample_duration_sec ?? 5))
  const [availableStateNodes, setAvailableStateNodes] = useState<any[]>([])

  const selectedStateNode = useMemo(() => {
    return availableStateNodes.find((n) => n.device_id === stateNodeId) || null
  }, [availableStateNodes, stateNodeId])

  const handleSelectStateNode = (nodeId: string) => {
    setStateNodeId(nodeId)
    const node = availableStateNodes.find((n) => n.device_id === nodeId)
    const ch = stateNodeChannel.toLowerCase().trim()
    const chIdle = node?.channels_config?.[ch]?.idle_threshold
    if (chIdle != null && Number.isFinite(Number(chIdle)) && Number(chIdle) > 0) {
      setIdleCurrent(Number(chIdle))
    }
  }

  const handleSelectStateNodeChannel = (channel: string) => {
    setStateNodeChannel(channel)
    const ch = channel.toLowerCase().trim()
    const chIdle = selectedStateNode?.channels_config?.[ch]?.idle_threshold
    if (chIdle != null && Number.isFinite(Number(chIdle)) && Number(chIdle) > 0) {
      setIdleCurrent(Number(chIdle))
    }
  }

  const idleCalculatedMin = useMemo(() => {
    return Math.max(0, Number((idleCurrent * (1 - idleTolerancePct / 100)).toFixed(2)))
  }, [idleCurrent, idleTolerancePct])

  const idleCalculatedMax = useMemo(() => {
    return Number((idleCurrent * (1 + idleTolerancePct / 100)).toFixed(2))
  }, [idleCurrent, idleTolerancePct])

  const [refreshingSettings, setRefreshingSettings] = useState<boolean>(false)
  const [settingsFeedback, setSettingsFeedback] = useState<{
    type: "success" | "error" | "info"
    message: string
  } | null>(null)
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Floating popup error for MQTT & node communication failures
  const [popError, setPopError] = useState<string | null>(null)
  const popErrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [brokerAddress, setBrokerAddress] = useState<string>("172.18.101.64:1883")

  const triggerPopError = useCallback((msg: string, durationMs = 4500) => {
    if (popErrorTimerRef.current) {
      clearTimeout(popErrorTimerRef.current)
    }
    setPopError(msg)
    popErrorTimerRef.current = setTimeout(() => {
      setPopError(null)
      popErrorTimerRef.current = null
    }, durationMs)
  }, [])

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
      if (popErrorTimerRef.current) {
        clearTimeout(popErrorTimerRef.current)
      }
      if (saveConfirmTimerRef.current) {
        clearTimeout(saveConfirmTimerRef.current)
      }
    }
  }, [])

  const [submitting, setSubmitting] = useState(false)

  // Check MQTT broker reachability
  const checkMqttStatus = useCallback(async (): Promise<boolean> => {
    try {
      const settings = await api.getBrokerSettings()
      if (settings?.broker) {
        setBrokerAddress(`${settings.broker}:${settings.port || 1883}`)
      }
      const isUp = Boolean(settings?.connected && (settings?.socket_open ?? true))
      setMqttConnected(isUp)
      return isUp
    } catch {
      setMqttConnected(false)
      return false
    }
  }, [])

  const displayedDevices = useMemo(() => {
    const list = [...availableDevices]
    if (deviceId && !list.some((d) => d.device_id === deviceId)) {
      list.unshift({
        device_id: deviceId,
        state: mqttConnected === false ? "OFFLINE" : "ONLINE",
        ip: "10.42.0.64",
        online: mqttConnected !== false,
        rssi: mqttConnected !== false ? -53 : undefined,
      } as any)
    }
    return list
  }, [availableDevices, deviceId, mqttConnected])

  const currentDeviceNode = useMemo(() => {
    return availableDevices.find((d) => d.device_id === deviceId)
  }, [availableDevices, deviceId])

  const isSensorOnline = useMemo(() => {
    if (mqttConnected === false) return false
    if (testResult) {
      return testResult.status === "connected" && testResult.state !== "OFFLINE"
    }
    if (!currentDeviceNode) return false
    return (
      currentDeviceNode.state === "ONLINE" ||
      currentDeviceNode.state === "ACTIVE" ||
      Boolean(currentDeviceNode.online)
    )
  }, [mqttConnected, testResult, currentDeviceNode])

  // Load available devices, state nodes, and auto-sync settings when modal opens
  useEffect(() => {
    if (isOpen) {
      checkMqttStatus().then((isMqttUp) => {
        loadAvailableDevices(isMqttUp)
      })
      api.getStateNodes().then((res) => setAvailableStateNodes(res || [])).catch(() => { })
      // Auto-sync sensor settings if a device is already assigned
      if (initialData?.device_id) {
        handleRefreshSensorSettings()
      }
    } else {
      setPopError(null)
      if (popErrorTimerRef.current) {
        clearTimeout(popErrorTimerRef.current)
        popErrorTimerRef.current = null
      }
    }
  }, [isOpen, checkMqttStatus])

  const loadAvailableDevices = async (isMqttUp?: boolean) => {
    try {
      const devs = await api.getAvailableDevices(initialData?.id)
      if (initialData?.device_id && !devs.some((d) => d.device_id === initialData.device_id)) {
        devs.unshift({
          device_id: initialData.device_id,
          state: isMqttUp === false ? "OFFLINE" : "ONLINE",
          ip: "10.42.0.64",
          rssi: isMqttUp === false ? undefined : -53,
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
      const isUp = await checkMqttStatus()
      if (!isUp) {
        triggerPopError(`MQTT broker (${brokerAddress}) is unreachable. Cannot discover nodes on the network.`)
      }
      const res = await api.discoverDevices(3.0)
      setMqttConnected(res.mqtt_connected ?? isUp)

      const devs = await api.getAvailableDevices(initialData?.id)
      if (initialData?.device_id && !devs.some((d) => d.device_id === initialData.device_id)) {
        devs.unshift({
          device_id: initialData.device_id,
          state: isUp ? "ONLINE" : "OFFLINE",
          ip: "10.42.0.64",
          rssi: isUp ? -53 : undefined,
          battery_v: 3.7,
        })
      }
      setAvailableDevices(devs)
      setScanDone(true)
    } catch (err) {
      console.error("Discovery scan error:", err)
      triggerPopError(`MQTT broker error during scan: ${err instanceof Error ? err.message : String(err)}`)
      setScanDone(true)
    } finally {
      setScanning(false)
    }
  }

  const handleTestConnection = async () => {
    if (!deviceId) return
    setTestingConnection(true)
    try {
      const isUp = await checkMqttStatus()
      if (!isUp) {
        triggerPopError(`MQTT broker is unreachable (${brokerAddress}). Cannot ping sensor node.`)
        setTestResult({
          status: "error",
          device_id: deviceId,
          latency_ms: 0,
          battery_v: 0,
          battery_percent: 0,
          rssi: 0,
          signal_quality: "Broker Unreachable",
          message: `MQTT broker (${brokerAddress}) is unreachable. Cannot ping node '${deviceId}'.`,
        })
        return
      }

      const res = await api.testDeviceConnection(deviceId)
      setTestResult(res)
      if (res.status === "error" || res.mqtt_connected === false) {
        triggerPopError(res.message || `MQTT broker is unreachable (${brokerAddress}). Cannot ping node '${deviceId}'.`)
      }
    } catch {
      triggerPopError(`MQTT broker is unreachable (${brokerAddress}). Unable to ping node '${deviceId}'.`)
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

  const handleChangeDeviceClick = async () => {
    const isUp = await checkMqttStatus()
    if (!isUp) {
      triggerPopError(`MQTT broker is unreachable (${brokerAddress}). Cannot discover or change sensor nodes.`)
      return
    }
    setShowFleetPicker(true)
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

  const handleBearingModelChange = (val: string) => {
    setBearingModel(val)
    const normalized = val.trim().toLowerCase()
    const preset = BEARING_PRESETS.find(
      (b) =>
        b.name.toLowerCase() === normalized ||
        b.name.toLowerCase().startsWith(normalized) ||
        normalized.includes(b.name.toLowerCase().split(" ")[1] || "")
    )
    if (preset && normalized.length >= 4) {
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
      setSaveConfirmation(null)
      setSaveStatus("idle")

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
      setShowBearing(initialData.no_of_balls != null || initialData.ball_circle_diameter != null || initialData.rpm != null)

      const match = BEARING_PRESETS.find(
        (b) =>
          b.no_of_balls === initialData.no_of_balls &&
          Math.abs(b.ball_circle_diameter - (initialData.ball_circle_diameter || 0)) < 0.1 &&
          Math.abs(b.pitch_circle_diameter - (initialData.pitch_circle_diameter || 0)) < 0.5
      )
      if (match) {
        setBearingModel(match.name)
      } else {
        setBearingModel(initialData.no_of_balls ? "Custom Bearing" : "")
      }

      setTestResult(null)
      setScanDone(false)
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current)
      }
      setSettingsFeedback(null)
      setSampleIntervalSec(initialData.sample_interval_sec || 600)
      setSampleDurationSec(initialData.sample_duration_sec || 5)
      setMeasurementAxis(initialData.measurement_axis || "ALL")
      setAccelRangeG(initialData.accel_range_g || 4)
      setTriggerModes(parseTriggerModes(initialData.trigger_mode))
      setShowFleetPicker(!initialData.device_id)
      setStateNodeId(initialData.state_node_id || "")
      setStateNodeChannel(initialData.state_node_channel || "ch0")
      const initCurrent = initialData.idle_current ?? (
        initialData.idle_current_min && initialData.idle_current_max
          ? Number(((initialData.idle_current_min + initialData.idle_current_max) / 2).toFixed(2))
          : 3.0
      )
      setIdleCurrent(initCurrent)
      setIdleTolerancePct(initialData.idle_tolerance_pct ?? 10.0)
      setIdleDwellSec(initialData.idle_dwell_sec ?? 3.0)
      setIdleDurationSec(initialData.idle_duration_sec ?? (initialData.sample_duration_sec ?? 5))
    } else {
      setMachineId(preselectedMachineId || (machines[0]?.id ?? 1))
      setDeviceId("")
      setSelectedPoint("Spindle DE (Drive End)")
      setCustomPoint("")
      setSaveConfirmation(null)
      setSaveStatus("idle")

      const defaultPreset = BEARING_PRESETS[0]
      setBearingModel(defaultPreset.name)
      setNoOfBalls(defaultPreset.no_of_balls)
      setBallDiameter(defaultPreset.ball_circle_diameter)
      setPitchDiameter(defaultPreset.pitch_circle_diameter)
      setContactAngle(defaultPreset.angle)
      setRpm(1480)
      setShowBearing(false)
      setTestResult(null)
      setScanDone(false)
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current)
      }
      setSettingsFeedback(null)
      setSampleIntervalSec(600)
      setSampleDurationSec(5)
      setMeasurementAxis("ALL")
      setAccelRangeG(4)
      setTriggerModes(["interval"])
      setShowFleetPicker(true)
      setStateNodeId("")
      setStateNodeChannel("ch0")
      setIdleCurrent(3.0)
      setIdleTolerancePct(10.0)
      setIdleDwellSec(3.0)
      setIdleDurationSec(5)
    }
  }, [initialData, preselectedMachineId, isOpen, machines])

  const liveDefects = useMemo(() => {
    if (
      !showBearing ||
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
  }, [showBearing, noOfBalls, ballDiameter, pitchDiameter, contactAngle, rpm])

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
      ball_circle_diameter: showBearing ? Number(ballDiameter) : null,
      pitch_circle_diameter: showBearing ? Number(pitchDiameter) : null,
      no_of_balls: showBearing ? Number(noOfBalls) : null,
      angle: showBearing ? Number(contactAngle) : null,
      rpm: showBearing ? Number(rpm) : null,
      sample_interval_sec: Number(sampleIntervalSec),
      sample_duration_sec: Number(sampleDurationSec),
      measurement_axis: measurementAxis,
      accel_range_g: Number(accelRangeG),
      trigger_mode: finalTriggerMode,
      state_node_id: isThreshold ? (stateNodeId || undefined) : undefined,
      state_node_channel: isThreshold ? stateNodeChannel : undefined,
      idle_current: isThreshold ? Number(idleCurrent) : undefined,
      idle_tolerance_pct: isThreshold ? Number(idleTolerancePct) : undefined,
      idle_dwell_sec: isThreshold ? Number(idleDwellSec) : undefined,
      idle_duration_sec: isThreshold ? Number(idleDurationSec) : undefined,
      idle_current_min: isThreshold ? idleCalculatedMin : undefined,
      idle_current_max: isThreshold ? idleCalculatedMax : undefined,
    }

    try {
      setSaveStatus("saving")
      await onSave(payload, initialData?.id)

      if (deviceId) {
        try {
          await api.configureDevice(deviceId, {
            accel_range_g: Number(accelRangeG),
            measurement_axis: measurementAxis,
            sample_duration_s: Number(sampleDurationSec),
            sample_interval_s: Number(sampleIntervalSec),
          })
        } catch (hwErr) {
          console.warn("MQTT hardware sync notice:", hwErr)
        }
      }

      setSaveStatus("success")
      const intervalText = Number(sampleIntervalSec) >= 60
        ? `${Math.round(Number(sampleIntervalSec) / 60)} min`
        : `${sampleIntervalSec}s`
      setSaveConfirmation(`✓ Configuration & Trigger Strategy Saved! (Interval: ${intervalText}, Burst: ${sampleDurationSec}s)`)

      if (saveConfirmTimerRef.current) {
        clearTimeout(saveConfirmTimerRef.current)
      }
      saveConfirmTimerRef.current = setTimeout(() => {
        onClose()
      }, 1200)
    } catch (err: any) {
      setSaveStatus("error")
      setPopError(err?.message || "Failed to save sensor mapping and trigger strategy.")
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

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[800px] gap-0 p-0 overflow-hidden border-0 bg-white dark:bg-zinc-950 shadow-2xl sm:rounded-xl">
        {/* Floating Success Confirmation Banner */}
        {saveConfirmation && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 max-w-[92%] w-auto animate-in fade-in slide-in-from-top-2 duration-200 pointer-events-auto">
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-sans shadow-2xl border bg-emerald-950/95 text-emerald-200 border-emerald-500/50 backdrop-blur-md">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span className="font-semibold text-xs leading-snug">{saveConfirmation}</span>
            </div>
          </div>
        )}

        {/* Floating Pop Error Banner */}
        {popError && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 max-w-[92%] w-auto animate-in fade-in slide-in-from-top-2 duration-200 pointer-events-auto">
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-sans shadow-2xl border bg-rose-950/95 text-rose-200 border-rose-500/50 backdrop-blur-md">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span className="font-medium text-xs leading-snug">{popError}</span>
              <button
                type="button"
                onClick={() => setPopError(null)}
                className="text-rose-400 hover:text-white p-0.5 rounded cursor-pointer ml-1"
                aria-label="Dismiss error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Header */}
        <DialogHeader className="px-5 py-3.5 bg-white dark:bg-zinc-950 border-b border-slate-100 dark:border-zinc-800/80 flex flex-row items-center justify-between space-y-0">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-primary shrink-0" />
            <DialogTitle className="text-sm font-semibold tracking-tight text-foreground font-sans">
              {initialData ? "Edit Sensor Mapping" : "Configure Sensor Mapping"}
            </DialogTitle>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-[480px] max-h-[70vh]">
          <div className="flex-1 flex overflow-hidden">
            {/* Left Sidebar Navigation */}
            <div className="w-44 shrink-0 border-r border-slate-100 dark:border-zinc-800/80 bg-slate-50/50 dark:bg-zinc-900/30 p-2 select-none">
              <div className="space-y-1">
                <div className="px-3 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 font-sans">
                  Configuration
                </div>

                {[
                  { id: "target", label: "Target & Bearing" },
                  { id: "hardware", label: "Sensor" },
                  { id: "triggers", label: "Trigger Strategy" },
                ].map((tab) => {
                  const isActive = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id as any)}
                      className={`w-full text-left px-3 py-2 rounded-md text-xs transition-colors cursor-pointer font-sans ${isActive
                          ? "bg-white dark:bg-zinc-800/80 text-foreground font-semibold shadow-sm border border-slate-100 dark:border-zinc-700/50"
                          : "text-muted-foreground hover:text-foreground hover:bg-slate-100/50 dark:hover:bg-zinc-800/50 font-medium border border-transparent"
                        }`}
                    >
                      {tab.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Right Tab Content Panel */}
            <div className="flex-1 px-6 pt-3 pb-6 overflow-y-auto bg-white dark:bg-zinc-950 custom-scrollbar">
              {/* TAB 1: Target Asset & Bearing */}
              {activeTab === "target" && (
                <div className="space-y-4 max-w-xl">
                  <div className="border-b border-slate-200 dark:border-zinc-700 pb-2">
                    <h3 className="text-sm font-semibold text-foreground font-sans">Target Asset & Measurement Point</h3>
                    <p className="text-xs text-muted-foreground font-sans">Assign machine location and optional bearing geometry.</p>
                  </div>

                  {/* Asset Location - 2 columns */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-foreground font-sans">Target Machine Asset</Label>
                      <Select
                        value={String(machineId)}
                        onValueChange={(val) => setMachineId(Number(val))}
                      >
                        <SelectTrigger className="h-8 text-xs rounded border-slate-200 dark:border-zinc-700 bg-background px-3 w-full font-sans">
                          <SelectValue placeholder="Select target machine" />
                        </SelectTrigger>
                        <SelectContent>
                          {machines.map((m) => (
                            <SelectItem key={m.id} value={String(m.id)} className="text-xs font-sans">
                              {m.type ? `${m.type} - ` : ""}{[m.make, m.model].filter(Boolean).join(" ") || `Machine ${m.id}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-foreground font-sans">Physical Measurement Point</Label>
                      <Select value={selectedPoint} onValueChange={setSelectedPoint}>
                        <SelectTrigger className="h-8 text-xs rounded border-slate-200 dark:border-zinc-700 bg-background px-3 w-full font-sans">
                          <SelectValue placeholder="Select measurement point" />
                        </SelectTrigger>
                        <SelectContent>
                          {MEASUREMENT_POINTS.map((pt) => (
                            <SelectItem key={pt} value={pt} className="text-xs font-sans">
                              {pt}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {selectedPoint === "Custom / Other" && (
                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground font-sans">Custom Point Description</Label>
                      <Input
                        placeholder="e.g. Spindle DE - Upper Bearing"
                        value={customPoint}
                        onChange={(e) => setCustomPoint(e.target.value)}
                        required
                        className="h-8 text-xs rounded border-slate-200 dark:border-zinc-700 bg-background px-3 font-sans"
                      />
                    </div>
                  )}

                  {/* Bearing Kinematics Card */}
                  <div className="rounded-md border border-slate-200 dark:border-zinc-700 bg-slate-50/50 dark:bg-zinc-900/40 p-3 space-y-3">
                    <div
                      className="flex items-center justify-between cursor-pointer select-none"
                      onClick={() => setShowBearing((prev) => !prev)}
                    >
                      <span className="text-xs font-semibold text-foreground font-sans">
                        Bearing Kinematics & Fault Frequencies
                      </span>
                      <ToggleSwitch
                        checked={showBearing}
                        onChange={setShowBearing}
                      />
                    </div>

                    {showBearing && (
                      <div className="space-y-2.5 pt-2.5 border-t border-slate-200 dark:border-zinc-700/80">
                        {/* Manual Text Entry for Bearing Designation */}
                        <div className="space-y-1">
                          <Label className="text-[11px] font-medium text-muted-foreground font-sans">
                            Bearing Model / Designation
                          </Label>
                          <Input
                            type="text"
                            placeholder="e.g. SKF 6205, NSK 7008, 6206-2RS or Custom"
                            value={bearingModel}
                            onChange={(e) => handleBearingModelChange(e.target.value)}
                            className="h-7 text-xs rounded border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 font-sans shadow-2xs"
                          />
                        </div>

                        {/* Parameter & Defect Calculation Tables formatted as Rows */}
                        <div className="grid grid-cols-2 gap-2.5">
                          {/* Left: Kinematic Parameters as Rows */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground font-sans">
                              <span>Kinematic Parameters</span>
                            </div>
                            <div className="overflow-hidden rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xs">
                              <table className="w-full text-xs border-collapse">
                                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                                  <tr>
                                    <td className="py-1 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                                      Balls (N)
                                    </td>
                                    <td className="p-0 w-24">
                                      <input
                                        type="number"
                                        min="1"
                                        max="64"
                                        value={noOfBalls}
                                        onChange={(e) => setNoOfBalls(parseInt(e.target.value) || 0)}
                                        required={showBearing}
                                        className="w-full h-6 px-2 text-xs font-semibold text-right font-mono tabular-nums bg-transparent border-0 focus:outline-none focus:bg-sky-50/60 dark:focus:bg-sky-950/40 text-foreground [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                      />
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-1 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                                      Ball d (mm)
                                    </td>
                                    <td className="p-0 w-24">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={ballDiameter}
                                        onChange={(e) => setBallDiameter(parseFloat(e.target.value) || 0)}
                                        required={showBearing}
                                        className="w-full h-6 px-2 text-xs font-semibold text-right font-mono tabular-nums bg-transparent border-0 focus:outline-none focus:bg-sky-50/60 dark:focus:bg-sky-950/40 text-foreground [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                      />
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-1 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                                      Pitch D (mm)
                                    </td>
                                    <td className="p-0 w-24">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={pitchDiameter}
                                        onChange={(e) => setPitchDiameter(parseFloat(e.target.value) || 0)}
                                        required={showBearing}
                                        className="w-full h-6 px-2 text-xs font-semibold text-right font-mono tabular-nums bg-transparent border-0 focus:outline-none focus:bg-sky-50/60 dark:focus:bg-sky-950/40 text-foreground [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                      />
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-1 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                                      Angle θ (°)
                                    </td>
                                    <td className="p-0 w-24">
                                      <input
                                        type="number"
                                        step="0.1"
                                        min="0"
                                        max="45"
                                        value={contactAngle}
                                        onChange={(e) => setContactAngle(parseFloat(e.target.value) || 0)}
                                        required={showBearing}
                                        className="w-full h-6 px-2 text-xs font-semibold text-right font-mono tabular-nums bg-transparent border-0 focus:outline-none focus:bg-sky-50/60 dark:focus:bg-sky-950/40 text-foreground [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                      />
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-1 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                                      Speed (RPM)
                                    </td>
                                    <td className="p-0 w-24">
                                      <input
                                        type="number"
                                        step="1"
                                        value={rpm}
                                        onChange={(e) => setRpm(parseInt(e.target.value) || 0)}
                                        required={showBearing}
                                        className="w-full h-6 px-2 text-xs font-semibold text-right font-mono tabular-nums bg-transparent border-0 focus:outline-none focus:bg-sky-50/60 dark:focus:bg-sky-950/40 text-foreground [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                      />
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* Right: Calculated Fault Orders as Rows */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground font-sans">
                              <span>Calculated Fault Orders</span>
                              <span className="text-[10px] text-muted-foreground/75 font-mono">@ {rpm} RPM</span>
                            </div>
                            <div className="overflow-hidden rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xs">
                              <table className="w-full text-xs border-collapse">
                                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                                  <tr>
                                    <td className="py-1 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                                      BPFO <span className="text-[10px] font-normal text-muted-foreground/80">(Outer)</span>
                                    </td>
                                    <td className="py-1 px-2 text-right font-mono whitespace-nowrap">
                                      {liveDefects ? (
                                        <>
                                          <span className="font-bold text-sky-600 dark:text-sky-400 text-xs">{liveDefects.bpfo_orders.toFixed(2)}x</span>
                                          <span className="text-[10px] text-muted-foreground ml-1">({liveDefects.bpfo_hz.toFixed(0)} Hz)</span>
                                        </>
                                      ) : (
                                        <span className="text-muted-foreground/50 text-[11px]">—</span>
                                      )}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-1 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                                      BPFI <span className="text-[10px] font-normal text-muted-foreground/80">(Inner)</span>
                                    </td>
                                    <td className="py-1 px-2 text-right font-mono whitespace-nowrap">
                                      {liveDefects ? (
                                        <>
                                          <span className="font-bold text-sky-600 dark:text-sky-400 text-xs">{liveDefects.bpfi_orders.toFixed(2)}x</span>
                                          <span className="text-[10px] text-muted-foreground ml-1">({liveDefects.bpfi_hz.toFixed(0)} Hz)</span>
                                        </>
                                      ) : (
                                        <span className="text-muted-foreground/50 text-[11px]">—</span>
                                      )}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-1 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                                      BSF <span className="text-[10px] font-normal text-muted-foreground/80">(Ball)</span>
                                    </td>
                                    <td className="py-1 px-2 text-right font-mono whitespace-nowrap">
                                      {liveDefects ? (
                                        <>
                                          <span className="font-bold text-sky-600 dark:text-sky-400 text-xs">{liveDefects.bsf_orders.toFixed(2)}x</span>
                                          <span className="text-[10px] text-muted-foreground ml-1">({liveDefects.bsf_hz.toFixed(0)} Hz)</span>
                                        </>
                                      ) : (
                                        <span className="text-muted-foreground/50 text-[11px]">—</span>
                                      )}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-1 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                                      FTF <span className="text-[10px] font-normal text-muted-foreground/80">(Cage)</span>
                                    </td>
                                    <td className="py-1 px-2 text-right font-mono whitespace-nowrap">
                                      {liveDefects ? (
                                        <>
                                          <span className="font-bold text-sky-600 dark:text-sky-400 text-xs">{liveDefects.ftf_orders.toFixed(2)}x</span>
                                          <span className="text-[10px] text-muted-foreground ml-1">({liveDefects.ftf_hz.toFixed(0)} Hz)</span>
                                        </>
                                      ) : (
                                        <span className="text-muted-foreground/50 text-[11px]">—</span>
                                      )}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-1 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                                      Shaft 1X <span className="text-[10px] font-normal text-muted-foreground/80">(Speed)</span>
                                    </td>
                                    <td className="py-1 px-2 text-right font-mono whitespace-nowrap">
                                      <span className="font-semibold text-foreground text-xs">1.00x</span>
                                      <span className="text-[10px] text-muted-foreground ml-1">({rpm ? (rpm / 60).toFixed(1) : 0} Hz)</span>
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: Sensor */}
              {activeTab === "hardware" && (
                <div className="space-y-3 max-w-xl">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-700 pb-2">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground font-sans">Sensor Node</h3>
                      <p className="text-xs text-muted-foreground font-sans">Select a vibration sensor and configure acquisition parameters.</p>
                    </div>
                    {deviceId && !showFleetPicker && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleChangeDeviceClick}
                        className="h-6 px-2.5 text-xs rounded border-slate-200 dark:border-zinc-700 text-muted-foreground hover:text-foreground cursor-pointer font-sans"
                      >
                        Change
                      </Button>
                    )}
                  </div>

                  {settingsFeedback && (
                    <div
                      className={`p-2 px-2.5 rounded text-xs flex items-center gap-2 font-sans ${settingsFeedback.type === "success"
                          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20"
                          : "bg-destructive/10 text-destructive border border-destructive/20"
                        }`}
                    >
                      {settingsFeedback.type === "success" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span className="truncate">{settingsFeedback.message}</span>
                    </div>
                  )}

                  {/* State: Picking a sensor (no device or showFleetPicker) */}
                  {(showFleetPicker || !deviceId) ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-foreground font-sans">
                          Available Sensors ({displayedDevices.length})
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleScanDiscovery}
                          disabled={scanning}
                          className="h-6 px-2 text-xs rounded border-slate-200 dark:border-zinc-700 font-sans cursor-pointer"
                        >
                          <RefreshCw className={`h-2.5 w-2.5 ${scanning ? "animate-spin text-primary" : ""}`} />
                          <span>{scanning ? "Scanning..." : "Rescan"}</span>
                        </Button>
                      </div>

                      <div className="space-y-1 max-h-[320px] overflow-y-auto pr-1 custom-scrollbar">
                        {displayedDevices.length === 0 && !scanning ? (
                          <div className="py-6 px-2 text-center text-muted-foreground text-xs font-sans">
                            <WifiOff className="h-5 w-5 mx-auto mb-1.5 opacity-40" />
                            <p className="font-medium text-foreground text-xs">No sensors discovered</p>
                            <p className="text-[11px] mt-0.5 text-muted-foreground">Click Rescan to discover nodes on the MQTT network.</p>
                          </div>
                        ) : scanning ? (
                          <div className="py-6 px-2 text-center flex items-center justify-center gap-2 text-xs text-muted-foreground font-sans">
                            <RefreshCw className="h-3 w-3 animate-spin text-primary" />
                            <span>Scanning for nodes...</span>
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
                                  setShowFleetPicker(false)
                                }}
                                className={`px-2.5 py-2 rounded border transition-all cursor-pointer flex items-center justify-between gap-2 text-xs ${isSelected
                                    ? "bg-primary/5 border-primary/50 text-foreground"
                                    : "bg-background hover:bg-slate-50 dark:hover:bg-zinc-800/40 border-slate-200 dark:border-zinc-700 text-muted-foreground hover:text-foreground"
                                  }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <div
                                    className={`h-3 w-3 rounded-full border flex items-center justify-center shrink-0 transition-all ${isSelected
                                        ? "border-primary bg-primary text-primary-foreground"
                                        : "border-slate-300 dark:border-zinc-600 bg-transparent"
                                      }`}
                                  >
                                    {isSelected && <div className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />}
                                  </div>
                                  <div className="min-w-0">
                                    <span className="font-sans text-xs font-semibold text-foreground block truncate">
                                      {dev.device_id}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {dev.ip && (
                                    <span className="text-[10px] font-sans tabular-nums text-muted-foreground">
                                      {dev.ip}
                                    </span>
                                  )}
                                  {dev.rssi != null && dev.rssi !== 0 && (
                                    <span className="text-[10px] font-sans tabular-nums text-muted-foreground flex items-center gap-0.5">
                                      <Wifi className="h-2.5 w-2.5 text-emerald-500" />
                                      {dev.rssi} dBm
                                    </span>
                                  )}
                                </div>
                              </div>
                            )
                          })
                        )}
                      </div>
                    </div>
                  ) : (
                    /* State: Sensor selected — show card + axis/scale config */
                    <div className="space-y-3">
                      {/* Selected sensor card */}
                      <div className="px-3 py-2.5 rounded border border-slate-200 dark:border-zinc-700 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isSensorOnline ? (
                            <span className="relative flex h-2 w-2 shrink-0" title="Sensor Online">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                            </span>
                          ) : (
                            <span
                              className="relative flex h-2 w-2 shrink-0"
                              title={mqttConnected === false ? "MQTT Broker Unreachable" : "Sensor Offline"}
                            >
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.6)]"></span>
                            </span>
                          )}
                          <div className="min-w-0">
                            <span className="font-sans text-xs font-bold text-foreground tracking-tight">
                              {deviceId}
                            </span>
                            {currentDeviceNode?.ip && (
                              <span className="text-[10px] font-sans tabular-nums text-muted-foreground ml-2">
                                {currentDeviceNode.ip}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          {currentDeviceNode?.rssi != null && (
                            <span className="text-[10px] font-sans tabular-nums text-muted-foreground flex items-center gap-1">
                              {isSensorOnline ? (
                                <Wifi className="h-3 w-3 text-emerald-500" />
                              ) : (
                                <WifiOff className="h-3 w-3 text-rose-400" />
                              )}
                              {isSensorOnline ? `${currentDeviceNode.rssi} dBm` : "No Signal"}
                            </span>
                          )}
                          {mqttConnected === false ? (
                            <span className="text-[10px] font-sans text-rose-500 font-medium">
                              MQTT Offline
                            </span>
                          ) : testResult ? (
                            <span
                              className={`text-[10px] font-sans tabular-nums ${testResult.status === "connected" && testResult.state !== "OFFLINE"
                                ? "text-muted-foreground"
                                : "text-rose-500 font-medium"
                                }`}
                            >
                              {testResult.status === "connected" && testResult.state !== "OFFLINE"
                                ? `${testResult.latency_ms}ms`
                                : "Offline"}
                            </span>
                          ) : !isSensorOnline ? (
                            <span className="text-[10px] font-sans text-rose-500 font-medium">
                              Offline
                            </span>
                          ) : null}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleTestConnection}
                            disabled={testingConnection}
                            title="Ping sensor node over MQTT"
                            className="h-6 px-2 text-xs rounded border-slate-200 dark:border-zinc-700 font-sans cursor-pointer hover:bg-slate-100 dark:hover:bg-zinc-800"
                          >
                            <Wifi className={`h-2.5 w-2.5 ${testingConnection ? "animate-pulse text-primary" : ""}`} />
                            <span>{testingConnection ? "..." : "Ping"}</span>
                          </Button>
                        </div>
                      </div>

                      {/* Axis & Scale Range — vertical compact layout */}
                      <div className="space-y-2.5 pt-0.5">
                        <div className="space-y-1.5">
                          <div className="flex items-baseline gap-2">
                            <Label className="text-xs font-medium text-foreground font-sans">Measurement Axis:</Label>
                            <span className="text-[11px] font-sans text-primary font-semibold">
                              {selectedAxisDetail.label}
                            </span>
                          </div>
                          <div className="inline-flex h-8 rounded-md border border-slate-200 dark:border-zinc-800 p-0.5 bg-slate-50 dark:bg-zinc-900/50 text-xs font-sans">
                            {AXIS_OPTIONS.map((opt) => {
                              const isActive = measurementAxis === opt.id
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  title={opt.title}
                                  onClick={() => setMeasurementAxis(opt.id)}
                                  className={`px-4 text-xs rounded-sm transition-all font-medium flex items-center justify-center cursor-pointer ${isActive
                                      ? "bg-white dark:bg-zinc-700 text-foreground font-semibold shadow-sm ring-1 ring-black/5 dark:ring-white/10"
                                      : "text-muted-foreground hover:text-foreground hover:bg-slate-100 dark:hover:bg-zinc-800"
                                    }`}
                                >
                                  {opt.short}
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-baseline gap-2">
                            <Label className="text-xs font-medium text-foreground font-sans">Scale Range:</Label>
                            <span className="text-[11px] font-sans text-primary font-semibold">
                              {SENSITIVITY_BY_RANGE[accelRangeG] || ""}
                            </span>
                          </div>
                          <div className="inline-flex h-8 rounded-md border border-slate-200 dark:border-zinc-800 p-0.5 bg-slate-50 dark:bg-zinc-900/50 text-xs font-sans tabular-nums">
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
                                  className={`px-4 text-xs rounded-sm transition-all font-medium flex items-center justify-center cursor-pointer ${isActive
                                      ? "bg-white dark:bg-zinc-700 text-foreground font-bold shadow-sm ring-1 ring-black/5 dark:ring-white/10"
                                      : "text-muted-foreground hover:text-foreground hover:bg-slate-100 dark:hover:bg-zinc-800"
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
                  )}
                </div>
              )}

              {/* TAB 3: Trigger Strategy */}
              {activeTab === "triggers" && (
                <div className="space-y-3 max-w-xl">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-700 pb-2">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground font-sans">Trigger Strategy</h3>
                      <p className="text-xs text-muted-foreground font-sans">Define conditions under which the vibration sensor records data.</p>
                    </div>
                    <span className="text-[11px] font-sans px-2 py-0.5 rounded font-medium border bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border-sky-200/80 dark:border-sky-800/60">
                      {[isInterval, isThreshold].filter(Boolean).length === 0 ? "No strategy active" : `${[isInterval, isThreshold].filter(Boolean).length} active`}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {/* 1. Periodic Interval Strategy */}
                    <div className="rounded-md border border-slate-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-900 shadow-2xs overflow-hidden transition-all">
                      <div
                        onClick={() => toggleTriggerMode("interval")}
                        className="flex items-center justify-between p-2.5 cursor-pointer select-none hover:bg-slate-50/60 dark:hover:bg-zinc-800/40 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`h-6 w-6 rounded flex items-center justify-center shrink-0 ${isInterval ? "bg-sky-500/10 text-sky-600 dark:text-sky-400" : "bg-muted/50 text-muted-foreground"
                              }`}
                          >
                            <Clock className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-foreground font-sans">Periodic Interval</span>
                              {isInterval && (
                                <span className="text-[10.5px] font-mono text-sky-600 dark:text-sky-400 font-medium">
                                  Every {sampleIntervalSec >= 60 ? `${Math.round(sampleIntervalSec / 60)}m` : `${sampleIntervalSec}s`} · {sampleDurationSec}s
                                </span>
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
                        <div className="px-3 pb-3 pt-2 border-t border-slate-100 dark:border-zinc-800 grid grid-cols-2 gap-2.5 bg-slate-50/40 dark:bg-zinc-900/40 animate-in fade-in duration-150">
                          <div className="space-y-1">
                            <Label className="text-[11px] font-medium text-muted-foreground font-sans">Sample Interval</Label>
                            <Select
                              value={String(sampleIntervalSec)}
                              onValueChange={(val) => setSampleIntervalSec(Number(val))}
                            >
                              <SelectTrigger className="h-7 text-xs rounded border-slate-200 dark:border-zinc-700 bg-background px-2.5 w-full font-sans">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="60" className="text-xs font-sans">1 minute</SelectItem>
                                <SelectItem value="300" className="text-xs font-sans">5 minutes</SelectItem>
                                <SelectItem value="600" className="text-xs font-sans">10 minutes</SelectItem>
                                <SelectItem value="1800" className="text-xs font-sans">30 minutes</SelectItem>
                                <SelectItem value="3600" className="text-xs font-sans">1 hour</SelectItem>
                                <SelectItem value="7200" className="text-xs font-sans">2 hours</SelectItem>
                                <SelectItem value="14400" className="text-xs font-sans">4 hours</SelectItem>
                                <SelectItem value="86400" className="text-xs font-sans">24 hours (Daily)</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[11px] font-medium text-muted-foreground font-sans">Burst Duration</Label>
                            <Select
                              value={String(sampleDurationSec)}
                              onValueChange={(val) => setSampleDurationSec(Number(val))}
                            >
                              <SelectTrigger className="h-7 text-xs rounded border-slate-200 dark:border-zinc-700 bg-background px-2.5 w-full font-sans">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="1" className="text-xs font-sans">1 sec</SelectItem>
                                <SelectItem value="2" className="text-xs font-sans">2 sec</SelectItem>
                                <SelectItem value="3" className="text-xs font-sans">3 sec</SelectItem>
                                <SelectItem value="5" className="text-xs font-sans">5 sec</SelectItem>
                                <SelectItem value="10" className="text-xs font-sans">10 sec</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 2. Idle Dry-Run Strategy */}
                    <div className="rounded-md border border-slate-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-900 shadow-2xs overflow-hidden transition-all">
                      <div
                        onClick={() => toggleTriggerMode("threshold")}
                        className="flex items-center justify-between p-2.5 cursor-pointer select-none hover:bg-slate-50/60 dark:hover:bg-zinc-800/40 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`h-6 w-6 rounded flex items-center justify-center shrink-0 ${isThreshold ? "bg-sky-500/10 text-sky-600 dark:text-sky-400" : "bg-muted/50 text-muted-foreground"
                              }`}
                          >
                            <Zap className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-foreground font-sans">Idle Dry-Run (Current CT)</span>
                              {isThreshold && (
                                <span className="text-[10.5px] font-mono text-sky-600 dark:text-sky-400 font-medium">
                                  {idleCurrent}A (±{idleTolerancePct}%) · {idleCalculatedMin}A–{idleCalculatedMax}A · {idleDurationSec}s
                                </span>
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
                        <div className="px-3 pb-3 pt-2 border-t border-slate-100 dark:border-zinc-800 space-y-2.5 bg-slate-50/40 dark:bg-zinc-900/40 animate-in fade-in duration-150">
                          <div className="grid grid-cols-2 gap-2.5 items-start">
                            <div className="space-y-1">
                              <Label className="text-[11px] font-medium text-muted-foreground font-sans">Mapped State Node (CT)</Label>
                              <Select
                                value={stateNodeId}
                                onValueChange={handleSelectStateNode}
                              >
                                <SelectTrigger className="h-7 text-xs rounded border-slate-200 dark:border-zinc-700 bg-background px-2.5 w-full font-mono text-sky-600 dark:text-sky-400">
                                  <SelectValue placeholder="Select Current State Node" />
                                </SelectTrigger>
                                <SelectContent>
                                  {availableStateNodes.length === 0 ? (
                                    <SelectItem value="__none__" disabled className="text-xs font-sans">
                                      No state nodes detected
                                    </SelectItem>
                                  ) : (
                                    availableStateNodes.map((n) => (
                                      <SelectItem key={n.device_id} value={n.device_id} className="text-xs font-mono">
                                        {n.device_id}
                                      </SelectItem>
                                    ))
                                  )}
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="space-y-1">
                              <Label className="text-[11px] font-medium text-muted-foreground font-sans">Current Channel</Label>
                              <div className="grid grid-cols-4 gap-1">
                                {["CH0", "CH1", "CH2", "CH3"].map((label, idx) => {
                                  const chId = `ch${idx}`
                                  const isSelected = stateNodeChannel === chId
                                  return (
                                    <button
                                      key={chId}
                                      type="button"
                                      onClick={() => handleSelectStateNodeChannel(chId)}
                                      className={`h-7 rounded border text-center transition-all cursor-pointer flex items-center justify-center select-none ${isSelected
                                          ? "bg-sky-50 dark:bg-sky-950/60 border-sky-500 text-sky-600 dark:text-sky-400 shadow-2xs font-semibold"
                                          : "bg-background border-slate-200 dark:border-zinc-700/80 text-muted-foreground hover:bg-slate-50 dark:hover:bg-zinc-800/60 hover:text-foreground"
                                        }`}
                                    >
                                      <span className="text-xs font-mono font-semibold">{label}</span>
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-4 gap-2">
                            <div className="space-y-1">
                              <Label className="text-[10.5px] font-medium text-muted-foreground font-sans">Idle Current (A)</Label>
                              <Input
                                type="number"
                                step="0.1"
                                value={idleCurrent}
                                onChange={(e) => setIdleCurrent(parseFloat(e.target.value) || 0)}
                                className="h-7 text-xs text-center font-mono tabular-nums rounded border-slate-200 dark:border-zinc-700 px-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[10.5px] font-medium text-muted-foreground font-sans">Tolerance (±%)</Label>
                              <Input
                                type="number"
                                step="1"
                                value={idleTolerancePct}
                                onChange={(e) => setIdleTolerancePct(parseFloat(e.target.value) || 0)}
                                className="h-7 text-xs text-center font-mono tabular-nums rounded border-slate-200 dark:border-zinc-700 px-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[10.5px] font-medium text-muted-foreground font-sans">Dwell (s)</Label>
                              <Input
                                type="number"
                                step="0.5"
                                value={idleDwellSec}
                                onChange={(e) => setIdleDwellSec(parseFloat(e.target.value) || 0)}
                                className="h-7 text-xs text-center font-mono tabular-nums rounded border-slate-200 dark:border-zinc-700 px-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[10.5px] font-medium text-muted-foreground font-sans">Record Dur (s)</Label>
                              <Select
                                value={String(idleDurationSec)}
                                onValueChange={(val) => setIdleDurationSec(Number(val))}
                              >
                                <SelectTrigger className="h-7 text-xs rounded border-slate-200 dark:border-zinc-700 bg-background px-2 w-full font-sans">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="1" className="text-xs font-sans">1s</SelectItem>
                                  <SelectItem value="2" className="text-xs font-sans">2s</SelectItem>
                                  <SelectItem value="3" className="text-xs font-sans">3s</SelectItem>
                                  <SelectItem value="5" className="text-xs font-sans">5s</SelectItem>
                                  <SelectItem value="10" className="text-xs font-sans">10s</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>

                          {/* Visual Window Preview Box */}
                          <div className="rounded border border-sky-200/60 dark:border-sky-900/50 bg-sky-50/30 dark:bg-sky-950/20 px-2.5 py-1.5 flex items-center justify-between text-[11px] font-sans">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-muted-foreground">Trigger Window:</span>
                              <span className="tabular-nums font-mono font-semibold text-sky-600 dark:text-sky-400">{idleCalculatedMin}A – {idleCalculatedMax}A</span>
                            </div>
                            <span className="text-[10.5px] text-muted-foreground font-sans">
                              Burst <strong className="text-sky-600 dark:text-sky-400 font-medium font-mono">{idleDurationSec}s</strong> when sustained ≥ <strong className="text-sky-600 dark:text-sky-400 font-medium font-mono">{idleDwellSec}s</strong>
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Warning if no trigger mode is selected */}
                    {![isInterval, isThreshold].some(Boolean) && (
                      <div className="p-2 rounded border border-amber-500/30 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-400 flex items-center gap-2 font-sans">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>Please enable at least one trigger strategy so the sensor collects data.</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Dialog Footer */}
          <div className="px-5 py-3.5 border-t border-slate-100 dark:border-zinc-800/80 flex items-center justify-between gap-2 bg-slate-50/50 dark:bg-zinc-900/30">
            <div className="text-xs text-muted-foreground font-sans truncate pr-2">
              <span className="text-muted-foreground">Mapping: </span>
              <span className="text-sky-600 dark:text-sky-400 font-semibold">
                {selectedPoint === "Custom / Other" ? customPoint || "Custom Point" : selectedPoint}
              </span>
              <span className="mx-1.5 text-slate-300 dark:text-zinc-600">·</span>
              <span className="text-foreground font-semibold">
                {machines.find((m) => m.id === Number(machineId))?.model || "Machine"}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                disabled={submitting}
                className="h-7 px-3 text-xs rounded border-slate-200 dark:border-zinc-700 hover:bg-muted font-medium cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={submitting}
                className={`h-7 px-4 text-xs font-semibold rounded cursor-pointer shadow-2xs transition-all ${
                  saveStatus === "success"
                    ? "bg-emerald-600 hover:bg-emerald-600 text-white"
                    : "bg-primary hover:bg-primary/90 text-primary-foreground"
                }`}
              >
                {submitting ? (
                  <span className="flex items-center gap-1.5">
                    <RefreshCw className="h-3 w-3 animate-spin" /> Saving...
                  </span>
                ) : saveStatus === "success" ? (
                  <span className="flex items-center gap-1.5">
                    <Check className="h-3.5 w-3.5 text-white" /> Updated!
                  </span>
                ) : initialData ? (
                  "Update Mapping"
                ) : (
                  "Save Mapping"
                )}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
