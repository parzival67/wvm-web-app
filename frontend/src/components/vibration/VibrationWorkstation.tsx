import React, { useState, useEffect, useRef, useMemo, useCallback } from "react"
import uPlot from "uplot"
import "uplot/dist/uPlot.min.css"
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Filter,
  Gauge,
  GripHorizontal,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Square,
  Target,
  Wifi,
  Camera,
  X,
  Crosshair,
  Trash2,
  Zap,
  Cpu,
  TrendingUp,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  api,
  Machine,
  MasterTable,
  Checkpoint,
  CheckpointBrief,
  FftPlotResponse,
  TimeDomainPlotResponse,
  BearingDefectResults,
  TrendPoint,
  TrendAnalyticsSummary,
} from "@/services/api"
import { useTheme } from "@/context/ThemeContext"
import {
  TrendMetricMode,
  TrendScaleMode,
} from "@/components/vibration/TrendingChart"
import {
  WaterfallStyle,
  ColormapTheme,
  CameraPreset,
  ViewSplitMode,
} from "@/components/vibration/Waterfall3DPlot"
import {
  WorkstationTrendingView,
  WorkstationTrendingSettings,
  TimeHorizon,
} from "@/components/vibration/WorkstationTrendingView"
import {
  WorkstationWaterfallView,
  WorkstationWaterfallSettings,
} from "@/components/vibration/WorkstationWaterfallView"

export type WorkstationMode = "diagnostic" | "trending" | "waterfall"

interface VibrationWorkstationProps {
  machines: Machine[]
  masterTables: MasterTable[]
  initialMachineId?: number
  initialCheckpointId?: number
  initialMode?: WorkstationMode
  onNavigateToFleet?: () => void
}

type AnalysisMode = "fft" | "timedomain" | "defects"
type SpectrumType = "fft" | "psd"
type VibrationUnit = "accel" | "vel" | "disp"
type AmplitudeScale = "standard" | "peak" | "rms" | "pk-pk"
type AxisType = "x" | "y" | "z"


// Industrial Vibration Diagnostic Defect Themes (ISO 15243 Standards)
const BEARING_DEFECT_THEMES = {
  BPFO: {
    key: "BPFO",
    label: "BPFO",
    subLabel: "Outer Race",
    color: "#f43f5e", // Rose-500 (Outer race impact defect)
    colorMuted: "rgba(244, 63, 94, 0.45)",
    bg: "rgba(244, 63, 94, 0.12)",
    border: "rgba(244, 63, 94, 0.4)",
    textClass: "text-rose-400",
    bgClass: "bg-rose-500/10",
    borderClass: "border-rose-500/30",
    dotClass: "bg-rose-500",
  },
  BPFI: {
    key: "BPFI",
    label: "BPFI",
    subLabel: "Inner Race",
    color: "#f97316", // Orange-500 (Inner race high-energy defect)
    colorMuted: "rgba(249, 115, 22, 0.45)",
    bg: "rgba(249, 115, 22, 0.12)",
    border: "rgba(249, 115, 22, 0.4)",
    textClass: "text-orange-400",
    bgClass: "bg-orange-500/10",
    borderClass: "border-orange-500/30",
    dotClass: "bg-orange-500",
  },
  BSF: {
    key: "BSF",
    label: "BSF",
    subLabel: "Ball Spin",
    color: "#06b6d4", // Cyan-500 (Rolling element spin defect)
    colorMuted: "rgba(6, 182, 212, 0.45)",
    bg: "rgba(6, 182, 212, 0.12)",
    border: "rgba(6, 182, 212, 0.4)",
    textClass: "text-cyan-400",
    bgClass: "bg-cyan-500/10",
    borderClass: "border-cyan-500/30",
    dotClass: "bg-cyan-500",
  },
  FTF: {
    key: "FTF",
    label: "FTF",
    subLabel: "Cage / Train",
    color: "#10b981", // Emerald-500 (Fundamental train cage defect)
    colorMuted: "rgba(16, 185, 129, 0.45)",
    bg: "rgba(16, 185, 129, 0.12)",
    border: "rgba(16, 185, 129, 0.4)",
    textClass: "text-emerald-400",
    bgClass: "bg-emerald-500/10",
    borderClass: "border-emerald-500/30",
    dotClass: "bg-emerald-500",
  },
} as const

// Flat, Minimalist Palette for Industrial Diagnostics
const THEME = {
  accent: "#38bdf8", // Refined Ice Cyan (Luminous, crisp, eliminates dark-mode blue clutter)
  accentLight: "#0ea5e9", // Precision Sky-500 for light mode (airy, clean)
  baseline: "rgba(239, 68, 68, 0.45)", // Light-red, semi-transparent baseline (dark mode)
  baselineLight: "rgba(239, 68, 68, 0.25)", // Soft delicate baseline for light mode
  dominant: "#f59e0b", // Amber-500 for Dominant Frequency / Harmonic Cursors (1X..10X)
}

// Premium, harmonious color palette for Tri-Axial (X, Y, Z) simultaneous spectrum overlay
const AXIS_THEME = {
  x: {
    dark: "#fb7185",    // Rose-400 (Vivid, luminous coral-rose)
    light: "#f43f5e",   // Rose-500 (Soft, bright coral-rose, never harsh or bold)
    label: "X-Axis",
    bgDark: "rgba(251, 113, 133, 0.12)",
    bgLight: "rgba(244, 63, 94, 0.08)",
    borderDark: "rgba(251, 113, 133, 0.35)",
    borderLight: "rgba(244, 63, 94, 0.25)",
  },
  y: {
    dark: "#34d399",    // Emerald-400 (Mint-emerald)
    light: "#10b981",   // Emerald-500 (Fresh mint-emerald, avoids dark forest tone)
    label: "Y-Axis",
    bgDark: "rgba(52, 211, 153, 0.12)",
    bgLight: "rgba(16, 185, 129, 0.08)",
    borderDark: "rgba(52, 211, 153, 0.35)",
    borderLight: "rgba(16, 185, 129, 0.25)",
  },
  z: {
    dark: "#38bdf8",    // Sky-400 (Crisp, vibrant azure)
    light: "#0ea5e9",   // Sky-500 (Clean, luminous cyan-sky, avoids dark navy)
    label: "Z-Axis",
    bgDark: "rgba(56, 189, 248, 0.12)",
    bgLight: "rgba(14, 165, 233, 0.08)",
    borderDark: "rgba(56, 189, 248, 0.35)",
    borderLight: "rgba(14, 165, 233, 0.25)",
  },
} as const


/**
 * Calculates default Y-axis bounds for time-domain waveform:
 * Ensures a minimum scale of [-1.0, +1.0] g if signal values are within this range.
 * If peak values exceed this range, scales dynamically to fit the data with padding.
 */
function computeTimeDomainYRange(
  data?: (number[] | null | undefined)[] | number[] | null,
  fallbackMin?: number | null,
  fallbackMax?: number | null
): [number, number] {
  let minY = Infinity
  let maxY = -Infinity

  if (Array.isArray(data) && data.length > 0) {
    if (typeof data[0] === "number") {
      const numArr = data as number[]
      for (let i = 0; i < numArr.length; i++) {
        const v = numArr[i]
        if (v < minY) minY = v
        if (v > maxY) maxY = v
      }
    } else {
      const multiArr = data as (number[] | null | undefined)[]
      for (let s = 1; s < multiArr.length; s++) {
        const arr = multiArr[s]
        if (arr && arr.length > 0) {
          for (let i = 0; i < arr.length; i++) {
            const v = arr[i]
            if (v < minY) minY = v
            if (v > maxY) maxY = v
          }
        }
      }
    }
  }

  if (!isFinite(minY) || !isFinite(maxY)) {
    if (
      fallbackMin != null &&
      fallbackMax != null &&
      isFinite(fallbackMin) &&
      isFinite(fallbackMax)
    ) {
      minY = fallbackMin
      maxY = fallbackMax
    }
  }

  if (isFinite(minY) && isFinite(maxY)) {
    const pad = Math.max(0.01, (maxY - minY) * 0.1)
    const paddedMin = minY - pad
    const paddedMax = maxY + pad
    // Minimum span of [-1.0, +1.0] g; expand if data exceeds
    return [Math.min(-1.0, paddedMin), Math.max(1.0, paddedMax)]
  }

  return [-1.0, 1.0]
}

export const getCheckpointTag = (cp: { trigger_type?: string | null; is_base?: boolean }) => {
  if (cp.is_base) {
    return {
      tag: "BAS",
      className: "bg-rose-50 text-rose-700 border-rose-200/90 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80",
      title: "Baseline Reference",
    }
  }
  const raw = (cp.trigger_type || "interval").toLowerCase().trim()
  if (raw === "idle" || raw === "threshold") {
    return {
      tag: "IDL",
      className: "bg-emerald-50 text-emerald-700 border-emerald-200/90 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80",
      title: "Idle State CT Threshold Trigger",
    }
  }
  if (raw === "manual") {
    return {
      tag: "MAN",
      className: "bg-purple-50 text-purple-700 border-purple-200/90 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/80",
      title: "Manual On-Demand Trigger",
    }
  }
  if (raw === "machining" || raw === "production" || raw === "cut") {
    return {
      tag: "CUT",
      className: "bg-amber-50 text-amber-700 border-amber-200/90 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/80",
      title: "Machining / Production Trigger",
    }
  }
  return {
    tag: "INT",
    className: "bg-sky-50 text-sky-700 border-sky-200/90 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/80",
    title: "Periodic Interval Capture",
  }
}

export const formatLiveElapsed = (sec: number): string => {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

/**
 * Real-time SVG sparkline component for live current node value stream.
 * Displays True-RMS current over time, target idle thresholds, and pulse cursor.
 */
const CurrentSparklineView: React.FC<{
  history: Array<{ time: number; value: number }>
  idleMin?: number | null
  idleMax?: number | null
  target?: number | null
  channel?: string
}> = ({ history, idleMin, idleMax, target }) => {
  const width = 280
  const height = 54
  const padTop = 4
  const padBottom = 4
  const usableH = height - padTop - padBottom

  const values = history.length > 0 ? history.map((h) => h.value) : [0]
  const minVal = Math.max(0, Math.min(...values, idleMin ?? 0) * 0.9)
  const maxVal = Math.max(...values, idleMax ?? 4.0, (target ?? 3.0) * 1.2, 0.5) * 1.15
  const range = maxVal - minVal || 1.0

  const points = history.length > 0 ? history : [{ time: 0, value: 0 }, { time: 1, value: 0 }]
  const coords = points.map((p, idx) => {
    const x = (idx / (points.length - 1 || 1)) * width
    const y = height - padBottom - ((p.value - minVal) / range) * usableH
    return { x, y }
  })

  const pathD = coords.reduce((acc, c, i) => `${acc} ${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`, "")
  const areaD = `${pathD} L ${width} ${height} L 0 ${height} Z`
  const lastPoint = coords[coords.length - 1] || { x: width, y: height / 2 }

  const yIdleMin = idleMin != null ? height - padBottom - ((idleMin - minVal) / range) * usableH : null
  const yIdleMax = idleMax != null ? height - padBottom - ((idleMax - minVal) / range) * usableH : null
  const yTarget = target != null ? height - padBottom - ((target - minVal) / range) * usableH : null

  return (
    <div className="relative w-full rounded-md bg-slate-100/80 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-zinc-800/80 overflow-hidden">
      <div className="relative h-[54px] w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full overflow-hidden"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="currentSparkGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {yIdleMin != null && yIdleMax != null && yIdleMin - yIdleMax >= 3 && (
            <rect
              x="0"
              y={Math.max(0, yIdleMax)}
              width={width}
              height={Math.min(height, yIdleMin - yIdleMax)}
              fill="rgba(16, 185, 129, 0.08)"
            />
          )}

          {yTarget != null && yTarget >= 0 && yTarget <= height && (
            <line
              x1="0"
              y1={yTarget}
              x2={width}
              y2={yTarget}
              stroke="rgba(16, 185, 129, 0.55)"
              strokeDasharray="3 3"
              strokeWidth="0.9"
            />
          )}

          <path d={areaD} fill="url(#currentSparkGradient)" />

          <path
            d={pathD}
            fill="none"
            stroke="#d97706"
            className="stroke-amber-600 dark:stroke-amber-400"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <circle cx={lastPoint.x} cy={lastPoint.y} r="2.5" className="fill-amber-600 dark:fill-amber-400" fill="#d97706" />
        </svg>
      </div>
    </div>
  )
}

export const VibrationWorkstation: React.FC<VibrationWorkstationProps> = ({
  machines,
  masterTables,
  initialMachineId,
  initialCheckpointId,
  initialMode,
  onNavigateToFleet,
}) => {
  const { theme } = useTheme()
  const isDark = theme === "dark" || (theme === "system" && typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches)

  // Workstation Mode: Diagnostic | Trending | 3D Waterfall
  const [workstationMode, setWorkstationMode] = useState<WorkstationMode>(() => {
    if (initialMode) return initialMode
    if (typeof window !== "undefined") {
      const urlParams = new URLSearchParams(window.location.search)
      const modeParam = urlParams.get("mode")
      if (modeParam === "trending" || modeParam === "waterfall" || modeParam === "diagnostic") {
        return modeParam as WorkstationMode
      }
    }
    return "diagnostic"
  })

  // Synchronize initialMode prop if passed
  useEffect(() => {
    if (initialMode) setWorkstationMode(initialMode)
  }, [initialMode])

  // Sync mode to URL search query for bookmarkability
  useEffect(() => {
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href)
      if (url.searchParams.get("mode") !== workstationMode) {
        url.searchParams.set("mode", workstationMode)
        window.history.replaceState({}, "", url.toString())
      }
    }
  }, [workstationMode])

  // Cascading Selection State
  const [selectedMachineId, setSelectedMachineId] = useState<number | null>(
    initialMachineId ?? (machines.length > 0 ? machines[0].id : null)
  )
  const [selectedMasterId, setSelectedMasterId] = useState<number | null>(null)
  const [briefCheckpoints, setBriefCheckpoints] = useState<CheckpointBrief[]>([])
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([])
  const [activeCheckpointId, setActiveCheckpointId] = useState<number | null>(initialCheckpointId ?? null)

  // Auto-select first machine if not already selected when machines list loads
  useEffect(() => {
    if (selectedMachineId == null && machines.length > 0) {
      setSelectedMachineId(initialMachineId ?? machines[0].id)
    }
  }, [machines, selectedMachineId, initialMachineId])

  // -------------------------------------------------------------
  // Trending Mode States
  // -------------------------------------------------------------
  const [trendHorizon, setTrendHorizon] = useState<TimeHorizon>("30d")
  const [trendMetricMode, setTrendMetricMode] = useState<TrendMetricMode>("velocity")
  const [trendScaleMode, setTrendScaleMode] = useState<TrendScaleMode>("iso")
  const [trendShowThresholds, setTrendShowThresholds] = useState<boolean>(true)
  const [trendShowForecast, setTrendShowForecast] = useState<boolean>(true)
  const [trendPoints, setTrendPoints] = useState<TrendPoint[]>([])
  const [trendSummary, setTrendSummary] = useState<TrendAnalyticsSummary | null>(null)
  const [trendLoading, setTrendLoading] = useState<boolean>(false)

  const fetchTrendData = useCallback(async () => {
    if (!selectedMachineId) {
      setTrendPoints([])
      setTrendSummary(null)
      return
    }

    try {
      setTrendLoading(true)
      const days =
        trendHorizon === "24h"
          ? 1
          : trendHorizon === "7d"
          ? 7
          : trendHorizon === "30d"
          ? 30
          : trendHorizon === "90d"
          ? 90
          : 365

      if (selectedMasterId != null) {
        const [pts, sum] = await Promise.all([
          api.getMasterTrends(selectedMasterId, { days }),
          api.getMachineTrendsSummary(selectedMachineId, { masterId: selectedMasterId, days }),
        ])
        setTrendPoints(pts || [])
        setTrendSummary(sum)
      } else {
        const [pts, sum] = await Promise.all([
          api.getMachineTrends(selectedMachineId, { days }),
          api.getMachineTrendsSummary(selectedMachineId, { days }),
        ])
        setTrendPoints(pts || [])
        setTrendSummary(sum)
      }
    } catch (err) {
      console.error("Failed to fetch workstation trends:", err)
    } finally {
      setTrendLoading(false)
    }
  }, [selectedMachineId, selectedMasterId, trendHorizon])

  useEffect(() => {
    if (workstationMode === "trending") {
      fetchTrendData()
    }
  }, [fetchTrendData, workstationMode])

  // -------------------------------------------------------------
  // 3D Waterfall Mode States
  // -------------------------------------------------------------
  const [waterfallAxis, setWaterfallAxis] = useState<"z" | "x" | "y" | "triaxial">("z")
  const [waterfallUnit, setWaterfallUnit] = useState<"vel" | "accel">("vel")
  const [waterfallCutoff, setWaterfallCutoff] = useState<number>(500)
  const [waterfallStyle, setWaterfallStyle] = useState<WaterfallStyle>("ribbons")
  const [waterfallColormap, setWaterfallColormap] = useState<ColormapTheme>("turbo")
  const [waterfallHeightScale, setWaterfallHeightScale] = useState<number>(1.2)
  const [waterfallAmpScale, setWaterfallAmpScale] = useState<"linear" | "sqrt" | "log">("sqrt")
  const [waterfallCameraPreset, setWaterfallCameraPreset] = useState<CameraPreset>("iso")
  const [waterfallAutoRotate, setWaterfallAutoRotate] = useState<boolean>(false)
  const [waterfallViewMode, setWaterfallViewMode] = useState<ViewSplitMode>("split")
  const [waterfallSelectedSliceIdx, setWaterfallSelectedSliceIdx] = useState<number | null>(null)
  const [selectedWaterfallIds, setSelectedWaterfallIds] = useState<Set<number>>(new Set())

  const waterfallInitializedForMachineRef = useRef<number | null>(null)

  // Auto-select latest 10 checkpoints once when entering waterfall for a machine
  useEffect(() => {
    if (workstationMode === "waterfall" && briefCheckpoints.length > 0) {
      if (waterfallInitializedForMachineRef.current !== selectedMachineId) {
        waterfallInitializedForMachineRef.current = selectedMachineId
        setSelectedWaterfallIds(new Set(briefCheckpoints.slice(0, 10).map((b) => b.id)))
      }
    }
  }, [workstationMode, briefCheckpoints, selectedMachineId])

  const handleToggleWaterfallId = useCallback((id: number) => {
    setSelectedWaterfallIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  // Live Streaming States (Zero-DB in-memory real-time stream)
  const [isLive, setIsLive] = useState<boolean>(false)
  const [isLivePaused, setIsLivePaused] = useState<boolean>(false)
  const [liveElapsedSec, setLiveElapsedSec] = useState<number>(0)
  const [liveStats, setLiveStats] = useState<{
    packets: number
    droppedPackets: number
    packetLossPct: number
    isSimulated: boolean
    fps: number
    accel_rms: number
    accel_peak: number
    accel_p2p: number
    velocity_rms: number
    crest_factor: number
    kurtosis: number
    iso_zone: string
    dominant_frequency_hz: number
    deviceId: string
    top_peaks: Array<{ freq: number; amp: number }>
  }>({
    packets: 0,
    droppedPackets: 0,
    packetLossPct: 0,
    isSimulated: false,
    fps: 0,
    accel_rms: 0,
    accel_peak: 0,
    accel_p2p: 0,
    velocity_rms: 0,
    crest_factor: 0,
    kurtosis: 0,
    iso_zone: "A",
    dominant_frequency_hz: 0,
    deviceId: "",
    top_peaks: [],
  })
  const [liveStatusMsg, setLiveStatusMsg] = useState<string>("")
  const [dominantPeaksCount, setDominantPeaksCount] = useState<number>(3)
  const liveWsRef = useRef<WebSocket | null>(null)
  const liveTimerRef = useRef<any>(null)
  const isLivePausedRef = useRef<boolean>(false)
  isLivePausedRef.current = isLivePaused
  const reconnectAttemptsRef = useRef<number>(0)
  const liveReconnectTimerRef = useRef<any>(null)
  const hasInitializedLiveSliderRef = useRef<boolean>(false)
  const liveFftFreqsRef = useRef<number[] | null>(null)
  const liveFftAxisRef = useRef<string | null>(null)
  const cachedBaseFftRef = useRef<{ cacheKey: string; yBaseVals: (number | null)[] } | null>(null)

  // Live Current Sensor Telemetry (ESP32-S3 State Node stream)
  const [liveCurrentTelemetry, setLiveCurrentTelemetry] = useState<{
    deviceId: string
    name?: string
    isOnline: boolean
    lastSeen?: string
    channels: Record<string, number>
    history: Array<{ time: number; value: number }>
  } | null>(null)
  const currentWsRef = useRef<WebSocket | null>(null)

  // Left Side Panel UI States
  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState<boolean>(false)
  const [isFilterOpen, setIsFilterOpen] = useState<boolean>(false)
  const [sortField, setSortField] = useState<"date" | "time" | "name" | "rms" | "tag" | "peak">("date")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")
  const [expandedRows, setExpandedRows] = useState<Record<number, boolean>>({})
  const [timestampFilterPreset, setTimestampFilterPreset] = useState<"all" | "today" | "latest10" | "high_rms">("all")
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>("all")
  const [triggerTypeFilter, setTriggerTypeFilter] = useState<"all" | "interval" | "idle" | "threshold" | "manual" | "machining" | "production">("all")

  // Diagnostics Table Multi-Select & Delete Data States
  const [isDeleteMode, setIsDeleteMode] = useState<boolean>(false)
  const [selectedDeleteIds, setSelectedDeleteIds] = useState<Set<number>>(new Set())
  const [lastSelectedId, setLastSelectedId] = useState<number | null>(null)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState<boolean>(false)
  const [isDeletingCheckpoints, setIsDeletingCheckpoints] = useState<boolean>(false)
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null)

  // Manual Live Recording States (Data Aggregator DB Storage, max 10 mins)
  const [isRecording, setIsRecording] = useState<boolean>(false)
  const [recordingElapsedSec, setRecordingElapsedSec] = useState<number>(0)
  const [recordingCheckpointId, setRecordingCheckpointId] = useState<number | null>(null)
  const [showNameModal, setShowNameModal] = useState<boolean>(false)
  const [sessionNameInput, setSessionNameInput] = useState<string>("")
  const [isSavingName, setIsSavingName] = useState<boolean>(false)

  // Diagnostics Controls
  const [mode, setMode] = useState<AnalysisMode>("fft")
  const modeRef = useRef<AnalysisMode>(mode)
  modeRef.current = mode
  const [spectrumType, setSpectrumType] = useState<SpectrumType>("fft")
  const [selectedAxis, setSelectedAxis] = useState<AxisType>("z")
  const selectedAxisRef = useRef<AxisType>(selectedAxis)
  selectedAxisRef.current = selectedAxis

  // Independent Time Domain Waveform Axis (Single-axis selection: strictly one active at a time)
  const [selectedTimeAxis, setSelectedTimeAxis] = useState<AxisType>("z")
  const selectedTimeAxisRef = useRef<AxisType>(selectedTimeAxis)
  selectedTimeAxisRef.current = selectedTimeAxis

  // Multi-axis checkbox selection for FFT spectrum (default: all three axes displayed simultaneously)
  const [selectedAxes, setSelectedAxes] = useState<{ x: boolean; y: boolean; z: boolean }>({
    x: true,
    y: true,
    z: true,
  })
  const selectedAxesRef = useRef(selectedAxes)
  selectedAxesRef.current = selectedAxes

  const [selectedUnit, setSelectedUnit] = useState<VibrationUnit>("accel")
  const [showBaseline, setShowBaseline] = useState<boolean>(false)
  const [showDefects, setShowDefects] = useState<boolean>(false)
  const [showDominant, setShowDominant] = useState<boolean>(false)
  const [showPeaks, setShowPeaks] = useState<boolean>(false)
  const [showTimeSeries, setShowTimeSeries] = useState<boolean>(true)
  const [showKpiBanner, setShowKpiBanner] = useState<boolean>(false)
  const [isSettingBase, setIsSettingBase] = useState<boolean>(false)

  // Plot Data
  const [fftData, setFftData] = useState<FftPlotResponse | null>(null)
  const [fftDataX, setFftDataX] = useState<FftPlotResponse | null>(null)
  const [fftDataY, setFftDataY] = useState<FftPlotResponse | null>(null)
  const [fftDataZ, setFftDataZ] = useState<FftPlotResponse | null>(null)
  const [baseFftData, setBaseFftData] = useState<FftPlotResponse | null>(null)
  const [timeData, setTimeData] = useState<TimeDomainPlotResponse | null>(null)
  const [baseTimeData, setBaseTimeData] = useState<TimeDomainPlotResponse | null>(null)
  const [defectResults, setDefectResults] = useState<BearingDefectResults | null>(null)

  // Loading / Error
  const [loading, setLoading] = useState<boolean>(false)
  const [baseLoading, setBaseLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  // Dynamic Time-Domain Zoom States
  const [timeZoomRange, setTimeZoomRange] = useState<{ min: number; max: number } | null>(null)
  const [timeZoomLoading, setTimeZoomLoading] = useState<boolean>(false)

  // Draggable Splitter & Viewport Layout States
  const [timeSeriesHeight, setTimeSeriesHeight] = useState<number>(290)
  const [, setIsDraggingDivider] = useState<boolean>(false)

  // Professional Analyzer Settings (OROS / NI DAQ Mode)
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false)
  const [windowFunction, setWindowFunction] = useState<string>("hann")
  const [fftLines, setFftLines] = useState<number>(2500)
  const [hpCutoffFreq, setHpCutoffFreq] = useState<number>(2.0)
  const [yScaleType, setYScaleType] = useState<"linear" | "log">("linear")
  const [xScaleType, setXScaleType] = useState<"linear" | "log">("linear")
  const [amplitudeScale, setAmplitudeScale] = useState<AmplitudeScale>("standard")
  const [harmonicOrdersCount, setHarmonicOrdersCount] = useState<number>(5)
  const [faultBPFO, setFaultBPFO] = useState<boolean>(true)
  const [faultBPFI, setFaultBPFI] = useState<boolean>(true)
  const [faultBSF, setFaultBSF] = useState<boolean>(true)
  const [faultFTF, setFaultFTF] = useState<boolean>(true)
  const [manualStartSec, setManualStartSec] = useState<string>("")
  const [manualEndSec, setManualEndSec] = useState<string>("")

  // FFT Y-Axis Autoscale & Custom Range States
  const [fftAutoscaleY, setFftAutoscaleY] = useState<boolean>(true)
  const [fftManualYMax, setFftManualYMax] = useState<number | null>(null)
  const [fftManualYMin, setFftManualYMin] = useState<number | null>(null)
  const [fftCustomYInput, setFftCustomYInput] = useState<string>("")

  // Time Series Y-Axis Zoom / Amplitude Scale State
  const [timeYScale, setTimeYScale] = useState<{ min: number; max: number } | null>(null)
  const timeDebounceTimerRef = useRef<any>(null)

  // Interactive Range Slider (Client-Side Instant Zoom)
  const [sliderMin, setSliderMin] = useState<number>(0)
  const [sliderMax, setSliderMax] = useState<number>(0)
  const [isDraggingSlider, setIsDraggingSlider] = useState<"min" | "max" | "pan" | null>(null)
  const sliderTrackRef = useRef<HTMLDivElement>(null)
  const leftHandleRef = useRef<HTMLDivElement>(null)
  const rightHandleRef = useRef<HTMLDivElement>(null)
  const selectionFillRef = useRef<HTMLDivElement>(null)
  const leftTooltipRef = useRef<HTMLDivElement>(null)
  const rightTooltipRef = useRef<HTMLDivElement>(null)

  // Mutable refs for wheel listeners (keeps zoom smooth without re-attaching listeners)
  const sliderMinRef = useRef<number>(sliderMin)
  sliderMinRef.current = sliderMin
  const sliderMaxRef = useRef<number>(sliderMax)
  sliderMaxRef.current = sliderMax
  const fftAutoscaleYRef = useRef<boolean>(fftAutoscaleY)
  fftAutoscaleYRef.current = fftAutoscaleY
  const fftManualYMaxRef = useRef<number | null>(fftManualYMax)
  fftManualYMaxRef.current = fftManualYMax
  const fftManualYMinRef = useRef<number | null>(fftManualYMin)
  fftManualYMinRef.current = fftManualYMin
  const yScaleTypeRef = useRef<"linear" | "log">(yScaleType)
  yScaleTypeRef.current = yScaleType
  const xScaleTypeRef = useRef<"linear" | "log">(xScaleType)
  xScaleTypeRef.current = xScaleType
  const spectrumTypeRef = useRef<SpectrumType>(spectrumType)
  spectrumTypeRef.current = spectrumType
  const timeZoomRangeRef = useRef<{ min: number; max: number } | null>(timeZoomRange)
  timeZoomRangeRef.current = timeZoomRange
  const timeYScaleRef = useRef<{ min: number; max: number } | null>(timeYScale)
  timeYScaleRef.current = timeYScale

  // Auto-sync slider limits whenever FFT or Time data loads or scale type changes
  useEffect(() => {
    if (mode === "fft" || mode === "defects") {
      if (fftData && fftData.frequencies.length > 0) {
        const f0 = fftData.frequencies[0]
        const fn = Math.min(fftData.frequencies[fftData.frequencies.length - 1], 10000)
        const minPos = fftData.frequencies.find((f) => f > 0) || 1.0
        const effMin = xScaleType === "log" ? minPos : f0
        if (sliderMax <= sliderMin || sliderMax === 0) {
          setSliderMin(effMin)
          setSliderMax(fn)
        } else if (sliderMax > fn || sliderMin < effMin) {
          const clampedMin = Math.max(effMin, Math.min(sliderMin, fn - 2))
          const clampedMax = Math.min(fn, Math.max(sliderMax, clampedMin + 2))
          setSliderMin(clampedMin)
          setSliderMax(clampedMax)
        }
      }
    } else if (mode === "timedomain") {
      if (timeData && timeData.values.length > 0) {
        const minT = timeData.times && timeData.times.length > 0 ? timeData.times[0] : 0
        const maxT =
          timeData.total_session_duration ||
          (timeData.times && timeData.times.length > 0
            ? timeData.times[timeData.times.length - 1]
            : timeData.values.length / (timeData.sample_rate || 26666.666))
        if (sliderMax <= sliderMin || sliderMax === 0) {
          setSliderMin(minT)
          setSliderMax(maxT)
        } else if (sliderMax > maxT || sliderMin < minT) {
          const clampedMin = Math.max(minT, Math.min(sliderMin, maxT - 0.001))
          const clampedMax = Math.min(maxT, Math.max(sliderMax, clampedMin + 0.001))
          setSliderMin(clampedMin)
          setSliderMax(clampedMax)
        }
      }
    }
  }, [fftData, timeData, mode, xScaleType])

  // uPlot DOM References (Main Spectrum Chart)
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const uplotInstanceRef = useRef<uPlot | null>(null)
  const tooltipElementRef = useRef<HTMLDivElement | null>(null)

  // Track chart plotting area bounding box to match slider with X-axis ticks
  const [chartPlotBounds, setChartPlotBounds] = useState<{ left: number; width: number }>({ left: 68, width: 0 })

  const syncPlotBounds = useCallback((u: uPlot | null) => {
    if (!u) return
    const left = u.over?.offsetLeft ?? u.bbox?.left ?? 0
    const width = u.over?.offsetWidth ?? u.bbox?.width ?? 0
    if (left > 0 && width > 0) {
      setChartPlotBounds((prev) => {
        if (Math.abs(prev.left - left) < 0.5 && Math.abs(prev.width - width) < 0.5) return prev
        return { left, width }
      })
    }
  }, [])

  // uPlot DOM References (Bottom Time Series Waveform Chart)
  const timeChartContainerRef = useRef<HTMLDivElement>(null)
  const timeUplotInstanceRef = useRef<uPlot | null>(null)
  const timeTooltipElementRef = useRef<HTMLDivElement | null>(null)

  // Stable tracking refs to avoid chart snapping & re-creation
  const lastModeRef = useRef<AnalysisMode>(mode)
  const lastUnitRef = useRef<VibrationUnit>(selectedUnit)
  const lastBaselineRef = useRef<boolean>(showBaseline)
  const lastTimeBaselineRef = useRef<boolean>(showBaseline)
  const lastYScaleRef = useRef<"linear" | "log">(yScaleType)
  const lastXScaleRef = useRef<"linear" | "log">(xScaleType)
  const lastAutoscaleYRef = useRef<boolean>(fftAutoscaleY)
  const lastManualYMaxRef = useRef<number | null>(fftManualYMax)
  const lastManualYMinRef = useRef<number | null>(fftManualYMin)
  const lastTimeYScaleRef = useRef<{ min: number; max: number } | null>(timeYScale)
  const fftDataRef = useRef<FftPlotResponse | null>(fftData)
  fftDataRef.current = fftData
  const timeSeriesChartDataRef = useRef<any>(null)
  const prevCheckpointRef = useRef<number | null>(null)
  const prevMasterRef = useRef<number | null>(null)
  const prevAxisRef = useRef<string | null>(null)
  const annotationsStateRef = useRef<{
    showDominant: boolean
    showDefects: boolean
    showPeaks: boolean
    activeTopPeaks: Array<{ freq: number; amp: number }>
    dominantPeaksCount: number
    dominantFreq: number
    currentDefectFreqs: any
    faultBPFO: boolean
    faultBPFI: boolean
    faultBSF: boolean
    faultFTF: boolean
    harmonicOrdersCount: number
    mode: AnalysisMode
    fftData: FftPlotResponse | null
    selectedUnit: VibrationUnit
    spectrumType: SpectrumType
    amplitudeScale: AmplitudeScale
    unitSuffix: string
  }>({
    showDominant,
    showDefects,
    showPeaks: false,
    activeTopPeaks: [],
    dominantPeaksCount: 3,
    dominantFreq: 0,
    currentDefectFreqs: null,
    faultBPFO,
    faultBPFI,
    faultBSF,
    faultFTF,
    harmonicOrdersCount,
    mode,
    fftData,
    selectedUnit,
    spectrumType,
    amplitudeScale: "standard",
    unitSuffix: "g",
  })

  // Synchronize initialMachineId prop changes (e.g. from Fleet overview)
  useEffect(() => {
    if (initialMachineId != null && initialMachineId !== selectedMachineId) {
      setSelectedMachineId(initialMachineId)
    }
  }, [initialMachineId])

  // Synchronize initialCheckpointId prop changes and resolve master_id/axis
  useEffect(() => {
    if (initialCheckpointId != null) {
      setActiveCheckpointId(initialCheckpointId)
      api.getCheckpoint(initialCheckpointId).then((cp) => {
        if (cp) {
          if (cp.master_id) setSelectedMasterId(cp.master_id)
          if (cp.axis) {
            const cpAx = cp.axis.toLowerCase() as AxisType
            setSelectedAxis(cpAx)
            setSelectedTimeAxis(cpAx)
          }
          const mTable = masterTables.find((m) => m.id === cp.master_id)
          if (mTable && mTable.machine_id) {
            setSelectedMachineId(mTable.machine_id)
          }
        }
      }).catch(() => { })
    }
  }, [initialCheckpointId, masterTables])

  // Sensors for selected machine
  const availableSensors = useMemo(() => {
    if (!selectedMachineId) return []
    return masterTables.filter((m) => m.machine_id === selectedMachineId)
  }, [masterTables, selectedMachineId])

  // Automatically select first sensor when machine changes
  useEffect(() => {
    if (availableSensors.length > 0) {
      const exists = availableSensors.some((s) => s.id === selectedMasterId)
      if (!exists) {
        setSelectedMasterId(availableSensors[0].id)
      }
    } else {
      setSelectedMasterId(null)
    }
  }, [availableSensors, selectedMasterId])

  // Fetch Checkpoints (full & brief) when sensor changes
  useEffect(() => {
    setSelectedDeleteIds(new Set())
    setLastSelectedId(null)
    if (!selectedMasterId) {
      setBriefCheckpoints([])
      setCheckpoints([])
      return
    }

    let isMounted = true
    Promise.all([
      api.getCheckpointsBrief(selectedMasterId).catch(() => [] as CheckpointBrief[]),
      api.getCheckpoints(selectedMasterId).catch(() => [] as Checkpoint[]),
    ]).then(([briefs, cps]) => {
      if (!isMounted) return
      setBriefCheckpoints(briefs)
      setCheckpoints(cps)
      if (briefs.length > 0) {
        setActiveCheckpointId((curr) => {
          if (initialCheckpointId && briefs.some((b) => b.id === initialCheckpointId)) {
            return initialCheckpointId
          }
          if (!curr || !briefs.some((b) => b.id === curr)) {
            const latestWithWaveform = briefs.find((b) => b.has_waveform !== false)
            return (latestWithWaveform || briefs[0]).id
          }
          return curr
        })
      } else if (cps.length > 0) {
        setActiveCheckpointId((curr) => {
          if (initialCheckpointId && cps.some((c) => c.id === initialCheckpointId)) {
            return initialCheckpointId
          }
          if (!curr || !cps.some((c) => c.id === curr)) {
            return cps[0].id
          }
          return curr
        })
      }
    })

    return () => {
      isMounted = false
    }
  }, [selectedMasterId, initialCheckpointId])

  // Refresh checkpoints without full page reset
  const [isRefreshingEntries, setIsRefreshingEntries] = useState(false)
  const refreshCheckpoints = useCallback(async () => {
    if (!selectedMasterId || isRefreshingEntries) return
    setIsRefreshingEntries(true)
    try {
      const [briefs, cps] = await Promise.all([
        api.getCheckpointsBrief(selectedMasterId).catch(() => [] as CheckpointBrief[]),
        api.getCheckpoints(selectedMasterId).catch(() => [] as Checkpoint[]),
      ])
      setBriefCheckpoints(briefs)
      setCheckpoints(cps)
    } finally {
      setIsRefreshingEntries(false)
    }
  }, [selectedMasterId, isRefreshingEntries])

  // Live Manual Recording Handlers (Max limit 10 minutes)
  const handleStartRecording = useCallback(() => {
    if (!liveWsRef.current || liveWsRef.current.readyState !== WebSocket.OPEN) {
      console.warn("[LiveWS] Cannot start recording: WebSocket is not open.")
      return
    }
    liveWsRef.current.send(JSON.stringify({ action: "start_recording" }))
    setIsRecording(true)
    setRecordingElapsedSec(0)
  }, [])

  const handleStopRecording = useCallback(() => {
    if (!liveWsRef.current || liveWsRef.current.readyState !== WebSocket.OPEN) return
    liveWsRef.current.send(JSON.stringify({ action: "stop_recording", reason: "user_stopped" }))
    setIsRecording(false)
  }, [])

  const handleSaveSessionName = useCallback(async () => {
    if (!recordingCheckpointId) {
      setShowNameModal(false)
      return
    }
    const cleanName = sessionNameInput.trim()
    setIsSavingName(true)
    try {
      if (cleanName) {
        await api.setCheckpointName(recordingCheckpointId, cleanName)
      }
      setShowNameModal(false)
      setSessionNameInput("")
      await refreshCheckpoints()
    } catch (err) {
      console.error("Failed to save checkpoint session name:", err)
    } finally {
      setIsSavingName(false)
    }
  }, [recordingCheckpointId, sessionNameInput, refreshCheckpoints])

  // Timer for manual recording (max 10 mins = 600s)
  useEffect(() => {
    let timer: any = null
    if (isRecording) {
      timer = setInterval(() => {
        setRecordingElapsedSec((prev) => {
          if (prev >= 600) {
            handleStopRecording()
            return 600
          }
          return prev + 1
        })
      }, 1000)
    }
    return () => {
      if (timer) clearInterval(timer)
    }
  }, [isRecording, handleStopRecording])

  // Helper to format ISO timestamp into clean date & time parts
  const formatTimestamp = useCallback((ts?: string | null) => {
    if (!ts) return { date: "--", time: "--", full: "--" }
    try {
      const d = new Date(ts)
      if (isNaN(d.getTime())) {
        const parts = ts.replace("T", " ").split(" ")
        return { date: parts[0] || "--", time: parts[1]?.slice(0, 8) || "--", full: ts }
      }
      const year = d.getFullYear()
      const month = String(d.getMonth() + 1).padStart(2, "0")
      const day = String(d.getDate()).padStart(2, "0")
      const hours = String(d.getHours()).padStart(2, "0")
      const mins = String(d.getMinutes()).padStart(2, "0")
      const secs = String(d.getSeconds()).padStart(2, "0")
      const date = `${year}-${month}-${day}`
      const time = `${hours}:${mins}:${secs}`
      return { date, time, full: `${date} ${time}` }
    } catch {
      return { date: "--", time: "--", full: ts || "--" }
    }
  }, [])

  // Fetch bearing defect metadata for machine
  useEffect(() => {
    if (!selectedMachineId) return
    api.getMachineDefects(selectedMachineId).then((defects) => {
      setDefectResults(defects)
    }).catch(() => {
      setDefectResults(null)
    })
  }, [selectedMachineId])

  // Active checkpoint object
  const currentBrief = useMemo(() => {
    return briefCheckpoints.find((b) => b.id === activeCheckpointId) || null
  }, [briefCheckpoints, activeCheckpointId])

  const currentCp = useMemo(() => {
    return checkpoints.find((c) => c.id === activeCheckpointId) || null
  }, [checkpoints, activeCheckpointId])

  const currentBaseCheckpoint = useMemo(() => {
    return checkpoints.find((c) => c.is_base) || briefCheckpoints.find((b) => b.is_base) || null
  }, [checkpoints, briefCheckpoints])

  // Available dates with run counts (newest-first) for the date dropdown
  const availableDatesWithCounts = useMemo(() => {
    const map = new Map<string, number>()
    checkpoints.forEach((cp) => {
      const dt = formatTimestamp(cp.start)
      if (dt.date && dt.date !== "--") {
        map.set(dt.date, (map.get(dt.date) ?? 0) + 1)
      }
    })
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0])) // newest-first
  }, [checkpoints, formatTimestamp])

  // Filtered & Sorted Checkpoints for Left Panel Table
  const filteredCheckpoints = useMemo(() => {
    let list = [...checkpoints]

    // 1. Date filter (Dropdown specific date takes precedence, then preset "today")
    if (selectedDateFilter !== "all") {
      list = list.filter((cp) => {
        const dt = formatTimestamp(cp.start)
        return dt.date === selectedDateFilter
      })
    } else if (timestampFilterPreset === "today") {
      const now = new Date()
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
      list = list.filter((cp) => {
        const dt = formatTimestamp(cp.start)
        return dt.date === todayStr
      })
    }

    // 2. Trigger type filter (INT, IDLE, MAN, CUT)
    if (triggerTypeFilter !== "all") {
      list = list.filter((cp) => {
        const raw = (cp.trigger_type || "interval").toLowerCase().trim()
        if (triggerTypeFilter === "idle" || triggerTypeFilter === "threshold") {
          return raw === "idle" || raw === "threshold"
        }
        if (triggerTypeFilter === "interval") {
          return raw === "interval" || !cp.trigger_type
        }
        if (triggerTypeFilter === "manual") {
          return raw === "manual"
        }
        if (triggerTypeFilter === "machining" || triggerTypeFilter === "production") {
          return raw === "machining" || raw === "production" || raw === "cut"
        }
        return raw === triggerTypeFilter
      })
    }

    // 3. Condition / High RMS filter (ISO 10816 Zone C/D or elevated vibration)
    if (timestampFilterPreset === "high_rms") {
      list = list.filter((cp) => {
        const vRms = cp.velocity_rms ?? null
        const aRms = cp.accel_rms ?? null
        const zone = cp.iso_zone?.toUpperCase()
        return (
          zone === "C" ||
          zone === "D" ||
          (vRms != null && vRms >= 2.8) ||
          (aRms != null && aRms >= 1.0) ||
          (cp.accel_peak != null && cp.accel_peak >= 2.0)
        )
      })
    }

    // 4. Sort (date, time, rms, tag)
    list.sort((a, b) => {
      if (sortField === "date" || sortField === "time") {
        const timeA = a.start ? new Date(a.start).getTime() : 0
        const timeB = b.start ? new Date(b.start).getTime() : 0
        return sortDirection === "asc" ? timeA - timeB : timeB - timeA
      } else if (sortField === "rms") {
        const rmsA = a.accel_rms ?? a.velocity_rms ?? 0
        const rmsB = b.accel_rms ?? b.velocity_rms ?? 0
        return sortDirection === "asc" ? rmsA - rmsB : rmsB - rmsA
      } else if (sortField === "peak") {
        const peakA = a.accel_peak ?? 0
        const peakB = b.accel_peak ?? 0
        return sortDirection === "asc" ? peakA - peakB : peakB - peakA
      } else if (sortField === "name") {
        const nameA = a.name || ""
        const nameB = b.name || ""
        return sortDirection === "asc" ? nameA.localeCompare(nameB) : nameB.localeCompare(nameA)
      } else if (sortField === "tag") {
        const tagA = getCheckpointTag(a).tag
        const tagB = getCheckpointTag(b).tag
        return sortDirection === "asc" ? tagA.localeCompare(tagB) : tagB.localeCompare(tagA)
      }
      return 0
    })

    // 5. Preset "latest10" slice applied after all criteria filters
    if (timestampFilterPreset === "latest10") {
      list = list.slice(0, 10)
    }

    return list
  }, [checkpoints, selectedDateFilter, timestampFilterPreset, triggerTypeFilter, sortField, sortDirection, formatTimestamp])

  const isDateOrPresetFilterActive = timestampFilterPreset !== "all" || selectedDateFilter !== "all"
  const isFilterActive = isDateOrPresetFilterActive || triggerTypeFilter !== "all"
  const isManualFilter = triggerTypeFilter === "manual"

  // Reset name sort if user leaves manual filter tab
  useEffect(() => {
    if (!isManualFilter && sortField === "name") {
      setSortField("date")
    }
  }, [isManualFilter, sortField])

  // Automatically keep activeCheckpointId synchronized with visible filtered checkpoints
  useEffect(() => {
    if (filteredCheckpoints.length > 0) {
      if (!activeCheckpointId || !filteredCheckpoints.some((c) => c.id === activeCheckpointId)) {
        setActiveCheckpointId(filteredCheckpoints[0].id)
      }
    }
  }, [filteredCheckpoints, activeCheckpointId])

  const resetFilters = useCallback(() => {
    setTimestampFilterPreset("all")
    setSelectedDateFilter("all")
    setTriggerTypeFilter("all")
  }, [])

  // Table Virtualization for Tens of Thousands of Rows (60 FPS DOM Windowing)
  const [tableScrollTop, setTableScrollTop] = useState<number>(0)
  const [tableViewportHeight, setTableViewportHeight] = useState<number>(450)
  const tableScrollContainerRef = useRef<HTMLDivElement>(null)

  const handleTableScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setTableScrollTop(e.currentTarget.scrollTop)
  }, [])

  useEffect(() => {
    const el = tableScrollContainerRef.current
    if (!el) return
    setTableViewportHeight(el.clientHeight || 450)
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.height > 0) {
          setTableViewportHeight(entry.contentRect.height)
        }
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const ROW_HEIGHT_COLLAPSED = 31
  const ROW_HEIGHT_EXPANDED = 96
  const VIRTUAL_OVERSCAN = 6

  const { virtualTotalHeight, virtualVisibleItems } = useMemo(() => {
    let currentOffset = 0
    const offsets: Array<{ cp: Checkpoint; top: number; height: number; index: number }> = []

    for (let i = 0; i < filteredCheckpoints.length; i++) {
      const cp = filteredCheckpoints[i]
      const isExpanded = !!expandedRows[cp.id]
      const height = isExpanded ? ROW_HEIGHT_EXPANDED : ROW_HEIGHT_COLLAPSED
      offsets.push({ cp, top: currentOffset, height, index: i })
      currentOffset += height
    }

    const viewportTop = Math.max(0, tableScrollTop - VIRTUAL_OVERSCAN * ROW_HEIGHT_COLLAPSED)
    const viewportBottom = tableScrollTop + tableViewportHeight + VIRTUAL_OVERSCAN * ROW_HEIGHT_COLLAPSED

    const visible = offsets.filter(
      (item) => item.top + item.height >= viewportTop && item.top <= viewportBottom
    )

    return {
      virtualTotalHeight: currentOffset,
      virtualVisibleItems: visible,
    }
  }, [filteredCheckpoints, expandedRows, tableScrollTop, tableViewportHeight])

  // Selected sensor metadata
  const currentSensor = useMemo(() => {
    return masterTables.find((s) => s.id === selectedMasterId) || null
  }, [masterTables, selectedMasterId])

  // Mapped Current Sensor Node (ESP32-S3 State Node) for current sensor / machine
  const mappedStateNodeConfig = useMemo(() => {
    if (currentSensor?.state_node_id && currentSensor.state_node_id.trim()) {
      return {
        deviceId: currentSensor.state_node_id.trim(),
        channel: (currentSensor.state_node_channel || "ch0").toLowerCase().trim(),
        idleCurrent: currentSensor.idle_current,
        idleMin: currentSensor.idle_current_min,
        idleMax: currentSensor.idle_current_max,
        targetPoint: currentSensor.measurement_point || `Point #${currentSensor.id}`,
      }
    }
    if (selectedMachineId) {
      const machineSensorWithNode = availableSensors.find((s) => s.state_node_id && s.state_node_id.trim())
      if (machineSensorWithNode) {
        return {
          deviceId: machineSensorWithNode.state_node_id!.trim(),
          channel: (machineSensorWithNode.state_node_channel || "ch0").toLowerCase().trim(),
          idleCurrent: machineSensorWithNode.idle_current,
          idleMin: machineSensorWithNode.idle_current_min,
          idleMax: machineSensorWithNode.idle_current_max,
          targetPoint: machineSensorWithNode.measurement_point || `Point #${machineSensorWithNode.id}`,
        }
      }
    }
    return null
  }, [currentSensor, availableSensors, selectedMachineId])

  const isCurrentNodeConnected = Boolean(
    mappedStateNodeConfig &&
    (liveCurrentTelemetry?.isOnline || (liveCurrentTelemetry?.history && liveCurrentTelemetry.history.length > 0))
  )

  // Defect frequencies for the current sensor (normalized to handle both API naming styles)
  const currentDefectFreqs = useMemo(() => {
    const raw =
      fftData?.defect_frequencies ||
      defectResults?.results?.find((r) => r.master_table_id === selectedMasterId)?.defect_frequencies ||
      null

    if (!raw) return null

    const rpm =
      raw.shaft_speed_rpm ??
      currentSensor?.rpm ??
      (fftData?.rpm ?? null)

    const shaft_speed_hz =
      raw.shaft_freq_1x_hz ??
      raw.shaft_speed_hz ??
      (rpm ? rpm / 60 : undefined)

    const bpfo_orders = faultBPFO ? (raw.outer_race_order ?? raw.bpfo_orders ?? undefined) : undefined
    const bpfo_hz = faultBPFO
      ? (raw.outer_race_hz ?? raw.bpfo_hz ?? (bpfo_orders != null && shaft_speed_hz != null ? bpfo_orders * shaft_speed_hz : undefined))
      : undefined

    const bpfi_orders = faultBPFI ? (raw.inner_race_order ?? raw.bpfi_orders ?? undefined) : undefined
    const bpfi_hz = faultBPFI
      ? (raw.inner_race_hz ?? raw.bpfi_hz ?? (bpfi_orders != null && shaft_speed_hz != null ? bpfi_orders * shaft_speed_hz : undefined))
      : undefined

    const bsf_orders = faultBSF ? (raw.ball_spin_order ?? raw.bsf_orders ?? undefined) : undefined
    const bsf_hz = faultBSF
      ? (raw.ball_spin_hz ?? raw.bsf_hz ?? (bsf_orders != null && shaft_speed_hz != null ? bsf_orders * shaft_speed_hz : undefined))
      : undefined

    const ftf_orders = faultFTF ? (raw.cage_defect_order ?? raw.ftf_orders ?? undefined) : undefined
    const ftf_hz = faultFTF
      ? (raw.cage_defect_hz ?? raw.ftf_hz ?? (ftf_orders != null && shaft_speed_hz != null ? ftf_orders * shaft_speed_hz : undefined))
      : undefined

    return {
      shaft_speed_hz,
      shaft_speed_rpm: rpm,
      bpfo_hz,
      bpfo_orders,
      bpfi_hz,
      bpfi_orders,
      bsf_hz,
      bsf_orders,
      ftf_hz,
      ftf_orders,
    }
  }, [fftData, defectResults, selectedMasterId, currentSensor, faultBPFO, faultBPFI, faultBSF, faultFTF])

  // Primary Data Fetching Effect
  const fetchData = useCallback(async () => {
    if (isLive) return
    if (!activeCheckpointId) return
    setLoading(true)
    setError(null)

    try {
      // Fetch all three FFT spectra (X, Y, Z) and Time-Domain waveform concurrently
      const targetAxis = selectedAxisRef.current || selectedAxis
      const targetTimeAxis = selectedTimeAxisRef.current || selectedTimeAxis
      const triFftReq = api
        .getTriaxialFftPlot(
          activeCheckpointId,
          fftLines,
          0,
          10000,
          selectedUnit,
          windowFunction,
          hpCutoffFreq,
          "linear",
          "fft"
        )
        .catch(() => ({ x: null, y: null, z: null }))

      // Retain active time-domain zoom window across data / checkpoint changes
      const activeTimeZoom = timeZoomRangeRef.current
      const hasActiveTimeZoom = activeTimeZoom != null && activeTimeZoom.max > activeTimeZoom.min

      const timeReq = (hasActiveTimeZoom
        ? api.getTimeDomainPlot(activeCheckpointId, targetTimeAxis, 3000, activeTimeZoom.min, activeTimeZoom.max)
        : api.getTimeDomainPlot(activeCheckpointId, targetTimeAxis, 3000)
      ).catch((err) => {
        console.warn("Time-domain fetch warning:", err)
        return null
      })

      const [triFftRes, timeRes] = await Promise.all([
        triFftReq,
        timeReq,
      ])

      const fftXRes = triFftRes.x
      const fftYRes = triFftRes.y
      const fftZRes = triFftRes.z

      setFftDataX(fftXRes)
      setFftDataY(fftYRes)
      setFftDataZ(fftZRes)

      const activeFft = (targetAxis === "x" ? fftXRes : targetAxis === "y" ? fftYRes : fftZRes) || fftZRes || fftXRes || fftYRes
      setFftData(activeFft)
      setTimeData(timeRes)

      // Time zoom retention verification against new timeRes
      if (hasActiveTimeZoom && activeTimeZoom != null) {
        const totalDur =
          timeRes?.total_session_duration ||
          (timeRes?.times && timeRes.times.length > 0 ? timeRes.times[timeRes.times.length - 1] : 5.0)
        if (activeTimeZoom.min < totalDur) {
          const clampedMin = Math.max(0, activeTimeZoom.min)
          const clampedMax = Math.min(totalDur, Math.max(clampedMin + 0.0002, activeTimeZoom.max))
          setTimeZoomRange({ min: clampedMin, max: clampedMax })
          timeZoomRangeRef.current = { min: clampedMin, max: clampedMax }
          setManualStartSec(clampedMin.toFixed(4))
          setManualEndSec(clampedMax.toFixed(4))
        } else {
          setTimeZoomRange(null)
          timeZoomRangeRef.current = null
          setManualStartSec("")
          setManualEndSec("")
        }
      }

      if (!activeFft && !timeRes) {
        const currentCp = checkpoints.find((c) => c.id === activeCheckpointId)
        if (currentCp && currentCp.accel_rms != null) {
          setError(
            `Checkpoint #${activeCheckpointId} has summary metrics (RMS: ${currentCp.accel_rms.toFixed(3)}g, Peak: ${currentCp.accel_peak != null ? currentCp.accel_peak.toFixed(3) + "g" : "-"}, ISO: ${currentCp.iso_zone || "-"}), but no raw waveform burst was stored for this capture.`
          )
        } else {
          setError("Failed to load vibration telemetry for this checkpoint/axis")
        }
      }

      // Check if this is initial mount or a change of checkpoint, sensor, or axis
      const isInitialMount = prevCheckpointRef.current === null && prevMasterRef.current === null
      prevCheckpointRef.current = activeCheckpointId
      prevMasterRef.current = selectedMasterId
      prevAxisRef.current = selectedAxis

      if (mode === "fft" || mode === "defects") {
        if (activeFft && activeFft.frequencies.length > 0) {
          const f0 = activeFft.frequencies[0]
          const fn = Math.min(activeFft.frequencies[activeFft.frequencies.length - 1], 10000)
          const minPos = activeFft.frequencies.find((f: number) => f > 0) || 1.0
          const effMin = xScaleTypeRef.current === "log" ? minPos : f0

          const curMin = sliderMinRef.current
          const curMax = sliderMaxRef.current

          if (isInitialMount || curMax <= curMin || curMax === 0) {
            setSliderMin(effMin)
            setSliderMax(fn)
            sliderMinRef.current = effMin
            sliderMaxRef.current = fn
          } else {
            // Retain user's active zoom & pan range, clamping within the newly loaded data boundary
            const clampedMin = Math.max(effMin, Math.min(curMin, fn - 2))
            const clampedMax = Math.min(fn, Math.max(curMax, clampedMin + 2))
            setSliderMin(clampedMin)
            setSliderMax(clampedMax)
            sliderMinRef.current = clampedMin
            sliderMaxRef.current = clampedMax
            if (uplotInstanceRef.current) {
              uplotInstanceRef.current.setScale("x", { min: clampedMin, max: clampedMax })
              if (!fftAutoscaleYRef.current && fftManualYMaxRef.current != null) {
                uplotInstanceRef.current.setScale("y", { min: fftManualYMinRef.current ?? 0, max: fftManualYMaxRef.current })
              }
              uplotInstanceRef.current.redraw()
            }
          }
        }
      } else if (mode === "timedomain") {
        if (timeRes && timeRes.values.length > 0) {
          const minT = timeRes.times && timeRes.times.length > 0 ? timeRes.times[0] : 0
          const maxT =
            timeRes.total_session_duration ||
            (timeRes.times && timeRes.times.length > 0
              ? timeRes.times[timeRes.times.length - 1]
              : timeRes.values.length / (timeRes.sample_rate || 26666.666))
          const curMin = sliderMinRef.current
          const curMax = sliderMaxRef.current
          if (isInitialMount || curMax <= curMin || curMax === 0) {
            setSliderMin(minT)
            setSliderMax(maxT)
            sliderMinRef.current = minT
            sliderMaxRef.current = maxT
          } else {
            const clampedMin = Math.max(minT, Math.min(curMin, maxT - 0.001))
            const clampedMax = Math.min(maxT, Math.max(curMax, clampedMin + 0.001))
            setSliderMin(clampedMin)
            setSliderMax(clampedMax)
            sliderMinRef.current = clampedMin
            sliderMaxRef.current = clampedMax
          }
        }
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || "Failed to load vibration telemetry")
    } finally {
      setLoading(false)
    }
  }, [isLive, activeCheckpointId, selectedAxis, selectedUnit, mode, selectedMasterId, fftLines, windowFunction, hpCutoffFreq])

  useEffect(() => {
    if (workstationMode === "diagnostic") {
      fetchData()
    }
  }, [fetchData, workstationMode])

  // Dedicated Baseline Data Fetcher (Operates in BOTH Offline and Live Stream modes)
  useEffect(() => {
    if (!showBaseline || !selectedMasterId) {
      if (!showBaseline) {
        setBaseFftData(null)
        setBaseTimeData(null)
      }
      setBaseLoading(false)
      return
    }

    let isMounted = true
    setBaseLoading(true)

    const activeTimeZoom = timeZoomRangeRef.current
    const hasActiveTimeZoom = activeTimeZoom != null && activeTimeZoom.max > activeTimeZoom.min

    Promise.all([
      api
        .getRecentBaseFftPlot(
          selectedMasterId,
          selectedAxis,
          fftLines,
          0,
          10000,
          selectedUnit,
          windowFunction,
          hpCutoffFreq,
          "linear",
          "fft"
        )
        .catch((err) => {
          console.warn("Baseline FFT fetch error/warning:", err)
          return null
        }),
      (hasActiveTimeZoom
        ? api.getRecentBaseTimeDomainPlot(selectedMasterId, selectedTimeAxis, 3000, activeTimeZoom.min, activeTimeZoom.max)
        : api.getRecentBaseTimeDomainPlot(selectedMasterId, selectedTimeAxis, 3000)
      ).catch((err) => {
        console.warn("Baseline Time fetch error/warning:", err)
        return null
      }),
    ]).then(([baseFftRes, baseTimeRes]) => {
      if (!isMounted) return
      setBaseFftData(baseFftRes)
      setBaseTimeData(baseTimeRes)
      setBaseLoading(false)
    }).catch(() => {
      if (!isMounted) return
      setBaseLoading(false)
    })

    return () => {
      isMounted = false
    }
  }, [
    showBaseline,
    selectedMasterId,
    selectedAxis,
    selectedTimeAxis,
    selectedUnit,
    fftLines,
    windowFunction,
    hpCutoffFreq,
  ])

  // Live Streaming Lifecycle Effect with Auto-Reconnect and Axis Sync
  useEffect(() => {
    let isDisposed = false
    hasInitializedLiveSliderRef.current = false

    const cleanupSocket = () => {
      if (liveWsRef.current) {
        try {
          liveWsRef.current.onopen = null
          liveWsRef.current.onmessage = null
          liveWsRef.current.onerror = null
          liveWsRef.current.onclose = null
          liveWsRef.current.close()
        } catch { }
        liveWsRef.current = null
      }
    }

    if (!isLive || !selectedMasterId) {
      cleanupSocket()
      liveFftFreqsRef.current = null
      liveFftAxisRef.current = null
      cachedBaseFftRef.current = null
      if (liveReconnectTimerRef.current) {
        clearTimeout(liveReconnectTimerRef.current)
        liveReconnectTimerRef.current = null
      }
      if (liveTimerRef.current) {
        clearInterval(liveTimerRef.current)
        liveTimerRef.current = null
      }
      reconnectAttemptsRef.current = 0
      setLiveStatusMsg("")
      return
    }

    setLiveElapsedSec(0)
    liveTimerRef.current = setInterval(() => {
      setLiveElapsedSec((prev) => prev + 1)
    }, 1000)

    const connectLiveStream = () => {
      if (isDisposed || !isLive || !selectedMasterId) return
      cleanupSocket()

      const wsUrl = api.getLiveWebSocketUrl(
        selectedMasterId,
        selectedAxisRef.current,
        fftLines,
        windowFunction,
        hpCutoffFreq
      )
      const ws = new WebSocket(wsUrl)
      liveWsRef.current = ws

      ws.onopen = () => {
        reconnectAttemptsRef.current = 0
        setLiveStatusMsg("")
      }

      ws.onmessage = (event) => {
        if (isLivePausedRef.current) return
        try {
          const frame = JSON.parse(event.data)
          if (frame.type === "recording_started") {
            setIsRecording(true)
            setRecordingElapsedSec(0)
            if (frame.checkpoint_id) setRecordingCheckpointId(frame.checkpoint_id)
          } else if (frame.type === "recording_stopped") {
            setIsRecording(false)
            if (frame.checkpoint_id) {
              setRecordingCheckpointId(frame.checkpoint_id)
              setShowNameModal(true)
            }
            refreshCheckpoints()
          } else if (frame.type === "live_status") {
            setLiveStatusMsg(frame.message || frame.status || "")
            if (typeof frame.packets_received === "number") {
              setLiveStats((prev) => ({ ...prev, packets: frame.packets_received }))
            }
            if (frame.recording) {
              if (typeof frame.recording.is_recording === "boolean") {
                setIsRecording(frame.recording.is_recording)
              }
              if (typeof frame.recording.elapsed_sec === "number" && frame.recording.is_recording) {
                setRecordingElapsedSec(frame.recording.elapsed_sec)
              }
              if (frame.recording.checkpoint_id) {
                setRecordingCheckpointId(frame.recording.checkpoint_id)
              }
            }
          } else if (frame.type === "live_axis_changed") {
            const newAxis = (frame.axis || "z").toLowerCase() as AxisType
            if (newAxis !== selectedAxisRef.current) {
              setSelectedAxis(newAxis)
              selectedAxisRef.current = newAxis
            }
          } else if (frame.type === "live_frame") {
            if (frame.recording) {
              if (typeof frame.recording.is_recording === "boolean") {
                setIsRecording(frame.recording.is_recording)
              }
              if (typeof frame.recording.elapsed_sec === "number" && frame.recording.is_recording) {
                setRecordingElapsedSec(frame.recording.elapsed_sec)
              }
              if (frame.recording.checkpoint_id) {
                setRecordingCheckpointId(frame.recording.checkpoint_id)
              }
            }
            setLiveStatusMsg((curr) => (curr ? "" : curr))
            if (frame.fft) {
              if (
                Array.isArray(frame.fft.frequencies) &&
                frame.fft.frequencies.length > 0
              ) {
                if (
                  !liveFftFreqsRef.current ||
                  liveFftFreqsRef.current.length !== frame.fft.frequencies.length ||
                  liveFftAxisRef.current !== selectedAxis
                ) {
                  liveFftFreqsRef.current = frame.fft.frequencies
                  liveFftAxisRef.current = selectedAxis
                } else {
                  frame.fft.frequencies = liveFftFreqsRef.current
                }
              }
              setFftData(frame.fft)

              // Multi-axis live FFT support for simultaneous tri-axial overlay
              if (frame.fft.magnitudes_x && frame.fft.magnitudes_y && frame.fft.magnitudes_z) {
                setFftDataX({ ...frame.fft, axis: "x", magnitudes: frame.fft.magnitudes_x })
                setFftDataY({ ...frame.fft, axis: "y", magnitudes: frame.fft.magnitudes_y })
                setFftDataZ({ ...frame.fft, axis: "z", magnitudes: frame.fft.magnitudes_z })
              } else {
                if (frame.axis === "x") setFftDataX(frame.fft)
                else if (frame.axis === "y") setFftDataY(frame.fft)
                else setFftDataZ(frame.fft)
              }
            }
            if (frame.time) {
              setTimeData(frame.time)
              if (modeRef.current === "timedomain") {
                const times = frame.time.times
                if (times && times.length > 0) {
                  const t0 = times[0]
                  const tN = times[times.length - 1]
                  sliderMinRef.current = t0
                  sliderMaxRef.current = tN
                  // Only initialize slider bounds once at stream start to avoid fighting user scrub
                  if (!hasInitializedLiveSliderRef.current) {
                    setSliderMin(t0)
                    setSliderMax(tN)
                    hasInitializedLiveSliderRef.current = true
                  }
                }
              }
            }
            const k = frame.kpis || {}
            const s = frame.stats || {}
            const rawPeaks = k.top_peaks || frame.fft?.top_peaks || []
            const topPeaks = Array.isArray(rawPeaks)
              ? rawPeaks.map((p: any) => ({
                freq: typeof p.freq === "number" ? p.freq : Number(p.freq) || 0,
                amp: typeof p.amp === "number" ? p.amp : Number(p.amp) || 0,
              }))
              : []

            setLiveStats({
              packets: s.packets_received || 0,
              droppedPackets: s.dropped_packets || 0,
              packetLossPct: s.packet_loss_pct || 0,
              isSimulated: s.is_simulated || false,
              fps: s.fps || 5.0,
              accel_rms: typeof k.accel_rms === "number" ? k.accel_rms : 0,
              accel_peak: typeof k.accel_peak === "number" ? k.accel_peak : 0,
              accel_p2p: typeof k.accel_p2p === "number" ? k.accel_p2p : 0,
              velocity_rms: typeof k.velocity_rms === "number" ? k.velocity_rms : 0,
              crest_factor: typeof k.crest_factor === "number" ? k.crest_factor : 0,
              kurtosis: typeof k.kurtosis === "number" ? k.kurtosis : 0,
              iso_zone: k.iso_zone || "A",
              dominant_frequency_hz: typeof k.dominant_frequency_hz === "number" ? k.dominant_frequency_hz : 0,
              deviceId: frame.device_id || currentSensor?.device_id || "",
              top_peaks: topPeaks,
            })
          }
        } catch { }
      }

      ws.onerror = (err) => {
        console.warn("[LiveWS] Stream error:", err)
      }

      ws.onclose = (ev) => {
        console.log("[LiveWS] Stream disconnected. Code:", ev.code)
        if (!isDisposed && isLive) {
          reconnectAttemptsRef.current += 1
          const delay = Math.min(1000 * Math.pow(1.5, reconnectAttemptsRef.current - 1), 6000)
          setLiveStatusMsg(`Connection interrupted. Reconnecting in ${(delay / 1000).toFixed(1)}s...`)
          liveReconnectTimerRef.current = setTimeout(() => {
            if (!isDisposed && isLive) {
              connectLiveStream()
            }
          }, delay)
        }
      }
    }

    connectLiveStream()

    return () => {
      isDisposed = true
      cleanupSocket()
      if (liveReconnectTimerRef.current) {
        clearTimeout(liveReconnectTimerRef.current)
        liveReconnectTimerRef.current = null
      }
      if (liveTimerRef.current) {
        clearInterval(liveTimerRef.current)
        liveTimerRef.current = null
      }
    }
  }, [isLive, selectedMasterId])

  // Real-time Current Sensor Node Live Streaming (WebSocket + Polling redundancy)
  useEffect(() => {
    if (!isLive || !mappedStateNodeConfig?.deviceId) {
      if (currentWsRef.current) {
        try {
          currentWsRef.current.close()
        } catch { }
        currentWsRef.current = null
      }
      setLiveCurrentTelemetry(null)
      return
    }

    let isDisposed = false
    const deviceId = mappedStateNodeConfig.deviceId
    const channelKey = mappedStateNodeConfig.channel

    const updateReading = (
      channels: Record<string, number>,
      isOnline: boolean = true,
      lastSeen?: string,
      nodeName?: string
    ) => {
      const now = Date.now()
      const rawVal = channels[channelKey] ?? channels[channelKey.toUpperCase()] ?? 0
      const currentAmp = typeof rawVal === "number" ? rawVal : Number(rawVal) || 0

      setLiveCurrentTelemetry((prev) => {
        const prevHist = prev?.deviceId === deviceId ? prev.history : []
        const nextHist = [...prevHist, { time: now, value: currentAmp }].slice(-35)
        return {
          deviceId,
          name: nodeName || prev?.name,
          isOnline,
          lastSeen: lastSeen || new Date().toISOString(),
          channels: { ...(prev?.channels || {}), ...channels },
          history: nextHist,
        }
      })
    }

    // Polling fallback every 1000ms
    const pollCurrentNode = async () => {
      try {
        const node = await api.getStateNode(deviceId)
        if (!isDisposed && node) {
          updateReading(
            node.last_readings || {},
            Boolean(node.is_online),
            node.last_seen || undefined,
            node.name || undefined
          )
        }
      } catch (err) {
        console.debug("[CurrentLive] Polling note:", err)
      }
    }

    pollCurrentNode()
    const pollTimer = setInterval(pollCurrentNode, 1000)

    // WebSocket stream for sub-second real-time telemetry
    let ws: WebSocket | null = null
    try {
      const wsUrl = api.getStateNodeWebSocketUrl(deviceId)
      ws = new WebSocket(wsUrl)
      currentWsRef.current = ws

      ws.onmessage = (event) => {
        if (isDisposed) return
        try {
          const msg = JSON.parse(event.data)
          if (msg.type === "state_node_reading" && msg.channels) {
            updateReading(
              msg.channels,
              msg.is_online !== false,
              msg.timestamp
            )
          }
        } catch { }
      }

      ws.onerror = (e) => {
        console.debug("[CurrentLive WS] Note:", e)
      }
    } catch (e) {
      console.debug("[CurrentLive WS] Init note:", e)
    }

    return () => {
      isDisposed = true
      clearInterval(pollTimer)
      if (ws) {
        try {
          ws.close()
        } catch { }
        if (currentWsRef.current === ws) {
          currentWsRef.current = null
        }
      }
    }
  }, [isLive, mappedStateNodeConfig?.deviceId, mappedStateNodeConfig?.channel])

  const handleToggleLive = useCallback(() => {
    liveFftFreqsRef.current = null
    liveFftAxisRef.current = null
    cachedBaseFftRef.current = null
    setIsLive((prev) => {
      const next = !prev
      if (next) {
        setIsLivePaused(false)
      } else {
        // Reset axis to sensor's configured measurement axis (or checkpoint axis / "z")
        const configuredAxis = (
          currentSensor?.measurement_axis ||
          checkpoints.find((c) => c.id === activeCheckpointId)?.axis ||
          "z"
        ).toLowerCase() as AxisType
        setSelectedAxis(configuredAxis)
        selectedAxisRef.current = configuredAxis
        setTimeout(() => fetchData(), 100)
      }
      return next
    })
  }, [fetchData, currentSensor, checkpoints, activeCheckpointId])

  const handleTogglePauseLive = useCallback(() => {
    setIsLivePaused((prev) => {
      const next = !prev
      if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
        try {
          liveWsRef.current.send(JSON.stringify({ action: next ? "pause" : "resume" }))
        } catch { }
      }
      return next
    })
  }, [])

  // FFT Spectrum: toggle multi-axis checkbox selection (completely independent of Time Series)
  const handleToggleFftAxis = useCallback((ax: AxisType) => {
    setSelectedAxes((prev) => {
      const next = { ...prev, [ax]: !prev[ax] }
      // Ensure at least one axis remains checked
      if (!next.x && !next.y && !next.z) {
        return prev
      }
      return next
    })

    // Update primary selectedAxis for focused harmonic cursors and statistics
    setSelectedAxis((prev) => {
      if (!selectedAxes[ax]) {
        selectedAxisRef.current = ax
        return ax
      } else {
        const remaining = (["z", "x", "y"] as AxisType[]).find((a) => a !== ax && selectedAxes[a]) || "z"
        selectedAxisRef.current = remaining
        return remaining
      }
    })

    if (isLive) {
      if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
        try {
          liveWsRef.current.send(JSON.stringify({ action: "set_axis", axis: ax.toLowerCase() }))
        } catch (err) {
          console.warn("[LiveWS] Failed to send set_axis:", err)
        }
      }
    }
  }, [isLive, selectedAxes])

  // Time Domain: switch focused single waveform axis (completely independent of FFT multi-axis selection)
  const handleToggleTimeAxis = useCallback((ax: AxisType) => {
    setSelectedTimeAxis(ax)
    selectedTimeAxisRef.current = ax

    if (isLive) {
      if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
        try {
          liveWsRef.current.send(JSON.stringify({ action: "set_axis", axis: ax.toLowerCase() }))
        } catch (err) {
          console.warn("[LiveWS] Failed to send set_axis:", err)
        }
      }
    } else if (activeCheckpointId) {
      const activeTimeZoom = timeZoomRangeRef.current
      const hasActiveTimeZoom = activeTimeZoom != null && activeTimeZoom.max > activeTimeZoom.min
      const timeReq = hasActiveTimeZoom
        ? api.getTimeDomainPlot(activeCheckpointId, ax, 3000, activeTimeZoom.min, activeTimeZoom.max)
        : api.getTimeDomainPlot(activeCheckpointId, ax, 3000)
      timeReq
        .then((res) => {
          if (res) setTimeData(res)
        })
        .catch(() => null)

      if (showBaseline && selectedMasterId) {
        const baseReq = hasActiveTimeZoom
          ? api.getRecentBaseTimeDomainPlot(selectedMasterId, ax, 3000, activeTimeZoom.min, activeTimeZoom.max)
          : api.getRecentBaseTimeDomainPlot(selectedMasterId, ax, 3000)
        baseReq.then((res) => {
          if (res) setBaseTimeData(res)
        }).catch(() => null)
      }
    }
  }, [isLive, activeCheckpointId, showBaseline, selectedMasterId])

  const handleToggleAxis = useCallback((ax: AxisType) => {
    if (mode === "timedomain") {
      handleToggleTimeAxis(ax)
    } else {
      handleToggleFftAxis(ax)
    }
  }, [mode, handleToggleTimeAxis, handleToggleFftAxis])

  const handleChangeLiveAxis = useCallback((newAxis: AxisType) => {
    handleToggleAxis(newAxis)
  }, [handleToggleAxis])

  // Synchronize uPlot series visibility & stroke colors dynamically when axis/checkboxes change (< 1ms zero canvas recreation)
  useEffect(() => {
    const u = uplotInstanceRef.current
    if (u) {
      if (mode === "fft" || mode === "defects") {
        try {
          u.setSeries(1, { show: selectedAxes.x })
          u.setSeries(2, { show: selectedAxes.y })
          u.setSeries(3, { show: selectedAxes.z })
          u.redraw()
        } catch { }
      } else if (mode === "timedomain") {
        try {
          const color = isDark ? (AXIS_THEME[selectedTimeAxis]?.dark || THEME.accent) : (AXIS_THEME[selectedTimeAxis]?.light || THEME.accentLight)
          if (u.series[1]) {
            ;(u.series[1] as any).stroke = color
            ;(u.series[1] as any).label = `${selectedTimeAxis.toUpperCase()} Waveform`
            u.redraw()
          }
        } catch { }
      }
    }
  }, [selectedAxes, selectedTimeAxis, mode, isDark])

  useEffect(() => {
    const timeU = timeUplotInstanceRef.current
    if (!timeU) return
    try {
      const color = isDark ? (AXIS_THEME[selectedTimeAxis]?.dark || THEME.accent) : (AXIS_THEME[selectedTimeAxis]?.light || THEME.accentLight)
      if (timeU.series[1]) {
        ;(timeU.series[1] as any).stroke = color
        ;(timeU.series[1] as any).label = `${selectedTimeAxis.toUpperCase()} Waveform`
        timeU.redraw()
      }
    } catch { }
  }, [selectedTimeAxis, isDark])


  // Dynamically synchronize DSP analysis parameters (lines, window, hp cutoff) in Live Stream
  useEffect(() => {
    if (!isLive) return
    liveFftFreqsRef.current = null
    cachedBaseFftRef.current = null
    if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
      try {
        liveWsRef.current.send(
          JSON.stringify({
            action: "set_dsp_params",
            fft_lines: fftLines,
            window: windowFunction,
            hp_cutoff: hpCutoffFreq,
          })
        )
      } catch (err) {
        console.warn("[LiveWS] Failed to send set_dsp_params:", err)
      }
    }
  }, [isLive, fftLines, windowFunction, hpCutoffFreq])

  const handleSelectUnit = useCallback((unit: VibrationUnit) => {
    setSelectedUnit(unit)
    setFftAutoscaleY(true)
    setFftManualYMax(null)
    setFftManualYMin(null)
    if (uplotInstanceRef.current) {
      uplotInstanceRef.current.setScale("y", { auto: true } as any)
    }
  }, [])

  const handleTakeSnapshot = useCallback(() => {
    setIsLivePaused(true)
    if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
      try {
        liveWsRef.current.send(JSON.stringify({ action: "pause" }))
      } catch { }
    }
  }, [])

  // Dynamic Time Zoom Callbacks
  const handleApplyTimeZoom = useCallback(
    async (minSec: number, maxSec: number) => {
      if (!activeCheckpointId) return
      setTimeZoomLoading(true)
      try {
        const zoomTimeReq = api.getTimeDomainPlot(activeCheckpointId, selectedTimeAxis, 3000, minSec, maxSec)
        let zoomBaseReq = Promise.resolve<TimeDomainPlotResponse | null>(null)
        if (showBaseline && selectedMasterId) {
          zoomBaseReq = api
            .getRecentBaseTimeDomainPlot(selectedMasterId, selectedTimeAxis, 3000, minSec, maxSec)
            .catch(() => null)
        }
        const [zoomTimeRes, zoomBaseRes] = await Promise.all([zoomTimeReq, zoomBaseReq])
        setTimeData(zoomTimeRes)
        if (zoomBaseRes) setBaseTimeData(zoomBaseRes)
        setTimeZoomRange({ min: minSec, max: maxSec })
        setManualStartSec(minSec.toFixed(4))
        setManualEndSec(maxSec.toFixed(4))
      } catch (err) {
        console.error("Failed to fetch dynamic zoomed time waveform:", err)
      } finally {
        setTimeZoomLoading(false)
      }
    },
    [activeCheckpointId, selectedTimeAxis, showBaseline, selectedMasterId]
  )

  const handleResetTimeZoom = useCallback(async () => {
    setTimeYScale(null)
    if (timeUplotInstanceRef.current) {
      timeUplotInstanceRef.current.setScale("y", { auto: true } as any)
    }
    if (!activeCheckpointId) return
    setTimeZoomLoading(true)
    try {
      const fullTimeReq = api.getTimeDomainPlot(activeCheckpointId, selectedTimeAxis, 3000)
      let fullBaseReq = Promise.resolve<TimeDomainPlotResponse | null>(null)
      if (showBaseline && selectedMasterId) {
        fullBaseReq = api
          .getRecentBaseTimeDomainPlot(selectedMasterId, selectedTimeAxis, 3000)
          .catch(() => null)
      }
      const [fullTimeRes, fullBaseRes] = await Promise.all([fullTimeReq, fullBaseReq])
      setTimeData(fullTimeRes)
      if (fullBaseRes) setBaseTimeData(fullBaseRes)
      setTimeZoomRange(null)
      setManualStartSec("")
      setManualEndSec("")
    } catch (err) {
      console.error("Failed to reset time waveform zoom:", err)
    } finally {
      setTimeZoomLoading(false)
    }
  }, [activeCheckpointId, selectedTimeAxis, showBaseline, selectedMasterId])

  // Draggable Splitter Handler
  const handleDividerDragStart = (e: React.MouseEvent) => {
    e.preventDefault()
    setIsDraggingDivider(true)
    const startY = e.clientY
    const startHeight = timeSeriesHeight

    const onMove = (moveEv: MouseEvent) => {
      const delta = startY - moveEv.clientY // dragging UP increases bottom height
      const newHeight = Math.max(90, Math.min(480, startHeight + delta))
      setTimeSeriesHeight(newHeight)
    }

    const onUp = () => {
      setIsDraggingDivider(false)
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
    }

    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
  }

  // Diagnostic Presets Application (OROS / NI DAQ style)
  const applyPreset = (preset: "iso" | "bearing" | "shock") => {
    if (preset === "iso") {
      setSelectedUnit("vel")
      setAmplitudeScale("standard")
      setHpCutoffFreq(2.0)
      setWindowFunction("hann")
      setFftLines(2500)
      setYScaleType("linear")
      setShowDominant(true)
    } else if (preset === "bearing") {
      setSelectedUnit("accel")
      setAmplitudeScale("peak")
      setHpCutoffFreq(2.0)
      setWindowFunction("hann")
      setFftLines(6400)
      setYScaleType("linear")
      setShowDefects(true)
      setFaultBPFO(true)
      setFaultBPFI(true)
      setFaultBSF(true)
      setFaultFTF(true)
    } else if (preset === "shock") {
      setSelectedUnit("accel")
      setAmplitudeScale("peak")
      setHpCutoffFreq(0.0)
      setWindowFunction("rectangular")
      setFftLines(6400)
      setYScaleType("linear")
    }
  }

  // Switch Analysis Mode with Automatic Range Re-normalization
  const handleSetMode = (newMode: AnalysisMode) => {
    setMode(newMode)
    if (newMode === "fft" || newMode === "defects") {
      if (fftData && fftData.frequencies.length > 0) {
        setSliderMin(fftData.frequencies[0])
        setSliderMax(Math.min(fftData.frequencies[fftData.frequencies.length - 1], 10000))
      }
    } else if (newMode === "timedomain") {
      if (timeData && timeData.values.length > 0) {
        const minT = timeData.times && timeData.times.length > 0 ? timeData.times[0] : 0
        const maxT =
          timeData.total_session_duration ||
          (timeData.times && timeData.times.length > 0
            ? timeData.times[timeData.times.length - 1]
            : timeData.values.length / (timeData.sample_rate || 26666.666))
        setSliderMin(minT)
        setSliderMax(maxT)
      }
    }
  }

  // Toggle Spectrum Type between FFT Amplitude and Power Spectral Density (PSD)
  const handleToggleSpectrumType = (newType: SpectrumType) => {
    if (newType === spectrumType) return
    setSpectrumType(newType)
    spectrumTypeRef.current = newType
    // Reset manual Y limit if autoscale was active so uPlot recalibrates Y range to new units/scales
    if (fftAutoscaleY) {
      setFftManualYMax(null)
      setFftManualYMin(null)
      if (uplotInstanceRef.current) {
        uplotInstanceRef.current.setScale("y", { auto: true } as any)
      }
    }
  }

  // Manual Time Window Zoom
  const handleApplyManualZoom = () => {
    const s = parseFloat(manualStartSec)
    const e = parseFloat(manualEndSec)
    if (!isNaN(s) && !isNaN(e) && e > s) {
      handleApplyTimeZoom(s, e)
    }
  }

  // Full, un-sliced telemetry series data for uPlot (Zoom & Pan handled solely via uPlot scales for 60+ FPS performance)
  const chartSeriesData = useMemo(() => {
    if (mode === "fft" || mode === "defects") {
      const primaryFft = fftData || fftDataZ || fftDataX || fftDataY
      if (!primaryFft || primaryFft.frequencies.length === 0) return null

      const indices: number[] = []
      for (let i = 0; i < primaryFft.frequencies.length; i++) {
        const f = primaryFft.frequencies[i]
        if (xScaleType === "log" && f <= 0) continue
        if (f > 10000) continue
        indices.push(i)
      }

      if (indices.length === 0) {
        for (let i = 0; i < primaryFft.frequencies.length; i++) indices.push(i)
      }

      const xVals = indices.map((i) => primaryFft.frequencies[i])

      // Frequency bin resolution: delta_f = sample_rate / sample_count
      const sr = primaryFft.sampling_rate_hz || 26666.666
      const N = primaryFft.sample_count || (primaryFft.frequencies.length > 1 ? Math.round(sr / Math.max(0.01, Math.abs(primaryFft.frequencies[1] - primaryFft.frequencies[0]))) : 8192)
      const deltaF = Math.max(0.001, sr / Math.max(16, N))

      // Multi-axis converter helper: transforms any source axis FFT into current unit/scale/PSD
      const computeAxisMags = (sourceFft: FftPlotResponse | null): (number | null)[] => {
        if (!sourceFft || !sourceFft.magnitudes || sourceFft.magnitudes.length === 0) {
          return new Array(indices.length).fill(null)
        }
        const sourceUnit = (sourceFft.unit || "accel").toLowerCase()
        const needsConversion = sourceUnit === "accel" && selectedUnit !== "accel"

        const rawMags = indices.map((i) => {
          const f = primaryFft.frequencies[i] || 0
          const mag = sourceFft.magnitudes[i] ?? 0
          let convertedMag = mag
          let rmsVal = mag / Math.SQRT2

          if (needsConversion) {
            // 1 g = 9806.65 mm/s^2
            const effectiveHp = selectedUnit === "disp"
              ? (hpCutoffFreq === 0 ? 5.0 : Math.max(hpCutoffFreq, 5.0))
              : (hpCutoffFreq === 0 ? 2.0 : Math.max(hpCutoffFreq, 1.5))
            if (f < effectiveHp) {
              convertedMag = 0
              rmsVal = 0
            } else {
              const twoPiF = 2.0 * Math.PI * Math.max(f, 1.0)
              if (selectedUnit === "vel") {
                const vPeak = (mag * 9806.65) / twoPiF
                const vRms = vPeak / Math.SQRT2
                rmsVal = vRms
                if (amplitudeScale === "peak") {
                  convertedMag = vPeak
                } else if (amplitudeScale === "pk-pk") {
                  convertedMag = 2.0 * vPeak
                } else {
                  convertedMag = vRms
                }
              } else if (selectedUnit === "disp") {
                const dPeak = (mag * 9806.65 * 1000.0) / (twoPiF * twoPiF)
                const dRms = dPeak / Math.SQRT2
                rmsVal = dRms
                if (amplitudeScale === "peak") {
                  convertedMag = dPeak
                } else if (amplitudeScale === "rms") {
                  convertedMag = dRms
                } else {
                  convertedMag = 2.0 * dPeak
                }
              }
            }
          } else if (selectedUnit === "accel") {
            const effectiveHp = hpCutoffFreq > 0 ? hpCutoffFreq : 0
            if (f < effectiveHp) {
              convertedMag = 0
              rmsVal = 0
            } else {
              rmsVal = mag / Math.SQRT2
              if (amplitudeScale === "rms") {
                convertedMag = rmsVal
              } else if (amplitudeScale === "pk-pk") {
                convertedMag = 2.0 * mag
              } else {
                convertedMag = mag
              }
            }
          } else {
            rmsVal = amplitudeScale === "peak" ? mag / Math.SQRT2 : (amplitudeScale === "pk-pk" ? mag / (2.0 * Math.SQRT2) : mag)
            convertedMag = mag
          }

          if (spectrumType === "psd") {
            return (rmsVal * rmsVal) / deltaF
          }
          return convertedMag
        })

        return yScaleType === "log"
          ? rawMags.map((v) => (v != null && isFinite(v) && v > 0 ? v : null))
          : rawMags
      }

      // Extract triaxial source FFT datasets with direct inspection of multi-axis payloads
      const targetFftX: FftPlotResponse | null =
        (fftDataX && fftDataX.magnitudes && fftDataX.magnitudes.length > 0)
          ? fftDataX
          : (fftData?.magnitudes_x && fftData.magnitudes_x.length > 0)
            ? { ...fftData, axis: "x", magnitudes: fftData.magnitudes_x }
            : (fftData?.axis?.toLowerCase() === "x" ? fftData : null)

      const targetFftY: FftPlotResponse | null =
        (fftDataY && fftDataY.magnitudes && fftDataY.magnitudes.length > 0)
          ? fftDataY
          : (fftData?.magnitudes_y && fftData.magnitudes_y.length > 0)
            ? { ...fftData, axis: "y", magnitudes: fftData.magnitudes_y }
            : (fftData?.axis?.toLowerCase() === "y" ? fftData : null)

      const targetFftZ: FftPlotResponse | null =
        (fftDataZ && fftDataZ.magnitudes && fftDataZ.magnitudes.length > 0)
          ? fftDataZ
          : (fftData?.magnitudes_z && fftData.magnitudes_z.length > 0)
            ? { ...fftData, axis: "z", magnitudes: fftData.magnitudes_z }
            : (fftData?.axis?.toLowerCase() === "z" ? fftData : (!fftDataX && !fftDataY ? fftData : null))

      const yValsX = computeAxisMags(targetFftX)
      const yValsY = computeAxisMags(targetFftY)
      const yValsZ = computeAxisMags(targetFftZ)

      const seriesArrays: (number | null)[][] = [xVals, yValsX, yValsY, yValsZ]

      // If baseline available, interpolate or match closest frequency & compute baseline PSD if active
      if (showBaseline && baseFftData && baseFftData.frequencies.length > 0) {
        const baseKey = `${baseFftData.checkpoint_id ?? 0}_${baseFftData.frequencies.length}_${xVals.length}_${xVals[0] ?? 0}_${xVals[xVals.length - 1] ?? 0}_${selectedUnit}_${spectrumType}_${amplitudeScale}_${yScaleType}_${hpCutoffFreq}`

        let yBaseVals: (number | null)[]
        if (cachedBaseFftRef.current && cachedBaseFftRef.current.cacheKey === baseKey) {
          yBaseVals = cachedBaseFftRef.current.yBaseVals
        } else {
          const bFreqs = baseFftData.frequencies
          const bMags = baseFftData.magnitudes
          const bLen = bFreqs.length

          const rawBaseMags: number[] = new Array(xVals.length)
          let bPtr = 0

          for (let i = 0; i < xVals.length; i++) {
            const f = xVals[i]
            const fPrev = i > 0 ? xVals[i - 1] : f - (xVals[1] ? xVals[1] - f : 1)
            const fNext = i < xVals.length - 1 ? xVals[i + 1] : f + (f - fPrev)
            const fLeft = 0.5 * (fPrev + f)
            const fRight = 0.5 * (f + fNext)

            while (bPtr < bLen - 1 && bFreqs[bPtr] < fLeft) {
              bPtr++
            }

            let maxMagInWindow = -1
            let scan = bPtr
            while (scan < bLen && bFreqs[scan] <= fRight) {
              const m = bMags[scan] ?? 0
              if (m > maxMagInWindow) {
                maxMagInWindow = m
              }
              scan++
            }

            if (maxMagInWindow >= 0) {
              rawBaseMags[i] = maxMagInWindow
            } else {
              const rightIdx = scan < bLen ? scan : bLen - 1
              const leftIdx = Math.max(0, rightIdx - 1)
              const f0 = bFreqs[leftIdx]
              const f1 = bFreqs[rightIdx]
              const m0 = bMags[leftIdx] ?? 0
              const m1 = bMags[rightIdx] ?? 0
              if (f1 > f0 && f >= f0 && f <= f1) {
                const t = (f - f0) / (f1 - f0)
                rawBaseMags[i] = m0 + t * (m1 - m0)
              } else {
                rawBaseMags[i] = Math.abs(f - f0) < Math.abs(f - f1) ? m0 : m1
              }
            }
          }

          const baseSr = baseFftData.sampling_rate_hz || 26666.666
          const baseN =
            baseFftData.sample_count ||
            (bLen > 1
              ? Math.round(baseSr / Math.max(0.01, Math.abs(bFreqs[1] - bFreqs[0])))
              : 8192)
          const baseDeltaF = Math.max(0.001, baseSr / Math.max(16, baseN))
          const baseSourceUnit = (baseFftData.unit || "accel").toLowerCase()
          const baseNeedsConversion = baseSourceUnit === "accel" && selectedUnit !== "accel"

          yBaseVals = rawBaseMags.map((bMag, i) => {
            const f = xVals[i]
            let bVal = bMag
            let baseRmsVal = bMag / Math.SQRT2

            if (baseNeedsConversion) {
              const effectiveHp = selectedUnit === "disp"
                ? (hpCutoffFreq === 0 ? 5.0 : Math.max(hpCutoffFreq, 5.0))
                : (hpCutoffFreq === 0 ? 2.0 : Math.max(hpCutoffFreq, 1.5))
              if (f < effectiveHp) {
                bVal = 0
                baseRmsVal = 0
              } else {
                const twoPiF = 2.0 * Math.PI * Math.max(f, 1.0)
                if (selectedUnit === "vel") {
                  const vPeak = (bMag * 9806.65) / twoPiF
                  const vRms = vPeak / Math.SQRT2
                  baseRmsVal = vRms
                  if (amplitudeScale === "peak") {
                    bVal = vPeak
                  } else if (amplitudeScale === "pk-pk") {
                    bVal = 2.0 * vPeak
                  } else {
                    bVal = vRms
                  }
                } else if (selectedUnit === "disp") {
                  const dPeak = (bMag * 9806.65 * 1000.0) / (twoPiF * twoPiF)
                  const dRms = dPeak / Math.SQRT2
                  baseRmsVal = dRms
                  if (amplitudeScale === "peak") {
                    bVal = dPeak
                  } else if (amplitudeScale === "rms") {
                    bVal = dRms
                  } else {
                    bVal = 2.0 * dPeak
                  }
                }
              }
            } else if (selectedUnit === "accel") {
              const effectiveHp = hpCutoffFreq > 0 ? hpCutoffFreq : 0
              if (f < effectiveHp) {
                bVal = 0
                baseRmsVal = 0
              } else {
                baseRmsVal = bMag / Math.SQRT2
                if (amplitudeScale === "rms") {
                  bVal = baseRmsVal
                } else if (amplitudeScale === "pk-pk") {
                  bVal = 2.0 * bMag
                } else {
                  bVal = bMag
                }
              }
            } else {
              baseRmsVal = amplitudeScale === "peak" ? bMag / Math.SQRT2 : (amplitudeScale === "pk-pk" ? bMag / (2.0 * Math.SQRT2) : bMag)
              bVal = bMag
            }

            if (spectrumType === "psd") {
              bVal = (baseRmsVal * baseRmsVal) / baseDeltaF
            }
            return yScaleType === "log" ? (bVal != null && isFinite(bVal) && bVal > 0 ? bVal : null) : bVal
          })

          cachedBaseFftRef.current = { cacheKey: baseKey, yBaseVals }
        }
        seriesArrays.push(yBaseVals)
      } else if (showBaseline) {
        // Safe null placeholder so uPlot series count matches data series count when baseline is loading/absent
        seriesArrays.push(new Array(xVals.length).fill(null))
      }

      let unitSuffix = "g"
      if (spectrumType === "psd") {
        unitSuffix = selectedUnit === "vel" ? "(mm/s)²/Hz" : selectedUnit === "disp" ? "µm²/Hz" : "g²/Hz"
      } else if (selectedUnit === "vel") {
        unitSuffix = amplitudeScale === "peak" ? "mm/s pk" : amplitudeScale === "pk-pk" ? "mm/s pk-pk" : "mm/s RMS"
      } else if (selectedUnit === "disp") {
        unitSuffix = amplitudeScale === "peak" ? "µm pk" : amplitudeScale === "rms" ? "µm RMS" : "µm pk-pk"
      } else {
        unitSuffix = amplitudeScale === "rms" ? "g RMS" : amplitudeScale === "pk-pk" ? "g pk-pk" : "g pk"
      }

      const activeY = (selectedAxis === "x" ? yValsX : selectedAxis === "y" ? yValsY : yValsZ) || yValsZ || yValsX || yValsY

      return {
        x: xVals,
        y: activeY,
        series: seriesArrays,
        unitSuffix,
      }
    } else {
      if (!timeData || timeData.values.length === 0) return null

      const sr = timeData.sample_rate || 26666.666
      const timeSecs =
        timeData.times && timeData.times.length === timeData.values.length
          ? timeData.times
          : timeData.values.map((_, i) => i / sr)

      const xVals = timeSecs
      const yVals = timeData.values
      const seriesArrays: (number | null)[][] = [xVals, yVals]

      if (showBaseline && baseTimeData && baseTimeData.values.length > 0) {
        const yBaseVals = timeSecs.map((_, i) => baseTimeData.values[i] ?? 0)
        seriesArrays.push(yBaseVals)
      } else if (showBaseline) {
        // Safe null placeholder for time series when baseline is loading/absent
        seriesArrays.push(new Array(xVals.length).fill(null))
      }

      return {
        x: xVals,
        y: yVals,
        series: seriesArrays,
        unitSuffix: "g",
      }
    }
  }, [mode, fftData, fftDataX, fftDataY, fftDataZ, baseFftData, timeData, baseTimeData, showBaseline, selectedUnit, yScaleType, xScaleType, spectrumType, amplitudeScale, hpCutoffFreq, selectedAxis])

  // Active Top Peaks for Dominant Peak Markers (Live Stream & Offline Checkpoint Mode)
  const activeTopPeaks = useMemo(() => {
    const maxCount = Math.min(10, Math.max(1, dominantPeaksCount))
    if (!chartSeriesData || !chartSeriesData.x || chartSeriesData.x.length === 0) {
      if (isLive && liveStats.dominant_frequency_hz > 0) {
        return [{ freq: liveStats.dominant_frequency_hz, amp: 0 }]
      }
      return []
    }

    const xs = chartSeriesData.x
    const ys = chartSeriesData.y
    const len = xs.length
    if (len === 0) return []

    // Low-frequency threshold to reject DC offsets and integration noise
    // In displacement (disp), double integration causes high 1/f^2 noise below 5 Hz
    const minFreq =
      selectedUnit === "disp"
        ? (hpCutoffFreq === 0 ? 0.5 : Math.max(hpCutoffFreq, 5.0))
        : Math.max(hpCutoffFreq, 1.0)

    // Current visible frequency range from range slider or zoom bounds
    const fullMin = xs[0] ?? 0
    const fullMax = xs[len - 1] ?? 10000
    const viewMin = sliderMin > fullMin ? sliderMin : fullMin
    const viewMax = sliderMax > viewMin && sliderMax <= fullMax ? sliderMax : fullMax

    // Average frequency step between points
    const avgDeltaF = len > 1 ? (fullMax - fullMin) / (len - 1) : 1.0
    // Minimum frequency spacing between distinct peaks to prevent selecting adjacent shoulders of a single peak
    const minPeakSeparation = Math.max(3.0 * avgDeltaF, 3.0)

    // Calculate maximum amplitude in the visible frequency window to determine relative noise floor
    let maxVisibleAmp = 0
    for (let i = 0; i < len; i++) {
      const f = xs[i]
      if (f >= viewMin && f <= viewMax) {
        const y = ys[i] ?? 0
        if (y > maxVisibleAmp) maxVisibleAmp = y
      }
    }
    // Ignore small baseline noise ripples below 2% of the visible peak
    const noiseFloor = maxVisibleAmp * 0.02

    const candidates: Array<{ freq: number; amp: number }> = []

    for (let i = 1; i < len - 1; i++) {
      const f = xs[i]
      if (f < minFreq) continue
      // Only detect peaks that fall within the user's active viewport/zoom
      if (f < viewMin || f > viewMax) continue

      const y = ys[i] ?? 0
      if (y <= noiseFloor) continue

      const yPrev = ys[i - 1] ?? 0
      const yNext = ys[i + 1] ?? 0

      // Local apex condition: higher than or equal to neighbors, and strictly higher than at least one
      if (y >= yPrev && y >= yNext && (y > yPrev || y > yNext)) {
        // Look 2 points out if available to ensure it's a prominent crest, not a single-point noise flutter
        const yPrev2 = i >= 2 ? (ys[i - 2] ?? 0) : yPrev
        const yNext2 = i < len - 2 ? (ys[i + 2] ?? 0) : yNext
        if (y >= yPrev2 && y >= yNext2) {
          candidates.push({ freq: f, amp: y })
        }
      }
    }

    // Sort candidate peaks by amplitude in descending order
    candidates.sort((a, b) => b.amp - a.amp)

    // Non-maximum suppression: select highest peaks with adaptive frequency separation
    const selected: Array<{ freq: number; amp: number }> = []
    for (const c of candidates) {
      if (selected.length >= maxCount) break
      const tooClose = selected.some((s) => Math.abs(s.freq - c.freq) < minPeakSeparation)
      if (!tooClose) {
        selected.push(c)
      }
    }

    return selected
  }, [
    chartSeriesData,
    sliderMin,
    sliderMax,
    selectedUnit,
    hpCutoffFreq,
    dominantPeaksCount,
    isLive,
    liveStats.dominant_frequency_hz,
  ])

  // Dedicated Time Series Waveform Chart Data for Bottom Viewport
  const timeSeriesChartData = useMemo(() => {
    if (!timeData || !timeData.values || timeData.values.length === 0) return null
    const sr = timeData.sample_rate || 26666.666
    const count = timeData.values.length

    let xVals: number[]
    if (timeData.times && timeData.times.length === count) {
      xVals = timeData.times
    } else {
      const start = timeData.zoom_start_sec || 0
      const totalDur = timeData.total_session_duration || count / sr
      const step = count > 1 ? (totalDur - start) / (count - 1) : 0
      xVals = new Array<number>(count)
      for (let i = 0; i < count; i++) {
        xVals[i] = start + i * step
      }
    }

    const yVals = timeData.values
    const seriesArrays: number[][] = [xVals, yVals]

    if (showBaseline && baseTimeData && baseTimeData.values && baseTimeData.values.length > 0) {
      const yBase = baseTimeData.values.slice(0, count)
      while (yBase.length < count) {
        yBase.push(0)
      }
      seriesArrays.push(yBase)
    }

    const duration =
      timeData.total_session_duration || (xVals.length > 0 ? xVals[xVals.length - 1] : 0)

    const res = {
      x: xVals,
      y: yVals,
      series: seriesArrays,
      duration,
      sampleRate: sr,
      isZoomed: !!timeData.is_zoomed,
      isRawResolution: !!timeData.is_raw_resolution,
      zoomStart: timeData.zoom_start_sec,
      zoomEnd: timeData.zoom_end_sec,
    }
    timeSeriesChartDataRef.current = res
    return res
  }, [timeData, baseTimeData, showBaseline])

  // Set Active Checkpoint as Baseline
  const handleSetSelectedAsBase = async () => {
    if (!activeCheckpointId) return
    setIsSettingBase(true)
    try {
      await api.setCheckpointBase(activeCheckpointId, true)
      // Update local checkpoints & briefs
      setCheckpoints((prev) =>
        prev.map((c) => ({
          ...c,
          is_base: c.id === activeCheckpointId,
        }))
      )
      setBriefCheckpoints((prev) =>
        prev.map((b) => ({
          ...b,
          is_base: b.id === activeCheckpointId,
        }))
      )
      if (showBaseline) {
        fetchData()
      }
    } catch (err) {
      console.error("Failed to set baseline:", err)
    } finally {
      setIsSettingBase(false)
    }
  }

  // Clear Baseline Designation
  const handleClearBase = async () => {
    const baseId = currentBaseCheckpoint?.id
    if (!baseId) return
    setIsSettingBase(true)
    try {
      await api.setCheckpointBase(baseId, false)
      setCheckpoints((prev) =>
        prev.map((c) => ({
          ...c,
          is_base: false,
        }))
      )
      setBriefCheckpoints((prev) =>
        prev.map((b) => ({
          ...b,
          is_base: false,
        }))
      )
      if (showBaseline) {
        setBaseFftData(null)
        setBaseTimeData(null)
      }
    } catch (err) {
      console.error("Failed to clear baseline:", err)
    } finally {
      setIsSettingBase(false)
    }
  }

  // Multi-Select Helpers for Delete Mode in Diagnostics Table
  const handleToggleSelectAll = useCallback(() => {
    if (filteredCheckpoints.length === 0) return
    const allSelected = filteredCheckpoints.every((cp) => selectedDeleteIds.has(cp.id))
    if (allSelected) {
      setSelectedDeleteIds((prev) => {
        const next = new Set(prev)
        filteredCheckpoints.forEach((cp) => next.delete(cp.id))
        return next
      })
    } else {
      setSelectedDeleteIds((prev) => {
        const next = new Set(prev)
        filteredCheckpoints.forEach((cp) => next.add(cp.id))
        return next
      })
    }
  }, [filteredCheckpoints, selectedDeleteIds])

  const handleToggleRowSelect = useCallback((id: number, shiftKey: boolean = false) => {
    setSelectedDeleteIds((prev) => {
      const next = new Set(prev)
      if (shiftKey && lastSelectedId !== null) {
        const idxA = filteredCheckpoints.findIndex((cp) => cp.id === lastSelectedId)
        const idxB = filteredCheckpoints.findIndex((cp) => cp.id === id)
        if (idxA !== -1 && idxB !== -1) {
          const start = Math.min(idxA, idxB)
          const end = Math.max(idxA, idxB)
          for (let i = start; i <= end; i++) {
            next.add(filteredCheckpoints[i].id)
          }
          return next
        }
      }
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
    setLastSelectedId(id)
  }, [filteredCheckpoints, lastSelectedId])

  const handleConfirmDelete = useCallback(async () => {
    if (selectedDeleteIds.size === 0 || isDeletingCheckpoints) return
    setIsDeletingCheckpoints(true)
    setDeleteErrorMessage(null)

    const idsToDelete = Array.from(selectedDeleteIds)
    try {
      await api.deleteCheckpointsBatch(idsToDelete)

      // Optimistically update checkpoints and briefs
      setCheckpoints((prev) => prev.filter((c) => !selectedDeleteIds.has(c.id)))
      setBriefCheckpoints((prev) => prev.filter((b) => !selectedDeleteIds.has(b.id)))

      // If active checkpoint was among deleted, reset or pick next
      if (activeCheckpointId && selectedDeleteIds.has(activeCheckpointId)) {
        const remaining = filteredCheckpoints.filter((c) => !selectedDeleteIds.has(c.id))
        setActiveCheckpointId(remaining.length > 0 ? remaining[0].id : null)
      }

      setSelectedDeleteIds(new Set())
      setLastSelectedId(null)
      setIsDeleteDialogOpen(false)
    } catch (err: any) {
      console.error("Failed to delete captures:", err)
      setDeleteErrorMessage(
        err?.response?.data?.detail || err?.message || "Failed to delete selected captures. Please try again."
      )
    } finally {
      setIsDeletingCheckpoints(false)
    }
  }, [selectedDeleteIds, isDeletingCheckpoints, activeCheckpointId, filteredCheckpoints])

  // Toggle Row Accordion in Left Panel Table
  const toggleRowExpand = (id: number, e?: React.MouseEvent) => {
    e?.stopPropagation()
    setExpandedRows((prev) => ({
      ...prev,
      [id]: !prev[id],
    }))
  }

  // Export CSV
  const handleExportCSV = () => {
    if (!chartSeriesData) return
    const isFftMode = mode === "fft" || mode === "defects"
    const valColName = isFftMode
      ? (spectrumType === "psd" ? `psd_${chartSeriesData.unitSuffix}` : `magnitude_${chartSeriesData.unitSuffix}`)
      : "acceleration_g"
    const baseColName = isFftMode
      ? (spectrumType === "psd" ? "baseline_psd" : "baseline_magnitude")
      : "baseline_g"

    const headers = isFftMode
      ? ["frequency_hz", valColName, ...(showBaseline ? [baseColName] : [])]
      : ["time_seconds", valColName, ...(showBaseline ? [baseColName] : [])]

    const rows: string[] = [headers.join(",")]
    const xVals = chartSeriesData.series[0]
    const yVals = chartSeriesData.series[1]
    const yBase = showBaseline ? chartSeriesData.series[2] : null

    for (let i = 0; i < xVals.length; i++) {
      const x = xVals[i]
      const y = yVals[i]
      const row = [x != null ? x.toFixed(4) : "", y != null ? y.toFixed(6) : ""]
      if (yBase) {
        const yb = yBase[i]
        row.push(yb != null ? yb.toFixed(6) : "")
      }
      rows.push(row.join(","))
    }

    const filePrefix = isFftMode ? (spectrumType === "psd" ? "psd" : "fft") : "waveform"
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.setAttribute("download", `wvm_${filePrefix}_cp${activeCheckpointId}_axis_${selectedAxis}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Ultra-Fast Zero-Lag Direct DOM Synchronization for Slider Handles & Fill
  const updateSliderDOM = useCallback((curMin: number, curMax: number) => {
    const isLog = xScaleTypeRef.current === "log" && (mode === "fft" || mode === "defects")
    const fullMin =
      mode === "fft" || mode === "defects"
        ? (isLog ? Math.max(1, fftDataRef.current?.frequencies[0] ?? 1) : (fftDataRef.current?.frequencies[0] ?? 0))
        : (timeSeriesChartDataRef.current?.x?.[0] ?? 0)
    const fullMax =
      mode === "fft" || mode === "defects"
        ? Math.min(fftDataRef.current?.frequencies[fftDataRef.current.frequencies.length - 1] ?? 10000, 10000)
        : (timeSeriesChartDataRef.current?.duration || 1000)

    const span = fullMax - fullMin || 1
    const logFullMin = isLog ? Math.log10(Math.max(1, fullMin)) : 0
    const logFullMax = isLog ? Math.log10(Math.max(1, fullMax)) : 1
    const logSpan = logFullMax - logFullMin || 1

    let leftPct: number
    let rightPct: number
    if (isLog) {
      leftPct = Math.max(0, Math.min(100, ((Math.log10(Math.max(1, curMin)) - logFullMin) / logSpan) * 100))
      rightPct = Math.max(0, Math.min(100, ((logFullMax - Math.log10(Math.max(1, curMax))) / logSpan) * 100))
    } else {
      leftPct = Math.max(0, Math.min(100, ((curMin - fullMin) / span) * 100))
      rightPct = Math.max(0, Math.min(100, ((fullMax - curMax) / span) * 100))
    }

    if (leftHandleRef.current) {
      leftHandleRef.current.style.left = `calc(${leftPct}% - 5px)`
      leftHandleRef.current.title = `Min: ${curMin >= 1000 ? (curMin / 1000).toFixed(1) + "k" : curMin.toFixed(0)} Hz`
    }
    if (rightHandleRef.current) {
      rightHandleRef.current.style.right = `calc(${rightPct}% - 5px)`
      rightHandleRef.current.title = `Max: ${curMax >= 1000 ? (curMax / 1000).toFixed(1) + "k" : curMax.toFixed(0)} Hz`
    }
    if (selectionFillRef.current) {
      selectionFillRef.current.style.left = `${leftPct}%`
      selectionFillRef.current.style.right = `${rightPct}%`
    }
    if (leftTooltipRef.current) {
      leftTooltipRef.current.textContent = curMin >= 1000 ? `${(curMin / 1000).toFixed(1)}k` : `${curMin.toFixed(0)} Hz`
    }
    if (rightTooltipRef.current) {
      rightTooltipRef.current.textContent = curMax >= 1000 ? `${(curMax / 1000).toFixed(1)}k` : `${curMax.toFixed(0)} Hz`
    }
  }, [mode])

  // Range Slider Pointer Drag Handler (Lag-Free Direct DOM Tracking & Smooth 60 FPS Zoom)
  const handleSliderDrag = (handle: "min" | "max") => (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!sliderTrackRef.current) return

    setIsDraggingSlider(handle)
    const trackRect = sliderTrackRef.current.getBoundingClientRect()
    const isLog = xScaleTypeRef.current === "log" && (mode === "fft" || mode === "defects")

    const fullMin =
      mode === "fft" || mode === "defects"
        ? (isLog ? Math.max(1, fftData?.frequencies[0] ?? 1) : (fftData?.frequencies[0] ?? 0))
        : (timeData?.times && timeData.times.length > 0 ? timeData.times[0] : 0)

    const fullMax =
      mode === "fft" || mode === "defects"
        ? Math.min(fftData?.frequencies[fftData.frequencies.length - 1] ?? 10000, 10000)
        : (timeData?.total_session_duration ||
          (timeData?.times && timeData.times.length > 0
            ? timeData.times[timeData.times.length - 1]
            : (timeData?.values.length ?? 1) / (timeData?.sample_rate || 26666.666)))

    const span = fullMax - fullMin || 1
    const logFullMin = isLog ? Math.log10(Math.max(1, fullMin)) : 0
    const logFullMax = isLog ? Math.log10(Math.max(1, fullMax)) : 1
    const logSpan = logFullMax - logFullMin || 1

    let rafId: number | null = null

    const onMove = (ev: MouseEvent | TouchEvent) => {
      const clientX = "touches" in ev ? ev.touches[0].clientX : ev.clientX
      const currentTrackRect = sliderTrackRef.current?.getBoundingClientRect() || trackRect
      const ratio = Math.max(0, Math.min(1, (clientX - currentTrackRect.left) / (currentTrackRect.width || 1)))

      let val: number
      if (isLog) {
        val = Math.pow(10, logFullMin + ratio * logSpan)
      } else {
        val = fullMin + ratio * span
      }

      const curMin = sliderMinRef.current
      const curMax = sliderMaxRef.current

      let nextMin = curMin
      let nextMax = curMax

      if (handle === "min") {
        const minLimit = isLog ? Math.pow(10, Math.log10(Math.max(1, curMax)) - logSpan * 0.02) : curMax - span * 0.02
        nextMin = Math.max(fullMin, Math.min(val, minLimit))
        sliderMinRef.current = nextMin
      } else {
        const maxLimit = isLog ? Math.pow(10, Math.log10(Math.max(1, curMin)) + logSpan * 0.02) : curMin + span * 0.02
        nextMax = Math.min(fullMax, Math.max(val, maxLimit))
        sliderMaxRef.current = nextMax
      }

      // Live 60 FPS DOM updates on handles, fill, and tooltips
      updateSliderDOM(nextMin, nextMax)

      // Schedule canvas scale update via animation frame with immediate redraw
      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        if (uplotInstanceRef.current && nextMax > nextMin) {
          uplotInstanceRef.current.setScale("x", { min: nextMin, max: nextMax })
          uplotInstanceRef.current.redraw()
        }
      })
    }

    const onUp = () => {
      setIsDraggingSlider(null)
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
      window.removeEventListener("touchmove", onMove)
      window.removeEventListener("touchend", onUp)
      if (rafId) cancelAnimationFrame(rafId)

      // Commit final values to React state upon drag release
      setSliderMin(sliderMinRef.current)
      setSliderMax(sliderMaxRef.current)
    }

    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
    window.addEventListener("touchmove", onMove)
    window.addEventListener("touchend", onUp)
  }

  // Range Slider Selection Fill Pan Handler (Fluid Drag Panning across Frequencies)
  const handleSliderPanStart = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!sliderTrackRef.current) return

    setIsDraggingSlider("pan")
    const trackRect = sliderTrackRef.current.getBoundingClientRect()
    const startX = "touches" in e ? e.touches[0].clientX : e.clientX
    const isLog = xScaleTypeRef.current === "log" && (mode === "fft" || mode === "defects")

    const fullMin =
      mode === "fft" || mode === "defects"
        ? (isLog ? Math.max(1, fftData?.frequencies[0] ?? 1) : (fftData?.frequencies[0] ?? 0))
        : (timeData?.times && timeData.times.length > 0 ? timeData.times[0] : 0)

    const fullMax =
      mode === "fft" || mode === "defects"
        ? Math.min(fftData?.frequencies[fftData.frequencies.length - 1] ?? 10000, 10000)
        : (timeData?.total_session_duration ||
          (timeData?.times && timeData.times.length > 0
            ? timeData.times[timeData.times.length - 1]
            : (timeData?.values.length ?? 1) / (timeData?.sample_rate || 26666.666)))

    const span = fullMax - fullMin || 1
    const logFullMin = isLog ? Math.log10(Math.max(1, fullMin)) : 0
    const logFullMax = isLog ? Math.log10(Math.max(1, fullMax)) : 1
    const logSpan = logFullMax - logFullMin || 1

    const initMin = sliderMinRef.current
    const initMax = sliderMaxRef.current

    let rafId: number | null = null

    const onMove = (ev: MouseEvent | TouchEvent) => {
      const clientX = "touches" in ev ? ev.touches[0].clientX : ev.clientX
      const dx = clientX - startX
      const currentTrackRect = sliderTrackRef.current?.getBoundingClientRect() || trackRect
      const deltaRatio = dx / (currentTrackRect.width || 1)

      let nextMin = initMin
      let nextMax = initMax

      if (isLog) {
        const logInitMin = Math.log10(Math.max(1, initMin))
        const logInitMax = Math.log10(Math.max(1.1, initMax))
        const logSpanWindow = logInitMax - logInitMin
        const deltaLog = deltaRatio * logSpan
        let targetLogMin = logInitMin + deltaLog
        let targetLogMax = logInitMax + deltaLog

        if (targetLogMin < logFullMin) {
          targetLogMin = logFullMin
          targetLogMax = logFullMin + logSpanWindow
        }
        if (targetLogMax > logFullMax) {
          targetLogMax = logFullMax
          targetLogMin = Math.max(logFullMin, logFullMax - logSpanWindow)
        }
        nextMin = Math.pow(10, targetLogMin)
        nextMax = Math.pow(10, targetLogMax)
      } else {
        const windowSpan = initMax - initMin
        const deltaVal = deltaRatio * span
        let targetMin = initMin + deltaVal
        let targetMax = initMax + deltaVal

        if (targetMin < fullMin) {
          targetMin = fullMin
          targetMax = fullMin + windowSpan
        }
        if (targetMax > fullMax) {
          targetMax = fullMax
          targetMin = Math.max(fullMin, fullMax - windowSpan)
        }
        nextMin = targetMin
        nextMax = targetMax
      }

      sliderMinRef.current = nextMin
      sliderMaxRef.current = nextMax

      updateSliderDOM(nextMin, nextMax)

      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        if (uplotInstanceRef.current && nextMax > nextMin) {
          uplotInstanceRef.current.setScale("x", { min: nextMin, max: nextMax })
          uplotInstanceRef.current.redraw()
        }
      })
    }

    const onUp = () => {
      setIsDraggingSlider(null)
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
      window.removeEventListener("touchmove", onMove)
      window.removeEventListener("touchend", onUp)
      if (rafId) cancelAnimationFrame(rafId)

      setSliderMin(sliderMinRef.current)
      setSliderMax(sliderMaxRef.current)
    }

    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
    window.addEventListener("touchmove", onMove)
    window.addEventListener("touchend", onUp)
  }

  const handleResetSlider = () => {
    if ((mode === "fft" || mode === "defects") && fftData && fftData.frequencies.length > 0) {
      setSliderMin(fftData.frequencies[0])
      setSliderMax(Math.min(fftData.frequencies[fftData.frequencies.length - 1], 10000))
    } else if (mode === "timedomain" && timeData && timeData.values.length > 0) {
      const minT = timeData.times && timeData.times.length > 0 ? timeData.times[0] : 0
      const maxT =
        timeData.total_session_duration ||
        (timeData.times && timeData.times.length > 0
          ? timeData.times[timeData.times.length - 1]
          : timeData.values.length / (timeData.sample_rate || 26666.666))
      setSliderMin(minT)
      setSliderMax(maxT)
    }
  }

  const handleResetFftZoom = () => {
    handleResetSlider()
    setFftAutoscaleY(true)
    setFftManualYMax(null)
    setFftManualYMin(null)
    if (uplotInstanceRef.current) {
      uplotInstanceRef.current.setScale("y", { auto: true } as any)
    }
  }

  const handleSliderWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    const fullMin =
      mode === "fft" || mode === "defects"
        ? (fftData?.frequencies[0] ?? 0)
        : (timeData?.times && timeData.times.length > 0 ? timeData.times[0] : 0)
    const fullMax =
      mode === "fft" || mode === "defects"
        ? Math.min(fftData?.frequencies[fftData.frequencies.length - 1] ?? 10000, 10000)
        : (timeData?.total_session_duration ||
          (timeData?.times && timeData.times.length > 0
            ? timeData.times[timeData.times.length - 1]
            : (timeData?.values.length ?? 1) / (timeData?.sample_rate || 26666.666)))

    const curMin = sliderMin
    const curMax = sliderMax
    const curSpan = curMax - curMin
    const zoomFactor = e.deltaY < 0 ? 0.85 : 1.18

    const center = (curMin + curMax) / 2
    const minPossibleSpan = mode === "fft" || mode === "defects" ? 1 : 0.001
    const newSpan = Math.max(minPossibleSpan, curSpan * zoomFactor)

    const newMin = Math.max(fullMin, center - newSpan / 2)
    const newMax = Math.min(fullMax, center + newSpan / 2)

    if (newMax > newMin) {
      setSliderMin(newMin)
      setSliderMax(newMax)
    }
  }
  // uPlot Render & Lifecycle Effect (Only re-instantiates on core configuration change)
  useEffect(() => {
    if (workstationMode !== "diagnostic" || !chartContainerRef.current) return

    // Destroy existing instance before recreating
    if (uplotInstanceRef.current) {
      uplotInstanceRef.current.destroy()
      uplotInstanceRef.current = null
    }

    // Floating Tooltip Plugin (Minimal, Clean & Precision Engineered with Data Point Snapping)
    const tooltipPlugin = () => {
      return {
        hooks: {
          init: (u: uPlot) => {
            u.over.style.cursor = "none"
            const tt = document.createElement("div")
            tt.className = isDark
              ? "absolute hidden z-50 pointer-events-none select-none rounded-[3px] bg-[#0c0c0e]/95 text-neutral-100 border border-neutral-700/70 shadow-sm backdrop-blur-md px-1.5 py-0.5 text-[10.5px] font-mono whitespace-nowrap transition-opacity duration-75"
              : "absolute hidden z-50 pointer-events-none select-none rounded-[3px] bg-white/95 text-slate-900 border border-slate-300 shadow-md backdrop-blur-md px-1.5 py-0.5 text-[10.5px] font-mono whitespace-nowrap transition-opacity duration-75"
            u.over.appendChild(tt)
            tooltipElementRef.current = tt
          },
          setCursor: (u: uPlot) => {
            const { idx, left, top } = u.cursor
            const tt = tooltipElementRef.current

            let dot = u.over.querySelector(".u-snap-pt") as HTMLElement | null
            if (!dot) {
              dot = document.createElement("div")
              dot.className = "u-snap-pt pointer-events-none absolute z-40 rounded-full"
              dot.style.width = "5px"
              dot.style.height = "5px"
              dot.style.transform = "translate(-50%, -50%)"
              dot.style.backgroundColor = isDark ? "#38bdf8" : "#0284c7"
              dot.style.border = isDark ? "1px solid #0f172a" : "1px solid #ffffff"
              dot.style.boxShadow = isDark ? "0 0 4px rgba(56, 189, 248, 0.6)" : "0 0 4px rgba(2, 132, 199, 0.4)"
              u.over.appendChild(dot)
            }

            if (!tt) return

            if (idx == null || idx < 0 || left == null || top == null || left < 0 || top < 0) {
              tt.style.display = "none"
              if (dot) dot.style.display = "none"
              return
            }

            const xVal = u.data[0][idx]
            if (xVal == null) {
              tt.style.display = "none"
              if (dot) dot.style.display = "none"
              return
            }

            const isFft = mode === "fft" || mode === "defects"
            let ptY: number | null = null
            let activeAxisColor = isDark ? THEME.accent : THEME.accentLight

            if (isFft) {
              const prefAxis = selectedAxisRef.current || "z"
              const prefIdx = prefAxis === "x" ? 1 : prefAxis === "y" ? 2 : 3
              const activeIdx = (prefIdx === 1 && selectedAxesRef.current.x)
                ? 1
                : (prefIdx === 2 && selectedAxesRef.current.y)
                  ? 2
                  : (prefIdx === 3 && selectedAxesRef.current.z)
                    ? 3
                    : selectedAxesRef.current.z ? 3 : selectedAxesRef.current.x ? 1 : selectedAxesRef.current.y ? 2 : 1

              const activeAxisKey: AxisType = activeIdx === 1 ? "x" : activeIdx === 2 ? "y" : "z"
              activeAxisColor = isDark ? AXIS_THEME[activeAxisKey].dark : AXIS_THEME[activeAxisKey].light

              const activeVal = u.data[activeIdx] ? u.data[activeIdx][idx] : null
              if (activeVal != null && isFinite(activeVal)) {
                ptY = u.valToPos(activeVal, "y")
              }
            } else {
              const yVal = u.data[1] ? u.data[1][idx] : null
              if (yVal != null && isFinite(yVal)) {
                ptY = u.valToPos(yVal, "y")
              }
            }

            // Exact curve point coordinates on u.over
            const ptX = u.valToPos(xVal, "x")

            if (ptX == null || !isFinite(ptX) || ptY == null || !isFinite(ptY)) {
              tt.style.display = "none"
              if (dot) dot.style.display = "none"
              return
            }

            // Snap crosshair lines to the exact curve point (uPlot uses translateX/translateY)
            const curY = u.over.querySelector(".u-cursor-y") as HTMLElement | null
            if (curY) {
              curY.style.top = "0px"
              curY.style.transform = `translateY(${Math.round(ptY)}px)`
            }
            const curX = u.over.querySelector(".u-cursor-x") as HTMLElement | null
            if (curX) {
              curX.style.left = "0px"
              curX.style.transform = `translateX(${Math.round(ptX)}px)`
            }

            // Snap dot directly at the data point
            dot.style.display = "block"
            dot.style.left = `${Math.round(ptX)}px`
            dot.style.top = `${Math.round(ptY)}px`
            dot.style.backgroundColor = activeAxisColor

            const formatVal = (v: number | null | undefined) => {
              if (v == null || !isFinite(v)) return "—"
              if (v >= 100) return v.toFixed(1)
              if (v >= 1) return v.toFixed(3)
              if (v >= 0.0001) return v.toFixed(4)
              if (v > 0) return v.toExponential(2)
              return "0"
            }

            const xLabel = isFft ? `${xVal.toFixed(1)} Hz` : `${xVal.toFixed(4)} s`
            const unit = spectrumTypeRef.current === "psd"
              ? (selectedUnit === "vel" ? "(mm/s)²/Hz" : selectedUnit === "disp" ? "µm²/Hz" : "g²/Hz")
              : (selectedUnit === "vel" ? "mm/s" : selectedUnit === "disp" ? "µm" : "g")

            let html = ""
            if (isFft) {
              const yX = u.data[1] ? u.data[1][idx] : null
              const yY = u.data[2] ? u.data[2][idx] : null
              const yZ = u.data[3] ? u.data[3][idx] : null
              const yBase = showBaseline && u.data[4] ? u.data[4][idx] : null

              const xColor = isDark ? AXIS_THEME.x.dark : AXIS_THEME.x.light
              const yColor = isDark ? AXIS_THEME.y.dark : AXIS_THEME.y.light
              const zColor = isDark ? AXIS_THEME.z.dark : AXIS_THEME.z.light

              html = `
                <div class="flex flex-col gap-1 leading-tight">
                  <div class="flex items-center justify-between gap-2 border-b ${isDark ? "border-neutral-800" : "border-slate-200"} pb-0.5">
                    <span class="${isDark ? "text-neutral-300" : "text-slate-600"} font-medium">${xLabel}</span>
                    <span class="text-[9px] ${isDark ? "text-neutral-500" : "text-slate-400"}">${unit}</span>
                  </div>
                  <div class="flex items-center gap-2 pt-0.5 font-mono text-[10px]">
                    ${selectedAxesRef.current.x ? `<span style="color: ${xColor}; font-weight: 600;">X: ${formatVal(yX)}</span>` : ""}
                    ${selectedAxesRef.current.y ? `<span style="color: ${yColor}; font-weight: 600;">Y: ${formatVal(yY)}</span>` : ""}
                    ${selectedAxesRef.current.z ? `<span style="color: ${zColor}; font-weight: 600;">Z: ${formatVal(yZ)}</span>` : ""}
                  </div>
                  ${yBase != null ? `
                    <div class="pt-0.5 border-t ${isDark ? "border-neutral-800" : "border-slate-200"} text-[9.5px] ${isDark ? "text-rose-400/90" : "text-rose-600"}">
                      Base: ${formatVal(yBase)}
                    </div>
                  ` : ""}
                </div>
              `
            } else {
              const yVal = u.data[1] ? u.data[1][idx] : null
              const yBase = showBaseline && u.data[2] ? u.data[2][idx] : null
              html = `
                <div class="flex items-center gap-1.5 leading-none">
                  <span class="${isDark ? "text-neutral-300" : "text-slate-600"} font-medium">${xLabel}</span>
                  <span class="${isDark ? "text-neutral-600" : "text-slate-400"}">/</span>
                  <span class="text-sky-500 font-bold">${formatVal(yVal)} <span class="text-[9px] font-normal text-muted-foreground">${unit}</span></span>
                </div>
                ${yBase != null ? `
                  <div class="flex items-center justify-between gap-2 pt-0.5 mt-0.5 border-t ${isDark ? "border-neutral-800" : "border-slate-200"} text-[9.5px]">
                    <span class="${isDark ? "text-rose-400/90" : "text-rose-600"}">Base: ${formatVal(yBase)}</span>
                  </div>
                ` : ""}
              `
            }

            tt.innerHTML = html
            tt.style.display = "block"

            const chartW = u.over.clientWidth || 800
            const chartH = u.over.clientHeight || 250
            const ttW = tt.offsetWidth || 130
            const ttH = tt.offsetHeight || 22
            const GAP = 12

            // Place strictly beside the data point horizontally (never covering the intersection)
            let posX = ptX + GAP
            if (posX + ttW > chartW - 6) {
              posX = ptX - GAP - ttW
            }

            // Vertically center beside the data point, clamped within visible chart bounds
            let posY = ptY - ttH / 2
            posY = Math.max(4, Math.min(chartH - ttH - 4, posY))

            tt.style.left = `${Math.max(4, posX)}px`
            tt.style.top = `${Math.max(4, posY)}px`
          },
        },
      }
    }

    // Annotation Lines Plugin (Dominant Frequency + Bearing Defects - Flat & Minimal)
    const annotationsPlugin = () => {
      return {
        hooks: {
          draw: (u: uPlot) => {
            const { ctx } = u
            if (!ctx) return

            const st = annotationsStateRef.current

            // 1. Dominant Peak Markers (Cross marks '×' on curve apex with #1, #2... rank badges)
            if (
              st.showPeaks &&
              (st.mode === "fft" || st.mode === "defects") &&
              st.activeTopPeaks &&
              st.activeTopPeaks.length > 0
            ) {
              const xData = u.data[0] as number[] | undefined
              const yData = u.data[1] as number[] | undefined

              if (xData && yData && xData.length > 0) {
                const peaksToPlot = st.activeTopPeaks.slice(
                  0,
                  Math.min(10, Math.max(1, st.dominantPeaksCount))
                )

                peaksToPlot.forEach((peak, idx) => {
                  if (peak.freq == null || isNaN(peak.freq)) return

                  // Find closest index in uPlot xData to guarantee mathematical apex precision on the curve
                  let low = 0
                  let high = xData.length - 1
                  while (low <= high) {
                    const mid = (low + high) >> 1
                    if (xData[mid] < peak.freq) {
                      low = mid + 1
                    } else {
                      high = mid - 1
                    }
                  }
                  let bestIdx = Math.max(0, Math.min(xData.length - 1, low))
                  if (
                    bestIdx > 0 &&
                    Math.abs(xData[bestIdx - 1] - peak.freq) < Math.abs(xData[bestIdx] - peak.freq)
                  ) {
                    bestIdx = bestIdx - 1
                  }
                  if (
                    bestIdx < xData.length - 1 &&
                    Math.abs(xData[bestIdx + 1] - peak.freq) < Math.abs(xData[bestIdx] - peak.freq)
                  ) {
                    bestIdx = bestIdx + 1
                  }

                  // Search tiny ±2 index neighborhood around bestIdx to land on true local maximum apex
                  const searchStart = Math.max(0, bestIdx - 2)
                  const searchEnd = Math.min(xData.length - 1, bestIdx + 2)
                  let apexIdx = bestIdx
                  let maxVal = yData[bestIdx] ?? -Infinity
                  for (let s = searchStart; s <= searchEnd; s++) {
                    const val = yData[s] ?? -Infinity
                    if (val > maxVal) {
                      maxVal = val
                      apexIdx = s
                    }
                  }

                  const curveX = xData[apexIdx]
                  const curveY = yData[apexIdx]
                  if (curveY == null || isNaN(curveY)) return

                  const xPos = u.valToPos(curveX, "x", true)
                  const yPos = u.valToPos(curveY, "y", true)

                  // Draw only if within chart bounding box
                  if (
                    xPos >= u.bbox.left &&
                    xPos <= u.bbox.left + u.bbox.width &&
                    yPos >= u.bbox.top &&
                    yPos <= u.bbox.top + u.bbox.height
                  ) {
                    ctx.save()

                    // Minimal, clean cross mark '×' at apex: white in dark mode, dark slate in light mode
                    const strokeColor = isDark ? "#ffffff" : "#0f172a"
                    const shadowColor = isDark ? "rgba(0, 0, 0, 0.75)" : "rgba(255, 255, 255, 0.85)"
                    const arm = 3.5

                    // High-contrast outline so white mark pops over any colored spectrum trace
                    ctx.beginPath()
                    ctx.strokeStyle = shadowColor
                    ctx.lineWidth = 2.2
                    ctx.lineCap = "round"
                    ctx.moveTo(xPos - arm, yPos - arm)
                    ctx.lineTo(xPos + arm, yPos + arm)
                    ctx.moveTo(xPos + arm, yPos - arm)
                    ctx.lineTo(xPos - arm, yPos + arm)
                    ctx.stroke()

                    // Crisp foreground cross
                    ctx.beginPath()
                    ctx.strokeStyle = strokeColor
                    ctx.lineWidth = 1.2
                    ctx.lineCap = "round"
                    ctx.moveTo(xPos - arm, yPos - arm)
                    ctx.lineTo(xPos + arm, yPos + arm)
                    ctx.moveTo(xPos + arm, yPos - arm)
                    ctx.lineTo(xPos - arm, yPos + arm)
                    ctx.stroke()

                    // Frequency & Amplitude badge next to crosshair
                    const freqStr = `${curveX >= 100 ? curveX.toFixed(1) : curveX.toFixed(2)} Hz`
                    const unitLabel = st.unitSuffix || (st.selectedUnit === "vel" ? "mm/s" : st.selectedUnit === "disp" ? "µm" : "g")

                    const ampValFormatted =
                      curveY >= 10
                        ? curveY.toFixed(2)
                        : curveY >= 1
                          ? curveY.toFixed(3)
                          : curveY >= 0.001
                            ? curveY.toFixed(3)
                            : curveY > 0
                              ? curveY.toFixed(4)
                              : "0"
                    const ampStr = `${ampValFormatted} ${unitLabel}`

                    // Measure text for minimal, dense badge
                    ctx.font = "500 9px 'Noto Sans Mono', monospace"
                    const sepStr = " · "
                    const freqWidth = ctx.measureText(freqStr).width
                    const sepWidth = ctx.measureText(sepStr).width
                    const ampWidth = ctx.measureText(ampStr).width
                    const totalTextWidth = freqWidth + sepWidth + ampWidth

                    const padH = 4
                    const badgeW = totalTextWidth + padH * 2
                    const badgeH = 13.5
                    const radius = 2

                    // Position badge beside the crosshair with collision detection
                    let badgeX = xPos + arm + 4
                    const rightBoundary = u.bbox.left + u.bbox.width - 2
                    if (badgeX + badgeW > rightBoundary) {
                      badgeX = xPos - arm - 4 - badgeW
                    }
                    if (badgeX < u.bbox.left + 2) {
                      badgeX = u.bbox.left + 2
                    }

                    let badgeY = yPos - badgeH / 2
                    if (badgeY < u.bbox.top + 2) {
                      badgeY = u.bbox.top + 2
                    } else if (badgeY + badgeH > u.bbox.top + u.bbox.height - 2) {
                      badgeY = u.bbox.top + u.bbox.height - badgeH - 2
                    }

                    // Background pill
                    ctx.fillStyle = isDark ? "rgba(13, 14, 18, 0.88)" : "rgba(255, 255, 255, 0.92)"
                    ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.14)" : "rgba(15, 23, 42, 0.14)"
                    ctx.lineWidth = 0.8
                    ctx.beginPath()
                    if (ctx.roundRect) {
                      ctx.roundRect(badgeX, badgeY, badgeW, badgeH, radius)
                    } else {
                      ctx.rect(badgeX, badgeY, badgeW, badgeH)
                    }
                    ctx.fill()
                    ctx.stroke()

                    // Render text: Frequency in neutral tone, separator, Amplitude in cyan/sky accent
                    const textY = badgeY + badgeH / 2 + 0.5
                    let curX = badgeX + padH
                    ctx.textBaseline = "middle"
                    ctx.textAlign = "left"

                    // Frequency
                    ctx.fillStyle = isDark ? "#cbd5e1" : "#475569"
                    ctx.fillText(freqStr, curX, textY)
                    curX += freqWidth

                    // Separator
                    ctx.fillStyle = isDark ? "#64748b" : "#94a3b8"
                    ctx.fillText(sepStr, curX, textY)
                    curX += sepWidth

                    // Amplitude (g level)
                    ctx.fillStyle = isDark ? "#38bdf8" : "#0284c7"
                    ctx.font = "600 9px 'Noto Sans Mono', monospace"
                    ctx.fillText(ampStr, curX, textY)

                    ctx.restore()
                  }
                })
              }
            }

            // 2. Dominant Frequency & Harmonic Cursors (1X .. 10X) - Sleek & High Density
            const domFreq =
              st.dominantFreq || st.fftData?.dominant_frequency_hz || 0
            if (
              st.showDominant &&
              domFreq > 0 &&
              (st.mode === "fft" || st.mode === "defects")
            ) {
              const maxOrder = Math.max(1, Math.min(10, st.harmonicOrdersCount))
              for (let order = 1; order <= maxOrder; order++) {
                const hFreq = domFreq * order
                const xPos = u.valToPos(hFreq, "x", true)
                if (xPos >= u.bbox.left && xPos <= u.bbox.left + u.bbox.width) {
                  ctx.save()

                  // Clean dashed guideline
                  ctx.beginPath()
                  ctx.setLineDash(order === 1 ? [4, 3] : [2, 3])
                  ctx.strokeStyle =
                    order === 1
                      ? isDark
                        ? "rgba(245, 158, 11, 0.75)"
                        : "rgba(217, 119, 6, 0.75)"
                      : isDark
                        ? "rgba(245, 158, 11, 0.3)"
                        : "rgba(217, 119, 6, 0.3)"
                  ctx.lineWidth = order === 1 ? 1.0 : 0.7
                  ctx.moveTo(xPos, u.bbox.top)
                  ctx.lineTo(xPos, u.bbox.top + u.bbox.height)
                  ctx.stroke()

                  // Top micro-pill badge
                  const hLabel =
                    order === 1 ? `1X ${hFreq.toFixed(1)}Hz` : `${order}X`
                  ctx.font = "600 8px 'Noto Sans', sans-serif"
                  const tw = ctx.measureText(hLabel).width
                  const bw = tw + 6
                  const bh = 12
                  const bx = Math.max(
                    u.bbox.left + 2,
                    Math.min(u.bbox.left + u.bbox.width - bw - 2, xPos - bw / 2)
                  )
                  const by = u.bbox.top + 2 + (order % 2) * 13

                  ctx.fillStyle = isDark
                    ? "rgba(24, 24, 27, 0.9)"
                    : "rgba(255, 255, 255, 0.94)"
                  ctx.strokeStyle =
                    order === 1
                      ? isDark
                        ? "rgba(245, 158, 11, 0.8)"
                        : "rgba(217, 119, 6, 0.8)"
                      : isDark
                        ? "rgba(245, 158, 11, 0.35)"
                        : "rgba(217, 119, 6, 0.35)"
                  ctx.lineWidth = 0.8
                  ctx.beginPath()
                  if (ctx.roundRect) {
                    ctx.roundRect(bx, by, bw, bh, 2.5)
                  } else {
                    ctx.rect(bx, by, bw, bh)
                  }
                  ctx.fill()
                  ctx.stroke()

                  ctx.fillStyle =
                    order === 1
                      ? isDark
                        ? "#fbbf24"
                        : "#b45309"
                      : isDark
                        ? "rgba(251, 191, 36, 0.85)"
                        : "rgba(180, 83, 9, 0.85)"
                  ctx.textAlign = "center"
                  ctx.textBaseline = "middle"
                  ctx.fillText(hLabel, bx + bw / 2, by + bh / 2 + 0.5)

                  ctx.restore()
                }
              }
            }

            // 3. Bearing Defect Lines (BPFO, BPFI, BSF, FTF) - Sleek Diagnostic Micro-Pills
            if (
              st.showDefects &&
              st.currentDefectFreqs &&
              (st.mode === "fft" || st.mode === "defects")
            ) {
              const defectsList = [
                {
                  key: "BPFO",
                  freq: st.currentDefectFreqs.bpfo_hz,
                  orders: st.currentDefectFreqs.bpfo_orders,
                  enabled: st.faultBPFO,
                  theme: BEARING_DEFECT_THEMES.BPFO,
                },
                {
                  key: "BPFI",
                  freq: st.currentDefectFreqs.bpfi_hz,
                  orders: st.currentDefectFreqs.bpfi_orders,
                  enabled: st.faultBPFI,
                  theme: BEARING_DEFECT_THEMES.BPFI,
                },
                {
                  key: "BSF",
                  freq: st.currentDefectFreqs.bsf_hz,
                  orders: st.currentDefectFreqs.bsf_orders,
                  enabled: st.faultBSF,
                  theme: BEARING_DEFECT_THEMES.BSF,
                },
                {
                  key: "FTF",
                  freq: st.currentDefectFreqs.ftf_hz,
                  orders: st.currentDefectFreqs.ftf_orders,
                  enabled: st.faultFTF,
                  theme: BEARING_DEFECT_THEMES.FTF,
                },
              ]

              let badgeIndex = 0
              defectsList.forEach((item) => {
                if (
                  !item.enabled ||
                  item.freq == null ||
                  isNaN(item.freq) ||
                  item.freq <= 0
                )
                  return

                const ordersToPlot = st.mode === "defects" ? [1, 2, 3] : [1]
                ordersToPlot.forEach((ord) => {
                  const targetFreq = item.freq! * ord
                  const xPos = u.valToPos(targetFreq, "x", true)

                  if (
                    xPos >= u.bbox.left &&
                    xPos <= u.bbox.left + u.bbox.width
                  ) {
                    ctx.save()

                    // Vertical defect hairline
                    ctx.beginPath()
                    ctx.setLineDash(ord === 1 ? [4, 3] : [2, 3])
                    ctx.strokeStyle =
                      ord === 1 ? item.theme.color : item.theme.colorMuted
                    ctx.lineWidth = ord === 1 ? 1.0 : 0.7
                    ctx.moveTo(xPos, u.bbox.top)
                    ctx.lineTo(xPos, u.bbox.top + u.bbox.height)
                    ctx.stroke()

                    // Sleek top micro-badge
                    const labelText =
                      ord === 1
                        ? `${item.key} ${targetFreq.toFixed(1)}Hz`
                        : `${ord}×${item.key} ${targetFreq.toFixed(1)}Hz`
                    ctx.font = "600 8px 'Noto Sans', sans-serif"
                    const tw = ctx.measureText(labelText).width
                    const dotSpace = 6
                    const bw = tw + dotSpace + 8
                    const bh = 12
                    const bx = Math.max(
                      u.bbox.left + 2,
                      Math.min(
                        u.bbox.left + u.bbox.width - bw - 2,
                        xPos - bw / 2
                      )
                    )
                    const by = u.bbox.top + 2 + (badgeIndex % 2) * 13

                    // Pill container
                    ctx.fillStyle = isDark
                      ? "rgba(15, 23, 42, 0.92)"
                      : "rgba(255, 255, 255, 0.94)"
                    ctx.strokeStyle = item.theme.color
                    ctx.lineWidth = 0.8
                    ctx.beginPath()
                    if (ctx.roundRect) {
                      ctx.roundRect(bx, by, bw, bh, 2.5)
                    } else {
                      ctx.rect(bx, by, bw, bh)
                    }
                    ctx.fill()
                    ctx.stroke()

                    // Colored indicator dot
                    ctx.fillStyle = item.theme.color
                    ctx.beginPath()
                    ctx.arc(bx + 4.5, by + bh / 2, 2, 0, 2 * Math.PI)
                    ctx.fill()

                    // Text
                    ctx.fillStyle = isDark ? "#f8fafc" : "#0f172a"
                    ctx.textAlign = "left"
                    ctx.textBaseline = "middle"
                    ctx.fillText(labelText, bx + 9.5, by + bh / 2 + 0.5)

                    ctx.restore()
                  }
                })
                badgeIndex++
              })
            }
          },
        },
      }
    }

    const rect = chartContainerRef.current.getBoundingClientRect()
    const containerW = Math.floor(rect.width) || chartContainerRef.current.clientWidth || 800
    const containerH = Math.floor(rect.height) || chartContainerRef.current.clientHeight || (showTimeSeries ? 250 : 440)

    const opts: uPlot.Options = {
      width: containerW,
      height: containerH,
      padding: [6, 60, 4, 0],
      cursor: {
        drag: { x: false, y: false },
        points: { show: false },
      },
      scales: {
        x: {
          time: false,
          auto: false,
          distr: xScaleType === "log" ? 3 : 1,
          log: 10,
          range: (u) => {
            const curMin = sliderMinRef.current
            const curMax = sliderMaxRef.current
            if (curMax > curMin) {
              return [curMin, curMax]
            }
            const curX = u.data[0] as number[] | undefined
            const curXMin = curX && curX.length > 0 ? curX[0] : 0
            const curXMax = curX && curX.length > 0 ? curX[curX.length - 1] : 1
            if (mode === "fft" || mode === "defects") {
              if (xScaleType === "log") {
                const effMin = Math.max(1, curXMin > 0 ? curXMin : 1)
                const effMax = Math.min(Math.max(effMin * 10, curXMax), 10000)
                return [effMin, effMax]
              }
              const effMax = Math.min(curXMax, 10000)
              return [curXMin, effMax > curXMin ? effMax : curXMin + 1]
            }
            return [curXMin, curXMax > curXMin ? curXMax : curXMin + 1]
          },
        },
        y: {
          auto: fftAutoscaleYRef.current,
          distr: (mode === "fft" || mode === "defects") && yScaleType === "log" ? 3 : 1,
          log: 10,
          range: (u, min, max) => {
            if (!fftAutoscaleYRef.current && fftManualYMaxRef.current != null) {
              const yMax = fftManualYMaxRef.current
              if (yScaleType === "log") {
                const yMin = fftManualYMinRef.current && fftManualYMinRef.current > 0
                  ? fftManualYMinRef.current
                  : Math.max(1e-8, yMax * (spectrumType === "psd" ? 1e-6 : 1e-4))
                return [yMin, yMax]
              }
              const yMin = mode !== "timedomain" ? Math.max(0, fftManualYMinRef.current ?? 0) : (fftManualYMinRef.current ?? 0)
              return [yMin, yMax]
            }

            let curYMax = max
            let curYMin = min

            const isFftMode = mode === "fft" || mode === "defects"
            const visibleSeriesIndices: number[] = []
            if (isFftMode) {
              if (selectedAxesRef.current.x) visibleSeriesIndices.push(1)
              if (selectedAxesRef.current.y) visibleSeriesIndices.push(2)
              if (selectedAxesRef.current.z) visibleSeriesIndices.push(3)
              if (showBaseline) visibleSeriesIndices.push(4)
            } else {
              visibleSeriesIndices.push(1)
              if (showBaseline) visibleSeriesIndices.push(2)
            }

            if (!isFinite(curYMax) || !isFinite(curYMin) || curYMax <= 0 || (yScaleType === "log" && curYMin <= 0)) {
              curYMax = -Infinity
              curYMin = Infinity
              for (const sIdx of visibleSeriesIndices) {
                const sSeries = u.data[sIdx] as (number | null)[] | undefined
                if (sSeries && sSeries.length > 0) {
                  for (let i = 0; i < sSeries.length; i++) {
                    const val = sSeries[i]
                    if (val != null && isFinite(val) && val > 0) {
                      if (val > curYMax) curYMax = val
                      if (val < curYMin) curYMin = val
                    }
                  }
                }
              }
            }

            if (yScaleType === "log" && (mode === "fft" || mode === "defects")) {
              if (!isFinite(curYMax) || curYMax <= 0) curYMax = 1.0
              if (!isFinite(curYMin) || curYMin <= 0 || curYMin >= curYMax) curYMin = curYMax * (spectrumType === "psd" ? 1e-6 : 1e-3)

              // Calculate clean log decade boundaries
              // PSD (power = amp^2) requires a wider dynamic range (6-7 decades) than linear amplitude FFT (4 decades)
              const floorDecade = Math.pow(10, Math.floor(Math.log10(curYMin)))
              const ceilDecade = Math.pow(10, Math.ceil(Math.log10(curYMax * 1.15)))
              const dynamicFloorLimit = spectrumType === "psd" ? ceilDecade * 1e-6 : ceilDecade * 1e-4
              const minDecade = Math.max(floorDecade, dynamicFloorLimit)
              return [minDecade, Math.max(minDecade * 10, ceilDecade)]
            }

            const effMin = isFinite(curYMin) ? curYMin : 0
            const effMax = isFinite(curYMax) && curYMax > effMin ? curYMax : (effMin > 0 ? effMin * 1.5 : 1)

            if (mode === "timedomain") {
              const pad = (effMax - effMin) * 0.1 || 0.1
              return [effMin - pad, effMax + pad]
            }

            const minUpper = (mode === "fft" || mode === "defects") && selectedUnit === "accel" && spectrumType !== "psd" ? 0.01 : 0.001
            return [0, Math.max(minUpper, effMax > 0 ? effMax * 1.15 : minUpper)]
          },
        },
      },
      plugins: [tooltipPlugin(), annotationsPlugin()],
      series: (mode === "fft" || mode === "defects") ? [
        {}, // X axis (frequencies)
        {
          label: "X-Axis",
          stroke: isDark ? AXIS_THEME.x.dark : AXIS_THEME.x.light,
          width: isDark ? 0.75 : 0.6,
          show: selectedAxes.x,
        },
        {
          label: "Y-Axis",
          stroke: isDark ? AXIS_THEME.y.dark : AXIS_THEME.y.light,
          width: isDark ? 0.75 : 0.6,
          show: selectedAxes.y,
        },
        {
          label: "Z-Axis",
          stroke: isDark ? AXIS_THEME.z.dark : AXIS_THEME.z.light,
          width: isDark ? 0.75 : 0.6,
          show: selectedAxes.z,
        },
        ...(showBaseline
          ? [
            {
              label: spectrumType === "psd" ? "Baseline PSD" : "Baseline Reference",
              stroke: isDark ? THEME.baseline : THEME.baselineLight,
              width: isDark ? 0.55 : 0.4,
            },
          ]
          : []),
      ] : [
        {}, // X axis (time)
        {
          label: `${selectedTimeAxis.toUpperCase()} Waveform`,
          stroke: isDark ? (AXIS_THEME[selectedTimeAxis]?.dark || THEME.accent) : (AXIS_THEME[selectedTimeAxis]?.light || THEME.accentLight),
          width: isDark ? 0.75 : 0.6,
        },
        ...(showBaseline
          ? [
            {
              label: "Baseline Waveform",
              stroke: isDark ? THEME.baseline : THEME.baselineLight,
              width: isDark ? 0.55 : 0.4,
            },
          ]
          : []),
      ],
      axes: [
        {
          label:
            mode === "fft" || mode === "defects"
              ? xScaleType === "log"
                ? "Frequency (Hz — Log Decade)"
                : "Frequency (Hz)"
              : "Time (seconds)",
          labelSize: 16,
          labelFont: "500 11px 'Noto Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          font: "10px 'Noto Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          stroke: isDark ? "#a1a1aa" : "#475569",
          grid: { stroke: isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(15, 23, 42, 0.10)", width: 1 },
          ticks: { stroke: isDark ? "rgba(255, 255, 255, 0.18)" : "rgba(15, 23, 42, 0.22)", width: 1, size: 4 },
          gap: 6,
          size: 40,
          values:
            mode === "fft" || mode === "defects"
              ? (_u: uPlot, ticks: number[]) =>
                ticks.map((t) => {
                  if (t == null || !isFinite(t)) return ""
                  return t >= 1000 ? `${(t / 1000).toFixed(t % 1000 === 0 ? 0 : 1)}k` : `${t.toFixed(t < 10 && t % 1 !== 0 ? 1 : 0)}`
                })
              : (_u: uPlot, ticks: number[]) => ticks.map((t) => (t == null || !isFinite(t)) ? "" : `${t.toFixed(3)}s`),
        },
        {
          label:
            mode === "fft" || mode === "defects"
              ? spectrumType === "psd"
                ? selectedUnit === "vel"
                  ? "PSD ((mm/s)²/Hz)"
                  : selectedUnit === "disp"
                    ? "PSD (µm²/Hz)"
                    : "PSD (g²/Hz)"
                : selectedUnit === "vel"
                  ? amplitudeScale === "peak"
                    ? "Velocity (mm/s pk)"
                    : amplitudeScale === "pk-pk"
                      ? "Velocity (mm/s pk-pk)"
                      : "Velocity (mm/s RMS)"
                  : selectedUnit === "disp"
                    ? amplitudeScale === "peak"
                      ? "Displacement (µm pk)"
                      : amplitudeScale === "rms"
                        ? "Displacement (µm RMS)"
                        : "Displacement (µm pk-pk)"
                    : amplitudeScale === "rms"
                      ? "Acceleration (g RMS)"
                      : amplitudeScale === "pk-pk"
                        ? "Acceleration (g pk-pk)"
                        : "Acceleration (g pk)"
              : "Acceleration (g)",
          labelSize: 20,
          labelFont: "500 11px 'Noto Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          font: "10px 'Noto Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          stroke: isDark ? "#a1a1aa" : "#475569",
          grid: { stroke: isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(15, 23, 42, 0.10)", width: 1 },
          ticks: { stroke: isDark ? "rgba(255, 255, 255, 0.18)" : "rgba(15, 23, 42, 0.22)", width: 1, size: 4 },
          gap: 8,
          size: 68,
          values: (_u: uPlot, ticks: number[]) => {
            if (!ticks || ticks.length === 0) return []
            let minDiff = Infinity
            for (let i = 1; i < ticks.length; i++) {
              const diff = Math.abs(ticks[i] - ticks[i - 1])
              if (diff > 1e-9 && diff < minDiff) minDiff = diff
            }
            let precision = 2
            if (minDiff < 0.0001) precision = 5
            else if (minDiff < 0.001) precision = 4
            else if (minDiff < 0.01) precision = 3
            else if (minDiff < 0.1) precision = 2
            else if (minDiff < 1) precision = 1
            else precision = 0

            return ticks.map((t) => {
              if (t == null || !isFinite(t)) return ""
              if (mode === "fft" || mode === "defects") {
                if (t < 0) return ""
                if (t === 0) return "0"
                if (spectrumTypeRef.current === "psd" || yScaleType === "log") {
                  if (t >= 100) return `${Math.round(t)}`
                  if (t >= 1) return `${t.toFixed(t % 1 === 0 ? 0 : 2)}`
                  if (t < 0.0001) return t.toExponential(1)
                  return t.toFixed(precision)
                }
                if (t >= 1000) return `${(t / 1000).toFixed(1)}k`
                if (t >= 100) return `${Math.round(t)}`
                if (t >= 1 && precision === 0) return `${Math.round(t)}`
                if (Math.abs(t) < 0.0001 && t !== 0) return t.toExponential(1)
                return t.toFixed(precision)
              }
              return t < 0.01 && t > -0.01 && t !== 0 ? t.toExponential(1) : t.toFixed(precision)
            })
          },
        },
      ],
      legend: { show: false },
      hooks: {
        setSize: [(u) => { syncPlotBounds(u) }],
      },
    }

    let initData = (chartSeriesData?.series && chartSeriesData.series.length > 0)
      ? chartSeriesData.series
      : (mode === "fft" || mode === "defects")
        ? (showBaseline ? [[], [], [], [], []] : [[], [], [], []])
        : (showBaseline ? [[], [], []] : [[], []])

    if (mode === "fft" || mode === "defects") {
      if (showBaseline && initData.length === 4) {
        initData = [...initData, new Array(initData[0]?.length || 0).fill(null)]
      }
    } else {
      if (showBaseline && initData.length === 2) {
        initData = [...initData, new Array(initData[0]?.length || 0).fill(null)]
      }
    }

    if (chartContainerRef.current) {
      chartContainerRef.current.innerHTML = ""
    }
    const plot = new uPlot(opts, initData as any, chartContainerRef.current)
    uplotInstanceRef.current = plot
    syncPlotBounds(plot)

    // Initial X Scale sync if valid slider limits exist
    if (sliderMaxRef.current > sliderMinRef.current) {
      plot.setScale("x", { min: sliderMinRef.current, max: sliderMaxRef.current })
    }

    // Resize Observer for fluid responsiveness & dynamic height
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width)
        const h = Math.floor(entry.contentRect.height)
        if (w > 0 && h > 0 && uplotInstanceRef.current) {
          uplotInstanceRef.current.setSize({
            width: w,
            height: h,
          })
          uplotInstanceRef.current.redraw()
          syncPlotBounds(uplotInstanceRef.current)
        }
      }
    })

    resizeObserver.observe(chartContainerRef.current)

    // Multi-stage layout settling to ensure canvas is properly sized on initial render
    const syncMainSize = () => {
      if (!chartContainerRef.current || !uplotInstanceRef.current) return
      const rect = chartContainerRef.current.getBoundingClientRect()
      const w = Math.floor(rect.width)
      const h = Math.floor(rect.height)
      if (w > 0 && h > 0) {
        uplotInstanceRef.current.setSize({ width: w, height: h })
        if (chartSeriesData?.series && chartSeriesData.series.length > 0) {
          uplotInstanceRef.current.setData(chartSeriesData.series as any, true)
        }
        uplotInstanceRef.current.redraw()
        syncPlotBounds(uplotInstanceRef.current)
      }
    }
    const af = requestAnimationFrame(syncMainSize)
    const t1 = setTimeout(syncMainSize, 50)
    const t2 = setTimeout(syncMainSize, 200)

    return () => {
      cancelAnimationFrame(af)
      clearTimeout(t1)
      clearTimeout(t2)
      resizeObserver.disconnect()
      if (uplotInstanceRef.current) {
        uplotInstanceRef.current.destroy()
        uplotInstanceRef.current = null
      }
    }
  }, [showBaseline, mode, selectedUnit, yScaleType, xScaleType, showTimeSeries, isDark, spectrumType, amplitudeScale, workstationMode])

  // In-Place Data Update Effect for Main Spectrum (Zero Canvas Rebuilding / Zero Flashing)
  useEffect(() => {
    const u = uplotInstanceRef.current
    const container = chartContainerRef.current
    if (!u || !chartSeriesData || !chartSeriesData.series) return

    if (container) {
      const rect = container.getBoundingClientRect()
      const w = Math.floor(rect.width)
      const h = Math.floor(rect.height)
      if (w > 0 && h > 0 && (u.width !== w || u.height !== h)) {
        u.setSize({ width: w, height: h })
      }
    }

    let sData = chartSeriesData.series
    if (mode === "fft" || mode === "defects") {
      if (showBaseline && sData.length === 4) {
        sData = [...sData, new Array(sData[0]?.length || 0).fill(null)]
      }
    } else {
      if (showBaseline && sData.length === 2) {
        sData = [...sData, new Array(sData[0]?.length || 0).fill(null)]
      }
    }

    u.setData(sData as any, false)
    if (sliderMaxRef.current > sliderMinRef.current) {
      u.setScale("x", { min: sliderMinRef.current, max: sliderMaxRef.current })
    }
    if (!fftAutoscaleYRef.current && fftManualYMaxRef.current != null) {
      u.setScale("y", { min: fftManualYMinRef.current ?? 0, max: fftManualYMaxRef.current })
    }
    u.redraw()
  }, [chartSeriesData, showBaseline])

  // In-Place X Scale Update Effect (Range Slider / Zoom Presets)
  useEffect(() => {
    if (uplotInstanceRef.current && sliderMax > sliderMin) {
      uplotInstanceRef.current.setScale("x", { min: sliderMin, max: sliderMax })
      uplotInstanceRef.current.redraw()
    }
  }, [sliderMin, sliderMax])

  // In-Place Y Scale Update Effect (Autoscale / Manual Y limits)
  useEffect(() => {
    if (uplotInstanceRef.current) {
      if (fftAutoscaleY) {
        uplotInstanceRef.current.setScale("y", { auto: true } as any)
      } else if (fftManualYMax != null && fftManualYMax > (fftManualYMin ?? 0)) {
        uplotInstanceRef.current.setScale("y", { min: fftManualYMin ?? 0, max: fftManualYMax })
      }
    }
  }, [fftAutoscaleY, fftManualYMin, fftManualYMax])

  // Dedicated Wheel Zoom Effect for FFT / Main Spectrum Plot (Independent X and Y Axis Zoom)
  useEffect(() => {
    const container = chartContainerRef.current
    if (!container) return

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const u = uplotInstanceRef.current
      if (!u || !u.over) return

      const overRect = u.over.getBoundingClientRect()
      const mouseX = e.clientX - overRect.left

      const isOverYAxis = mouseX < 0 || (e.shiftKey && !e.ctrlKey)

      const zoomFactor = e.deltaY < 0 ? 0.82 : 1.22

      if (isOverYAxis) {
        // Zoom Y-Axis (Amplitude)
        const curYScale = u.scales.y
        let curMin = curYScale?.min ?? 0
        let curMax = curYScale?.max ?? 1

        if (!isFinite(curMin) || !isFinite(curMax) || curMax <= curMin) {
          curMin = 0
          curMax = 1
        }

        let newMax: number
        let newMin: number

        if (yScaleTypeRef.current === "log") {
          const logMin = Math.log10(Math.max(1e-6, curMin))
          const logMax = Math.log10(Math.max(1e-5, curMax))
          const logSpan = Math.max(0.2, (logMax - logMin) * zoomFactor)
          const newLogMax = logMax
          const newLogMin = Math.max(logMax - 5, logMax - logSpan)
          newMin = Math.pow(10, newLogMin)
          newMax = Math.pow(10, newLogMax)
        } else {
          const span = Math.max(0.0001, (curMax - curMin) * zoomFactor)
          newMin = mode !== "timedomain" ? 0 : curMin
          newMax = (mode !== "timedomain" ? 0 : curMin) + span
        }

        setFftAutoscaleY(false)
        setFftManualYMin(newMin)
        setFftManualYMax(newMax)
        u.setScale("y", { min: newMin, max: newMax })
        u.redraw()
      } else {
        // Zoom X-Axis (Frequency) centered exactly at cursor position
        const plotW = u.over.clientWidth || 800
        const cursorRatio = Math.max(0, Math.min(1, mouseX / (plotW || 1)))

        const fullMin = xScaleTypeRef.current === "log" ? 1 : 0
        const fullMax = mode === "timedomain" ? (timeSeriesChartDataRef.current?.duration || 1000) : 10000

        const curMin = sliderMinRef.current
        const curMax = sliderMaxRef.current
        const curSpan = curMax - curMin

        if (xScaleTypeRef.current === "log") {
          const logFullMin = Math.log10(Math.max(1, fullMin))
          const logFullMax = Math.log10(Math.max(1, fullMax))
          const maxLogSpan = logFullMax - logFullMin

          const logMin = Math.log10(Math.max(1, curMin))
          const logMax = Math.log10(Math.max(1, curMax))
          const logSpan = logMax - logMin

          // Target cursor frequency in log scale
          const logCursor = logMin + cursorRatio * logSpan

          // New log span (clamped between 0.15 decade and maxLogSpan)
          const newLogSpan = Math.max(0.15, Math.min(maxLogSpan, logSpan * zoomFactor))

          let targetLogMin = logCursor - cursorRatio * newLogSpan
          let targetLogMax = targetLogMin + newLogSpan

          if (targetLogMin < logFullMin) {
            targetLogMin = logFullMin
            targetLogMax = Math.min(logFullMax, logFullMin + newLogSpan)
          }
          if (targetLogMax > logFullMax) {
            targetLogMax = logFullMax
            targetLogMin = Math.max(logFullMin, logFullMax - newLogSpan)
          }

          if (targetLogMax > targetLogMin) {
            const nextMin = Math.pow(10, targetLogMin)
            const nextMax = Math.pow(10, targetLogMax)
            sliderMinRef.current = nextMin
            sliderMaxRef.current = nextMax
            u.setScale("x", { min: nextMin, max: nextMax })
            u.redraw()
            updateSliderDOM(nextMin, nextMax)
            setSliderMin(nextMin)
            setSliderMax(nextMax)
          }
        } else {
          // Linear frequency scale
          const totalSpan = fullMax - fullMin || 1
          const minSpan = Math.max(2, totalSpan * 0.002) // don't zoom smaller than 2 Hz
          const newSpan = Math.max(minSpan, Math.min(totalSpan, curSpan * zoomFactor))

          // The exact frequency currently located under the cursor:
          const cursorFreq = curMin + cursorRatio * curSpan

          // After zoom, cursorFreq must remain at cursorRatio:
          let targetMin = cursorFreq - cursorRatio * newSpan
          let targetMax = targetMin + newSpan

          if (targetMin < fullMin) {
            targetMin = fullMin
            targetMax = Math.min(fullMax, fullMin + newSpan)
          }
          if (targetMax > fullMax) {
            targetMax = fullMax
            targetMin = Math.max(fullMin, fullMax - newSpan)
          }

          if (targetMax > targetMin) {
            sliderMinRef.current = targetMin
            sliderMaxRef.current = targetMax
            u.setScale("x", { min: targetMin, max: targetMax })
            u.redraw()
            updateSliderDOM(targetMin, targetMax)
            setSliderMin(targetMin)
            setSliderMax(targetMax)
          }
        }
      }
    }

    const handleDblClick = () => {
      handleResetSlider()
      setFftAutoscaleY(true)
      setFftManualYMax(null)
      setFftManualYMin(null)
      if (uplotInstanceRef.current) {
        uplotInstanceRef.current.setScale("y", { auto: true } as any)
      }
    }

    container.addEventListener("wheel", handleWheel, { passive: false })
    container.addEventListener("dblclick", handleDblClick)

    // Ultra-Smooth Zero-Latency Mouse Drag Pan for Main Spectrum Chart (rAF Direct Canvas Updates)
    let isDragging = false
    let startX = 0
    let startY = 0
    let initXMin = 0
    let initXMax = 0
    let initYMin = 0
    let initYMax = 0
    let currentXMin = 0
    let currentXMax = 0
    let currentYMin = 0
    let currentYMax = 0
    let hasMoved = false
    let rafId: number | null = null

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const u = uplotInstanceRef.current
      if (!u) return
      const target = e.target as HTMLElement
      if (target && (target.closest("button") || target.closest("input") || target.closest(".no-drag"))) return

      isDragging = true
      hasMoved = false
      startX = e.clientX
      startY = e.clientY

      initXMin = u.scales.x?.min ?? sliderMinRef.current
      initXMax = u.scales.x?.max ?? sliderMaxRef.current
      initYMin = u.scales.y?.min ?? 0
      initYMax = u.scales.y?.max ?? 10

      currentXMin = initXMin
      currentXMax = initXMax
      currentYMin = initYMin
      currentYMax = initYMax

      container.style.cursor = "grabbing"
      document.body.style.cursor = "grabbing"
      document.body.style.userSelect = "none"
    }

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return
      const u = uplotInstanceRef.current
      if (!u) return

      const dx = e.clientX - startX
      const dy = e.clientY - startY
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        hasMoved = true
      }
      if (!hasMoved) return

      const plotW = u.bbox?.width || u.width || container.clientWidth || 800
      const plotH = u.bbox?.height || u.height || container.clientHeight || 400

      const fullMin = xScaleTypeRef.current === "log" ? 1 : 0
      const fullMax = mode === "timedomain" ? (timeSeriesChartDataRef.current?.duration || 1000) : 10000

      if (xScaleTypeRef.current === "log" && initXMin > 0 && initXMax > 0) {
        const logMin = Math.log10(Math.max(1, initXMin))
        const logMax = Math.log10(Math.max(1.1, initXMax))
        const logSpan = logMax - logMin
        const deltaLog = (dx / (plotW || 1)) * logSpan
        let targetLogMin = logMin - deltaLog
        let targetLogMax = logMax - deltaLog
        const minLog = Math.log10(fullMin)
        const maxLog = Math.log10(fullMax)
        if (targetLogMin < minLog) {
          targetLogMin = minLog
          targetLogMax = minLog + logSpan
        }
        if (targetLogMax > maxLog) {
          targetLogMax = maxLog
          targetLogMin = Math.max(minLog, maxLog - logSpan)
        }
        currentXMin = Math.pow(10, targetLogMin)
        currentXMax = Math.pow(10, targetLogMax)
      } else {
        const xSpan = initXMax - initXMin
        const deltaXVal = (dx / (plotW || 1)) * xSpan
        let targetXMin = initXMin - deltaXVal
        let targetXMax = initXMax - deltaXVal
        if (targetXMin < fullMin) {
          targetXMin = fullMin
          targetXMax = fullMin + xSpan
        }
        if (targetXMax > fullMax) {
          targetXMax = fullMax
          targetXMin = Math.max(fullMin, fullMax - xSpan)
        }
        currentXMin = targetXMin
        currentXMax = targetXMax
      }

      const ySpan = initYMax - initYMin
      const deltaYVal = (dy / (plotH || 1)) * ySpan
      let targetYMin = initYMin + deltaYVal
      let targetYMax = initYMax + deltaYVal
      if (yScaleTypeRef.current === "log") {
        if (targetYMin < 1e-6) {
          targetYMin = 1e-6
          targetYMax = Math.max(1e-5, targetYMin + ySpan)
        }
      } else if (mode !== "timedomain") {
        if (targetYMin < 0) {
          targetYMin = 0
          targetYMax = Math.max(0.001, ySpan)
        }
      }
      currentYMin = targetYMin
      currentYMax = targetYMax

      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = null
          if (isDragging && uplotInstanceRef.current) {
            uplotInstanceRef.current.setScale("x", { min: currentXMin, max: currentXMax })
            uplotInstanceRef.current.setScale("y", { min: currentYMin, max: currentYMax })
            uplotInstanceRef.current.redraw()
            sliderMinRef.current = currentXMin
            sliderMaxRef.current = currentXMax
            updateSliderDOM(currentXMin, currentXMax)
          }
        })
      }
    }

    const handleMouseUp = () => {
      if (isDragging) {
        isDragging = false
        if (rafId) {
          cancelAnimationFrame(rafId)
          rafId = null
        }
        container.style.cursor = "grab"
        document.body.style.cursor = ""
        document.body.style.userSelect = ""

        if (hasMoved) {
          setSliderMin(currentXMin)
          setSliderMax(currentXMax)
          setFftAutoscaleY(false)
          setFftManualYMin(currentYMin)
          setFftManualYMax(currentYMax)
        }
      }
    }

    container.style.cursor = "grab"
    container.addEventListener("mousedown", handleMouseDown)
    window.addEventListener("mousemove", handleMouseMove)
    window.addEventListener("mouseup", handleMouseUp)

    return () => {
      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = null
      }
      container.removeEventListener("wheel", handleWheel)
      container.removeEventListener("dblclick", handleDblClick)
      container.removeEventListener("mousedown", handleMouseDown)
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseup", handleMouseUp)
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }
  }, [handleResetSlider, mode])

  // Instant Annotations Redraw Effect (Sub-millisecond canvas redraw without recreating uPlot or shifting scales)
  useEffect(() => {
    const domFreq =
      isLive && liveStats.dominant_frequency_hz > 0
        ? liveStats.dominant_frequency_hz
        : fftData?.dominant_frequency_hz || activeTopPeaks[0]?.freq || 0

    annotationsStateRef.current = {
      showDominant,
      showDefects,
      showPeaks,
      activeTopPeaks,
      dominantPeaksCount,
      dominantFreq: domFreq,
      currentDefectFreqs,
      faultBPFO,
      faultBPFI,
      faultBSF,
      faultFTF,
      harmonicOrdersCount,
      mode,
      fftData,
      selectedUnit,
      spectrumType,
      amplitudeScale,
      unitSuffix: chartSeriesData?.unitSuffix || "g",
    }
    if (uplotInstanceRef.current) {
      uplotInstanceRef.current.redraw()
    }
  }, [
    showDefects,
    showDominant,
    showPeaks,
    activeTopPeaks,
    dominantPeaksCount,
    isLive,
    liveStats.dominant_frequency_hz,
    currentDefectFreqs,
    faultBPFO,
    faultBPFI,
    faultBSF,
    faultFTF,
    harmonicOrdersCount,
    mode,
    fftData,
    selectedUnit,
    spectrumType,
    amplitudeScale,
    chartSeriesData?.unitSuffix,
  ])

  // Time Series uPlot Render & Lifecycle Effect (Only recreates on structure change)
  useEffect(() => {
    if (workstationMode !== "diagnostic" || !showTimeSeries || !timeChartContainerRef.current) return

    if (timeUplotInstanceRef.current) {
      timeUplotInstanceRef.current.destroy()
      timeUplotInstanceRef.current = null
    }

    const timeTooltipPlugin = () => {
      return {
        hooks: {
          init: (u: uPlot) => {
            u.over.style.cursor = "none"
            const tt = document.createElement("div")
            tt.className = isDark
              ? "absolute hidden z-50 pointer-events-none select-none rounded-[3px] bg-[#0c0c0e]/95 text-neutral-100 border border-neutral-700/70 shadow-sm backdrop-blur-md px-1.5 py-0.5 text-[10.5px] font-mono whitespace-nowrap transition-opacity duration-75"
              : "absolute hidden z-50 pointer-events-none select-none rounded-[3px] bg-white/95 text-slate-900 border border-slate-300 shadow-md backdrop-blur-md px-1.5 py-0.5 text-[10.5px] font-mono whitespace-nowrap transition-opacity duration-75"
            u.over.appendChild(tt)
            timeTooltipElementRef.current = tt
          },
          setCursor: (u: uPlot) => {
            const { idx, left, top } = u.cursor
            const tt = timeTooltipElementRef.current

            let dot = u.over.querySelector(".u-snap-pt-time") as HTMLElement | null
            if (!dot) {
              dot = document.createElement("div")
              dot.className = "u-snap-pt-time pointer-events-none absolute z-40 rounded-full"
              dot.style.width = "5px"
              dot.style.height = "5px"
              dot.style.transform = "translate(-50%, -50%)"
              dot.style.backgroundColor = isDark ? "#38bdf8" : "#0284c7"
              dot.style.border = isDark ? "1px solid #0f172a" : "1px solid #ffffff"
              dot.style.boxShadow = isDark ? "0 0 4px rgba(56, 189, 248, 0.6)" : "0 0 4px rgba(2, 132, 199, 0.4)"
              u.over.appendChild(dot)
            }

            if (!tt) return

            if (idx == null || idx < 0 || left == null || top == null || left < 0 || top < 0) {
              tt.style.display = "none"
              if (dot) dot.style.display = "none"
              return
            }

            const xVal = u.data[0][idx]
            const yVal = u.data[1][idx]
            const yBase = showBaseline && u.data[2] ? u.data[2][idx] : null

            if (xVal == null || yVal == null) {
              tt.style.display = "none"
              if (dot) dot.style.display = "none"
              return
            }

            // Exact curve point coordinates on u.over
            const ptX = u.valToPos(xVal, "x")
            const ptY = u.valToPos(yVal, "y")

            if (ptX == null || !isFinite(ptX) || ptY == null || !isFinite(ptY)) {
              tt.style.display = "none"
              if (dot) dot.style.display = "none"
              return
            }

            // Snap crosshair lines to the exact curve point (uPlot uses translateX/translateY)
            const curY = u.over.querySelector(".u-cursor-y") as HTMLElement | null
            if (curY) {
              curY.style.top = "0px"
              curY.style.transform = `translateY(${Math.round(ptY)}px)`
            }
            const curX = u.over.querySelector(".u-cursor-x") as HTMLElement | null
            if (curX) {
              curX.style.left = "0px"
              curX.style.transform = `translateX(${Math.round(ptX)}px)`
            }

            // Snap dot directly at the curve point
            dot.style.display = "block"
            dot.style.left = `${Math.round(ptX)}px`
            dot.style.top = `${Math.round(ptY)}px`

            let html = isDark ? `
              <div class="flex items-center gap-1.5 leading-none">
                <span class="text-neutral-300 font-medium">${xVal.toFixed(4)} s</span>
                <span class="text-neutral-600">/</span>
                <span class="text-sky-400 font-bold">${yVal.toFixed(4)} <span class="text-[9px] font-normal text-neutral-400">g</span></span>
              </div>
            ` : `
              <div class="flex items-center gap-1.5 leading-none">
                <span class="text-slate-600 font-medium">${xVal.toFixed(4)} s</span>
                <span class="text-slate-400">/</span>
                <span class="text-sky-600 font-bold">${yVal.toFixed(4)} <span class="text-[9px] font-normal text-slate-500">g</span></span>
              </div>
            `

            if (yBase != null) {
              const borderClass = isDark ? "border-neutral-800 text-rose-400/90" : "border-slate-200 text-rose-600"
              html += `
                <div class="flex items-center gap-1.5 pt-0.5 mt-0.5 border-t ${borderClass} text-[9.5px] font-mono leading-none">
                  <span>Base: ${yBase.toFixed(4)} g</span>
                </div>
              `
            }

            tt.innerHTML = html
            tt.style.display = "block"

            const chartW = u.over.clientWidth || 800
            const chartH = u.over.clientHeight || 140
            const ttW = tt.offsetWidth || 130
            const ttH = tt.offsetHeight || 22
            const GAP = 12

            // Place strictly beside the data point horizontally (never covering the intersection)
            let posX = ptX + GAP
            if (posX + ttW > chartW - 6) {
              posX = ptX - GAP - ttW
            }

            // Vertically align beside the data point, clamped within bounds
            let posY = ptY - ttH / 2
            posY = Math.max(4, Math.min(chartH - ttH - 4, posY))

            tt.style.left = `${Math.max(4, posX)}px`
            tt.style.top = `${Math.max(4, posY)}px`
          },
        },
      }
    }

    const timeContainerH = timeChartContainerRef.current.clientHeight || 140
    const opts: uPlot.Options = {
      width: timeChartContainerRef.current.clientWidth || 800,
      height: timeContainerH,
      cursor: {
        drag: { x: false, y: false },
        points: { show: false },
      },
      hooks: {
        ready: [
          (u: uPlot) => {
            u.over.addEventListener("dblclick", (e) => {
              e.preventDefault()
              handleResetTimeZoom()
            })
          },
        ],
        setSelect: [
          (u: uPlot) => {
            if (u.select.width > 6) {
              const minX = u.posToVal(u.select.left, "x")
              const maxX = u.posToVal(u.select.left + u.select.width, "x")
              u.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false)
              if (maxX - minX > 0.0001) {
                handleApplyTimeZoom(minX, maxX)
              }
            }
          },
        ],
      },
      scales: {
        x: {
          time: false,
          auto: timeZoomRangeRef.current == null,
          range: (_u, min, max) => {
            if (timeZoomRangeRef.current != null) {
              return [timeZoomRangeRef.current.min, timeZoomRangeRef.current.max]
            }
            const cur = timeSeriesChartDataRef.current
            if (cur?.series && cur.series[0]?.length > 0) {
              const xArr = cur.series[0] as number[]
              const x0 = xArr[0] ?? 0
              const xn = xArr[xArr.length - 1] ?? (cur.duration || 1)
              return [x0, xn > x0 ? xn : x0 + 0.001]
            }
            if (min != null && max != null && isFinite(min) && isFinite(max) && min < max) {
              return [min, max]
            }
            return [0, cur?.duration || 1]
          },
        },
        y: {
          auto: timeYScaleRef.current == null,
          range: (_u, min, max) => {
            if (timeYScaleRef.current != null) {
              return [timeYScaleRef.current.min, timeYScaleRef.current.max]
            }
            const cur = timeSeriesChartDataRef.current
            return computeTimeDomainYRange(cur?.series, min, max)
          },
        },
      },
      plugins: [timeTooltipPlugin()],
      series: [
        {}, // X axis
        {
          label: `${selectedTimeAxis.toUpperCase()} Waveform`,
          stroke: isDark ? (AXIS_THEME[selectedTimeAxis]?.dark || THEME.accent) : (AXIS_THEME[selectedTimeAxis]?.light || THEME.accentLight),
          width: isDark ? 0.75 : 0.6,
        },
        ...(showBaseline
          ? [
            {
              label: "Baseline Reference",
              stroke: isDark ? THEME.baseline : THEME.baselineLight,
              width: isDark ? 0.55 : 0.4,
            },
          ]
          : []),
      ],
      axes: [
        {
          label: "Time (seconds)",
          labelSize: 16,
          labelFont: "500 11px 'Noto Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          font: "10px 'Noto Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          stroke: isDark ? "#a1a1aa" : "#475569",
          grid: { stroke: isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(15, 23, 42, 0.10)", width: 1 },
          ticks: { stroke: isDark ? "rgba(255, 255, 255, 0.18)" : "rgba(15, 23, 42, 0.22)", width: 1, size: 4 },
          gap: 6,
          size: 40,
          values: (_u, ticks) => {
            const span = (ticks[ticks.length - 1] || 0) - (ticks[0] || 0)
            const decimals = span < 0.01 ? 5 : span < 0.1 ? 4 : span < 1 ? 3 : 2
            return ticks.map((t) => `${t.toFixed(decimals)}s`)
          },
        },
        {
          label: "Acceleration (g)",
          labelSize: 20,
          labelFont: "500 11px 'Noto Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          font: "10px 'Noto Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          stroke: isDark ? "#a1a1aa" : "#475569",
          grid: { stroke: isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(15, 23, 42, 0.10)", width: 1 },
          ticks: { stroke: isDark ? "rgba(255, 255, 255, 0.18)" : "rgba(15, 23, 42, 0.22)", width: 1, size: 4 },
          gap: 8,
          size: 68,
          values: (_u, ticks) => ticks.map((t) => `${t.toFixed(2)}`),
        },
      ],
      legend: { show: false },
    }

    const currentData = timeSeriesChartDataRef.current
    let initTimeData = (currentData?.series && currentData.series.length > 0 && currentData.series[0]?.length > 0)
      ? currentData.series
      : showBaseline ? [[], [], []] : [[], []]

    if (showBaseline && initTimeData.length === 2) {
      initTimeData = [initTimeData[0], initTimeData[1], new Array(initTimeData[0]?.length || 0).fill(null)]
    }

    if (timeChartContainerRef.current) {
      timeChartContainerRef.current.innerHTML = ""
    }
    const plot = new uPlot(opts, initTimeData as any, timeChartContainerRef.current)
    timeUplotInstanceRef.current = plot

    if (initTimeData[0]?.length > 0) {
      if (timeZoomRangeRef.current != null) {
        plot.setScale("x", { min: timeZoomRangeRef.current.min, max: timeZoomRangeRef.current.max })
      } else {
        const minX = initTimeData[0][0] ?? 0
        const maxX = initTimeData[0][initTimeData[0].length - 1] ?? (currentData?.duration || 1)
        plot.setScale("x", { min: minX, max: maxX > minX ? maxX : minX + 0.001 })
      }

      if (timeYScaleRef.current != null) {
        plot.setScale("y", { min: timeYScaleRef.current.min, max: timeYScaleRef.current.max })
      } else if (initTimeData[1]?.length > 0) {
        const [yMin, yMax] = computeTimeDomainYRange(initTimeData)
        plot.setScale("y", { min: yMin, max: yMax })
      }
      plot.redraw()
    }

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width)
        const h = Math.floor(entry.contentRect.height)
        if (w > 0 && h > 0 && timeUplotInstanceRef.current) {
          timeUplotInstanceRef.current.setSize({
            width: w,
            height: h,
          })
          timeUplotInstanceRef.current.redraw()
        }
      }
    })

    resizeObserver.observe(timeChartContainerRef.current)

    // Multi-stage layout settling to ensure canvas is properly sized on initial page load
    const syncTimeSize = () => {
      if (!timeChartContainerRef.current || !timeUplotInstanceRef.current) return
      const rect = timeChartContainerRef.current.getBoundingClientRect()
      const w = Math.floor(rect.width)
      const h = Math.floor(rect.height)
      if (w > 0 && h > 0) {
        timeUplotInstanceRef.current.setSize({ width: w, height: h })
        const curData = timeSeriesChartDataRef.current
        if (curData?.series && curData.series[0]?.length > 0) {
          let sData = curData.series
          if (showBaseline && sData.length === 2) {
            sData = [sData[0], sData[1], new Array(sData[0]?.length || 0).fill(null)]
          }
          timeUplotInstanceRef.current.setData(sData as any, true)
          if (timeZoomRangeRef.current != null) {
            timeUplotInstanceRef.current.setScale("x", {
              min: timeZoomRangeRef.current.min,
              max: timeZoomRangeRef.current.max,
            })
          } else {
            const minX = curData.series[0][0] ?? 0
            const maxX = curData.series[0][curData.series[0].length - 1] ?? (curData.duration || 1)
            timeUplotInstanceRef.current.setScale("x", { min: minX, max: maxX > minX ? maxX : minX + 0.001 })
          }

          if (timeYScaleRef.current != null) {
            timeUplotInstanceRef.current.setScale("y", {
              min: timeYScaleRef.current.min,
              max: timeYScaleRef.current.max,
            })
          } else {
            const [yMin, yMax] = computeTimeDomainYRange(curData.series)
            timeUplotInstanceRef.current.setScale("y", { min: yMin, max: yMax })
          }
        }
        timeUplotInstanceRef.current.redraw()
      }
    }
    const af = requestAnimationFrame(syncTimeSize)
    const t1 = setTimeout(syncTimeSize, 50)
    const t2 = setTimeout(syncTimeSize, 200)

    return () => {
      cancelAnimationFrame(af)
      clearTimeout(t1)
      clearTimeout(t2)
      resizeObserver.disconnect()
      if (timeUplotInstanceRef.current) {
        timeUplotInstanceRef.current.destroy()
        timeUplotInstanceRef.current = null
      }
    }
  }, [showTimeSeries, showBaseline, handleApplyTimeZoom, handleResetTimeZoom, isDark, workstationMode])

  // Instant Resize Effect when Left Panel is Collapsed / Expanded
  useEffect(() => {
    const timer = setTimeout(() => {
      if (chartContainerRef.current && uplotInstanceRef.current) {
        const rect = chartContainerRef.current.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          uplotInstanceRef.current.setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) })
          uplotInstanceRef.current.redraw()
        }
      }
      if (timeChartContainerRef.current && timeUplotInstanceRef.current) {
        const rect = timeChartContainerRef.current.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          timeUplotInstanceRef.current.setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) })
          timeUplotInstanceRef.current.redraw()
        }
      }
    }, 50)
    return () => clearTimeout(timer)
  }, [leftPanelCollapsed, showKpiBanner])

  // In-Place Data Update Effect for Time Series (Ensures Immediate Waveform Appearance on Async Arrival)
  useEffect(() => {
    const u = timeUplotInstanceRef.current
    const container = timeChartContainerRef.current
    if (!u) return
    if (!timeSeriesChartData || !timeSeriesChartData.series || timeSeriesChartData.series[0]?.length === 0) {
      u.setData(showBaseline ? [[], [], []] : [[], []] as any, true)
      return
    }

    // Ensure container dimensions are up to date
    if (container) {
      const rect = container.getBoundingClientRect()
      const w = Math.floor(rect.width)
      const h = Math.floor(rect.height)
      if (w > 0 && h > 0 && (u.width !== w || u.height !== h)) {
        u.setSize({ width: w, height: h })
      }
    }

    // Load data array in-place
    let sData = timeSeriesChartData.series
    if (showBaseline && sData.length === 2) {
      sData = [sData[0], sData[1], new Array(sData[0]?.length || 0).fill(null)]
    }
    u.setData(sData as any, true)

    // Explicitly update X scale to data bounds if not in active manual zoom
    if (timeZoomRange != null) {
      u.setScale("x", { min: timeZoomRange.min, max: timeZoomRange.max })
    } else {
      const xSeries = timeSeriesChartData.series[0] as number[]
      if (xSeries && xSeries.length > 0) {
        const minX = xSeries[0] ?? 0
        const maxX = xSeries[xSeries.length - 1] ?? (timeSeriesChartData.duration || 1)
        u.setScale("x", { min: minX, max: maxX > minX ? maxX : minX + 0.001 })
      }
    }

    // Apply Y scale if set or auto-calculate bounding box from data
    if (timeYScale != null) {
      u.setScale("y", { min: timeYScale.min, max: timeYScale.max })
    } else {
      const [yMin, yMax] = computeTimeDomainYRange(timeSeriesChartData.series)
      u.setScale("y", { min: yMin, max: yMax })
    }

    u.redraw()
  }, [timeSeriesChartData, timeZoomRange, timeYScale, showBaseline])

  // In-Place Scale Update Effect for Time Series
  useEffect(() => {
    if (timeUplotInstanceRef.current) {
      if (timeZoomRange != null) {
        timeUplotInstanceRef.current.setScale("x", { min: timeZoomRange.min, max: timeZoomRange.max })
      } else if (timeSeriesChartDataRef.current?.series && timeSeriesChartDataRef.current.series[0]?.length > 0) {
        const xArr = timeSeriesChartDataRef.current.series[0] as number[]
        const minX = xArr[0] ?? 0
        const maxX = xArr[xArr.length - 1] ?? (timeSeriesChartDataRef.current?.duration || 1)
        timeUplotInstanceRef.current.setScale("x", { min: minX, max: maxX > minX ? maxX : minX + 0.001 })
      }
      timeUplotInstanceRef.current.redraw()
    }
  }, [timeZoomRange])

  useEffect(() => {
    if (timeUplotInstanceRef.current) {
      if (timeYScale != null) {
        timeUplotInstanceRef.current.setScale("y", { min: timeYScale.min, max: timeYScale.max })
      } else if (timeSeriesChartDataRef.current?.series && timeSeriesChartDataRef.current.series[1]?.length > 0) {
        const yArr = timeSeriesChartDataRef.current.series[1] as number[]
        let minY = Infinity
        let maxY = -Infinity
        for (let i = 0; i < yArr.length; i++) {
          const v = yArr[i]
          if (v < minY) minY = v
          if (v > maxY) maxY = v
        }
        if (isFinite(minY) && isFinite(maxY) && minY !== maxY) {
          const pad = Math.max(0.01, (maxY - minY) * 0.1)
          timeUplotInstanceRef.current.setScale("y", { min: minY - pad, max: maxY + pad })
        }
      }
      timeUplotInstanceRef.current.redraw()
    }
  }, [timeYScale])

  // Dedicated Wheel Zoom Effect for Time Waveform Plot (Independent X and Y Axis Zoom)
  useEffect(() => {
    const container = timeChartContainerRef.current
    if (!container || !showTimeSeries) return

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const u = timeUplotInstanceRef.current
      if (!u || !u.over) return

      const overRect = u.over.getBoundingClientRect()
      const mouseX = e.clientX - overRect.left

      const isOverYAxis = mouseX < 0 || (e.shiftKey && !e.ctrlKey)

      const zoomFactor = e.deltaY < 0 ? 0.82 : 1.22

      if (isOverYAxis) {
        // Zoom Y-Axis (Acceleration Amplitude)
        const curYScale = u.scales.y
        let curMin = curYScale?.min ?? -1
        let curMax = curYScale?.max ?? 1
        if (!isFinite(curMin) || !isFinite(curMax)) {
          curMin = -1
          curMax = 1
        }
        const center = (curMin + curMax) / 2
        const span = Math.max(0.001, (curMax - curMin) * zoomFactor)
        const newMin = center - span / 2
        const newMax = center + span / 2

        setTimeYScale({ min: newMin, max: newMax })
        u.setScale("y", { min: newMin, max: newMax })
        u.redraw()
      } else {
        // Zoom X-Axis (Time in seconds) centered exactly at cursor position
        const tData = timeSeriesChartDataRef.current
        const fullMin = 0
        const fullMax = tData?.duration || 1
        const curXScale = u.scales.x
        const curMin = curXScale?.min ?? (timeZoomRangeRef.current?.min ?? 0)
        const curMax = curXScale?.max ?? (timeZoomRangeRef.current?.max ?? fullMax)
        const curSpan = curMax - curMin

        const plotW = u.over.clientWidth || 800
        const cursorRatio = Math.max(0, Math.min(1, mouseX / (plotW || 1)))

        // Exact time directly under the cursor
        const cursorTime = curMin + cursorRatio * curSpan

        const totalSpan = fullMax - fullMin || 1
        const minSpan = 0.0002
        const newSpan = Math.max(minSpan, Math.min(totalSpan, curSpan * zoomFactor))

        let targetMin = cursorTime - cursorRatio * newSpan
        let targetMax = targetMin + newSpan

        if (targetMin < fullMin) {
          targetMin = fullMin
          targetMax = Math.min(fullMax, fullMin + newSpan)
        }
        if (targetMax > fullMax) {
          targetMax = fullMax
          targetMin = Math.max(fullMin, fullMax - newSpan)
        }

        if (targetMax - targetMin > 0.0001) {
          u.setScale("x", { min: targetMin, max: targetMax })
          u.redraw()
          setTimeZoomRange({ min: targetMin, max: targetMax })
          setManualStartSec(targetMin.toFixed(4))
          setManualEndSec(targetMax.toFixed(4))

          if (timeDebounceTimerRef.current) {
            clearTimeout(timeDebounceTimerRef.current)
          }
          timeDebounceTimerRef.current = setTimeout(() => {
            handleApplyTimeZoom(targetMin, targetMax)
          }, 350)
        }
      }
    }

    container.addEventListener("wheel", handleWheel, { passive: false })

    // Mouse Click & Drag Pan for Time Series Waveform Chart
    let isDragging = false
    let startX = 0
    let startY = 0
    let initXMin = 0
    let initXMax = 0
    let initYMin = 0
    let initYMax = 0
    let hasMoved = false

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const u = timeUplotInstanceRef.current
      if (!u) return
      const target = e.target as HTMLElement
      if (target && (target.closest("button") || target.closest("input"))) return

      isDragging = true
      hasMoved = false
      startX = e.clientX
      startY = e.clientY

      initXMin = u.scales.x?.min ?? 0
      initXMax = u.scales.x?.max ?? 1
      initYMin = u.scales.y?.min ?? -1
      initYMax = u.scales.y?.max ?? 1

      currentXMin = initXMin
      currentXMax = initXMax
      currentYMin = initYMin
      currentYMax = initYMax

      container.style.cursor = "grabbing"
      document.body.style.cursor = "grabbing"
      document.body.style.userSelect = "none"
    }

    let timeRafId: number | null = null
    let currentXMin = 0
    let currentXMax = 0
    let currentYMin = 0
    let currentYMax = 0

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return
      const u = timeUplotInstanceRef.current
      if (!u) return

      const dx = e.clientX - startX
      const dy = e.clientY - startY
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        hasMoved = true
      }
      if (!hasMoved) return

      const plotW = u.bbox?.width || u.width || container.clientWidth || 800
      const plotH = u.bbox?.height || u.height || container.clientHeight || 140

      const fullMin = 0
      const fullMax = timeSeriesChartDataRef.current?.duration || 1

      const xSpan = initXMax - initXMin
      const ySpan = initYMax - initYMin

      const deltaXVal = (dx / (plotW || 1)) * xSpan
      const deltaYVal = (dy / (plotH || 1)) * ySpan

      let targetXMin = initXMin - deltaXVal
      let targetXMax = initXMax - deltaXVal
      if (targetXMin < fullMin) {
        targetXMin = fullMin
        targetXMax = fullMin + xSpan
      }
      if (targetXMax > fullMax) {
        targetXMax = fullMax
        targetXMin = Math.max(fullMin, fullMax - xSpan)
      }

      currentXMin = targetXMin
      currentXMax = targetXMax
      currentYMin = initYMin + deltaYVal
      currentYMax = initYMax + deltaYVal

      if (!timeRafId) {
        timeRafId = requestAnimationFrame(() => {
          timeRafId = null
          if (isDragging && timeUplotInstanceRef.current) {
            timeUplotInstanceRef.current.setScale("x", { min: currentXMin, max: currentXMax })
            timeUplotInstanceRef.current.setScale("y", { min: currentYMin, max: currentYMax })
          }
        })
      }
    }

    const handleMouseUp = () => {
      if (isDragging) {
        isDragging = false
        if (timeRafId) {
          cancelAnimationFrame(timeRafId)
          timeRafId = null
        }
        container.style.cursor = "grab"
        document.body.style.cursor = ""
        document.body.style.userSelect = ""

        if (hasMoved) {
          setTimeYScale({ min: currentYMin, max: currentYMax })
          setTimeZoomRange({ min: currentXMin, max: currentXMax })
          setManualStartSec(currentXMin.toFixed(4))
          setManualEndSec(currentXMax.toFixed(4))

          if (timeDebounceTimerRef.current) {
            clearTimeout(timeDebounceTimerRef.current)
          }
          timeDebounceTimerRef.current = setTimeout(() => {
            handleApplyTimeZoom(currentXMin, currentXMax)
          }, 150)
        }
      }
    }

    container.style.cursor = "grab"
    container.addEventListener("mousedown", handleMouseDown)
    window.addEventListener("mousemove", handleMouseMove)
    window.addEventListener("mouseup", handleMouseUp)

    return () => {
      if (timeRafId) {
        cancelAnimationFrame(timeRafId)
        timeRafId = null
      }
      container.removeEventListener("wheel", handleWheel)
      container.removeEventListener("mousedown", handleMouseDown)
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseup", handleMouseUp)
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
      if (timeDebounceTimerRef.current) {
        clearTimeout(timeDebounceTimerRef.current)
      }
    }
  }, [showTimeSeries, handleApplyTimeZoom])


  // Compute slider percentage (supports both linear and logarithmic distribution)
  const sliderPercentage = useMemo(() => {
    const isLog = xScaleType === "log" && (mode === "fft" || mode === "defects")
    const fullMin =
      mode === "fft" || mode === "defects"
        ? (isLog ? Math.max(1, fftData?.frequencies[0] ?? 1) : (fftData?.frequencies[0] ?? 0))
        : (timeData?.times && timeData.times.length > 0 ? timeData.times[0] : 0)
    const fullMax =
      mode === "fft" || mode === "defects"
        ? Math.min(fftData?.frequencies[fftData.frequencies.length - 1] ?? 10000, 10000)
        : (timeData?.total_session_duration ||
          (timeData?.times && timeData.times.length > 0
            ? timeData.times[timeData.times.length - 1]
            : (timeData?.values.length ?? 1) / (timeData?.sample_rate || 26666.666)))
    const span = fullMax - fullMin || 1

    if (isLog) {
      const logMin = Math.log10(Math.max(1, fullMin))
      const logMax = Math.log10(Math.max(1, fullMax))
      const logSpan = logMax - logMin || 1
      const logCurMin = Math.log10(Math.max(1, sliderMin || fullMin))
      const logCurMax = Math.log10(Math.max(1, sliderMax || fullMax))
      const left = Math.max(0, Math.min(100, ((logCurMin - logMin) / logSpan) * 100))
      const right = Math.max(0, Math.min(100, ((logMax - logCurMax) / logSpan) * 100))
      return { left, right }
    }

    const left = Math.max(0, Math.min(100, ((sliderMin - fullMin) / span) * 100))
    const right = Math.max(0, Math.min(100, 100 - ((sliderMax - fullMin) / span) * 100))
    return { left, right }
  }, [mode, fftData, timeData, sliderMin, sliderMax, xScaleType])

  return (
    <div className="flex flex-col gap-1.5 h-full w-full overflow-hidden select-none animate-in fade-in duration-200">
      {/* Top Workstation Bar (Clean Context & Actions) */}
      <div className="bg-card border border-border/70 rounded-md px-2.5 py-1.5 shadow-none flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Left: Active Machine & Point Breadcrumb / Context + Mode Switcher */}
        <div className="flex items-center gap-2">
          {/* Toggle Left Panel Button */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setLeftPanelCollapsed((prev) => !prev)}
            className="h-7 w-7 rounded text-muted-foreground hover:text-foreground hover:bg-muted/40 cursor-pointer"
            title={leftPanelCollapsed ? "Expand Left Panel" : "Collapse Left Panel"}
          >
            {leftPanelCollapsed ? (
              <PanelLeftOpen className="h-4 w-4 text-sky-500" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </Button>

          {/* Target Breadcrumb */}
          <div className="flex items-center gap-1.5 px-2 py-1 bg-muted/30 border border-border/50 rounded text-xs font-sans">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-sans">Target:</span>
            <span className="font-bold text-foreground font-sans">
              {machines.find((m) => m.id === selectedMachineId)?.model ||
                machines.find((m) => m.id === selectedMachineId)?.type ||
                `Machine #${selectedMachineId ?? "—"}`}
            </span>
            <span className="text-muted-foreground font-sans">/</span>
            <span className="text-sky-500 font-semibold font-sans">
              {availableSensors.find((s) => s.id === selectedMasterId)?.measurement_point ||
                `Point #${selectedMasterId ?? "—"}`}
            </span>
            {workstationMode === "diagnostic" && (
              isLive ? (
                <>
                  <span className="text-muted-foreground font-sans">/</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold font-sans">Live Stream</span>
                </>
              ) : activeCheckpointId ? (
                <>
                  <span className="text-muted-foreground font-sans">/</span>
                  <span className="text-foreground font-semibold font-sans">Capture #{activeCheckpointId}</span>
                </>
              ) : null
            )}
          </div>

          {/* Mode Switcher Pill */}
          <div className="flex items-center bg-muted/40 p-0.5 rounded-md border border-border/70 select-none">
            <button
              type="button"
              onClick={() => setWorkstationMode("diagnostic")}
              className={`px-2.5 py-1 text-xs font-medium rounded flex items-center gap-1.5 transition-all cursor-pointer ${
                workstationMode === "diagnostic"
                  ? "bg-sky-500 text-white font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>Diagnostics</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkstationMode("trending")}
              className={`px-2.5 py-1 text-xs font-medium rounded flex items-center gap-1.5 transition-all cursor-pointer ${
                workstationMode === "trending"
                  ? "bg-sky-500 text-white font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              <span>Trending</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkstationMode("waterfall")}
              className={`px-2.5 py-1 text-xs font-medium rounded flex items-center gap-1.5 transition-all cursor-pointer ${
                workstationMode === "waterfall"
                  ? "bg-sky-500 text-white font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>3D Waterfall</span>
            </button>
          </div>
        </div>

        {/* Action Controls Right (Mode-Dependent) */}
        <div className="flex items-center gap-1.5">
          {/* Mode: Diagnostic Controls */}
          {workstationMode === "diagnostic" && (
            <>
              {/* Live Streaming Toggle Button */}
              {isLive ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleToggleLive}
                  className="h-7 px-2.5 text-xs font-sans font-medium gap-2 rounded transition-all cursor-pointer bg-card/60 border-border/70 hover:bg-rose-500/10 hover:border-rose-500/35 hover:text-rose-400 text-foreground shrink-0 group"
                  title="Streaming active. Click to Stop Live Mode"
                >
                  <span className="relative flex h-2 w-2 items-center justify-center shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 group-hover:opacity-0" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500 group-hover:bg-rose-500 transition-colors" />
                  </span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400 group-hover:text-rose-500 transition-colors">
                    Live
                  </span>
                  <span className="text-muted-foreground text-xs tabular-nums group-hover:text-rose-400/80 transition-colors">
                    {formatLiveElapsed(liveElapsedSec)}
                  </span>
                  <span className="h-3 w-px bg-border/60 group-hover:bg-rose-500/30 transition-colors" />
                  <span className="flex items-center gap-1 text-[11px] text-muted-foreground group-hover:text-rose-500 transition-colors font-medium">
                    <Square className="h-2 w-2 fill-current" />
                    <span>Stop</span>
                  </span>
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleToggleLive}
                  disabled={!selectedMasterId}
                  className="h-7 px-2.5 text-xs font-sans font-medium gap-1.5 rounded transition-all cursor-pointer bg-card/60 text-muted-foreground hover:text-emerald-500 hover:bg-emerald-500/10 border-border/70 hover:border-emerald-500/30 shrink-0"
                  title="Switch to Real-Time Live Streaming (No DB storage)"
                >
                  <Radio className="h-3 w-3 text-emerald-500" />
                  <span>Go Live</span>
                </Button>
              )}

              {/* Time Series Toggle Button */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowTimeSeries((prev) => !prev)}
                className={`h-7 px-2 text-xs font-medium gap-1.5 rounded transition-all cursor-pointer ${
                  showTimeSeries
                    ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/35 hover:bg-sky-500/25"
                    : "bg-muted/20 text-muted-foreground hover:text-foreground border-border/70 hover:bg-muted/40"
                }`}
                title={`Toggle Time Series Waveform (${showTimeSeries ? "Visible" : "Hidden"})`}
              >
                <Activity className={`h-3 w-3 ${showTimeSeries ? "text-sky-500" : "text-muted-foreground"}`} />
                <span>Time Series</span>
              </Button>

              {/* Top KPI Telemetry Banner Toggle Button */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowKpiBanner((prev) => !prev)}
                className={`h-7 px-2 text-xs font-medium gap-1.5 rounded transition-all cursor-pointer ${
                  showKpiBanner
                    ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/35 hover:bg-sky-500/25"
                    : "bg-muted/20 text-muted-foreground hover:text-foreground border-border/70 hover:bg-muted/40"
                }`}
                title={`Toggle Vibration KPIs Card (${showKpiBanner ? "Visible" : "Hidden"})`}
              >
                <Gauge className={`h-3 w-3 ${showKpiBanner ? "text-sky-500" : "text-muted-foreground"}`} />
                <span>KPIs</span>
              </Button>
            </>
          )}

          {/* Mode: Trending Controls */}
          {workstationMode === "trending" && (
            <div className="flex items-center gap-1.5">
              <div className="flex items-center bg-muted/30 border border-border/60 rounded p-0.5">
                {(["24h", "7d", "30d", "90d", "all"] as TimeHorizon[]).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setTrendHorizon(h)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-all cursor-pointer ${
                      trendHorizon === h
                        ? "bg-sky-500 text-white font-bold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                    }`}
                  >
                    {h.toUpperCase()}
                  </button>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchTrendData}
                disabled={trendLoading}
                className="h-7 px-2 text-xs gap-1 rounded border-border/70 bg-card/60 hover:bg-muted/40 text-muted-foreground hover:text-foreground cursor-pointer"
                title="Refresh Trend Telemetry"
              >
                <RefreshCw className={`h-3 w-3 ${trendLoading ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </Button>
            </div>
          )}

          {/* Mode: Waterfall Controls */}
          {/* Professional Analyzer Settings Toggle */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsSettingsOpen((prev) => !prev)}
            className={`h-7 px-2.5 text-xs font-medium gap-1.5 rounded transition-all cursor-pointer ${
              isSettingsOpen
                ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/35 hover:bg-sky-500/25"
                : "bg-muted/20 text-muted-foreground hover:text-foreground border-border/70 hover:bg-muted/40"
            }`}
            title={`Toggle ${
              workstationMode === "diagnostic"
                ? "Analyzer DSP Configuration Panel"
                : workstationMode === "trending"
                ? "Trending Parameters Panel"
                : "3D Waterfall & DSP Parameters Panel"
            }`}
          >
            <SlidersHorizontal className={`h-3 w-3 ${isSettingsOpen ? "text-sky-500" : "text-muted-foreground"}`} />
            <span>Settings</span>
          </Button>

          {onNavigateToFleet ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onNavigateToFleet}
              className="h-7 px-2.5 text-xs gap-1 rounded border-border/70 bg-muted/20 hover:bg-muted/40 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Fleet
              <ArrowRight className="h-3 w-3" />
            </Button>
          ) : null}
        </div>
      </div>

      {/* Main Workspace Row: Left Panel (Selection & Timestamps) + Central Workspace (Telemetry + Charts) + Right Panel (Settings Drawer) */}
      <div className="flex-1 min-h-0 flex flex-row overflow-hidden gap-1.5">
        {/* Left Side Panel: Collapsible (Machine, Point, Baseline, Filters, and Checkpoint Timestamps Table) */}
        {leftPanelCollapsed ? (
          <div
            onClick={() => setLeftPanelCollapsed(false)}
            className="w-8 shrink-0 flex flex-col items-center py-2 bg-card border border-border/70 rounded-md cursor-pointer hover:border-sky-500/50 hover:bg-muted/20 transition-all h-full group select-none"
            title="Click to Expand Left Panel"
          >
            <Button
              variant="ghost"
              size="icon"
              onClick={(e) => {
                e.stopPropagation()
                setLeftPanelCollapsed(false)
              }}
              className="h-6 w-6 rounded text-muted-foreground group-hover:text-sky-500 hover:bg-muted/50 mb-3 cursor-pointer"
              title="Expand Left Panel"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <div className="[writing-mode:vertical-lr] rotate-180 flex items-center gap-2 text-[10px] font-sans font-semibold tracking-wider text-muted-foreground group-hover:text-foreground uppercase">
              <span>{isLive ? "Live Telemetry" : "Target & Captures"}</span>
            </div>
          </div>
        ) : (
          <div className="w-[340px] xl:w-[370px] shrink-0 flex flex-col gap-2 bg-card border border-border/70 rounded-md p-2.5 overflow-hidden h-full">
            {/* Panel Header with Help and Collapse Toggle */}
            <div className="flex items-center justify-between pb-1 border-b border-border/50 shrink-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-sans">
                {isLive ? "Live Telemetry & Controls" : "Target & Captures"}
              </span>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setLeftPanelCollapsed(true)}
                  className="h-5 w-5 rounded text-muted-foreground hover:text-foreground hover:bg-muted/50 cursor-pointer"
                  title="Collapse Left Panel"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Top Section: Machine & Point Selector */}
            <div className="space-y-1.5 shrink-0">
              {/* Machine Selector */}
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-sans shrink-0">
                  Machine:
                </span>
                <Select
                  value={selectedMachineId != null ? String(selectedMachineId) : ""}
                  onValueChange={(val) => setSelectedMachineId(Number(val) || null)}
                >
                  <SelectTrigger className="h-7 px-2 py-0.5 text-xs font-medium font-sans rounded border border-border/60 bg-muted/20 hover:bg-muted/40 text-foreground focus:ring-1 focus:ring-sky-500 cursor-pointer w-[235px] xl:w-[260px] gap-1.5 shadow-none truncate">
                    <SelectValue placeholder="Select Machine" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border-border text-foreground shadow-xl z-50 max-h-64">
                    {machines.map((m) => (
                      <SelectItem key={m.id} value={String(m.id)} className="text-xs font-medium font-sans cursor-pointer">
                        {m.model || m.type || `Machine #${m.id}`} {m.make ? `(${m.make})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Point / Sensor Selector */}
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-sans shrink-0">
                  Point:
                </span>
                <Select
                  value={selectedMasterId != null ? String(selectedMasterId) : ""}
                  onValueChange={(val) => setSelectedMasterId(Number(val) || null)}
                  disabled={availableSensors.length === 0}
                >
                  <SelectTrigger className="h-7 px-2 py-0.5 text-xs font-medium font-sans rounded border border-border/60 bg-muted/20 hover:bg-muted/40 text-foreground focus:ring-1 focus:ring-sky-500 cursor-pointer w-[235px] xl:w-[260px] gap-1.5 disabled:opacity-50 shadow-none truncate">
                    <SelectValue placeholder="Select Point" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border-border text-foreground shadow-xl z-50 max-h-64">
                    {availableSensors.map((s) => (
                      <SelectItem key={s.id} value={String(s.id)} className="text-xs font-medium font-sans cursor-pointer">
                        {s.measurement_point || `Point #${s.id}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {!isLive ? (
              <>
                {/* Compact Minimal Baseline Option */}
                <div className="flex items-center justify-between gap-1.5 px-2 py-1 bg-muted/20 border border-border/60 rounded text-xs font-sans shrink-0">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="px-1 py-0.2 text-[8.5px] font-bold uppercase tracking-wider bg-rose-500/15 text-rose-500 border border-rose-500/30 rounded shrink-0">
                      BASE
                    </span>
                    <span className="truncate text-foreground font-medium text-[10.5px]">
                      {currentBaseCheckpoint ? formatTimestamp(currentBaseCheckpoint.start).full : "None"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleSetSelectedAsBase}
                      disabled={isSettingBase || !activeCheckpointId || currentCp?.is_base}
                      className={`h-5 px-1.5 text-[9.5px] font-semibold rounded gap-1 ${currentCp?.is_base
                        ? "bg-rose-500/15 text-rose-400 border-rose-500/40"
                        : "hover:bg-sky-500/10 hover:text-sky-400 border-border/70 text-foreground"
                        }`}
                      title={currentCp?.is_base ? "Selected capture is baseline" : "Set selected capture as baseline"}
                    >
                      <Target className="h-2.5 w-2.5 text-rose-500" />
                      {currentCp?.is_base ? "Active" : "Set Base"}
                    </Button>
                    {currentBaseCheckpoint && (
                      <button
                        type="button"
                        onClick={handleClearBase}
                        disabled={isSettingBase}
                        className="h-5 px-1 text-[9.5px] text-muted-foreground hover:text-rose-400 transition-colors"
                        title="Clear baseline"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Temporal & Condition Filter Strip */}
                <div className="border border-border/70 rounded-md bg-card overflow-hidden shrink-0">
                  {/* Header — always visible, acts as toggle */}
                  <button
                    type="button"
                    onClick={() => setIsFilterOpen((p) => !p)}
                    className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-muted/20 transition-colors"
                  >
                    <div className="flex items-center gap-1.5">
                      <Filter className={`h-3 w-3 ${isDateOrPresetFilterActive ? "text-sky-500" : "text-muted-foreground"}`} />
                      <span className="text-[10.5px] font-bold font-sans uppercase tracking-wider text-muted-foreground">Filter</span>
                      {isDateOrPresetFilterActive && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-sky-500/15 text-sky-500 font-sans">
                          {selectedDateFilter !== "all"
                            ? selectedDateFilter
                            : timestampFilterPreset === "high_rms"
                              ? "HIGH RMS"
                              : timestampFilterPreset === "latest10"
                                ? "LATEST 10"
                                : "TODAY"}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isDateOrPresetFilterActive && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setTimestampFilterPreset("all")
                            setSelectedDateFilter("all")
                          }}
                          className="flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <X className="h-2.5 w-2.5" />
                          Reset
                        </button>
                      )}
                      {isFilterOpen
                        ? <ChevronUp className="h-3 w-3 text-muted-foreground" />
                        : <ChevronDown className="h-3 w-3 text-muted-foreground" />
                      }
                    </div>
                  </button>

                  {/* Collapsible body */}
                  {isFilterOpen && (
                    <div className="border-t border-border/50">
                      {/* Preset Pill Buttons */}
                      <div className="p-1.5 grid grid-cols-4 gap-1">
                        {([
                          { key: "all", label: "All" },
                          { key: "today", label: "Today" },
                          { key: "latest10", label: "Latest 10" },
                          { key: "high_rms", label: "High RMS" },
                        ] as const).map(({ key, label }) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setTimestampFilterPreset(key)
                              setSelectedDateFilter("all")
                            }}
                            className={`h-6 px-1 rounded text-[9.5px] font-semibold transition-all cursor-pointer ${timestampFilterPreset === key && selectedDateFilter === "all"
                              ? key === "high_rms"
                                ? "bg-amber-500/20 text-amber-500 border border-amber-500/40"
                                : "bg-sky-500/20 text-sky-500 border border-sky-500/40"
                              : "bg-muted/40 text-muted-foreground border border-transparent hover:bg-muted/70 hover:text-foreground"
                              }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {/* Date Selector Row with Available Dates dropdown and calendar picker */}
                      <div className="px-1.5 pb-1.5 flex items-center gap-1">
                        <Select
                          value={selectedDateFilter}
                          onValueChange={(val) => {
                            setSelectedDateFilter(val)
                            if (val !== "all") setTimestampFilterPreset("all")
                          }}
                        >
                          <SelectTrigger className="h-6 text-[10px] bg-background/80 border-border/80 font-sans tabular-nums flex-1 px-2">
                            <SelectValue placeholder="All Dates" />
                          </SelectTrigger>
                          <SelectContent className="max-h-[220px]">
                            <SelectItem value="all" className="text-[10px] font-sans">
                              All Dates ({checkpoints.length})
                            </SelectItem>
                            {availableDatesWithCounts.map(([d, count]) => (
                              <SelectItem key={d} value={d} className="text-[10px] font-sans tabular-nums">
                                {d} ({count})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        {/* Native Calendar Picker Input */}
                        <div className="relative shrink-0" title="Custom calendar date">
                          <input
                            type="date"
                            value={selectedDateFilter !== "all" ? selectedDateFilter : ""}
                            onChange={(e) => {
                              const v = e.target.value
                              if (v) {
                                setSelectedDateFilter(v)
                                setTimestampFilterPreset("all")
                              } else {
                                setSelectedDateFilter("all")
                              }
                            }}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          />
                          <button
                            type="button"
                            className={`h-6 w-6 flex items-center justify-center rounded border transition-colors pointer-events-none ${selectedDateFilter !== "all"
                              ? "border-sky-500/50 bg-sky-500/20 text-sky-400"
                              : "border-border/70 bg-muted/40 text-muted-foreground"
                              }`}
                            title="Pick calendar date"
                          >
                            <Calendar className="h-3 w-3" />
                          </button>
                        </div>

                        {selectedDateFilter !== "all" && (
                          <button
                            type="button"
                            onClick={() => setSelectedDateFilter("all")}
                            className="h-6 w-6 flex items-center justify-center rounded border border-border/60 hover:bg-muted/50 text-muted-foreground hover:text-foreground cursor-pointer"
                            title="Clear date filter"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Timestamps List Section */}
                <div className="flex-1 min-h-0 flex flex-col border border-border/70 rounded-md bg-card overflow-hidden">
                  {/* Table Header Row */}
                  <div className="px-2 py-1 bg-muted/30 border-b border-border/70 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10.5px] font-bold font-sans uppercase tracking-wider text-foreground">
                        Captures
                      </span>
                      <span className="text-[10px] font-semibold text-sky-500 font-sans tabular-nums">
                        {isFilterActive
                          ? `${filteredCheckpoints.length}/${checkpoints.length}`
                          : `${filteredCheckpoints.length}`
                        }
                      </span>
                      {isFilterActive && (
                        <span className="text-[9px] text-muted-foreground font-sans">filtered</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {/* Delete Mode Option Toggle Button */}
                      <button
                        type="button"
                        onClick={() => {
                          setIsDeleteMode((prev) => {
                            if (prev) {
                              setSelectedDeleteIds(new Set())
                              setLastSelectedId(null)
                            }
                            return !prev
                          })
                        }}
                        disabled={checkpoints.length === 0}
                        className={`h-5 px-1.5 flex items-center gap-1 rounded text-[9.5px] font-sans font-medium transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${isDeleteMode
                          ? "bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/40 font-bold"
                          : "text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 border border-transparent"
                          }`}
                        title={isDeleteMode ? "Exit delete mode" : "Enable multi-select delete mode"}
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>{isDeleteMode ? "Cancel" : "Delete"}</span>
                      </button>

                      {!isDeleteMode && activeCheckpointId && (
                        <button
                          type="button"
                          onClick={() => setActiveCheckpointId(null)}
                          className="px-1.5 py-0.5 rounded text-[9.5px] font-sans font-medium text-sky-600 dark:text-sky-400 hover:text-sky-500 hover:bg-sky-500/10 border border-sky-500/30 transition-colors cursor-pointer"
                          title="Deselect active capture"
                        >
                          Clear
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={refreshCheckpoints}
                        disabled={isRefreshingEntries}
                        className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:text-sky-500 hover:bg-muted/50 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Refresh entries"
                      >
                        <RefreshCw className={`h-3 w-3 ${isRefreshingEntries ? "animate-spin" : ""}`} />
                      </button>
                    </div>
                  </div>

                  {/* Delete Mode Active Toolbar */}
                  {isDeleteMode && (
                    <div className="px-2 py-1 bg-rose-500/10 dark:bg-rose-950/40 border-b border-rose-500/30 flex items-center justify-between gap-1.5 shrink-0 animate-in fade-in duration-150">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex items-center gap-1 text-[10px] font-sans">
                          <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                            {selectedDeleteIds.size}
                          </span>
                          <span className="text-muted-foreground">of</span>
                          <span className="font-medium text-foreground tabular-nums">
                            {filteredCheckpoints.length}
                          </span>
                          <span className="text-muted-foreground">selected</span>
                        </div>

                        {filteredCheckpoints.length > 0 && (
                          <button
                            type="button"
                            onClick={handleToggleSelectAll}
                            className="text-[9px] font-sans font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                          >
                            {filteredCheckpoints.length > 0 &&
                              filteredCheckpoints.every((cp) => selectedDeleteIds.has(cp.id))
                              ? "Deselect All"
                              : "Select All"}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          disabled={selectedDeleteIds.size === 0}
                          onClick={() => setIsDeleteDialogOpen(true)}
                          className="h-5 px-2 text-[9.5px] font-sans font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded gap-1 shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          title={
                            selectedDeleteIds.size === 0
                              ? "Select captures to delete"
                              : `Delete ${selectedDeleteIds.size} selected capture(s)`
                          }
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete ({selectedDeleteIds.size})</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Trigger Filter Tabs */}
                  <div className="flex items-center gap-1 px-1.5 py-1 bg-muted/15 border-b border-border/50 text-[10px] overflow-x-auto custom-scrollbar">
                    {[
                      { id: "all", label: "ALL", title: "All trigger types" },
                      { id: "interval", label: "INT", title: "Periodic interval captures" },
                      { id: "idle", label: "IDL", title: "Idle state CT threshold captures" },
                      { id: "manual", label: "MAN", title: "Manual on-demand captures" },
                      { id: "machining", label: "CUT", title: "Machining / Production captures" },
                    ].map((tab) => {
                      const active =
                        triggerTypeFilter === tab.id ||
                        (tab.id === "idle" && triggerTypeFilter === "threshold") ||
                        (tab.id === "machining" && triggerTypeFilter === "production")
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setTriggerTypeFilter(tab.id as any)}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold tracking-wide transition-colors cursor-pointer ${active
                            ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/30 font-bold"
                            : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
                            }`}
                          title={tab.title}
                        >
                          {tab.label}
                        </button>
                      )
                    })}
                  </div>

                  {/* Column Headers */}
                  {isManualFilter ? (
                    <div className="grid grid-cols-[20px_68px_52px_1fr_38px_18px] items-center pl-1.5 pr-1.5 py-1 bg-muted/20 border-b border-border/60 text-[9px] font-semibold font-sans uppercase tracking-wider text-muted-foreground select-none shrink-0">
                      <div className="flex items-center justify-center">
                        {isDeleteMode ? (
                          <input
                            type="checkbox"
                            aria-label="Select all visible captures"
                            checked={
                              filteredCheckpoints.length > 0 &&
                              filteredCheckpoints.every((cp) => selectedDeleteIds.has(cp.id))
                            }
                            ref={(el) => {
                              if (el) {
                                const some =
                                  filteredCheckpoints.some((cp) => selectedDeleteIds.has(cp.id)) &&
                                  !filteredCheckpoints.every((cp) => selectedDeleteIds.has(cp.id))
                                el.indeterminate = some
                              }
                            }}
                            onChange={handleToggleSelectAll}
                            className="h-3 w-3 rounded border-border accent-rose-600 cursor-pointer"
                            title={
                              filteredCheckpoints.every((cp) => selectedDeleteIds.has(cp.id))
                                ? "Deselect all visible"
                                : "Select all visible"
                            }
                          />
                        ) : (
                          <div className="w-3" />
                        )}
                      </div>
                      <div
                        onClick={() => {
                          if (sortField === "date") setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                          else {
                            setSortField("date")
                            setSortDirection("desc")
                          }
                        }}
                        className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500 text-sky-600 dark:text-sky-400 truncate"
                      >
                        <span>DATE</span>
                        {sortField === "date" ? (
                          sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
                        ) : (
                          <ArrowUpDown className="h-2 w-2 opacity-30" />
                        )}
                      </div>
                      <div
                        onClick={() => {
                          if (sortField === "time") setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                          else {
                            setSortField("time")
                            setSortDirection("desc")
                          }
                        }}
                        className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500 truncate"
                      >
                        <span>TIME</span>
                        {sortField === "time" ? (
                          sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
                        ) : (
                          <ArrowUpDown className="h-2 w-2 opacity-30" />
                        )}
                      </div>
                      <div
                        onClick={() => {
                          if (sortField === "name") setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                          else {
                            setSortField("name")
                            setSortDirection("asc")
                          }
                        }}
                        className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500 truncate pl-0.5"
                        title="Session name"
                      >
                        <span>NAME</span>
                        {sortField === "name" ? (
                          sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
                        ) : (
                          <ArrowUpDown className="h-2 w-2 opacity-30" />
                        )}
                      </div>
                      <div
                        onClick={() => {
                          if (sortField === "tag") setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                          else {
                            setSortField("tag")
                            setSortDirection("asc")
                          }
                        }}
                        className="flex items-center justify-center gap-0.5 cursor-pointer hover:text-sky-500 text-center"
                        title="Filter / trigger tag (3 letters)"
                      >
                        <span>TAG</span>
                        {sortField === "tag" ? (
                          sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
                        ) : (
                          <ArrowUpDown className="h-2 w-2 opacity-30" />
                        )}
                      </div>
                      <div></div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-[20px_68px_52px_38px_48px_1fr_18px] items-center pl-1.5 pr-1.5 py-1 bg-muted/20 border-b border-border/60 text-[9px] font-semibold font-sans uppercase tracking-wider text-muted-foreground select-none shrink-0">
                      <div className="flex items-center justify-center">
                        {isDeleteMode ? (
                          <input
                            type="checkbox"
                            aria-label="Select all visible captures"
                            checked={
                              filteredCheckpoints.length > 0 &&
                              filteredCheckpoints.every((cp) => selectedDeleteIds.has(cp.id))
                            }
                            ref={(el) => {
                              if (el) {
                                const some =
                                  filteredCheckpoints.some((cp) => selectedDeleteIds.has(cp.id)) &&
                                  !filteredCheckpoints.every((cp) => selectedDeleteIds.has(cp.id))
                                el.indeterminate = some
                              }
                            }}
                            onChange={handleToggleSelectAll}
                            className="h-3 w-3 rounded border-border accent-rose-600 cursor-pointer"
                            title={
                              filteredCheckpoints.every((cp) => selectedDeleteIds.has(cp.id))
                                ? "Deselect all visible"
                                : "Select all visible"
                            }
                          />
                        ) : workstationMode === "waterfall" ? (
                          <input
                            type="checkbox"
                            aria-label="Select all visible captures for waterfall"
                            checked={
                              filteredCheckpoints.length > 0 &&
                              filteredCheckpoints.every((cp) => selectedWaterfallIds.has(cp.id))
                            }
                            ref={(el) => {
                              if (el) {
                                const some =
                                  filteredCheckpoints.some((cp) => selectedWaterfallIds.has(cp.id)) &&
                                  !filteredCheckpoints.every((cp) => selectedWaterfallIds.has(cp.id))
                                el.indeterminate = some
                              }
                            }}
                            onChange={() => {
                              const all = filteredCheckpoints.every((cp) => selectedWaterfallIds.has(cp.id))
                              if (all) {
                                setSelectedWaterfallIds(new Set())
                              } else {
                                setSelectedWaterfallIds(new Set(filteredCheckpoints.map((cp) => cp.id)))
                              }
                            }}
                            className="h-3 w-3 rounded border-border accent-sky-500 cursor-pointer"
                            title={
                              filteredCheckpoints.every((cp) => selectedWaterfallIds.has(cp.id))
                                ? "Deselect all visible from 3D Waterfall"
                                : "Select all visible for 3D Waterfall"
                            }
                          />
                        ) : (
                          <div className="w-3" />
                        )}
                      </div>
                      <div
                        onClick={() => {
                          if (sortField === "date") setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                          else {
                            setSortField("date")
                            setSortDirection("desc")
                          }
                        }}
                        className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500 text-sky-600 dark:text-sky-400 truncate"
                      >
                        <span>DATE</span>
                        {sortField === "date" ? (
                          sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
                        ) : (
                          <ArrowUpDown className="h-2 w-2 opacity-30" />
                        )}
                      </div>
                      <div
                        onClick={() => {
                          if (sortField === "time") setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                          else {
                            setSortField("time")
                            setSortDirection("desc")
                          }
                        }}
                        className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500 truncate"
                      >
                        <span>TIME</span>
                        {sortField === "time" ? (
                          sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
                        ) : (
                          <ArrowUpDown className="h-2 w-2 opacity-30" />
                        )}
                      </div>
                      <div
                        onClick={() => {
                          if (sortField === "tag") setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                          else {
                            setSortField("tag")
                            setSortDirection("asc")
                          }
                        }}
                        className="flex items-center justify-center gap-0.5 cursor-pointer hover:text-sky-500 text-center"
                        title="Filter / trigger tag (3 letters)"
                      >
                        <span>TAG</span>
                        {sortField === "tag" ? (
                          sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
                        ) : (
                          <ArrowUpDown className="h-2 w-2 opacity-30" />
                        )}
                      </div>
                      <div
                        onClick={() => {
                          if (sortField === "peak") setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                          else {
                            setSortField("peak")
                            setSortDirection("desc")
                          }
                        }}
                        className="text-right cursor-pointer hover:text-sky-500 pr-1 truncate"
                        title="Peak acceleration (g)"
                      >
                        <span>PEAK</span>
                        {sortField === "peak" ? (
                          sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5 inline ml-0.5" /> : <ChevronDown className="h-2.5 w-2.5 inline ml-0.5" />
                        ) : (
                          <ArrowUpDown className="h-2 w-2 opacity-30 inline ml-0.5" />
                        )}
                      </div>
                      <div
                        onClick={() => {
                          if (sortField === "rms") setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                          else {
                            setSortField("rms")
                            setSortDirection("desc")
                          }
                        }}
                        className="text-right cursor-pointer hover:text-sky-500 pr-1 truncate"
                        title="RMS vibration severity"
                      >
                        <span>RMS</span>
                        {sortField === "rms" ? (
                          sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5 inline ml-0.5" /> : <ChevronDown className="h-2.5 w-2.5 inline ml-0.5" />
                        ) : (
                          <ArrowUpDown className="h-2 w-2 opacity-30 inline ml-0.5" />
                        )}
                      </div>
                      <div></div>
                    </div>
                  )}

                  {/* Virtualized Checkpoints Scroll Area */}
                  <div
                    ref={tableScrollContainerRef}
                    onScroll={handleTableScroll}
                    className="flex-1 overflow-y-auto custom-scrollbar min-h-0 relative select-none"
                  >
                    {filteredCheckpoints.length === 0 ? (
                      <div className="p-3 text-center text-xs text-muted-foreground font-sans">
                        {selectedMasterId ? "No checkpoints found." : "Select a machine and point."}
                      </div>
                    ) : (
                      <div style={{ height: `${virtualTotalHeight}px`, position: "relative", width: "100%" }}>
                        {virtualVisibleItems.map(({ cp, top, height }) => {
                          const isSelected = cp.id === activeCheckpointId
                          const isExpanded = !!expandedRows[cp.id]
                          const dt = formatTimestamp(cp.start)
                          const rmsVal = cp.accel_rms ?? cp.velocity_rms ?? null
                          const tagInfo = getCheckpointTag(cp)

                          // Determine severity for RMS status indicator (ISO 10816 / ISO 20816 vibration standards)
                          const zone = cp.iso_zone?.toUpperCase()
                          const isCritical =
                            zone === "D" ||
                            (cp.velocity_rms != null && cp.velocity_rms > 4.5) ||
                            (cp.accel_rms != null && cp.accel_rms > 10.0) ||
                            (rmsVal != null && rmsVal > 15.0)
                          const isWarning =
                            !isCritical &&
                            (zone === "C" ||
                              (cp.velocity_rms != null && cp.velocity_rms > 2.8) ||
                              (cp.accel_rms != null && cp.accel_rms > 5.0) ||
                              (rmsVal != null && rmsVal > 5.0))
                          const isGood = !isCritical && !isWarning && (zone === "A" || zone === "B" || rmsVal != null)

                          let statusDot = null
                          let rmsTooltip = ""
                          if (isCritical) {
                            rmsTooltip = `Critical State${zone ? ` (ISO Zone ${zone})` : ""}: Immediate inspection recommended`
                            statusDot = (
                              <span className="relative flex h-2 w-2 items-center justify-center shrink-0" title={rmsTooltip}>
                                <span className="animate-subtle-pulse absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-40" />
                                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-rose-500 shadow-[0_0_4px_rgba(244,63,94,0.6)]" />
                              </span>
                            )
                          } else if (isWarning) {
                            rmsTooltip = `Warning State${zone ? ` (ISO Zone ${zone})` : ""}: Elevated vibrations detected`
                            statusDot = (
                              <span className="relative flex h-2 w-2 items-center justify-center shrink-0" title={rmsTooltip}>
                                <span className="animate-subtle-pulse absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-40" />
                                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.6)]" />
                              </span>
                            )
                          } else if (isGood && rmsVal != null) {
                            rmsTooltip = `Normal Operating State${zone ? ` (ISO Zone ${zone})` : ""}`
                            statusDot = (
                              <span className="relative flex h-1.5 w-1.5 items-center justify-center shrink-0" title={rmsTooltip}>
                                <span className="inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500/80 dark:bg-emerald-400/80" />
                              </span>
                            )
                          }

                          const isMarkedForDelete = isDeleteMode && selectedDeleteIds.has(cp.id)

                          return (
                            <div
                              key={cp.id}
                              id={`checkpoint-row-${cp.id}`}
                              style={{
                                position: "absolute",
                                top: `${top}px`,
                                left: 0,
                                right: 0,
                                height: `${height}px`,
                              }}
                              className={`group transition-all border-b border-border/40 overflow-hidden ${isMarkedForDelete
                                ? "bg-rose-500/15 dark:bg-rose-950/60 border-l-2 border-l-rose-500"
                                : isSelected
                                  ? "bg-sky-100 dark:bg-sky-950/70"
                                  : "hover:bg-muted/40"
                                }`}
                            >
                              {/* Table Row Main */}
                              {isManualFilter ? (
                                <div
                                  onClick={(e) => {
                                    if (isDeleteMode) {
                                      handleToggleRowSelect(cp.id, e.shiftKey)
                                    } else {
                                      setActiveCheckpointId(cp.id)
                                    }
                                  }}
                                  className="grid grid-cols-[20px_68px_52px_1fr_38px_18px] items-center pl-1.5 pr-1.5 py-1 cursor-pointer text-[10px] font-sans h-[30px]"
                                >
                                  {/* Selection Indicator or Multi-select Checkbox */}
                                  <div
                                    className="flex items-center justify-start"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {isDeleteMode ? (
                                      <input
                                        type="checkbox"
                                        aria-label={`Select capture ${cp.id}`}
                                        checked={selectedDeleteIds.has(cp.id)}
                                        onChange={(e) => {
                                          handleToggleRowSelect(cp.id, (e.nativeEvent as MouseEvent).shiftKey)
                                        }}
                                        className="h-3.5 w-3.5 rounded border-border accent-rose-600 cursor-pointer"
                                        title="Select for deletion (Shift+Click to select range)"
                                      />
                                    ) : workstationMode === "waterfall" ? (
                                      <input
                                        type="checkbox"
                                        aria-label={`Select capture ${cp.id} for 3D waterfall`}
                                        checked={selectedWaterfallIds.has(cp.id)}
                                        onChange={() => {
                                          handleToggleWaterfallId(cp.id)
                                        }}
                                        className="h-3.5 w-3.5 rounded border-border accent-sky-500 cursor-pointer"
                                        title={selectedWaterfallIds.has(cp.id) ? "Included in 3D Waterfall" : "Click to include in 3D Waterfall"}
                                      />
                                    ) : isSelected ? (
                                      <span
                                        className="flex h-3 w-3 items-center justify-center rounded-full border-2 border-sky-600 bg-sky-500/30 text-sky-600"
                                        title="Active capture"
                                      >
                                        <span className="h-1.5 w-1.5 rounded-full bg-sky-600" />
                                      </span>
                                    ) : (
                                      <span
                                        className="flex h-3 w-3 items-center justify-center rounded-full border border-border/80 group-hover:border-sky-500 group-hover:bg-sky-500/10 transition-all opacity-40 group-hover:opacity-100"
                                        title="Click to select capture"
                                      />
                                    )}
                                  </div>

                                  {/* Date */}
                                  <div className="truncate">
                                    <span className={`truncate text-[10px] font-sans tabular-nums tracking-tight ${isSelected ? "font-semibold text-sky-950 dark:text-sky-100" : "font-normal text-foreground"}`}>
                                      {dt.date}
                                    </span>
                                  </div>

                                  {/* Time */}
                                  <div className={`truncate text-[10px] font-sans tabular-nums tracking-tight ${isSelected ? "text-sky-800/90 dark:text-sky-200/90 font-medium" : "text-muted-foreground"}`}>
                                    {dt.time}
                                  </div>

                                  {/* Name (Dedicated Column - taking up 1fr) */}
                                  <div className="truncate text-[10.5px] font-sans font-medium px-0.5" title={cp.name || "—"}>
                                    {cp.name ? (
                                      <span className="text-sky-600 dark:text-sky-400 font-semibold truncate block">{cp.name}</span>
                                    ) : (
                                      <span className="text-muted-foreground/35 italic font-normal">—</span>
                                    )}
                                  </div>

                                  {/* Tag Chip */}
                                  <div className="flex items-center justify-center">
                                    <span
                                      className={`inline-flex items-center justify-center w-[26px] h-[14px] rounded-[3px] text-[8px] font-bold font-sans border leading-none shrink-0 ${tagInfo.className}`}
                                      title={tagInfo.title}
                                    >
                                      {tagInfo.tag}
                                    </span>
                                  </div>

                                  {/* Expand Accordion Button */}
                                  <div className="flex items-center justify-center">
                                    <button
                                      type="button"
                                      onClick={(e) => toggleRowExpand(cp.id, e)}
                                      className={`p-0.5 rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted/60 transition-all cursor-pointer ${isExpanded ? "text-sky-600 dark:text-sky-400" : ""
                                        }`}
                                      title={isExpanded ? "Collapse KPI details" : "Expand KPI details"}
                                    >
                                      <ChevronDown
                                        className={`h-3 w-3 transition-transform duration-200 ${isExpanded ? "rotate-180 text-sky-500" : ""}`}
                                      />
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div
                                  onClick={(e) => {
                                    if (isDeleteMode) {
                                      handleToggleRowSelect(cp.id, e.shiftKey)
                                    } else {
                                      setActiveCheckpointId(cp.id)
                                    }
                                  }}
                                  className="grid grid-cols-[20px_68px_52px_38px_48px_1fr_18px] items-center pl-1.5 pr-1.5 py-1 cursor-pointer text-[10px] font-sans h-[30px]"
                                >
                                  {/* Selection Indicator or Multi-select Checkbox */}
                                  <div
                                    className="flex items-center justify-start"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {isDeleteMode ? (
                                      <input
                                        type="checkbox"
                                        aria-label={`Select capture ${cp.id}`}
                                        checked={selectedDeleteIds.has(cp.id)}
                                        onChange={(e) => {
                                          handleToggleRowSelect(cp.id, (e.nativeEvent as MouseEvent).shiftKey)
                                        }}
                                        className="h-3.5 w-3.5 rounded border-border accent-rose-600 cursor-pointer"
                                        title="Select for deletion (Shift+Click to select range)"
                                      />
                                    ) : workstationMode === "waterfall" ? (
                                      <input
                                        type="checkbox"
                                        aria-label={`Select capture ${cp.id} for 3D waterfall`}
                                        checked={selectedWaterfallIds.has(cp.id)}
                                        onChange={() => {
                                          handleToggleWaterfallId(cp.id)
                                        }}
                                        className="h-3.5 w-3.5 rounded border-border accent-sky-500 cursor-pointer"
                                        title={selectedWaterfallIds.has(cp.id) ? "Included in 3D Waterfall" : "Click to include in 3D Waterfall"}
                                      />
                                    ) : isSelected ? (
                                      <span
                                        className="flex h-3 w-3 items-center justify-center rounded-full border-2 border-sky-600 bg-sky-500/30 text-sky-600"
                                        title="Active capture"
                                      >
                                        <span className="h-1.5 w-1.5 rounded-full bg-sky-600" />
                                      </span>
                                    ) : (
                                      <span
                                        className="flex h-3 w-3 items-center justify-center rounded-full border border-border/80 group-hover:border-sky-500 group-hover:bg-sky-500/10 transition-all opacity-40 group-hover:opacity-100"
                                        title="Click to select capture"
                                      />
                                    )}
                                  </div>

                                  {/* Date */}
                                  <div className="truncate">
                                    <span className={`truncate text-[10px] font-sans tabular-nums tracking-tight ${isSelected ? "font-semibold text-sky-950 dark:text-sky-100" : "font-normal text-foreground"}`}>
                                      {dt.date}
                                    </span>
                                  </div>

                                  {/* Time */}
                                  <div className={`truncate text-[10px] font-sans tabular-nums tracking-tight ${isSelected ? "text-sky-800/90 dark:text-sky-200/90 font-medium" : "text-muted-foreground"}`}>
                                    {dt.time}
                                  </div>

                                  {/* Tag Chip */}
                                  <div className="flex items-center justify-center">
                                    <span
                                      className={`inline-flex items-center justify-center w-[26px] h-[14px] rounded-[3px] text-[8px] font-bold font-sans border leading-none shrink-0 ${tagInfo.className}`}
                                      title={tagInfo.title}
                                    >
                                      {tagInfo.tag}
                                    </span>
                                  </div>

                                  {/* PEAK Value */}
                                  <div
                                    className="flex items-center justify-end pr-1 truncate"
                                    title={cp.accel_peak != null ? `Peak Acceleration: ${cp.accel_peak.toFixed(2)} g` : "Peak not available"}
                                  >
                                    <span className={`tabular-nums text-[10px] font-sans ${isSelected ? "text-sky-950 dark:text-sky-100 font-medium" : cp.accel_peak != null ? "text-foreground font-medium" : "text-muted-foreground/60"}`}>
                                      {cp.accel_peak != null ? `${cp.accel_peak.toFixed(1)}g` : "—"}
                                    </span>
                                  </div>

                                  {/* RMS with Status Indicator */}
                                  <div
                                    className="flex items-center justify-end gap-1.5 pr-0.5 truncate"
                                    title={rmsTooltip}
                                  >
                                    {statusDot}
                                    <span
                                      className={`font-semibold tabular-nums text-[10px] font-sans ${isCritical
                                        ? "text-rose-600 font-bold"
                                        : isWarning
                                          ? "text-amber-600 dark:text-amber-400"
                                          : isSelected
                                            ? "text-sky-950 dark:text-sky-100"
                                            : rmsVal != null
                                              ? "text-foreground"
                                              : "text-muted-foreground"
                                        }`}
                                    >
                                      {rmsVal != null ? rmsVal.toFixed(1) : "—"}
                                    </span>
                                  </div>

                                  {/* Expand Accordion Button */}
                                  <div className="flex items-center justify-center">
                                    <button
                                      type="button"
                                      onClick={(e) => toggleRowExpand(cp.id, e)}
                                      className={`p-0.5 rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted/60 transition-all cursor-pointer ${isExpanded ? "text-sky-600 dark:text-sky-400" : ""
                                        }`}
                                      title={isExpanded ? "Collapse KPI details" : "Expand KPI details"}
                                    >
                                      <ChevronDown
                                        className={`h-3 w-3 transition-transform duration-200 ${isExpanded ? "rotate-180 text-sky-500" : ""}`}
                                      />
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Expandable Accordion KPI Details */}
                              {isExpanded && (
                                <div className="bg-muted/40 dark:bg-muted/20 border-t border-border/50 px-2.5 py-1.5 space-y-1.5 text-[10.5px] font-sans tabular-nums select-text">
                                  <div className="grid grid-cols-3 gap-1">
                                    <div>
                                      <div className="text-[8px] uppercase tracking-wider text-muted-foreground font-sans font-bold truncate">
                                        RMS
                                      </div>
                                      <div className="font-semibold text-foreground truncate">
                                        {cp.accel_rms != null
                                          ? `${cp.accel_rms.toFixed(2)} g`
                                          : cp.velocity_rms != null
                                            ? `${cp.velocity_rms.toFixed(2)} mm/s`
                                            : "—"}
                                      </div>
                                    </div>
                                    <div>
                                      <div className="text-[8px] uppercase tracking-wider text-muted-foreground font-sans font-bold truncate">
                                        PEAK
                                      </div>
                                      <div className="font-semibold text-foreground truncate">
                                        {cp.accel_peak != null
                                          ? `${cp.accel_peak.toFixed(2)} g`
                                          : "—"}
                                      </div>
                                    </div>
                                    <div>
                                      <div className="text-[8px] uppercase tracking-wider text-muted-foreground font-sans font-bold truncate">
                                        P2P
                                      </div>
                                      <div className="font-semibold text-foreground truncate">
                                        {cp.accel_p2p != null
                                          ? `${cp.accel_p2p.toFixed(2)} g`
                                          : "—"}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="border-t border-dashed border-border/60 pt-1 text-[9.5px] font-sans tabular-nums text-muted-foreground whitespace-nowrap overflow-hidden flex items-center justify-between">
                                    <div className="truncate">
                                      <span className="text-muted-foreground">Window: </span>
                                      <span className="text-foreground font-medium">
                                        {formatTimestamp(cp.start).time} → {formatTimestamp(cp.end).time}
                                      </span>
                                    </div>
                                    {cp.duration != null ? (
                                      <span className="text-sky-500 font-semibold shrink-0 ml-1">
                                        ({cp.duration.toFixed(1)}s)
                                      </span>
                                    ) : null}
                                  </div>

                                  {/* Session Name (For MAN tag and named captures) */}
                                  {(tagInfo.tag === "MAN" || cp.trigger_type === "manual" || cp.name) && (
                                    <div className="border-t border-dashed border-border/60 pt-1 text-[9.5px] text-muted-foreground flex items-center justify-between gap-1.5">
                                      <span className="shrink-0 font-sans font-semibold text-foreground/85 flex items-center gap-1">
                                        <span className="inline-flex items-center justify-center w-[26px] h-[14px] rounded-[3px] text-[8px] font-bold font-sans border leading-none bg-purple-50 text-purple-700 border-purple-200/90 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/80 shrink-0">
                                          MAN
                                        </span>
                                        <span>Session Name:</span>
                                      </span>
                                      <span
                                        className="text-sky-600 dark:text-sky-400 font-semibold font-sans text-[10.5px] truncate"
                                        title={cp.name || "—"}
                                      >
                                        {cp.name ? cp.name : <span className="text-muted-foreground/40 italic font-normal">—</span>}
                                      </span>
                                    </div>
                                  )}

                                  {cp.trigger_type && (
                                    <div className="border-t border-dashed border-border/60 pt-1 text-[9.5px] text-muted-foreground flex items-center justify-between">
                                      <span>Trigger: <strong className="text-foreground uppercase">{cp.trigger_type}</strong></span>
                                      {cp.trigger_details?.current_rms != null && (
                                        <span className="text-emerald-500 font-medium">
                                          I_rms: {cp.trigger_details.current_rms.toFixed(2)}A
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              /* Live Stream Telemetry & Controls Panel */
              <div className="flex-1 flex flex-col gap-2.5 overflow-y-auto min-h-0 pr-0.5 custom-scrollbar">
                {/* Stream Status Banner */}
                <div className="p-2.5 rounded-md border border-border/70 bg-card/60 flex flex-col gap-2 shrink-0">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="relative flex h-2.5 w-2.5 items-center justify-center">
                        {!isLivePaused ? (
                          <>
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                          </>
                        ) : (
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
                        )}
                      </span>
                      <span className="text-[11.5px] font-semibold tracking-tight text-foreground font-sans">
                        {!isLivePaused ? "Streaming Active" : "Stream Paused"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-[10px] font-sans text-muted-foreground flex items-center gap-1">
                        <span>Loss:</span>
                        <span className={`font-semibold tabular-nums ${liveStats.droppedPackets === 0 ? "text-emerald-500" : "text-rose-500"}`}>
                          {liveStats.droppedPackets}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleTogglePauseLive}
                        className={`h-5 px-1.5 text-[10px] font-sans font-medium rounded border flex items-center gap-1 cursor-pointer transition-colors ${isLivePaused
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/35 hover:bg-emerald-500/25"
                          : "bg-muted/30 hover:bg-rose-500/15 text-muted-foreground hover:text-rose-500 border-border/70 hover:border-rose-500/35"
                          }`}
                        title={isLivePaused ? "Resume Live Stream" : "Pause Live Stream"}
                      >
                        {isLivePaused ? (
                          <>
                            <Play className="h-2.5 w-2.5 fill-current" />
                            <span>Resume</span>
                          </>
                        ) : (
                          <>
                            <Pause className="h-2.5 w-2.5 fill-current" />
                            <span>Pause</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="bg-muted/20 border border-border/40 rounded px-2 py-0.5 flex items-center justify-between">
                    <span className="text-[9px] text-muted-foreground font-medium uppercase font-sans flex items-center gap-1.5">
                      Node ID
                    </span>
                    <span
                      className="text-foreground font-semibold font-mono text-[11px] truncate max-w-[170px]"
                      title={liveStats.deviceId || currentSensor?.device_id || "Hardware Node"}
                    >
                      {liveStats.deviceId || currentSensor?.device_id || "Hardware Node"}
                    </span>
                  </div>

                  {liveStatusMsg ? (
                    <div className="px-2 py-1 rounded bg-sky-500/10 border border-sky-500/30 text-sky-400 text-[10px] font-sans flex items-center gap-1.5">
                      <div className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-ping shrink-0" />
                      <span className="truncate">{liveStatusMsg}</span>
                    </div>
                  ) : null}
                </div>

                {/* Current Sensing Card (Separate Independent Card) */}
                {isCurrentNodeConnected && mappedStateNodeConfig && liveCurrentTelemetry && (
                  <div className="p-2.5 rounded-md border border-border/70 bg-card/60 flex flex-col gap-2 shrink-0">
                    {/* Header: Device & Channel Tag on Left, Live Value on Right */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 font-mono text-[11.5px]">
                        <span
                          className="font-medium text-foreground tracking-tight truncate max-w-[130px]"
                          title={liveCurrentTelemetry.name || liveCurrentTelemetry.deviceId}
                        >
                          {liveCurrentTelemetry.deviceId}
                        </span>
                        <span className="text-muted-foreground/40 text-[9px] select-none">•</span>
                        <span className="font-bold text-amber-600 dark:text-amber-400 tracking-wider uppercase">
                          {mappedStateNodeConfig.channel.toUpperCase()}
                        </span>
                      </div>

                      <div className="flex items-baseline gap-1 shrink-0 pr-0.5">
                        <span className="text-base font-bold font-mono tracking-tight text-amber-600 dark:text-amber-400 tabular-nums leading-none">
                          {(() => {
                            const raw = liveCurrentTelemetry.channels[mappedStateNodeConfig.channel] ?? liveCurrentTelemetry.channels[mappedStateNodeConfig.channel.toUpperCase()] ?? 0
                            return typeof raw === "number" ? raw.toFixed(2) : Number(raw).toFixed(2)
                          })()}
                        </span>
                        <span className="text-[9.5px] font-semibold text-muted-foreground font-sans uppercase">
                          A RMS
                        </span>
                      </div>
                    </div>

                    {/* Live Waveform Stream Sparkline */}
                    <CurrentSparklineView
                      history={liveCurrentTelemetry.history}
                      idleMin={mappedStateNodeConfig.idleMin}
                      idleMax={mappedStateNodeConfig.idleMax}
                      target={mappedStateNodeConfig.idleCurrent}
                      channel={mappedStateNodeConfig.channel.toUpperCase()}
                    />

                    {/* Other Active Channels (if any) */}
                    {Object.keys(liveCurrentTelemetry.channels).filter(
                      (ch) => ch.toLowerCase() !== mappedStateNodeConfig.channel
                    ).length > 0 && (
                        <div className="pt-1 border-t border-border/30 flex items-center justify-between text-[8px] font-mono text-muted-foreground">
                          <span className="uppercase text-muted-foreground/70">Other:</span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {Object.entries(liveCurrentTelemetry.channels)
                              .filter(([ch]) => ch.toLowerCase() !== mappedStateNodeConfig.channel)
                              .map(([ch, val]) => (
                                <span key={ch} className="px-1 py-0.5 rounded bg-muted/40 text-foreground text-[8px]">
                                  {ch.toUpperCase()}: <span className="tabular-nums font-semibold">{typeof val === "number" ? val.toFixed(2) : val}A</span>
                                </span>
                              ))}
                          </div>
                        </div>
                      )}
                  </div>
                )}

                {/* Fallback indicator: If mapped to machine but currently offline */}
                {!isCurrentNodeConnected && mappedStateNodeConfig && (
                  <div className="p-2 rounded-md border border-border/70 bg-card/60 text-muted-foreground text-[10px] font-sans flex items-center justify-between shrink-0">
                    <span className="flex items-center gap-1.5">
                      <Zap className="h-3 w-3 text-muted-foreground/60" />
                      <span className="font-mono text-xs">{mappedStateNodeConfig.deviceId}</span>
                      <span className="text-[9px] uppercase">({mappedStateNodeConfig.channel.toUpperCase()})</span>
                    </span>
                    <span className="text-[9px] text-amber-500/80 font-medium">Offline / Waiting</span>
                  </div>
                )}

                {/* Manual Recording Card (Data Aggregator DB Storage, max 10 mins) */}
                <div className="p-2.5 rounded-md border border-border/70 bg-card/60 flex flex-col gap-2 shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold font-sans uppercase tracking-wider text-muted-foreground">
                      Measurement Recording
                    </span>
                    <span className="inline-flex items-center justify-center w-[26px] h-[14px] rounded-[3px] text-[8px] font-bold font-sans border leading-none bg-purple-50 text-purple-700 border-purple-200/90 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/80 shrink-0">
                      MAN
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col">
                      <div className="flex items-center gap-1.5 text-xs font-sans tabular-nums font-semibold">
                        {isRecording ? (
                          <>
                            <span className="relative flex h-2 w-2 items-center justify-center shrink-0">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75" />
                              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-rose-500" />
                            </span>
                            <span className="text-rose-500 tabular-nums font-bold">
                              {formatLiveElapsed(recordingElapsedSec)}
                            </span>
                            <span className="text-[10px] text-muted-foreground font-sans tabular-nums">/ 10:00</span>
                          </>
                        ) : (
                          <span className="text-muted-foreground text-[11px] font-sans">Ready to record</span>
                        )}
                      </div>
                      <span className="text-[9.5px] text-muted-foreground/80 font-sans">
                        Aggregator DB store &bull; Max 10 mins
                      </span>
                    </div>

                    {isRecording ? (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={handleStopRecording}
                        className="h-7 px-2.5 text-xs font-sans font-semibold gap-1.5 rounded cursor-pointer shadow-xs"
                      >
                        <Square className="h-2.5 w-2.5 fill-current" />
                        <span>Stop</span>
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleStartRecording}
                        className="h-7 px-2.5 text-xs font-sans font-semibold gap-1.5 rounded cursor-pointer bg-card/60 text-rose-500 hover:text-rose-400 hover:bg-rose-500/10 border-rose-500/35 hover:border-rose-500/60 shadow-xs"
                      >
                        <Circle className="h-2.5 w-2.5 fill-rose-500 text-rose-500" />
                        <span>Record</span>
                      </Button>
                    )}
                  </div>
                </div>

                {/* Instantaneous Vibration Metrics Card */}
                <div className="p-2 rounded-md border border-border/70 bg-card/60 flex flex-col gap-1.5 shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-foreground/90 font-sans">
                      Instantaneous Metrics
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col">
                      <span className="text-[9px] text-muted-foreground font-medium uppercase font-sans">Accel RMS</span>
                      <span className="text-foreground font-bold font-sans text-[13px] tabular-nums">
                        {liveStats.accel_rms.toFixed(3)}{" "}
                        <span className="text-[9.5px] text-muted-foreground font-normal">g</span>
                      </span>
                    </div>
                    <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col">
                      <span className="text-[9px] text-muted-foreground font-medium uppercase font-sans">Velocity RMS</span>
                      <span className="text-foreground font-bold font-sans text-[13px] tabular-nums">
                        {liveStats.velocity_rms.toFixed(2)}{" "}
                        <span className="text-[9.5px] text-muted-foreground font-normal">mm/s</span>
                      </span>
                    </div>
                    <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col">
                      <span className="text-[9px] text-muted-foreground font-medium uppercase font-sans">Peak Acceleration</span>
                      <span className="text-foreground font-bold font-sans text-[12.5px] tabular-nums">
                        {liveStats.accel_peak.toFixed(3)}{" "}
                        <span className="text-[9.5px] text-muted-foreground font-normal">g</span>
                      </span>
                    </div>
                    <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col">
                      <span className="text-[9px] text-muted-foreground font-medium uppercase font-sans">Peak-to-Peak (P2P)</span>
                      <span className="text-foreground font-bold font-sans text-[12.5px] tabular-nums">
                        {liveStats.accel_p2p.toFixed(3)}{" "}
                        <span className="text-[9.5px] text-muted-foreground font-normal">g</span>
                      </span>
                    </div>
                    <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col">
                      <span className="text-[9px] text-muted-foreground font-medium uppercase font-sans">Crest Factor</span>
                      <span className="text-foreground font-bold font-sans text-[12.5px] tabular-nums">
                        {liveStats.crest_factor.toFixed(2)}
                      </span>
                    </div>
                    <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col">
                      <span className="text-[9px] text-muted-foreground font-medium uppercase font-sans">Kurtosis</span>
                      <span className="text-foreground font-bold font-sans text-[12.5px] tabular-nums">
                        {liveStats.kurtosis.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Dominant Frequencies Clean Table */}
                <div className="p-2 rounded-md border border-border/70 bg-card/60 flex flex-col gap-1.5 shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-foreground/90 font-sans">
                      Dominant Frequencies
                    </span>
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-[10px] text-muted-foreground font-medium font-sans">Show:</span>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={dominantPeaksCount}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(10, parseInt(e.target.value) || 1))
                          setDominantPeaksCount(val)
                        }}
                        className="w-10 h-5 px-1 text-center text-[11px] font-sans rounded border border-border/80 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-sky-500 font-semibold"
                        title="Enter number of peaks required (1 to 10 max)"
                      />
                    </div>
                  </div>

                  <div className="rounded border border-border/60 overflow-hidden bg-background/50">
                    <table className="w-full text-xs font-sans">
                      <thead>
                        <tr className="border-b border-border/50 bg-muted/40 text-[9.5px] uppercase tracking-wider text-muted-foreground font-sans">
                          <th className="py-1 px-2 text-left font-medium w-7">#</th>
                          <th className="py-1 px-2 text-left font-medium">Frequency</th>
                          <th className="py-1 px-2 text-right font-medium">Amplitude</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/30">
                        {((liveStats.top_peaks && liveStats.top_peaks.length > 0)
                          ? liveStats.top_peaks
                          : [{ freq: liveStats.dominant_frequency_hz, amp: 0 }]
                        )
                          .slice(0, Math.min(10, Math.max(1, dominantPeaksCount)))
                          .map((p, idx) => (
                            <tr key={idx} className="hover:bg-muted/30 transition-colors">
                              <td className="py-1 px-2 text-muted-foreground text-[11px] font-medium tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="py-1 px-2 font-semibold text-foreground tabular-nums">
                                {p.freq.toFixed(1)} <span className="text-[9.5px] text-muted-foreground font-normal">Hz</span>
                              </td>
                              <td className="py-1 px-2 text-right font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                                {p.amp ? p.amp.toFixed(4) : "--"} <span className="text-[9.5px] text-muted-foreground font-normal">g</span>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Center Column: Telemetry Strip + Spectrum & Time Series Stack */}
        <div className="flex-1 min-w-0 flex flex-col gap-1.5 overflow-hidden">
          {workstationMode === "diagnostic" && (
            <>
              {/* Top Telemetry & Diagnostics Banner: Unified, Dense & Minimal (Subdued, Precision Instrumentation Design) */}
              {showKpiBanner && (
            <div className="bg-card border border-border/70 rounded-md p-2 shadow-none shrink-0 select-none">
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-2 xl:gap-3 items-stretch">
                {/* Section 1: Vibration & Signal Metrics (7 Columns on XL) */}
                <div className="xl:col-span-7 flex flex-col justify-between min-w-0">
                  {/* Section Header */}
                  <div className="flex items-center justify-between pb-1 mb-1 border-b border-border/40">
                    <div className="flex items-center gap-1.5 truncate">
                      <Activity className="h-3 w-3 text-sky-500/80 shrink-0" />
                      <span className="text-[9.5px] font-sans font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                        Vibration & Signal Metrics
                      </span>
                      {!isLive && currentCp && (currentCp.trigger_type === "manual" || currentCp.name) && (
                        <div className="flex items-center gap-1.5 ml-2 pl-2 border-l border-border/50 text-[10px] font-sans truncate">
                          <span className="inline-flex items-center justify-center w-[26px] h-[14px] rounded-[3px] text-[8px] font-bold font-sans border leading-none bg-purple-50 text-purple-700 border-purple-200/90 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/80 shrink-0">
                            MAN
                          </span>
                          {currentCp.name ? (
                            <span className="text-sky-600 dark:text-sky-400 font-semibold truncate max-w-[200px] xl:max-w-[320px]" title={currentCp.name}>
                              {currentCp.name}
                            </span>
                          ) : null}
                        </div>
                      )}
                      {isLive && isCurrentNodeConnected && liveCurrentTelemetry && (
                        <div className="flex items-center gap-1.5 ml-2 pl-2 border-l border-border/50 text-[10px] font-sans">
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[8.5px] font-mono font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30" title={`Current Node ${mappedStateNodeConfig?.deviceId}`}>
                            <Zap className="h-2.5 w-2.5 fill-current" />
                            {mappedStateNodeConfig?.channel.toUpperCase()}: {(liveCurrentTelemetry.channels[mappedStateNodeConfig?.channel || "ch0"] ?? 0).toFixed(2)}A
                          </span>
                        </div>
                      )}
                    </div>
                    {fftData && (
                      <div className="flex items-center gap-1.5 text-[8.5px] font-sans">
                        <span className="text-muted-foreground/70">ISO 10816:</span>
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[8.5px] font-bold font-sans border ${fftData.rms > 4.5
                            ? "bg-rose-500/10 text-rose-400 border-rose-500/30"
                            : fftData.rms > 2.8
                              ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                              : fftData.rms > 1.4
                                ? "bg-sky-500/10 text-sky-400 border-sky-500/30"
                                : "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                            }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${fftData.rms > 4.5 ? "bg-rose-500 animate-pulse" : fftData.rms > 2.8 ? "bg-amber-500" : fftData.rms > 1.4 ? "bg-sky-500" : "bg-emerald-500"
                            }`} />
                          Zone {fftData.rms > 4.5 ? "D (Danger)" : fftData.rms > 2.8 ? "C (Alert)" : fftData.rms > 1.4 ? "B (Acceptable)" : "A (Good)"}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-3 sm:grid-cols-7 gap-x-2 gap-y-1 text-xs divide-x-0 sm:divide-x divide-border/30">
                    {/* Velocity RMS */}
                    <div className="flex flex-col">
                      <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">RMS Velocity</span>
                      <div className="flex items-baseline gap-1 font-sans mt-0.5">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {fftData?.rms != null ? fftData.rms.toFixed(3) : "—"}
                        </span>
                        <span className="text-[9px] text-muted-foreground">mm/s</span>
                      </div>
                    </div>

                    {/* Acceleration RMS (g) */}
                    <div className="flex flex-col sm:pl-2">
                      <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">RMS Accel</span>
                      <div className="flex items-baseline gap-1 font-sans mt-0.5">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {timeData?.rms != null ? timeData.rms.toFixed(3) : "—"}
                        </span>
                        <span className="text-[9px] text-muted-foreground">g</span>
                      </div>
                    </div>

                    {/* Peak Acceleration (0-pk) */}
                    <div className="flex flex-col sm:pl-2">
                      <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">Peak (0-pk)</span>
                      <div className="flex items-baseline gap-1 font-sans mt-0.5">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {timeData?.peak != null ? timeData.peak.toFixed(3) : "—"}
                        </span>
                        <span className="text-[9px] text-muted-foreground">g</span>
                      </div>
                    </div>

                    {/* Peak-to-Peak (P-P) */}
                    <div className="flex flex-col sm:pl-2">
                      <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">Peak-to-Peak</span>
                      <div className="flex items-baseline gap-1 font-sans mt-0.5">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {timeData?.p2p != null ? timeData.p2p.toFixed(3) : "—"}
                        </span>
                        <span className="text-[9px] text-muted-foreground">g</span>
                      </div>
                    </div>

                    {/* Crest Factor */}
                    <div className="flex flex-col sm:pl-2">
                      <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">Crest Factor</span>
                      <div className="flex items-baseline gap-1 font-sans mt-0.5">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {timeData?.crest_factor != null ? timeData.crest_factor.toFixed(2) : "—"}
                        </span>
                      </div>
                    </div>

                    {/* Kurtosis */}
                    <div className="flex flex-col sm:pl-2">
                      <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">Kurtosis</span>
                      <div className="flex items-baseline gap-1 font-sans mt-0.5">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {timeData?.kurtosis != null ? timeData.kurtosis.toFixed(2) : "—"}
                        </span>
                      </div>
                    </div>

                    {/* Peak Frequency */}
                    <div className="flex flex-col sm:pl-2">
                      <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">Peak Frequency</span>
                      <div className="flex items-baseline gap-1 font-sans mt-0.5">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {fftData?.dominant_frequency_hz != null
                            ? fftData.dominant_frequency_hz >= 1000
                              ? `${(fftData.dominant_frequency_hz / 1000).toFixed(2)}k`
                              : fftData.dominant_frequency_hz.toFixed(1)
                            : "—"}
                        </span>
                        <span className="text-[9px] text-muted-foreground">Hz</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 2: Kinematic Defect Frequencies (5 Columns on XL) */}
                <div className="xl:col-span-5 flex flex-col justify-between min-w-0">
                  {/* Section Header */}
                  <div className="flex items-center justify-between pb-1 mb-1 border-b border-border/40">
                    <div className="flex items-center gap-1.5">
                      <Layers className="h-3 w-3 text-amber-500/80 shrink-0" />
                      <span className="text-[9.5px] font-sans font-bold uppercase tracking-wider text-muted-foreground">
                        Bearing Fault Kinematics
                      </span>
                    </div>
                    <span className="text-[8.5px] font-sans text-muted-foreground/70">ISO 15243</span>
                  </div>

                  {/* Defects Grid: Subdued, Minimal, No Loud Rainbow Distraction */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-2 gap-y-1 text-xs divide-x-0 sm:divide-x divide-border/30">
                    {/* BPFO */}
                    <div className="flex flex-col">
                      <div className="flex items-center justify-between text-[8.5px] font-sans">
                        <span className="flex items-center gap-1 text-muted-foreground font-medium">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500/80 shrink-0" />
                          BPFO
                          <span className="text-[7.5px] text-muted-foreground/60 font-normal">Outer</span>
                        </span>
                        {currentDefectFreqs?.bpfo_orders != null && (
                          <span className="text-[8px] text-muted-foreground font-sans tabular-nums">
                            {currentDefectFreqs.bpfo_orders.toFixed(2)}X
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-1 font-sans mt-0.5">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {currentDefectFreqs?.bpfo_hz != null && !isNaN(currentDefectFreqs.bpfo_hz)
                            ? currentDefectFreqs.bpfo_hz.toFixed(1)
                            : "—"}
                        </span>
                        <span className="text-[9px] text-muted-foreground">Hz</span>
                      </div>
                    </div>

                    {/* BPFI */}
                    <div className="flex flex-col sm:pl-2">
                      <div className="flex items-center justify-between text-[8.5px] font-sans">
                        <span className="flex items-center gap-1 text-muted-foreground font-medium">
                          <span className="h-1.5 w-1.5 rounded-full bg-orange-500/80 shrink-0" />
                          BPFI
                          <span className="text-[7.5px] text-muted-foreground/60 font-normal">Inner</span>
                        </span>
                        {currentDefectFreqs?.bpfi_orders != null && (
                          <span className="text-[8px] text-muted-foreground font-sans tabular-nums">
                            {currentDefectFreqs.bpfi_orders.toFixed(2)}X
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-1 font-sans mt-0.5">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {currentDefectFreqs?.bpfi_hz != null && !isNaN(currentDefectFreqs.bpfi_hz)
                            ? currentDefectFreqs.bpfi_hz.toFixed(1)
                            : "—"}
                        </span>
                        <span className="text-[9px] text-muted-foreground">Hz</span>
                      </div>
                    </div>

                    {/* BSF */}
                    <div className="flex flex-col sm:pl-2">
                      <div className="flex items-center justify-between text-[8.5px] font-sans">
                        <span className="flex items-center gap-1 text-muted-foreground font-medium">
                          <span className="h-1.5 w-1.5 rounded-full bg-cyan-500/80 shrink-0" />
                          BSF
                          <span className="text-[7.5px] text-muted-foreground/60 font-normal">Ball</span>
                        </span>
                        {currentDefectFreqs?.bsf_orders != null && (
                          <span className="text-[8px] text-muted-foreground font-sans tabular-nums">
                            {currentDefectFreqs.bsf_orders.toFixed(2)}X
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-1 font-sans mt-0.5">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {currentDefectFreqs?.bsf_hz != null && !isNaN(currentDefectFreqs.bsf_hz)
                            ? currentDefectFreqs.bsf_hz.toFixed(1)
                            : "—"}
                        </span>
                        <span className="text-[9px] text-muted-foreground">Hz</span>
                      </div>
                    </div>

                    {/* FTF */}
                    <div className="flex flex-col sm:pl-2">
                      <div className="flex items-center justify-between text-[8.5px] font-sans">
                        <span className="flex items-center gap-1 text-muted-foreground font-medium">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/80 shrink-0" />
                          FTF
                          <span className="text-[7.5px] text-muted-foreground/60 font-normal">Cage</span>
                        </span>
                        {currentDefectFreqs?.ftf_orders != null && (
                          <span className="text-[8px] text-muted-foreground font-sans tabular-nums">
                            {currentDefectFreqs.ftf_orders.toFixed(2)}X
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-1 font-sans mt-0.5">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {currentDefectFreqs?.ftf_hz != null && !isNaN(currentDefectFreqs.ftf_hz)
                            ? currentDefectFreqs.ftf_hz.toFixed(1)
                            : "—"}
                        </span>
                        <span className="text-[9px] text-muted-foreground">Hz</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Central Charts Stack (FFT + Resizable Divider + Waveform) */}
          <div className="flex-1 min-h-0 flex flex-col gap-1 overflow-hidden">
            {/* Main Analysis Chart Card (Flex-1 Responsive) */}
            <div className="bg-card border border-border/70 rounded-md p-2 shadow-none flex flex-col flex-1 min-h-[160px] overflow-hidden">
              {/* Workstation Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 pb-1 border-b border-border/50 shrink-0 min-w-0">
                {/* Left: Signal Definition (Title + Axis + Engineering Units) */}
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  {/* Header Title & Spectrum Mode Toggle */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500 shrink-0" />
                    <span className="font-bold text-[10px] uppercase tracking-wider text-foreground font-sans shrink-0">
                      Spectrum
                    </span>
                  </div>

                  {/* FFT / PSD Toggle */}
                  {(mode === "fft" || mode === "defects") && (
                    <div className="flex items-center bg-muted/20 p-0.5 rounded border border-border/60 text-[11px] shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleSpectrumType("fft")}
                        className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${spectrumType === "fft"
                          ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                          }`}
                        title="Fast Fourier Transform Amplitude Spectrum"
                      >
                        FFT
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleSpectrumType("psd")}
                        className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${spectrumType === "psd"
                          ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                          }`}
                        title="Power Spectral Density (Energy per unit bandwidth: g²/Hz, (mm/s)²/Hz, µm²/Hz)"
                      >
                        PSD
                      </button>
                    </div>
                  )}

                  <div className="h-3.5 w-px bg-border/60 shrink-0" />

                  {/* Tri-Axial Channel Selector (Minimal & Compact) */}
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[9px] font-sans font-medium uppercase text-muted-foreground/80 mr-0.5">
                      {mode === "timedomain" ? "Axis:" : "Axes:"}
                    </span>
                    <div className="flex items-center bg-muted/20 p-0.5 rounded border border-border/50 text-[10px] gap-0.5">
                      {(["x", "y", "z"] as AxisType[]).map((ax) => {
                        const isChecked = mode === "timedomain" ? selectedTimeAxis === ax : selectedAxes[ax]
                        const theme = AXIS_THEME[ax]
                        const color = isDark ? theme.dark : theme.light
                        const bgActive = isDark ? theme.bgDark : theme.bgLight
                        const borderActive = isDark ? theme.borderDark : theme.borderLight
                        return (
                          <button
                            key={ax}
                            type="button"
                            onClick={() => (mode === "timedomain" ? handleToggleTimeAxis(ax) : handleToggleFftAxis(ax))}
                            className={`h-[18px] px-1.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer flex items-center gap-1 border select-none ${
                              isChecked
                                ? "shadow-xs"
                                : "border-transparent text-muted-foreground/50 hover:text-muted-foreground hover:bg-card/30"
                            }`}
                            style={isChecked ? { backgroundColor: bgActive, borderColor: borderActive, color } : undefined}
                            title={
                              mode === "timedomain"
                                ? `Switch to ${ax.toUpperCase()} axis waveform`
                                : `Toggle ${ax.toUpperCase()} axis spectrum (${isChecked ? "Active" : "Disabled"})`
                            }
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full transition-all shrink-0 ${
                                isChecked ? "" : "border border-muted-foreground/40 bg-transparent"
                              }`}
                              style={isChecked ? { backgroundColor: color, boxShadow: `0 0 3px ${color}99` } : undefined}
                            />
                            <span className="leading-none uppercase">{ax}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div className="h-3.5 w-px bg-border/60 shrink-0" />

                  {/* Engineering Units Selector */}
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] font-sans font-medium uppercase text-muted-foreground mr-0.5">
                      Unit:
                    </span>
                    <div className="flex items-center bg-muted/20 p-0.5 rounded border border-border/60 text-[11px]">
                      <button
                        type="button"
                        onClick={() => handleSelectUnit("accel")}
                        className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${selectedUnit === "accel"
                          ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                          }`}
                        title={spectrumType === "psd" ? "Acceleration Power Spectral Density (g²/Hz)" : "Acceleration g Peak"}
                      >
                        {spectrumType === "psd" ? "Accel (g²/Hz)" : "Accel (g)"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectUnit("vel")}
                        className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${selectedUnit === "vel"
                          ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                          }`}
                        title={spectrumType === "psd" ? "Velocity Power Spectral Density ((mm/s)²/Hz)" : "Velocity mm/s RMS (ISO 10816 Severity)"}
                      >
                        {spectrumType === "psd" ? "Vel ((mm/s)²/Hz)" : "Vel (mm/s)"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectUnit("disp")}
                        className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${selectedUnit === "disp"
                          ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                          }`}
                        title={spectrumType === "psd" ? "Displacement Power Spectral Density (µm²/Hz)" : "Displacement microns Peak-to-Peak"}
                      >
                        {spectrumType === "psd" ? "Disp (µm²/Hz)" : "Disp (µm)"}
                      </button>
                    </div>
                  </div>

                  {/* FFT Amplitude Scale Selector (Auto / Peak / RMS / Pk-Pk) */}
                  {(mode === "fft" || mode === "defects") && spectrumType !== "psd" && (
                    <>
                      <div className="h-3.5 w-px bg-border/60 shrink-0" />
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] font-sans font-medium uppercase text-muted-foreground mr-0.5">
                          Scale:
                        </span>
                        <div className="flex items-center bg-muted/20 p-0.5 rounded border border-border/60 text-[11px]">
                          {(["standard", "peak", "rms", "pk-pk"] as AmplitudeScale[]).map((scale) => {
                            const label = scale === "standard" ? "Auto" : scale === "peak" ? "Peak" : scale === "rms" ? "RMS" : "Pk-Pk"
                            const tooltip = scale === "standard"
                              ? "Standard ISO Convention (Accel: Peak, Vel: RMS, Disp: Pk-Pk)"
                              : scale === "peak"
                                ? "Peak (0-Pk) Amplitude"
                                : scale === "rms"
                                  ? "RMS Amplitude"
                                  : "Peak-to-Peak Amplitude"
                            return (
                              <button
                                key={scale}
                                type="button"
                                onClick={() => setAmplitudeScale(scale)}
                                className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${amplitudeScale === scale
                                  ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                                  }`}
                                title={tooltip}
                              >
                                {label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Right: Overlays & Display Tools */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0 ml-auto">
                  {/* Markers & Overlays Segmented Group */}
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] font-sans font-medium uppercase text-muted-foreground mr-0.5">
                      Markers:
                    </span>
                    <div className="flex items-center bg-muted/20 p-0.5 rounded border border-border/60 text-[11px]">
                      {/* Dominant Peaks Marker Toggle + Number Input (Compact & Dense in Header) */}
                      {(mode === "fft" || mode === "defects") && (
                        <div
                          className={`flex items-center rounded border transition-all ${showPeaks
                            ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                            : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40 font-medium"
                            }`}
                        >
                          <button
                            type="button"
                            onClick={() => setShowPeaks((prev) => !prev)}
                            className="px-1.5 py-0.5 flex items-center gap-1 font-sans text-[11px] cursor-pointer"
                            title={`Toggle Dominant Peak Markers (× on top ${dominantPeaksCount} peaks)`}
                          >
                            <Crosshair className="h-3 w-3" />
                            <span>Peaks</span>
                          </button>
                          {showPeaks && (
                            <input
                              type="number"
                              min={1}
                              max={10}
                              value={dominantPeaksCount}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10)
                                if (!isNaN(val)) {
                                  setDominantPeaksCount(Math.max(1, Math.min(10, val)))
                                }
                              }}
                              className="w-5 h-4 px-0.5 text-[10px] font-sans font-semibold text-center border-l border-border/60 bg-transparent text-foreground focus:outline-none tabular-nums"
                              title="Number of dominant peaks to mark on curve (1-10)"
                            />
                          )}
                        </div>
                      )}

                      {/* Harmonics / Peak Cursor Toggle */}
                      {(mode === "fft" || mode === "defects") && (
                        <button
                          type="button"
                          onClick={() => setShowDominant((prev) => !prev)}
                          className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border flex items-center gap-1 ${showDominant
                            ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                            : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                            }`}
                          title={`Toggle Harmonic Order Cursors (${harmonicOrdersCount}X from Dominant Peak)`}
                        >
                          <Target className="h-3 w-3" />
                          <span>Harmonics</span>
                        </button>
                      )}

                      {/* Bearing Defect Markers Toggle */}
                      {(mode === "fft" || mode === "defects") && (
                        <button
                          type="button"
                          onClick={() => setShowDefects((prev) => !prev)}
                          className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border flex items-center gap-1 ${showDefects
                            ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                            : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                            }`}
                          title="Toggle Bearing Defect Markers (BPFO, BPFI, BSF, FTF)"
                        >
                          <Layers className="h-3 w-3" />
                          <span>Defects</span>
                        </button>
                      )}

                      {/* Baseline Overlay Toggle */}
                      <button
                        type="button"
                        onClick={() => setShowBaseline((prev) => !prev)}
                        className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border flex items-center gap-1 ${showBaseline
                          ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                          }`}
                        title={
                          showBaseline && !baseLoading && !baseFftData
                            ? "No baseline capture found for this measurement point. Set a checkpoint as baseline in the left panel to compare."
                            : "Toggle Baseline Reference Spectrum Overlay"
                        }
                      >
                        <Activity className="h-3 w-3" />
                        <span>Baseline</span>
                        {baseLoading && <RefreshCw className="h-2.5 w-2.5 animate-spin ml-0.5" />}
                        {showBaseline && !baseLoading && !baseFftData && (
                          <span className="text-[9px] text-amber-500/90 font-normal ml-0.5">
                            (None)
                          </span>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="h-3.5 w-px bg-border/60 shrink-0" />

                  {/* FFT Y-Axis Autoscale / Manual Status Button */}
                  {(mode === "fft" || mode === "defects") && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!fftAutoscaleY) {
                          setFftAutoscaleY(true)
                          setFftManualYMax(null)
                          setFftManualYMin(null)
                          if (uplotInstanceRef.current) {
                            uplotInstanceRef.current.setScale("y", { auto: true } as any)
                          }
                        } else {
                          setIsSettingsOpen(true)
                        }
                      }}
                      className={`h-6 px-1.5 rounded text-[11px] font-sans font-medium border flex items-center gap-1 transition-all cursor-pointer ${fftAutoscaleY
                        ? "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                        : "bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-400 font-semibold hover:bg-amber-500/25 shadow-xs"
                        }`}
                      title={
                        fftAutoscaleY
                          ? "Y-Axis: Auto-scaling (Dynamic Peak +15%). Click to open Settings"
                          : `Y-Axis: Manual (${fftManualYMax != null ? fftManualYMax.toFixed(3) : "Custom"}). Click to reset to Auto`
                      }
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${fftAutoscaleY ? "bg-emerald-400" : "bg-amber-400 animate-pulse"}`} />
                      <span>Y: {fftAutoscaleY ? "Auto" : fftManualYMax != null ? `${fftManualYMax.toFixed(2)}` : "Manual"}</span>
                      {!fftAutoscaleY && <RotateCcw className="h-2.5 w-2.5 ml-0.5" />}
                    </button>
                  )}

                  {/* Reset Zoom Button */}
                  <button
                    type="button"
                    onClick={handleResetFftZoom}
                    className="h-6 px-1.5 rounded text-[11px] font-sans font-medium border border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40 flex items-center gap-1 transition-all cursor-pointer"
                    title="Reset Zoom & Scales to default"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {/* Canvas Plot Container (Permanently Mounted with Smooth Shimmer Overlay) */}
              <div className="relative flex-1 w-full min-h-[200px] overflow-hidden">
                {/* Always-Mounted Canvas Container */}
                <div ref={chartContainerRef} className="absolute inset-0 w-full h-full" />


                {/* Non-Disruptive Top Gradient Loading Indicator (Zero Screen Flashing/Glitching) */}
                {loading && (
                  <div className="absolute top-0 left-0 right-0 h-[2px] z-20 overflow-hidden bg-sky-500/10 pointer-events-none">
                    <div className="w-full h-full bg-gradient-to-r from-transparent via-sky-400 to-transparent animate-pulse" />
                  </div>
                )}
                {loading && (
                  <div className="absolute top-2 right-2 z-20 flex items-center gap-1.5 px-2 py-1 rounded bg-card/90 border border-sky-500/40 text-[10px] font-sans text-foreground shadow-md backdrop-blur-sm pointer-events-none animate-in fade-in duration-100">
                    <RefreshCw className="h-3 w-3 animate-spin text-sky-400" />
                    <span>Updating spectrum...</span>
                  </div>
                )}

                {/* Error State */}
                {error && (
                  <div className="absolute inset-0 bg-background/90 z-30 flex flex-col items-center justify-center gap-2 py-6 text-center max-w-md mx-auto">
                    <AlertTriangle className={`h-5 w-5 ${error.includes("summary metrics") ? "text-amber-500" : "text-rose-500"}`} />
                    <span className="text-xs font-bold text-foreground">Spectrum Data Unavailable</span>
                    <p className="text-[11px] text-muted-foreground px-4">{error}</p>
                    {error.includes("summary metrics") ? (
                      <Button
                        variant="default"
                        size="sm"
                        onClick={() => {
                          const latestWithWaveform = briefCheckpoints.find((b) => b.has_waveform !== false)
                          if (latestWithWaveform) {
                            setActiveCheckpointId(latestWithWaveform.id)
                          }
                        }}
                        className="mt-1 text-xs h-7 rounded bg-sky-600 hover:bg-sky-500 text-white"
                      >
                        Switch to Latest Available Waveform
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" onClick={fetchData} className="mt-1 text-xs h-7 rounded">
                        Retry Query
                      </Button>
                    )}
                  </div>
                )}

                {/* Empty State */}
                {!loading && !error && (!chartSeriesData || chartSeriesData.x.length === 0) && (
                  <div className="absolute inset-0 bg-card z-10 flex flex-col items-center justify-center gap-2 py-8 text-muted-foreground text-center">
                    <Activity className="h-6 w-6 opacity-30 text-sky-500" />
                    <span className="text-xs font-bold text-foreground">No Telemetry Buffers</span>
                    <p className="text-[10px] text-muted-foreground">
                      No waveform chunk recorded for Checkpoint #{activeCheckpointId} on {(mode === "timedomain" ? selectedTimeAxis : selectedAxis).toUpperCase()} axis.
                    </p>
                  </div>
                )}
              </div>


            </div>

            {/* Resizable Divider between Spectrum & Time Series */}
            {showTimeSeries && (
              <div
                onMouseDown={handleDividerDragStart}
                className="h-2 -my-0.5 flex items-center justify-center cursor-row-resize select-none group z-10 hover:bg-sky-500/10 transition-colors rounded shrink-0"
                title="Drag up/down to scale Spectrum and Time Waveform heights"
              >
                <div className="w-16 h-1 rounded-full bg-border/80 group-hover:bg-sky-500 transition-colors flex items-center justify-center">
                  <GripHorizontal className="h-2.5 w-2.5 text-muted-foreground group-hover:text-sky-500 opacity-60" />
                </div>
              </div>
            )}

            {/* Bottom Dedicated Time Series Waveform Viewport (Compact, Minimal & Flat) */}
            {showTimeSeries && (
              <div
                style={{ height: `${timeSeriesHeight}px` }}
                className="bg-card border border-border/70 rounded-md p-2 shadow-none flex flex-col shrink-0 overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-1 pb-1 border-b border-border/50 shrink-0 min-w-0">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500 shrink-0" />
                    <span className="font-bold text-[10px] uppercase tracking-wider text-foreground font-sans shrink-0">
                      Time Series Waveform
                    </span>

                    {/* Dedicated Independent Time Series Axis Selector */}
                    <div className="flex items-center gap-1 shrink-0 ml-1">
                      <span className="text-[9px] font-sans font-medium uppercase text-muted-foreground/80 mr-0.5">
                        Axis:
                      </span>
                      <div className="flex items-center bg-muted/20 p-0.5 rounded border border-border/50 text-[10px] gap-0.5">
                        {(["x", "y", "z"] as AxisType[]).map((ax) => {
                          const isChecked = selectedTimeAxis === ax
                          const theme = AXIS_THEME[ax]
                          const color = isDark ? theme.dark : theme.light
                          const bgActive = isDark ? theme.bgDark : theme.bgLight
                          const borderActive = isDark ? theme.borderDark : theme.borderLight
                          return (
                            <button
                              key={ax}
                              type="button"
                              onClick={() => handleToggleTimeAxis(ax)}
                              className={`h-[18px] px-1.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer flex items-center gap-1 border select-none ${
                                isChecked
                                  ? "shadow-xs"
                                  : "border-transparent text-muted-foreground/50 hover:text-muted-foreground hover:bg-card/30"
                              }`}
                              style={isChecked ? { backgroundColor: bgActive, borderColor: borderActive, color } : undefined}
                              title={`Switch Time Series to ${ax.toUpperCase()} axis waveform`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full transition-all shrink-0 ${
                                  isChecked ? "" : "border border-muted-foreground/40 bg-transparent"
                                }`}
                                style={isChecked ? { backgroundColor: color, boxShadow: `0 0 3px ${color}99` } : undefined}
                              />
                              <span className="leading-none uppercase">{ax}</span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>

                  {timeData && (
                    <div className="flex items-center gap-2 text-[10px] font-sans text-muted-foreground shrink-0">
                      <span>RMS: <strong className="text-foreground tabular-nums">{timeData.rms != null ? timeData.rms.toFixed(4) : "—"} g</strong></span>
                      <span>Peak: <strong className="text-foreground tabular-nums">{timeData.peak != null ? timeData.peak.toFixed(4) : "—"} g</strong></span>
                      <span>P2P: <strong className="text-foreground tabular-nums">{timeData.p2p != null ? timeData.p2p.toFixed(4) : "—"} g</strong></span>
                      {timeData.crest_factor != null && (
                        <span>Crest: <strong className="text-foreground tabular-nums">{timeData.crest_factor.toFixed(2)}</strong></span>
                      )}
                      {timeData.kurtosis != null && (
                        <span>Kurt: <strong className="text-foreground tabular-nums">{timeData.kurtosis.toFixed(2)}</strong></span>
                      )}
                      {timeYScale != null && (
                        <button
                          type="button"
                          onClick={() => {
                            setTimeYScale(null)
                            if (timeUplotInstanceRef.current) {
                              timeUplotInstanceRef.current.setScale("y", { auto: true } as any)
                            }
                          }}
                          className="text-[10px] bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30 px-1.5 py-0.5 rounded flex items-center gap-1 ml-1 cursor-pointer font-medium shadow-sm transition-colors font-sans"
                          title="Reset Y-axis amplitude scale to Auto"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          Y (±{Math.abs(timeYScale.max).toFixed(2)}g)
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Time Series Canvas Plot (Permanently Mounted with Smooth Shimmer Overlay) */}
                <div className="relative flex-1 w-full min-h-0 overflow-hidden">
                  {/* Always-Mounted Canvas Container */}
                  <div ref={timeChartContainerRef} className="absolute inset-0 w-full h-full" />


                  {/* Non-Disruptive Top Loading Indicator */}
                  {(loading || timeZoomLoading) && (
                    <div className="absolute top-0 left-0 right-0 h-[2px] z-20 overflow-hidden bg-sky-500/10 pointer-events-none">
                      <div className="w-full h-full bg-gradient-to-r from-transparent via-sky-400 to-transparent animate-pulse" />
                    </div>
                  )}
                  {(loading || timeZoomLoading) && (
                    <div className="absolute top-2 right-2 z-20 flex items-center gap-1.5 px-2 py-1 rounded bg-card/90 border border-sky-500/40 text-[10px] font-sans text-foreground shadow-md backdrop-blur-sm pointer-events-none animate-in fade-in duration-100">
                      <RefreshCw className="h-3 w-3 animate-spin text-sky-400" />
                      <span>{timeZoomLoading ? "Resampling waveform..." : "Updating waveform..."}</span>
                    </div>
                  )}

                  {/* Empty State */}
                  {!loading && !timeZoomLoading && (!timeSeriesChartData || timeSeriesChartData.x.length === 0) && (
                    <div className="absolute inset-0 bg-card z-10 flex flex-col items-center justify-center gap-2 py-8 text-muted-foreground text-center">
                      <Activity className="h-6 w-6 opacity-30 text-sky-500" />
                      <span className="text-xs font-bold text-foreground">No Time Series Buffers</span>
                      <p className="text-[10px] text-muted-foreground">
                        No waveform chunk recorded for Checkpoint #{activeCheckpointId} on {selectedTimeAxis.toUpperCase()} axis.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {workstationMode === "trending" && (
        <WorkstationTrendingView
          selectedMachineId={selectedMachineId}
          selectedMasterId={selectedMasterId}
          activeCheckpointId={activeCheckpointId}
          onSelectCheckpoint={(id) => setActiveCheckpointId(id)}
          horizon={trendHorizon}
          onChangeHorizon={setTrendHorizon}
          metricMode={trendMetricMode}
          onChangeMetricMode={setTrendMetricMode}
          scaleMode={trendScaleMode}
          onChangeScaleMode={setTrendScaleMode}
          showThresholds={trendShowThresholds}
          onToggleThresholds={() => setTrendShowThresholds((p) => !p)}
          showForecast={trendShowForecast}
          onToggleForecast={() => setTrendShowForecast((p) => !p)}
          trendPoints={trendPoints}
          trendSummary={trendSummary}
          loading={trendLoading}
          onRefresh={fetchTrendData}
        />
      )}

      {workstationMode === "waterfall" && (
        <WorkstationWaterfallView
          selectedMachineId={selectedMachineId}
          selectedMasterId={selectedMasterId}
          activeCheckpointId={activeCheckpointId}
          onSelectCheckpoint={(id) => setActiveCheckpointId(id)}
          availableCheckpoints={briefCheckpoints}
          selectedWaterfallIds={selectedWaterfallIds}
          onToggleWaterfallId={handleToggleWaterfallId}
          onSelectWaterfallIds={setSelectedWaterfallIds}
          axis={waterfallAxis}
          onChangeAxis={setWaterfallAxis}
          unit={waterfallUnit}
          onChangeUnit={setWaterfallUnit}
          cutoff={waterfallCutoff}
          onChangeCutoff={setWaterfallCutoff}
          style={waterfallStyle}
          onChangeStyle={setWaterfallStyle}
          colormap={waterfallColormap}
          onChangeColormap={setWaterfallColormap}
          heightScale={waterfallHeightScale}
          onChangeHeightScale={setWaterfallHeightScale}
          ampScale={waterfallAmpScale}
          onChangeAmpScale={setWaterfallAmpScale}
          cameraPreset={waterfallCameraPreset}
          onChangeCameraPreset={setWaterfallCameraPreset}
          autoRotate={waterfallAutoRotate}
          onToggleAutoRotate={() => setWaterfallAutoRotate((p) => !p)}
          viewMode={waterfallViewMode}
          onChangeViewMode={setWaterfallViewMode}
          selectedSliceIdx={waterfallSelectedSliceIdx}
          onChangeSelectedSliceIdx={setWaterfallSelectedSliceIdx}
        />
      )}
    </div>

        {/* Right Column: Professional High-Clarity Analyzer Settings Drawer */}
        {isSettingsOpen && (
          <div className="w-[325px] shrink-0 bg-card border border-border/80 rounded-lg flex flex-col overflow-hidden z-20 transition-all">
            {/* Panel Header */}
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border/70 bg-muted/20 shrink-0">
              <div className="flex items-center gap-2">
                <div className="h-6 w-6 rounded-md bg-sky-500/10 border border-sky-500/30 flex items-center justify-center">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-xs text-foreground uppercase tracking-wider block">
                    {workstationMode === "diagnostic"
                      ? "Analyzer Config"
                      : workstationMode === "trending"
                      ? "Trending Config"
                      : "Waterfall Config"}
                  </span>
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" title="DSP Engine Active" />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                className="h-6 w-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50 cursor-pointer transition-colors"
                title="Close Configuration Panel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Settings Content (Mode-Dependent) */}
            {workstationMode === "diagnostic" && (
              <div className="flex-1 overflow-y-auto p-3 space-y-3.5 text-xs select-none custom-scrollbar">
              {/* Diagnostic Presets */}
              <div className="space-y-1.5">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground block">
                  Diagnostic Presets
                </span>
                <div className="grid grid-cols-3 gap-1 bg-muted/20 p-1 rounded-md border border-border/60">
                  <button
                    type="button"
                    onClick={() => applyPreset("iso")}
                    className="py-1.5 rounded text-xs text-foreground font-medium hover:bg-sky-500/15 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-500/30 border border-transparent text-center cursor-pointer transition-all"
                  >
                    ISO Std
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset("bearing")}
                    className="py-1.5 rounded text-xs text-foreground font-medium hover:bg-sky-500/15 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-500/30 border border-transparent text-center cursor-pointer transition-all"
                  >
                    Bearing
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset("shock")}
                    className="py-1.5 rounded text-xs text-foreground font-medium hover:bg-sky-500/15 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-500/30 border border-transparent text-center cursor-pointer transition-all"
                  >
                    Transient
                  </button>
                </div>
              </div>

              {/* DSP & FFT Parameters */}
              <div className="space-y-2 pt-2 border-t border-border/60">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground block">
                  DSP & Transform
                </span>

                <div className="bg-muted/20 p-2.5 rounded-lg border border-border/60 space-y-2.5">
                  {/* Spectrum Analysis Mode: FFT vs PSD */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground/80">Spectrum Mode:</span>
                    <div className="flex items-center bg-background/90 p-0.5 rounded border border-border/80 text-xs w-[175px]">
                      <button
                        type="button"
                        onClick={() => handleToggleSpectrumType("fft")}
                        className={`flex-1 py-1 rounded font-sans text-[11px] text-center transition-all cursor-pointer ${spectrumType === "fft"
                          ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/30"
                          : "text-muted-foreground hover:text-foreground border border-transparent"
                          }`}
                        title="Fast Fourier Transform Amplitude Spectrum"
                      >
                        FFT
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleSpectrumType("psd")}
                        className={`flex-1 py-1 rounded font-sans text-[11px] text-center transition-all cursor-pointer ${spectrumType === "psd"
                          ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/30"
                          : "text-muted-foreground hover:text-foreground border border-transparent"
                          }`}
                        title="Power Spectral Density (Energy per unit bandwidth)"
                      >
                        PSD
                      </button>
                    </div>
                  </div>

                  {/* Window Function */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground/80">Window:</span>
                    <Select value={windowFunction} onValueChange={setWindowFunction}>
                      <SelectTrigger className="h-7 w-[175px] text-xs bg-background/90 border-border/80 font-medium font-sans">
                        <SelectValue placeholder="Window Function" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="hann" className="text-xs font-sans">Hann (Standard)</SelectItem>
                        <SelectItem value="hamming" className="text-xs font-sans">Hamming</SelectItem>
                        <SelectItem value="flattop" className="text-xs font-sans">Flat Top (Peak Amp)</SelectItem>
                        <SelectItem value="blackman" className="text-xs font-sans">Blackman</SelectItem>
                        <SelectItem value="rectangular" className="text-xs font-sans">Uniform (Rectangular)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Spectral Lines */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground/80">FFT Lines:</span>
                    <Select value={String(fftLines)} onValueChange={(v) => setFftLines(Number(v))}>
                      <SelectTrigger className="h-7 w-[175px] text-xs bg-background/90 border-border/80 font-medium font-sans">
                        <div className="grid grid-cols-[82px_1fr] items-center text-left w-full pr-1">
                          <span className="text-foreground font-medium truncate">
                            {fftLines.toLocaleString()} Lines
                          </span>
                          <span className="text-[11px] font-sans text-muted-foreground text-right tabular-nums">
                            {[
                              { lines: 400, df: "25.0 Hz" },
                              { lines: 800, df: "12.5 Hz" },
                              { lines: 1600, df: "6.25 Hz" },
                              { lines: 2500, df: "4.00 Hz" },
                              { lines: 3200, df: "3.13 Hz" },
                              { lines: 6400, df: "1.56 Hz" },
                              { lines: 12800, df: "0.78 Hz" },
                              { lines: 20000, df: "0.50 Hz" },
                            ].find((opt) => opt.lines === fftLines)?.df || `${(10000 / fftLines).toFixed(1)} Hz`}
                          </span>
                        </div>
                      </SelectTrigger>
                      <SelectContent className="w-[215px]" align="end">
                        {[
                          { lines: 400, df: "25.0 Hz" },
                          { lines: 800, df: "12.5 Hz" },
                          { lines: 1600, df: "6.25 Hz" },
                          { lines: 2500, df: "4.00 Hz" },
                          { lines: 3200, df: "3.13 Hz" },
                          { lines: 6400, df: "1.56 Hz" },
                          { lines: 12800, df: "0.78 Hz" },
                          { lines: 20000, df: "0.50 Hz" },
                        ].map((opt) => (
                          <SelectItem key={opt.lines} value={String(opt.lines)} className="text-xs py-1.5 cursor-pointer">
                            <div className="grid grid-cols-[88px_1fr] items-center gap-2 w-full">
                              <span className="font-medium text-foreground font-sans">
                                {opt.lines.toLocaleString()} Lines
                              </span>
                              <span className="text-[11px] font-sans text-muted-foreground text-right tabular-nums">
                                {opt.df}
                              </span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* HP Cutoff */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground/80">HP Cutoff:</span>
                    <Select value={String(hpCutoffFreq)} onValueChange={(v) => setHpCutoffFreq(Number(v))}>
                      <SelectTrigger className="h-7 w-[175px] text-xs bg-background/90 border-border/80 font-medium font-sans">
                        <SelectValue placeholder="Cutoff" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0" className="text-xs font-sans">DC (0.0 Hz)</SelectItem>
                        <SelectItem value="1" className="text-xs font-sans">1.0 Hz</SelectItem>
                        <SelectItem value="2" className="text-xs font-sans">2.0 Hz (Standard)</SelectItem>
                        <SelectItem value="5" className="text-xs font-sans">5.0 Hz</SelectItem>
                        <SelectItem value="10" className="text-xs font-sans">10.0 Hz</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Axis Coordinate Scaling */}
              <div className="space-y-2 pt-2 border-t border-border/60">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground block font-sans">
                  Axis Scaling
                </span>

                <div className="bg-muted/20 p-2.5 rounded-lg border border-border/60 space-y-2.5">
                  {/* X-Axis Scale */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground/80">X-Axis (Freq):</span>
                    <div className="flex items-center bg-muted/30 border border-border/70 rounded-md p-0.5 w-[175px]">
                      <button
                        type="button"
                        onClick={() => {
                          setXScaleType("linear")
                          if (fftData && fftData.frequencies.length > 0) {
                            setSliderMin(fftData.frequencies[0])
                            setSliderMax(Math.min(fftData.frequencies[fftData.frequencies.length - 1], 10000))
                          }
                        }}
                        className={`flex-1 py-1 rounded text-xs font-medium text-center transition-all cursor-pointer border font-sans ${xScaleType === "linear"
                          ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                          }`}
                      >
                        Linear
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setXScaleType("log")
                          if (fftData && fftData.frequencies.length > 0) {
                            const minPos = fftData.frequencies.find((f) => f > 0) || 1.0
                            setSliderMin(minPos)
                            setSliderMax(Math.min(fftData.frequencies[fftData.frequencies.length - 1], 10000))
                          }
                        }}
                        className={`flex-1 py-1 rounded text-xs font-medium text-center transition-all cursor-pointer border font-sans ${xScaleType === "log"
                          ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                          }`}
                      >
                        Log
                      </button>
                    </div>
                  </div>

                  {/* Y-Axis Scale */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground/80">Y-Axis (Amp):</span>
                    <div className="flex items-center bg-muted/30 border border-border/70 rounded-md p-0.5 w-[175px]">
                      <button
                        type="button"
                        onClick={() => {
                          setYScaleType("linear")
                          setFftAutoscaleY(true)
                          setFftManualYMax(null)
                          setFftManualYMin(null)
                        }}
                        className={`flex-1 py-1 rounded text-xs font-medium text-center transition-all cursor-pointer border font-sans ${yScaleType === "linear"
                          ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                          }`}
                      >
                        Linear
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setYScaleType("log")
                          setFftAutoscaleY(true)
                          setFftManualYMax(null)
                          setFftManualYMin(null)
                        }}
                        className={`flex-1 py-1 rounded text-xs font-medium text-center transition-all cursor-pointer border font-sans ${yScaleType === "log"
                          ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                          }`}
                      >
                        Log
                      </button>
                    </div>
                  </div>

                  {/* Amplitude Detection Scaling (Standard vs Peak vs RMS vs Pk-Pk) */}
                  {(mode === "fft" || mode === "defects") && spectrumType !== "psd" && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-foreground/80" title="FFT Amplitude Detection Scale">
                        Amp Detect:
                      </span>
                      <div className="flex items-center bg-muted/30 border border-border/70 rounded-md p-0.5 w-[175px]">
                        <button
                          type="button"
                          onClick={() => setAmplitudeScale("standard")}
                          className={`flex-1 py-1 rounded text-[11px] font-medium text-center transition-all cursor-pointer border font-sans ${amplitudeScale === "standard"
                            ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                            : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                            }`}
                          title="Standard ISO Convention (Accel: Peak, Velocity: RMS, Displacement: Pk-Pk)"
                        >
                          Auto
                        </button>
                        <button
                          type="button"
                          onClick={() => setAmplitudeScale("peak")}
                          className={`flex-1 py-1 rounded text-[11px] font-medium text-center transition-all cursor-pointer border font-sans ${amplitudeScale === "peak"
                            ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                            : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                            }`}
                          title="Peak Amplitude (0-Pk) across all units"
                        >
                          Peak
                        </button>
                        <button
                          type="button"
                          onClick={() => setAmplitudeScale("rms")}
                          className={`flex-1 py-1 rounded text-[11px] font-medium text-center transition-all cursor-pointer border font-sans ${amplitudeScale === "rms"
                            ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                            : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                            }`}
                          title="Root-Mean-Square (RMS) Amplitude across all units"
                        >
                          RMS
                        </button>
                        <button
                          type="button"
                          onClick={() => setAmplitudeScale("pk-pk")}
                          className={`flex-1 py-1 rounded text-[11px] font-medium text-center transition-all cursor-pointer border font-sans ${amplitudeScale === "pk-pk"
                            ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                            : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                            }`}
                          title="Peak-to-Peak (2×Peak) Amplitude across all units"
                        >
                          Pk-Pk
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Harmonic Cursors */}
              <div className="space-y-1.5 pt-2 border-t border-border/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground/80">Harmonics:</span>
                  <div className="flex items-center bg-muted/30 border border-border/70 rounded-md p-0.5 w-[175px]">
                    {[1, 3, 5, 8, 10].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setHarmonicOrdersCount(count)}
                        className={`flex-1 py-0.5 text-[11px] font-sans font-medium rounded text-center transition-all cursor-pointer border ${harmonicOrdersCount === count
                          ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                          }`}
                      >
                        {count}X
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Time Window Zoom */}
              <div className="space-y-2 pt-2 border-t border-border/60">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground block font-sans">
                  Time Domain Window
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center bg-muted/30 border border-border/70 rounded-md px-2 py-1 focus-within:border-sky-500/60">
                    <span className="text-xs text-muted-foreground font-sans mr-1.5">T0:</span>
                    <input
                      type="text"
                      value={manualStartSec}
                      onChange={(e) => setManualStartSec(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-transparent text-xs font-sans focus:outline-none text-foreground"
                    />
                    <span className="text-[11px] text-muted-foreground font-sans">s</span>
                  </div>
                  <div className="flex items-center bg-muted/30 border border-border/70 rounded-md px-2 py-1 focus-within:border-sky-500/60">
                    <span className="text-xs text-muted-foreground font-sans mr-1.5">T1:</span>
                    <input
                      type="text"
                      value={manualEndSec}
                      onChange={(e) => setManualEndSec(e.target.value)}
                      placeholder="1.00"
                      className="w-full bg-transparent text-xs font-sans focus:outline-none text-foreground"
                    />
                    <span className="text-[11px] text-muted-foreground font-sans">s</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleApplyManualZoom}
                    className="flex-1 py-1.5 rounded-md bg-sky-500/15 border border-sky-500/40 text-sky-400 hover:bg-sky-500/25 text-xs font-semibold text-center cursor-pointer transition-colors shadow-xs"
                  >
                    Apply Window
                  </button>
                  <button
                    type="button"
                    onClick={handleResetTimeZoom}
                    className="px-3 py-1.5 rounded-md border border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted/50 text-xs font-medium text-center cursor-pointer transition-colors"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>
          )}

          {workstationMode === "trending" && (
            <WorkstationTrendingSettings
              horizon={trendHorizon}
              onChangeHorizon={setTrendHorizon}
              metricMode={trendMetricMode}
              onChangeMetricMode={setTrendMetricMode}
              scaleMode={trendScaleMode}
              onChangeScaleMode={setTrendScaleMode}
              showThresholds={trendShowThresholds}
              onToggleThresholds={() => setTrendShowThresholds((p) => !p)}
              showForecast={trendShowForecast}
              onToggleForecast={() => setTrendShowForecast((p) => !p)}
              trendPoints={trendPoints}
            />
          )}

          {workstationMode === "waterfall" && (
            <WorkstationWaterfallSettings
              axis={waterfallAxis}
              onChangeAxis={setWaterfallAxis}
              unit={waterfallUnit}
              onChangeUnit={setWaterfallUnit}
              cutoff={waterfallCutoff}
              onChangeCutoff={setWaterfallCutoff}
              style={waterfallStyle}
              onChangeStyle={setWaterfallStyle}
              colormap={waterfallColormap}
              onChangeColormap={setWaterfallColormap}
              heightScale={waterfallHeightScale}
              onChangeHeightScale={setWaterfallHeightScale}
              ampScale={waterfallAmpScale}
              onChangeAmpScale={setWaterfallAmpScale}
              cameraPreset={waterfallCameraPreset}
              onChangeCameraPreset={setWaterfallCameraPreset}
              autoRotate={waterfallAutoRotate}
              onToggleAutoRotate={() => setWaterfallAutoRotate((p) => !p)}
              availableCheckpoints={briefCheckpoints}
              selectedWaterfallIds={selectedWaterfallIds}
              onSelectWaterfallIds={setSelectedWaterfallIds}
              onReloadFftCache={() => {
                setSelectedWaterfallIds((prev) => new Set(prev))
              }}
            />
          )}
        </div>
      )}

        {/* Modal Prompt: Session Name on Recording Stop (Tag MAN) */}
        {showNameModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
            <div className="w-full max-w-sm rounded-lg border border-border/80 bg-popover shadow-2xl p-4 flex flex-col gap-3.5">
              <div className="flex items-center justify-between border-b border-border/50 pb-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-purple-500/20 text-purple-400">
                    <Radio className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Save Recorded Session</h3>
                    <p className="text-[11px] text-muted-foreground">Session #{recordingCheckpointId} saved to database</p>
                  </div>
                </div>
                <span className="inline-flex items-center justify-center w-[26px] h-[14px] rounded-[3px] text-[8px] font-bold font-sans border leading-none bg-purple-50 text-purple-700 border-purple-200/90 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/80 shrink-0">
                  MAN
                </span>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-foreground block">
                  Enter Session Name:
                </label>
                <input
                  type="text"
                  autoFocus
                  value={sessionNameInput}
                  onChange={(e) => setSessionNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveSessionName()
                    if (e.key === "Escape") setShowNameModal(false)
                  }}
                  placeholder="e.g. Spindle 1500 RPM full load..."
                  className="w-full h-8 px-2.5 text-xs rounded border border-border/80 bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
                <div className="flex items-center justify-between text-[10.5px] text-muted-foreground font-sans">
                  <span>Tag: <strong className="text-purple-600 dark:text-purple-400 font-semibold">MAN</strong></span>
                  <span>Max duration: 10 mins</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowNameModal(false)
                    setSessionNameInput("")
                  }}
                  disabled={isSavingName}
                  className="h-7 text-xs font-sans"
                >
                  Skip Name
                </Button>
                <Button
                  size="sm"
                  onClick={handleSaveSessionName}
                  disabled={isSavingName}
                  className="h-7 text-xs font-sans bg-sky-600 hover:bg-sky-500 text-white gap-1.5"
                >
                  {isSavingName ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                  <span>Save Name</span>
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <DialogContent className="max-w-md font-sans border-border/80 bg-popover shadow-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-semibold text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <span>
                  Delete {selectedDeleteIds.size} Vibration Capture{selectedDeleteIds.size > 1 ? "s" : ""}?
                </span>
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-3 py-1 text-xs text-muted-foreground leading-relaxed">
              <p>
                Are you sure you want to permanently delete{" "}
                <strong className="text-foreground font-semibold">{selectedDeleteIds.size}</strong> selected capture{selectedDeleteIds.size > 1 ? "s" : ""}{" "}
                {currentSensor?.measurement_point ? (
                  <>
                    from{" "}
                    <strong className="text-foreground font-semibold">
                      {currentSensor.measurement_point}
                    </strong>
                  </>
                ) : null}
                ?
              </p>
              <div className="text-rose-600/90 dark:text-rose-400/90 bg-rose-500/10 border border-rose-500/30 p-2.5 rounded text-[11.5px] space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>Permanent Operation</span>
                </p>
                <p className="text-[11px] leading-normal">
                  All associated raw high-frequency waveforms (Tier 2 binary), FFT spectra, and 1 Hz trend telemetry (Tier 1) will be permanently purged from the database. This action cannot be undone.
                </p>
              </div>

              {deleteErrorMessage && (
                <div className="p-2 text-xs bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-400 rounded">
                  {deleteErrorMessage}
                </div>
              )}
            </div>

            <DialogFooter className="flex items-center justify-end gap-2 pt-2 border-t border-border/50">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isDeletingCheckpoints}
                onClick={() => {
                  setIsDeleteDialogOpen(false)
                  setDeleteErrorMessage(null)
                }}
                className="h-7 text-xs font-sans"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={isDeletingCheckpoints}
                onClick={handleConfirmDelete}
                className="h-7 text-xs font-sans bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5"
              >
                {isDeletingCheckpoints ? (
                  <>
                    <RefreshCw className="h-3 w-3 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3 w-3" />
                    <span>Delete Permanently ({selectedDeleteIds.size})</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}
