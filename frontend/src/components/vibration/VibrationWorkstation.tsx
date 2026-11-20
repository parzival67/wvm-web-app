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

export {
  type WorkstationMode,
  type VibrationWorkstationProps,
  type AnalysisMode,
  type SpectrumType,
  type VibrationUnit,
  type AmplitudeScale,
  type AxisType,
  type MultiAxisPeak,
  BEARING_DEFECT_THEMES,
  THEME,
  AXIS_THEME,
  computeTimeDomainYRange,
  getCheckpointTag,
  formatLiveElapsed,
} from "./workstation/types"

import {
  type WorkstationMode,
  type VibrationWorkstationProps,
  type AnalysisMode,
  type SpectrumType,
  type VibrationUnit,
  type AmplitudeScale,
  type AxisType,
  type MultiAxisPeak,
  BEARING_DEFECT_THEMES,
  THEME,
  AXIS_THEME,
  computeTimeDomainYRange,
  getCheckpointTag,
  formatLiveElapsed,
} from "./workstation/types"


import { CurrentSparklineView } from "./workstation/CurrentSparklineView"
import { SaveRecordingModal } from "./workstation/modals/SaveRecordingModal"
import { DeleteCheckpointsModal } from "./workstation/modals/DeleteCheckpointsModal"
import { LiveCurrentMonitorPanel } from "./workstation/sidebar/LiveCurrentMonitorPanel"
import { CheckpointVirtualTable } from "./workstation/sidebar/CheckpointVirtualTable"
import { CheckpointFilterBar } from "./workstation/sidebar/CheckpointFilterBar"
import { DiagnosticKpiBanner } from "./workstation/diagnostic/DiagnosticKpiBanner"
import { DiagnosticToolbar } from "./workstation/diagnostic/DiagnosticToolbar"
import { SpectrumPlotViewport } from "./workstation/diagnostic/SpectrumPlotViewport"
import { TimeDomainWaveformCard } from "./workstation/diagnostic/TimeDomainWaveformCard"
import { AnalyzerSettingsDrawer } from "./workstation/drawer/AnalyzerSettingsDrawer"
import { WorkstationHeader } from "./workstation/header/WorkstationHeader"
import { convertFftMagnitudes, findTopPeaks, formatFftUnitLabel } from "./fftDsp"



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
  const [waterfallFreqMin, setWaterfallFreqMin] = useState<number>(0)
  const [waterfallFreqMax, setWaterfallFreqMax] = useState<number>(1000)
  const [waterfallCutoff, setWaterfallCutoff] = useState<number>(1000)
  const [waterfallStyle, setWaterfallStyle] = useState<WaterfallStyle>("lines")
  const [waterfallColormap, setWaterfallColormap] = useState<ColormapTheme>("neon")
  const [waterfallHeightScale, setWaterfallHeightScale] = useState<number>(1.2)
  const [waterfallAmpScale, setWaterfallAmpScale] = useState<"linear" | "sqrt" | "log">("sqrt")
  const [waterfallCameraPreset, setWaterfallCameraPreset] = useState<CameraPreset>("iso")
  const [waterfallAutoRotate, setWaterfallAutoRotate] = useState<boolean>(false)
  const [waterfallViewMode, setWaterfallViewMode] = useState<ViewSplitMode>("split")
  const [waterfallSelectedSliceIdx, setWaterfallSelectedSliceIdx] = useState<number | null>(null)
  const [selectedWaterfallIds, setSelectedWaterfallIds] = useState<Set<number>>(new Set())
  const [waterfallReloadTrigger, setWaterfallReloadTrigger] = useState<number>(0)

  const waterfallInitializedForMachineRef = useRef<number | null>(null)

  // Auto-select latest 10 checkpoints once when entering waterfall for a machine
  useEffect(() => {
    if (workstationMode === "waterfall" && briefCheckpoints.length > 0) {
      if (waterfallInitializedForMachineRef.current !== selectedMachineId) {
        waterfallInitializedForMachineRef.current = selectedMachineId
        const withWaveforms = briefCheckpoints.filter((b) => b.has_waveform !== false)
        const targetList = withWaveforms.length > 0 ? withWaveforms : briefCheckpoints
        setSelectedWaterfallIds(new Set(targetList.slice(0, 10).map((b) => b.id)))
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
  const isLiveRef = useRef<boolean>(isLive)
  isLiveRef.current = isLive
  const isChartDraggingRef = useRef<boolean>(false)
  const isTimeDraggingRef = useRef<boolean>(false)
  const hasUserPannedLiveRef = useRef<boolean>(false)
  const timeCurrentXMinRef = useRef<number | null>(null)
  const timeCurrentXMaxRef = useRef<number | null>(null)
  const timeCurrentYMinRef = useRef<number | null>(null)
  const timeCurrentYMaxRef = useRef<number | null>(null)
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

  // Default 1-Month Date Range Helper: from current date till one month before
  const getOneMonthAgoRange = useCallback(() => {
    const now = new Date()
    const pad = (n: number) => String(n).padStart(2, "0")
    const end = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    const dStart = new Date(now)
    dStart.setMonth(dStart.getMonth() - 1)
    const start = `${dStart.getFullYear()}-${pad(dStart.getMonth() + 1)}-${pad(dStart.getDate())}`
    return { start, end }
  }, [])

  // Left Side Panel UI States
  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState<boolean>(false)
  const [isFilterOpen, setIsFilterOpen] = useState<boolean>(true)
  const [sortField, setSortField] = useState<"date" | "time" | "name" | "rms" | "tag" | "peak">("date")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")
  const [expandedRows, setExpandedRows] = useState<Record<number, boolean>>({})
  const [timestampFilterPreset, setTimestampFilterPreset] = useState<"1m" | "today" | "latest10" | "high_rms">("1m")
  const [startDateFilter, setStartDateFilter] = useState<string>(() => {
    const now = new Date()
    const dStart = new Date(now)
    dStart.setMonth(dStart.getMonth() - 1)
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${dStart.getFullYear()}-${pad(dStart.getMonth() + 1)}-${pad(dStart.getDate())}`
  })
  const [endDateFilter, setEndDateFilter] = useState<string>(() => {
    const now = new Date()
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  })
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
  const [manualHarmonicFreq, setManualHarmonicFreq] = useState<number | null>(null)
  const manualHarmonicFreqRef = useRef<number | null>(null)
  manualHarmonicFreqRef.current = manualHarmonicFreq
  const isSliding1XRef = useRef<boolean>(false)
  const isHovering1XRef = useRef<boolean>(false)
  const harmonic1XHitZoneRef = useRef<{
    left: number
    right: number
    top: number
    bottom: number
    lineX: number
    freq: number
  } | null>(null)

  const handleResetHarmonicFreq = useCallback(() => {
    setManualHarmonicFreq(null)
    manualHarmonicFreqRef.current = null
    const st = annotationsStateRef.current
    if (st) {
      const highestPeak = st.activeTopPeaks?.reduce<MultiAxisPeak | null>(
        (max, p) => (p.amp > (max?.amp ?? -Infinity) ? p : max),
        st.activeTopPeaks?.[0] || null
      )
      const focusedPeak = st.activeTopPeaks?.find(
        (p) => p.axis === selectedAxisRef.current && p.rank === 1
      )
      st.dominantFreq = focusedPeak?.freq || highestPeak?.freq || st.fftData?.dominant_frequency_hz || 0
    }
    if (uplotInstanceRef.current) {
      uplotInstanceRef.current.redraw()
    }
  }, [])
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
    if (isLive && (isChartDraggingRef.current || hasUserPannedLiveRef.current)) {
      // In Go Live mode, preserve user's manual pan/drag view - don't snap back to full data limits
      return
    }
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
  const chartSeriesDataRef = useRef<any>(null)
  const prevCheckpointRef = useRef<number | null>(null)
  const prevMasterRef = useRef<number | null>(null)
  const prevAxisRef = useRef<string | null>(null)
  const annotationsStateRef = useRef<{
    showDominant: boolean
    showDefects: boolean
    showPeaks: boolean
    activeTopPeaks: MultiAxisPeak[]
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
            let cpAx = cp.axis.toLowerCase()
            if (cpAx === "3-axis" || cpAx === "all" || cpAx === "xyz") {
              cpAx = "x"
            }
            setSelectedAxis(cpAx as AxisType)
            setSelectedTimeAxis(cpAx as AxisType)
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
      const briefMap = new Map(briefs.map((b) => [b.id, b]))
      const enrichedCps = cps.map((cp) => ({
        ...cp,
        has_waveform: briefMap.get(cp.id)?.has_waveform ?? cp.has_waveform,
      }))
      setBriefCheckpoints(briefs)
      setCheckpoints(enrichedCps)
      if (briefs.length > 0) {
        setActiveCheckpointId((curr) => {
          if (initialCheckpointId && briefs.some((b) => b.id === initialCheckpointId)) {
            return initialCheckpointId
          }
          const currBrief = curr ? briefs.find((b) => b.id === curr) : null
          if (!curr || !currBrief || currBrief.has_waveform === false) {
            const latestWithWaveform = briefs.find((b) => Boolean(b.has_waveform))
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
      const briefMap = new Map(briefs.map((b) => [b.id, b]))
      const enrichedCps = cps.map((cp) => ({
        ...cp,
        has_waveform: briefMap.get(cp.id)?.has_waveform ?? cp.has_waveform,
      }))
      setBriefCheckpoints(briefs)
      setCheckpoints(enrichedCps)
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

    // 1. Date Range Filter (from current date till one month before by default)
    if (startDateFilter || endDateFilter) {
      list = list.filter((cp) => {
        const dt = formatTimestamp(cp.start)
        if (!dt.date || dt.date === "--") return false
        if (startDateFilter && dt.date < startDateFilter) return false
        if (endDateFilter && dt.date > endDateFilter) return false
        return true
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
  }, [checkpoints, startDateFilter, endDateFilter, timestampFilterPreset, triggerTypeFilter, sortField, sortDirection, formatTimestamp])

  const defaultRange = useMemo(() => getOneMonthAgoRange(), [getOneMonthAgoRange])
  const isDateOrPresetFilterActive =
    timestampFilterPreset !== "1m" ||
    startDateFilter !== defaultRange.start ||
    endDateFilter !== defaultRange.end
  const isFilterActive = isDateOrPresetFilterActive || triggerTypeFilter !== "all"
  const isManualFilter = triggerTypeFilter === "manual"

  // Reset name sort if user leaves manual filter tab
  useEffect(() => {
    if (!isManualFilter && sortField === "name") {
      setSortField("date")
    }
  }, [isManualFilter, sortField])

  // Automatically keep activeCheckpointId synchronized when currently selected checkpoint is filtered out
  useEffect(() => {
    if (filteredCheckpoints.length > 0 && activeCheckpointId !== null) {
      if (!filteredCheckpoints.some((c) => c.id === activeCheckpointId)) {
        setActiveCheckpointId(filteredCheckpoints[0].id)
      }
    }
  }, [filteredCheckpoints, activeCheckpointId])

  // Clear telemetry buffers when activeCheckpointId is deselected
  useEffect(() => {
    if (!isLive && activeCheckpointId === null) {
      setFftData(null)
      setFftDataX(null)
      setFftDataY(null)
      setFftDataZ(null)
      setTimeData(null)
    }
  }, [isLive, activeCheckpointId])

  useEffect(() => {
    setManualHarmonicFreq(null)
    manualHarmonicFreqRef.current = null
  }, [activeCheckpointId, isLive])

  const resetFilters = useCallback(() => {
    const range = getOneMonthAgoRange()
    setTimestampFilterPreset("1m")
    setStartDateFilter(range.start)
    setEndDateFilter(range.end)
    setTriggerTypeFilter("all")
  }, [getOneMonthAgoRange])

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

    // Check if checkpoint has no stored waveform chunks before querying to prevent 404 errors
    const currentBrief = briefCheckpoints.find((b) => b.id === activeCheckpointId)
    if (currentBrief && currentBrief.has_waveform === false) {
      setFftData(null)
      setFftDataX(null)
      setFftDataY(null)
      setFftDataZ(null)
      setTimeData(null)
      setError(
        `Checkpoint #${activeCheckpointId} has summary metrics, but no raw waveform burst was stored for this capture.`
      )
      setLoading(false)
      return
    }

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
                  // Only initialize slider bounds once at stream start to avoid fighting user scrub
                  if (!hasInitializedLiveSliderRef.current) {
                    sliderMinRef.current = t0
                    sliderMaxRef.current = tN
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
    hasUserPannedLiveRef.current = false
    hasInitializedLiveSliderRef.current = false
    timeCurrentXMinRef.current = null
    timeCurrentXMaxRef.current = null
    timeCurrentYMinRef.current = null
    timeCurrentYMaxRef.current = null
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
          if (showBaseline && u.series[4]) {
            u.setSeries(4, { show: true })
          }
          u.redraw()
        } catch { }
      } else if (mode === "timedomain") {
        try {
          const color = isDark ? (AXIS_THEME[selectedTimeAxis]?.dark || THEME.accent) : (AXIS_THEME[selectedTimeAxis]?.light || THEME.accentLight)
          if (u.series[1]) {
            ;(u.series[1] as any).stroke = color
            ;(u.series[1] as any).label = `${selectedTimeAxis.toUpperCase()} Waveform`
          }
          if (showBaseline && u.series[2]) {
            u.setSeries(2, { show: true })
          }
          u.redraw()
        } catch { }
      }
    }
  }, [selectedAxes, selectedTimeAxis, mode, isDark, showBaseline])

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
    fftAutoscaleYRef.current = true
    fftManualYMaxRef.current = null
    fftManualYMinRef.current = null
    cachedBaseFftRef.current = null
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
        return convertFftMagnitudes({
          frequencies: xVals,
          magnitudes: indices.map((i) => sourceFft.magnitudes[i] ?? 0),
          sourceUnit: sourceFft.unit || "accel",
          targetUnit: selectedUnit,
          amplitudeScale,
          spectrumType,
          hpCutoffFreq,
          samplingRate: sr,
          sampleCount: N,
          yScaleType,
        })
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

          yBaseVals = convertFftMagnitudes({
            frequencies: xVals,
            magnitudes: rawBaseMags,
            sourceUnit: baseFftData.unit || "accel",
            targetUnit: selectedUnit,
            amplitudeScale,
            spectrumType,
            hpCutoffFreq,
            samplingRate: baseSr,
            sampleCount: baseN,
            yScaleType,
          })

          cachedBaseFftRef.current = { cacheKey: baseKey, yBaseVals }
        }
        seriesArrays.push(yBaseVals)
      } else if (showBaseline) {
        // Safe null placeholder so uPlot series count matches data series count when baseline is loading/absent
        seriesArrays.push(new Array(xVals.length).fill(null))
      }

      const unitSuffix = formatFftUnitLabel(selectedUnit, spectrumType, amplitudeScale)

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
  chartSeriesDataRef.current = chartSeriesData

  // Active Top Peaks for Dominant Peak Markers across all selected / currently viewed axes
  const activeTopPeaks = useMemo<MultiAxisPeak[]>(() => {
    const maxCount = Math.min(10, Math.max(1, dominantPeaksCount))
    if (!chartSeriesData || !chartSeriesData.x || chartSeriesData.x.length === 0) {
      if (isLive && liveStats.dominant_frequency_hz > 0) {
        const prefAx = selectedAxis || "z"
        return [
          {
            axis: prefAx,
            seriesIdx: prefAx === "x" ? 1 : prefAx === "y" ? 2 : 3,
            rank: 1,
            freq: liveStats.dominant_frequency_hz,
            amp: 0,
            colorDark: AXIS_THEME[prefAx]?.dark || "#38bdf8",
            colorLight: AXIS_THEME[prefAx]?.light || "#0ea5e9",
          },
        ]
      }
      return []
    }

    const minFreq = hpCutoffFreq > 0 ? hpCutoffFreq : 0.0
    const peaks: MultiAxisPeak[] = []

    // Detect peaks across all axes currently selected / viewed
    const axesToCheck: { axis: AxisType; seriesIdx: number; enabled: boolean }[] = [
      { axis: "x", seriesIdx: 1, enabled: selectedAxes.x },
      { axis: "y", seriesIdx: 2, enabled: selectedAxes.y },
      { axis: "z", seriesIdx: 3, enabled: selectedAxes.z },
    ]

    for (const item of axesToCheck) {
      if (!item.enabled) continue
      const yData = chartSeriesData.series[item.seriesIdx]
      if (!yData || yData.length === 0) continue

      // Verify that this axis series contains actual valid data
      const hasData = yData.some((v) => v !== null && v > 0)
      if (!hasData) continue

      const axisPeaks = findTopPeaks({
        frequencies: chartSeriesData.x,
        magnitudes: yData,
        minFreq,
        viewMin: sliderMin,
        viewMax: sliderMax,
        maxCount,
      })

      axisPeaks.forEach((p) => {
        peaks.push({
          axis: item.axis,
          seriesIdx: item.seriesIdx,
          rank: 1,
          freq: p.freq,
          amp: p.amp,
          colorDark: AXIS_THEME[item.axis]?.dark || "#38bdf8",
          colorLight: AXIS_THEME[item.axis]?.light || "#0ea5e9",
        })
      })
    }

    // If no peaks found from selectedAxes (e.g. all unchecked or empty), fallback to chartSeriesData.y
    if (peaks.length === 0 && chartSeriesData.y) {
      const fallbackPeaks = findTopPeaks({
        frequencies: chartSeriesData.x,
        magnitudes: chartSeriesData.y,
        minFreq,
        viewMin: sliderMin,
        viewMax: sliderMax,
        maxCount,
      })
      const prefAx = selectedAxis || "z"
      fallbackPeaks.forEach((p) => {
        peaks.push({
          axis: prefAx,
          seriesIdx: prefAx === "x" ? 1 : prefAx === "y" ? 2 : 3,
          rank: 1,
          freq: p.freq,
          amp: p.amp,
          colorDark: AXIS_THEME[prefAx]?.dark || "#38bdf8",
          colorLight: AXIS_THEME[prefAx]?.light || "#0ea5e9",
        })
      })
    }

    // Sort all candidate peaks across all active axes descending by amplitude
    peaks.sort((a, b) => b.amp - a.amp)

    // Enforce strictly maxCount peaks overall across all axes combined (e.g. exactly 3 total)
    const topPeaksOverall = peaks.slice(0, maxCount)

    // Assign global ranks across all axes (#1, #2, #3...)
    topPeaksOverall.forEach((p, idx) => {
      p.rank = idx + 1
    })

    return topPeaksOverall
  }, [
    chartSeriesData,
    selectedAxes,
    selectedAxis,
    sliderMin,
    sliderMax,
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
    hasUserPannedLiveRef.current = false
    fftAutoscaleYRef.current = true
    fftManualYMaxRef.current = null
    fftManualYMinRef.current = null
    if (isLiveRef.current) {
      hasInitializedLiveSliderRef.current = false
    }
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

            if (isSliding1XRef.current) {
              if (tt) tt.style.display = "none"
              if (dot) dot.style.display = "none"
              return
            }

            // Interactive 1X cursor & badge hover detection with immediate visual line highlight
            if (annotationsStateRef.current.showDominant && (mode === "fft" || mode === "defects")) {
              const domF = manualHarmonicFreqRef.current ?? (annotationsStateRef.current.dominantFreq || 0)
              if (domF > 0 && left != null && top != null && left >= 0 && top >= 0) {
                const xInOver = u.valToPos(domF, "x")
                const hz = harmonic1XHitZoneRef.current
                const isNearLine = Math.abs(left - xInOver) <= 9 && top >= 0 && top <= u.bbox.height
                const isNearBadge = Boolean(
                  hz &&
                  left >= hz.left - u.bbox.left - 4 &&
                  left <= hz.right - u.bbox.left + 4 &&
                  top >= hz.top - u.bbox.top - 4 &&
                  top <= hz.bottom - u.bbox.top + 4
                )
                const isNear = isNearLine || isNearBadge
                if (isNear !== isHovering1XRef.current) {
                  isHovering1XRef.current = isNear
                  u.redraw()
                }
                if (isNear) {
                  u.over.style.cursor = "ew-resize"
                  if (chartContainerRef.current) chartContainerRef.current.style.cursor = "ew-resize"
                } else if (!isSliding1XRef.current) {
                  u.over.style.cursor = "none"
                  if (chartContainerRef.current) chartContainerRef.current.style.cursor = "grab"
                }
              } else if (isHovering1XRef.current) {
                isHovering1XRef.current = false
                u.redraw()
              }
            } else if (isHovering1XRef.current) {
              isHovering1XRef.current = false
              u.redraw()
            }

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
      // Shared top marker dynamic slot allocator to prevent horizontal badge overlap across harmonics and defects
      interface TopBadgeSlot {
        left: number
        right: number
        top: number
        bottom: number
      }
      const occupiedTopSlots: TopBadgeSlot[] = []

      const allocateTopY = (u: uPlot, left: number, right: number, badgeHeight: number): number => {
        let targetY = u.bbox.top + 2
        const maxAttempts = 6
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const collidingSlot = occupiedTopSlots.find(
            (slot) =>
              !(right + 6 < slot.left || left - 6 > slot.right) &&
              !(targetY + badgeHeight < slot.top || targetY > slot.bottom)
          )
          if (!collidingSlot) {
            occupiedTopSlots.push({ left, right, top: targetY, bottom: targetY + badgeHeight })
            return targetY
          }
          targetY = collidingSlot.bottom + 3
          if (targetY + badgeHeight > u.bbox.top + u.bbox.height - 10) {
            break
          }
        }
        occupiedTopSlots.push({ left, right, top: targetY, bottom: targetY + badgeHeight })
        return targetY
      }

      return {
        hooks: {
          drawClear: () => {
            occupiedTopSlots.length = 0
          },
          // Placed in drawAxes hook so harmonic lines and chips render BEHIND the XYZ series plots
          drawAxes: (u: uPlot) => {
            const { ctx } = u
            if (!ctx) return

            const st = annotationsStateRef.current

            // 2. Dominant Frequency & Harmonic Cursors (1X .. 10X) - Solid White Hairlines & Chips Placed BEHIND XYZ Plots (NO shadows)
            const domFreq =
              manualHarmonicFreqRef.current ??
              (st.dominantFreq || st.fftData?.dominant_frequency_hz || 0)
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

                  const isFundamental = order === 1
                  const isHoveredOrSliding = isFundamental && (isHovering1XRef.current || isSliding1XRef.current)
                  const crispX = Math.round(xPos) + 0.5
                  ctx.setLineDash([])

                  if (isHoveredOrSliding) {
                    // Highlighted 1X line in white/silver when cursor is hovering or dragging
                    // 1. Soft Aura Glow (5.0px)
                    ctx.beginPath()
                    ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.28)" : "rgba(15, 23, 42, 0.25)"
                    ctx.lineWidth = 5.0
                    ctx.moveTo(crispX, u.bbox.top)
                    ctx.lineTo(crispX, u.bbox.top + u.bbox.height)
                    ctx.stroke()

                    // 2. Backing halo (3.0px)
                    ctx.beginPath()
                    ctx.strokeStyle = isDark ? "rgba(0, 0, 0, 0.90)" : "rgba(15, 23, 42, 0.75)"
                    ctx.lineWidth = 3.0
                    ctx.moveTo(crispX, u.bbox.top)
                    ctx.lineTo(crispX, u.bbox.top + u.bbox.height)
                    ctx.stroke()

                    // 3. Foreground Line (1.8px, crisp bright line)
                    ctx.beginPath()
                    ctx.strokeStyle = isDark ? "#ffffff" : "#0f172a"
                    ctx.lineWidth = 1.8
                    ctx.moveTo(crispX, u.bbox.top)
                    ctx.lineTo(crispX, u.bbox.top + u.bbox.height)
                    ctx.stroke()
                  } else {
                    // Standard backing halo for contrast against dark or light background
                    ctx.beginPath()
                    ctx.strokeStyle = isDark ? "rgba(0, 0, 0, 0.80)" : "rgba(15, 23, 42, 0.40)"
                    ctx.lineWidth = isFundamental ? 2.8 : 2.2
                    ctx.moveTo(crispX, u.bbox.top)
                    ctx.lineTo(crispX, u.bbox.top + u.bbox.height)
                    ctx.stroke()

                    // Standard foreground silver/white line (clear and distinct, balanced contrast)
                    const harmonicLineColor = isDark
                      ? (isFundamental ? "rgba(244, 244, 245, 0.75)" : "rgba(228, 228, 231, 0.48)")
                      : (isFundamental ? "rgba(15, 23, 42, 0.75)" : "rgba(15, 23, 42, 0.48)")
                    ctx.beginPath()
                    ctx.strokeStyle = harmonicLineColor
                    ctx.lineWidth = isFundamental ? 1.35 : 1.0
                    ctx.moveTo(crispX, u.bbox.top)
                    ctx.lineTo(crispX, u.bbox.top + u.bbox.height)
                    ctx.stroke()
                  }

                  // 3. Precision Callout Pin Badge in White (Vertical stack for active axes across all orders, NO shadows)
                  const labelPrefix = `${order}X`
                  const freqFormatted = hFreq >= 1000 ? `${(hFreq / 1000).toFixed(2)}k` : hFreq.toFixed(1)
                  const labelFreq = `${freqFormatted} Hz`
                  const labelSep = " · "
                  const unitLabel = st.selectedUnit === "vel" ? "mm/s" : st.selectedUnit === "disp" ? "µm" : "g"

                  // Collect active axes values for all orders
                  const freqs = u.data[0] as number[] | undefined
                  const activeAxesItems: { label: string; valStr: string; color: string }[] = []
                  if (freqs && freqs.length > 0) {
                    let low = 0
                    let high = freqs.length - 1
                    while (low <= high) {
                      const mid = (low + high) >> 1
                      if (freqs[mid] < hFreq) low = mid + 1
                      else if (freqs[mid] > hFreq) high = mid - 1
                      else {
                        low = mid
                        break
                      }
                    }
                    const idx = Math.max(0, Math.min(freqs.length - 1, low))

                    const formatAxisVal = (v: number | null | undefined) => {
                      if (v == null || !isFinite(v)) return "—"
                      if (v >= 100) return v.toFixed(1)
                      if (v >= 1) return v.toFixed(3)
                      if (v >= 0.0001) return v.toFixed(4)
                      if (v > 0) return v.toExponential(2)
                      return "0"
                    }

                    const axisConfigs: { key: AxisType; seriesIdx: number }[] = [
                      { key: "x", seriesIdx: 1 },
                      { key: "y", seriesIdx: 2 },
                      { key: "z", seriesIdx: 3 },
                    ]

                    axisConfigs.forEach(({ key, seriesIdx }) => {
                      if (selectedAxesRef.current[key] && u.data[seriesIdx]) {
                        const rawVal = u.data[seriesIdx][idx]
                        activeAxesItems.push({
                          label: key.toUpperCase(),
                          valStr: formatAxisVal(rawVal),
                          color: isDark ? AXIS_THEME[key].dark : AXIS_THEME[key].light,
                        })
                      }
                    })
                  }

                  // Measure dimensions for vertical layout
                  ctx.font = "bold 9.5px 'Noto Sans Mono', monospace"
                  const pfxW = ctx.measureText(labelPrefix).width
                  ctx.font = "500 9.5px 'Noto Sans Mono', monospace"
                  const sepW = ctx.measureText(labelSep).width
                  const freqW = ctx.measureText(labelFreq).width
                  const headerW = pfxW + sepW + freqW

                  let maxRowW = headerW
                  if (activeAxesItems.length > 0) {
                    ctx.font = "500 9px 'Noto Sans Mono', monospace"
                    const colonW = ctx.measureText(": ").width
                    ctx.font = "400 8.5px 'Noto Sans Mono', monospace"
                    const unitW = ctx.measureText(` ${unitLabel}`).width

                    activeAxesItems.forEach((item) => {
                      ctx.font = "bold 9px 'Noto Sans Mono', monospace"
                      const itemLblW = ctx.measureText(item.label).width
                      ctx.font = "600 9px 'Noto Sans Mono', monospace"
                      const valW = ctx.measureText(item.valStr).width
                      const rowW = itemLblW + colonW + valW + unitW
                      if (rowW > maxRowW) maxRowW = rowW
                    })
                  }

                  const padH = 6
                  const bw = Math.round(maxRowW + padH * 2)

                  const padTop = 3.5
                  const headerH = 12
                  const dividerSpacing = activeAxesItems.length > 0 ? 3 : 0
                  const rowH = 12
                  const padBottom = 3.5
                  const bh = Math.round(
                    padTop + headerH + dividerSpacing + (activeAxesItems.length * rowH) + padBottom
                  )
                  const radius = 3

                  let bx = xPos - bw / 2
                  if (bx < u.bbox.left + 2) bx = u.bbox.left + 2
                  if (bx + bw > u.bbox.left + u.bbox.width - 2) bx = u.bbox.left + u.bbox.width - bw - 2

                  const by = allocateTopY(u, bx, bx + bw, bh)

                  if (isFundamental) {
                    harmonic1XHitZoneRef.current = {
                      left: bx,
                      right: bx + bw,
                      top: by,
                      bottom: by + bh + 4,
                      lineX: crispX,
                      freq: hFreq,
                    }
                  }

                  // Badge container in Dark Zinc - NO shadows behind chips
                  ctx.shadowColor = "transparent"
                  ctx.shadowBlur = 0
                  ctx.shadowOffsetY = 0

                  const chipBorderColor = isDark
                    ? (isFundamental ? "rgba(255, 255, 255, 0.38)" : "rgba(255, 255, 255, 0.24)")
                    : (isFundamental ? "rgba(15, 23, 42, 0.38)" : "rgba(15, 23, 42, 0.24)")

                  ctx.fillStyle = isDark ? "rgba(20, 20, 24, 0.94)" : "rgba(250, 250, 250, 0.96)"
                  ctx.strokeStyle = chipBorderColor
                  ctx.lineWidth = 1.0

                  ctx.beginPath()
                  if (ctx.roundRect) {
                    ctx.roundRect(bx, by, bw, bh, radius)
                  } else {
                    ctx.rect(bx, by, bw, bh)
                  }
                  ctx.fill()
                  ctx.stroke()

                  // Downward Pointer Caret (▼) pointing directly at xPos (NO shadow)
                  const caretX = Math.max(bx + 6, Math.min(bx + bw - 6, xPos))
                  ctx.beginPath()
                  ctx.moveTo(caretX - 3.5, by + bh)
                  ctx.lineTo(caretX + 3.5, by + bh)
                  ctx.lineTo(caretX, by + bh + 3.5)
                  ctx.closePath()
                  ctx.fillStyle = isDark ? "rgba(20, 20, 24, 0.94)" : "rgba(250, 250, 250, 0.96)"
                  ctx.fill()
                  ctx.strokeStyle = chipBorderColor
                  ctx.stroke()

                  // Render Badge Text: 1. Header (Order in soft silver + Freq in secondary zinc)
                  const headerY = by + padTop + headerH / 2
                  let curX = bx + padH
                  ctx.textBaseline = "middle"
                  ctx.textAlign = "left"

                  // Tag prefix in Crisp Zinc/Silver
                  ctx.font = "bold 9.5px 'Noto Sans Mono', monospace"
                  ctx.fillStyle = isDark ? "#fafafa" : "#0f172a"
                  ctx.fillText(labelPrefix, curX, headerY)
                  curX += pfxW

                  // Separator
                  ctx.font = "500 9.5px 'Noto Sans Mono', monospace"
                  ctx.fillStyle = isDark ? "#71717a" : "#94a3b8"
                  ctx.fillText(labelSep, curX, headerY)
                  curX += sepW

                  // Frequency in Clear Zinc
                  ctx.font = "600 9.5px 'Noto Sans Mono', monospace"
                  ctx.fillStyle = isDark ? "#d4d4d8" : "#334155"
                  ctx.fillText(labelFreq, curX, headerY)

                  // 2. Subtle Divider & Vertical Axis Rows (All Orders)
                  if (activeAxesItems.length > 0) {
                    const divY = Math.round(by + padTop + headerH + 1) + 0.5
                    ctx.beginPath()
                    ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.12)"
                    ctx.lineWidth = 0.8
                    ctx.moveTo(bx + 4, divY)
                    ctx.lineTo(bx + bw - 4, divY)
                    ctx.stroke()

                    const startRowY = by + padTop + headerH + dividerSpacing + 1
                    activeAxesItems.forEach((item, rIdx) => {
                      const rowCenterY = startRowY + rIdx * rowH + rowH / 2
                      let rX = bx + padH

                      // Axis letter (X / Y / Z in bold axis color)
                      ctx.font = "bold 9px 'Noto Sans Mono', monospace"
                      ctx.fillStyle = item.color
                      ctx.fillText(item.label, rX, rowCenterY)
                      rX += ctx.measureText(item.label).width

                      // Colon separator
                      ctx.font = "500 9px 'Noto Sans Mono', monospace"
                      ctx.fillStyle = isDark ? "#71717a" : "#94a3b8"
                      ctx.fillText(":", rX, rowCenterY)
                      rX += ctx.measureText(": ").width

                      // Value in crisp tabular monospace (White in dark mode)
                      ctx.font = "600 9px 'Noto Sans Mono', monospace"
                      ctx.fillStyle = isDark ? "#ffffff" : "#0f172a"
                      ctx.fillText(item.valStr, rX, rowCenterY)
                      rX += ctx.measureText(item.valStr).width

                      // Unit suffix in muted tone
                      ctx.font = "400 8.5px 'Noto Sans Mono', monospace"
                      ctx.fillStyle = isDark ? "#a1a1aa" : "#64748b"
                      ctx.fillText(` ${unitLabel}`, rX, rowCenterY)
                    })
                  }

                  ctx.restore()
                }
              }
            }
          },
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

              // Fallback series index if not specified
              const prefAxis = selectedAxisRef.current || "z"
              const prefIdx = prefAxis === "x" ? 1 : prefAxis === "y" ? 2 : 3
              const defaultSeriesIdx = (prefIdx === 1 && selectedAxesRef.current.x)
                ? 1
                : (prefIdx === 2 && selectedAxesRef.current.y)
                  ? 2
                  : (prefIdx === 3 && selectedAxesRef.current.z)
                    ? 3
                    : selectedAxesRef.current.z ? 3 : selectedAxesRef.current.x ? 1 : selectedAxesRef.current.y ? 2 : prefIdx

              const fallbackYData = (u.data[defaultSeriesIdx] as (number | null)[] | undefined) || (u.data[1] as (number | null)[] | undefined)

              if (xData && xData.length > 0) {
                const placedBadges: { x: number; y: number; w: number; h: number }[] = []

                // Enforce strictly at most dominantPeaksCount peaks overall across all axes
                const peaksToPlot = st.activeTopPeaks.slice(
                  0,
                  Math.min(10, Math.max(1, st.dominantPeaksCount))
                )

                peaksToPlot.forEach((peak) => {
                  if (peak.freq == null || isNaN(peak.freq)) return

                  // Verify that the axis of this peak is currently visible / selected
                  if (selectedAxesRef.current && !selectedAxesRef.current[peak.axis]) return

                  const targetSeriesIdx = peak.seriesIdx ?? (peak.axis === "x" ? 1 : peak.axis === "y" ? 2 : 3)
                  const targetYData = (u.data[targetSeriesIdx] as (number | null)[] | undefined) || fallbackYData
                  if (!targetYData || targetYData.length === 0) return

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

                  // Search small neighborhood around bestIdx on targetYData to land on true local maximum apex
                  const searchStart = Math.max(0, bestIdx - 3)
                  const searchEnd = Math.min(xData.length - 1, bestIdx + 3)
                  let apexIdx = bestIdx
                  let maxVal = targetYData[bestIdx] ?? -Infinity
                  for (let s = searchStart; s <= searchEnd; s++) {
                    const val = targetYData[s] ?? -Infinity
                    if (val > maxVal) {
                      maxVal = val
                      apexIdx = s
                    }
                  }

                  const curveX = xData[apexIdx]
                  const curveY = targetYData[apexIdx]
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

                    const axisColor = isDark
                      ? (peak.colorDark || AXIS_THEME[peak.axis]?.dark || "#38bdf8")
                      : (peak.colorLight || AXIS_THEME[peak.axis]?.light || "#0ea5e9")
                    const shadowColor = isDark ? "rgba(0, 0, 0, 0.85)" : "rgba(255, 255, 255, 0.95)"
                    const arm = 3.5

                    // High-contrast outline so cross mark pops over any colored spectrum trace
                    ctx.beginPath()
                    ctx.strokeStyle = shadowColor
                    ctx.lineWidth = 2.4
                    ctx.lineCap = "round"
                    ctx.moveTo(xPos - arm, yPos - arm)
                    ctx.lineTo(xPos + arm, yPos + arm)
                    ctx.moveTo(xPos + arm, yPos - arm)
                    ctx.lineTo(xPos - arm, yPos + arm)
                    ctx.stroke()

                    // Crisp foreground cross in axis color
                    ctx.beginPath()
                    ctx.strokeStyle = axisColor
                    ctx.lineWidth = 1.3
                    ctx.lineCap = "round"
                    ctx.moveTo(xPos - arm, yPos - arm)
                    ctx.lineTo(xPos + arm, yPos + arm)
                    ctx.moveTo(xPos + arm, yPos - arm)
                    ctx.lineTo(xPos - arm, yPos + arm)
                    ctx.stroke()

                    // Frequency & Amplitude badge next to crosshair (#1, #2... overall rank across all axes)
                    const axisTag = `${peak.axis.toUpperCase()}${peak.rank != null ? `#${peak.rank}` : ""}`
                    const freqStr = `${curveX >= 100 ? curveX.toFixed(1) : curveX.toFixed(2)} Hz`
                    const unitLabel =
                      st.unitSuffix ||
                      (st.selectedUnit === "vel" ? "mm/s" : st.selectedUnit === "disp" ? "µm" : "g")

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
                    ctx.font = "bold 9px 'Noto Sans Mono', monospace"
                    const axisWidth = ctx.measureText(axisTag).width
                    ctx.font = "500 9px 'Noto Sans Mono', monospace"
                    const sepStr = " · "
                    const sepWidth = ctx.measureText(sepStr).width
                    const freqWidth = ctx.measureText(freqStr).width
                    const ampWidth = ctx.measureText(ampStr).width
                    const totalTextWidth = axisWidth + sepWidth * 2 + freqWidth + ampWidth

                    const padH = 4
                    const badgeW = totalTextWidth + padH * 2
                    const badgeH = 14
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

                    // Collision avoidance with previously placed badges
                    for (const placed of placedBadges) {
                      const overlaps = !(
                        badgeX + badgeW < placed.x ||
                        badgeX > placed.x + placed.w ||
                        badgeY + badgeH < placed.y ||
                        badgeY > placed.y + placed.h
                      )
                      if (overlaps) {
                        if (placed.y - badgeH - 2 >= u.bbox.top + 2) {
                          badgeY = placed.y - badgeH - 2
                        } else if (placed.y + placed.h + 2 + badgeH <= u.bbox.top + u.bbox.height - 2) {
                          badgeY = placed.y + placed.h + 2
                        } else if (badgeX === xPos + arm + 4 && xPos - arm - 4 - badgeW >= u.bbox.left + 2) {
                          badgeX = xPos - arm - 4 - badgeW
                        }
                      }
                    }

                    placedBadges.push({ x: badgeX, y: badgeY, w: badgeW, h: badgeH })

                    // Background pill
                    ctx.fillStyle = isDark ? "rgba(13, 14, 18, 0.92)" : "rgba(255, 255, 255, 0.95)"
                    ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(15, 23, 42, 0.16)"
                    ctx.lineWidth = 0.8
                    ctx.beginPath()
                    if (ctx.roundRect) {
                      ctx.roundRect(badgeX, badgeY, badgeW, badgeH, radius)
                    } else {
                      ctx.rect(badgeX, badgeY, badgeW, badgeH)
                    }
                    ctx.fill()
                    ctx.stroke()

                    // Render text: Axis tag in bold axisColor, Frequency in neutral tone, Amplitude in axisColor
                    const textY = badgeY + badgeH / 2 + 0.5
                    let curX = badgeX + padH
                    ctx.textBaseline = "middle"
                    ctx.textAlign = "left"

                    // Axis Tag (X1, Y1, Z1...)
                    ctx.font = "bold 9px 'Noto Sans Mono', monospace"
                    ctx.fillStyle = axisColor
                    ctx.fillText(axisTag, curX, textY)
                    curX += axisWidth

                    // Separator 1
                    ctx.font = "500 9px 'Noto Sans Mono', monospace"
                    ctx.fillStyle = isDark ? "#64748b" : "#94a3b8"
                    ctx.fillText(sepStr, curX, textY)
                    curX += sepWidth

                    // Frequency
                    ctx.fillStyle = isDark ? "#cbd5e1" : "#475569"
                    ctx.fillText(freqStr, curX, textY)
                    curX += freqWidth

                    // Separator 2
                    ctx.font = "500 9px 'Noto Sans Mono', monospace"
                    ctx.fillStyle = isDark ? "#64748b" : "#94a3b8"
                    ctx.fillText(sepStr, curX, textY)
                    curX += sepWidth

                    // Amplitude (g level) in axis color
                    ctx.fillStyle = axisColor
                    ctx.font = "600 9px 'Noto Sans Mono', monospace"
                    ctx.fillText(ampStr, curX, textY)

                    ctx.restore()
                  }
                })
              }
            }

            // 3. Bearing Defect Lines (BPFO, BPFI, BSF, FTF) - High-Visibility Solid Common-Color Lines & Badges
            if (
              st.showDefects &&
              st.currentDefectFreqs &&
              (st.mode === "fft" || st.mode === "defects")
            ) {
              // Unified Common Theme Color for all Bearing Defect Markers (Crisp Electric Violet/Purple)
              const commonDefectColor = isDark ? "#c084fc" : "#9333ea"
              const commonDefectMuted = isDark ? "rgba(192, 132, 252, 0.75)" : "rgba(147, 51, 234, 0.75)"

              const defectsList = [
                {
                  key: "BPFO",
                  freq: st.currentDefectFreqs.bpfo_hz,
                  orders: st.currentDefectFreqs.bpfo_orders,
                  enabled: st.faultBPFO,
                },
                {
                  key: "BPFI",
                  freq: st.currentDefectFreqs.bpfi_hz,
                  orders: st.currentDefectFreqs.bpfi_orders,
                  enabled: st.faultBPFI,
                },
                {
                  key: "BSF",
                  freq: st.currentDefectFreqs.bsf_hz,
                  orders: st.currentDefectFreqs.bsf_orders,
                  enabled: st.faultBSF,
                },
                {
                  key: "FTF",
                  freq: st.currentDefectFreqs.ftf_hz,
                  orders: st.currentDefectFreqs.ftf_orders,
                  enabled: st.faultFTF,
                },
              ]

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

                    const isFundamental = ord === 1
                    const crispX = Math.round(xPos) + 0.5
                    ctx.setLineDash([])

                    // 1. High-contrast dark shadow / backing halo so defect line pops over any spectrum trace
                    ctx.beginPath()
                    ctx.strokeStyle = isDark ? "rgba(0, 0, 0, 0.85)" : "rgba(255, 255, 255, 0.90)"
                    ctx.lineWidth = isFundamental ? 2.8 : 2.2
                    ctx.moveTo(crispX, u.bbox.top)
                    ctx.lineTo(crispX, u.bbox.top + u.bbox.height)
                    ctx.stroke()

                    // 2. Foreground Solid Common-Color Defect Line
                    const defectLineColor = isFundamental ? commonDefectColor : commonDefectMuted
                    ctx.beginPath()
                    ctx.strokeStyle = defectLineColor
                    ctx.lineWidth = isFundamental ? 1.4 : 1.0
                    ctx.moveTo(crispX, u.bbox.top)
                    ctx.lineTo(crispX, u.bbox.top + u.bbox.height)
                    ctx.stroke()

                    // 3. Precision Callout Pin Badge
                    const labelPrefix = isFundamental ? item.key : `${ord}×${item.key}`
                    const freqFormatted = targetFreq >= 1000 ? `${(targetFreq / 1000).toFixed(2)}k` : targetFreq.toFixed(1)
                    const labelFreq = `${freqFormatted} Hz`
                    const labelSep = " · "

                    ctx.font = "bold 9.5px 'Noto Sans Mono', monospace"
                    const pfxW = ctx.measureText(labelPrefix).width
                    ctx.font = "500 9.5px 'Noto Sans Mono', monospace"
                    const sepW = ctx.measureText(labelSep).width
                    const freqW = ctx.measureText(labelFreq).width

                    const totalTextW = pfxW + sepW + freqW
                    const padH = 6
                    const bw = totalTextW + padH * 2
                    const bh = 16
                    const radius = 3

                    let bx = xPos - bw / 2
                    if (bx < u.bbox.left + 2) bx = u.bbox.left + 2
                    if (bx + bw > u.bbox.left + u.bbox.width - 2) bx = u.bbox.left + u.bbox.width - bw - 2

                    const by = allocateTopY(u, bx, bx + bw, bh)

                    // Badge container with prominent border and subtle drop-shadow
                    ctx.shadowColor = isDark ? "rgba(0, 0, 0, 0.6)" : "rgba(0, 0, 0, 0.15)"
                    ctx.shadowBlur = 4
                    ctx.shadowOffsetY = 1

                    ctx.fillStyle = isDark ? "#18181b" : "#ffffff"
                    ctx.strokeStyle = isFundamental ? commonDefectColor : commonDefectMuted
                    ctx.lineWidth = 1.0

                    ctx.beginPath()
                    if (ctx.roundRect) {
                      ctx.roundRect(bx, by, bw, bh, radius)
                    } else {
                      ctx.rect(bx, by, bw, bh)
                    }
                    ctx.fill()
                    ctx.stroke()

                    // Downward Pointer Caret (▼) pointing directly at xPos
                    const caretX = Math.max(bx + 6, Math.min(bx + bw - 6, xPos))
                    ctx.beginPath()
                    ctx.moveTo(caretX - 3.5, by + bh)
                    ctx.lineTo(caretX + 3.5, by + bh)
                    ctx.lineTo(caretX, by + bh + 3.5)
                    ctx.closePath()
                    ctx.fillStyle = isDark ? "#18181b" : "#ffffff"
                    ctx.fill()
                    ctx.strokeStyle = isFundamental ? commonDefectColor : commonDefectMuted
                    ctx.stroke()

                    ctx.shadowColor = "transparent"

                    // Render Badge Text
                    const textY = by + bh / 2 + 0.5
                    let curX = bx + padH
                    ctx.textBaseline = "middle"
                    ctx.textAlign = "left"

                    // Defect Key in common defect color
                    ctx.font = "bold 9.5px 'Noto Sans Mono', monospace"
                    ctx.fillStyle = commonDefectColor
                    ctx.fillText(labelPrefix, curX, textY)
                    curX += pfxW

                    // Separator
                    ctx.font = "500 9.5px 'Noto Sans Mono', monospace"
                    ctx.fillStyle = isDark ? "#71717a" : "#a1a1aa"
                    ctx.fillText(labelSep, curX, textY)
                    curX += sepW

                    // Frequency in High-Contrast White / Slate
                    ctx.font = "600 9.5px 'Noto Sans Mono', monospace"
                    ctx.fillStyle = isDark ? "#f4f4f5" : "#18181b"
                    ctx.fillText(labelFreq, curX, textY)

                    ctx.restore()
                  }
                })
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
      padding: [14, 60, 4, 0],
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

            let curYMax = -Infinity
            let curYMin = Infinity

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

            if (!isFinite(curYMax) || curYMax <= 0) {
              curYMax = max > 0 && isFinite(max) ? max : 1.0
            }
            if (!isFinite(curYMin) || curYMin <= 0) {
              curYMin = min > 0 && isFinite(min) ? min : 0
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
              width: isDark ? 0.75 : 0.6,
              show: true,
            },
          ]
          : []),
      ] : [
        {}, // X axis (time)
        {
          label: `${selectedTimeAxis.toUpperCase()} Waveform`,
          stroke: isDark ? (AXIS_THEME[selectedTimeAxis]?.dark || THEME.accent) : (AXIS_THEME[selectedTimeAxis]?.light || THEME.accentLight),
          width: isDark ? 0.75 : 0.6,
          show: true,
        },
        ...(showBaseline
          ? [
            {
              label: "Baseline Waveform",
              stroke: isDark ? THEME.baseline : THEME.baselineLight,
              width: isDark ? 0.75 : 0.6,
              show: true,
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
        const curData = chartSeriesDataRef.current
        if (curData?.series && curData.series.length > 0) {
          let sData = curData.series
          if (mode === "fft" || mode === "defects") {
            if (showBaseline && sData.length === 4) {
              sData = [...sData, new Array(sData[0]?.length || 0).fill(null)]
            }
          } else {
            if (showBaseline && sData.length === 2) {
              sData = [...sData, new Array(sData[0]?.length || 0).fill(null)]
            }
          }
          uplotInstanceRef.current.setData(sData as any, false)
        }
        if (showBaseline) {
          if ((mode === "fft" || mode === "defects") && uplotInstanceRef.current.series[4]) {
            uplotInstanceRef.current.setSeries(4, { show: true })
          } else if (mode === "timedomain" && uplotInstanceRef.current.series[2]) {
            uplotInstanceRef.current.setSeries(2, { show: true })
          }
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

    if (isLiveRef.current) {
      // Go Live Mode: preserve scales smoothly without snapping or jitter
      if (isChartDraggingRef.current) {
        // User is actively dragging - load new frame data without resetting or overriding scales
        u.setData(sData as any, false)
        u.setScale("x", { min: sliderMinRef.current, max: sliderMaxRef.current })
        if (fftManualYMaxRef.current != null) {
          u.setScale("y", { min: fftManualYMinRef.current ?? 0, max: fftManualYMaxRef.current })
        }
        u.redraw()
        return
      }

      // Live streaming frame arrival (not dragging):
      // Only reset scales if the user has NOT panned and autoscale is active
      const shouldReset = !hasUserPannedLiveRef.current && fftAutoscaleYRef.current && fftManualYMaxRef.current == null
      u.setData(sData as any, shouldReset)
      if (sliderMaxRef.current > sliderMinRef.current) {
        u.setScale("x", { min: sliderMinRef.current, max: sliderMaxRef.current })
      }
      if (!fftAutoscaleYRef.current && fftManualYMaxRef.current != null) {
        u.setScale("y", { min: fftManualYMinRef.current ?? 0, max: fftManualYMaxRef.current })
      }
      if (showBaseline) {
        if ((mode === "fft" || mode === "defects") && u.series[4]) {
          u.setSeries(4, { show: true })
        } else if (mode === "timedomain" && u.series[2]) {
          u.setSeries(2, { show: true })
        }
      }
      u.redraw()
      return
    }

    // Standard Non-Live (Historical / Checkpoint) Mode: Original Behavior Preserved
    const resetScales = fftAutoscaleYRef.current || fftManualYMaxRef.current == null
    u.setData(sData as any, resetScales)
    if (sliderMaxRef.current > sliderMinRef.current) {
      u.setScale("x", { min: sliderMinRef.current, max: sliderMaxRef.current })
    }
    if (!fftAutoscaleYRef.current && fftManualYMaxRef.current != null) {
      u.setScale("y", { min: fftManualYMinRef.current ?? 0, max: fftManualYMaxRef.current })
    }
    if (showBaseline) {
      if ((mode === "fft" || mode === "defects") && u.series[4]) {
        u.setSeries(4, { show: true })
      } else if (mode === "timedomain" && u.series[2]) {
        u.setSeries(2, { show: true })
      }
    }
    u.redraw()
  }, [chartSeriesData, showBaseline, mode])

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
        if (isLiveRef.current) {
          hasUserPannedLiveRef.current = true
          fftAutoscaleYRef.current = false
          fftManualYMinRef.current = newMin
          fftManualYMaxRef.current = newMax
        }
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
            if (isLiveRef.current) {
              hasUserPannedLiveRef.current = true
            }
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
            if (isLiveRef.current) {
              hasUserPannedLiveRef.current = true
            }
            u.setScale("x", { min: targetMin, max: targetMax })
            u.redraw()
            updateSliderDOM(targetMin, targetMax)
            setSliderMin(targetMin)
            setSliderMax(targetMax)
          }
        }
      }
    }

    const handleDblClick = (e: MouseEvent) => {
      const u = uplotInstanceRef.current
      if (u && annotationsStateRef.current.showDominant && (mode === "fft" || mode === "defects")) {
        const overRect = u.over.getBoundingClientRect()
        const mouseX = e.clientX - overRect.left
        const mouseY = e.clientY - overRect.top
        const domF = manualHarmonicFreqRef.current ?? (annotationsStateRef.current.dominantFreq || 0)
        if (domF > 0) {
          const xInOver = u.valToPos(domF, "x")
          const hz = harmonic1XHitZoneRef.current
          const isNearLine = Math.abs(mouseX - xInOver) <= 8
          const isNearBadge = Boolean(
            hz &&
            mouseX >= hz.left - u.bbox.left - 3 &&
            mouseX <= hz.right - u.bbox.left + 3 &&
            mouseY >= hz.top - u.bbox.top - 3 &&
            mouseY <= hz.bottom - u.bbox.top + 3
          )
          if (isNearLine || isNearBadge) {
            handleResetHarmonicFreq()
            return
          }
        }
      }

      handleResetSlider()
      setFftAutoscaleY(true)
      setFftManualYMax(null)
      setFftManualYMin(null)
      hasUserPannedLiveRef.current = false
      if (isLiveRef.current) {
        hasInitializedLiveSliderRef.current = false
      }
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

      if (annotationsStateRef.current.showDominant && (mode === "fft" || mode === "defects")) {
        const overRect = u.over.getBoundingClientRect()
        const mouseX = e.clientX - overRect.left
        const mouseY = e.clientY - overRect.top
        const domF = manualHarmonicFreqRef.current ?? (annotationsStateRef.current.dominantFreq || fftDataRef.current?.dominant_frequency_hz || 0)
        if (domF > 0) {
          const xInOver = u.valToPos(domF, "x")
          const hz = harmonic1XHitZoneRef.current
          const isNearLine = Math.abs(mouseX - xInOver) <= 8 && mouseY >= 0 && mouseY <= u.bbox.height
          const isNearBadge = Boolean(
            hz &&
            mouseX >= hz.left - u.bbox.left - 3 &&
            mouseX <= hz.right - u.bbox.left + 3 &&
            mouseY >= hz.top - u.bbox.top - 3 &&
            mouseY <= hz.bottom - u.bbox.top + 3
          )
          if (isNearLine || isNearBadge) {
            isSliding1XRef.current = true
            isDragging = false
            container.style.cursor = "ew-resize"
            if (u.over) u.over.style.cursor = "ew-resize"
            document.body.style.cursor = "ew-resize"
            document.body.style.userSelect = "none"
            e.preventDefault()
            e.stopPropagation()
            return
          }
        }
      }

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

      if (isLiveRef.current) {
        isChartDraggingRef.current = true
        hasUserPannedLiveRef.current = true
      }

      container.style.cursor = "grabbing"
      document.body.style.cursor = "grabbing"
      document.body.style.userSelect = "none"
    }

    const handleMouseMove = (e: MouseEvent) => {
      if (isSliding1XRef.current) {
        const u = uplotInstanceRef.current
        if (!u || !u.over) return
        const overRect = u.over.getBoundingClientRect()
        const mouseX = Math.max(0, Math.min(u.bbox.width, e.clientX - overRect.left))
        const rawFreq = u.posToVal(mouseX, "x")
        const minF = Math.max(0.5, u.scales.x?.min ?? 1)
        const maxF = u.scales.x?.max ?? 10000
        const clampedFreq = Math.max(minF, Math.min(maxF, rawFreq))
        const roundedFreq = Math.round(clampedFreq * 10) / 10

        manualHarmonicFreqRef.current = roundedFreq
        annotationsStateRef.current.dominantFreq = roundedFreq

        if (!rafId) {
          rafId = requestAnimationFrame(() => {
            rafId = null
            if (uplotInstanceRef.current) {
              uplotInstanceRef.current.redraw()
            }
          })
        }
        return
      }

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

      if (isLiveRef.current) {
        // Synchronously update bounds during drag in Go Live so incoming frames never snap
        sliderMinRef.current = currentXMin
        sliderMaxRef.current = currentXMax
        fftAutoscaleYRef.current = false
        fftManualYMinRef.current = currentYMin
        fftManualYMaxRef.current = currentYMax
        hasUserPannedLiveRef.current = true
      }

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
      if (isSliding1XRef.current) {
        isSliding1XRef.current = false
        if (rafId) {
          cancelAnimationFrame(rafId)
          rafId = null
        }
        container.style.cursor = "grab"
        if (uplotInstanceRef.current?.over) {
          uplotInstanceRef.current.over.style.cursor = "none"
        }
        document.body.style.cursor = ""
        document.body.style.userSelect = ""
        if (manualHarmonicFreqRef.current != null) {
          setManualHarmonicFreq(manualHarmonicFreqRef.current)
        }
        if (uplotInstanceRef.current) {
          uplotInstanceRef.current.redraw()
        }
        return
      }

      if (isLiveRef.current) {
        isChartDraggingRef.current = false
      }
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
          if (isLiveRef.current) {
            hasUserPannedLiveRef.current = true
            fftAutoscaleYRef.current = false
            fftManualYMinRef.current = currentYMin
            fftManualYMaxRef.current = currentYMax
          }
        }
      }
    }

    const handleMouseLeave = () => {
      if (isHovering1XRef.current) {
        isHovering1XRef.current = false
        if (uplotInstanceRef.current) {
          uplotInstanceRef.current.redraw()
        }
      }
    }

    container.style.cursor = "grab"
    container.addEventListener("mousedown", handleMouseDown)
    container.addEventListener("mouseleave", handleMouseLeave)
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
      container.removeEventListener("mouseleave", handleMouseLeave)
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseup", handleMouseUp)
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }
  }, [handleResetSlider, mode, handleResetHarmonicFreq])

  // Instant Annotations Redraw Effect (Sub-millisecond canvas redraw without recreating uPlot or shifting scales)
  useEffect(() => {
    const highestPeak = activeTopPeaks.reduce<MultiAxisPeak | null>(
      (max, p) => (p.amp > (max?.amp ?? -Infinity) ? p : max),
      activeTopPeaks[0] || null
    )
    const focusedAxisPeak = activeTopPeaks.find(
      (p) => p.axis === selectedAxis && p.rank === 1
    )
    const domFreq =
      manualHarmonicFreq ?? (
        isLive && liveStats.dominant_frequency_hz > 0
          ? liveStats.dominant_frequency_hz
          : focusedAxisPeak?.freq || highestPeak?.freq || fftData?.dominant_frequency_hz || 0
      )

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
    selectedAxis,
    selectedUnit,
    spectrumType,
    amplitudeScale,
    chartSeriesData?.unitSuffix,
    manualHarmonicFreq,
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
          show: true,
        },
        ...(showBaseline
          ? [
            {
              label: "Baseline Reference",
              stroke: isDark ? THEME.baseline : THEME.baselineLight,
              width: isDark ? 0.75 : 0.6,
              show: true,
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
    if (isLiveRef.current) {
      if (isTimeDraggingRef.current) {
        u.setData(sData as any, false)
        if (timeCurrentXMinRef.current != null && timeCurrentXMaxRef.current != null) {
          u.setScale("x", { min: timeCurrentXMinRef.current, max: timeCurrentXMaxRef.current })
        }
        if (timeCurrentYMinRef.current != null && timeCurrentYMaxRef.current != null) {
          u.setScale("y", { min: timeCurrentYMinRef.current, max: timeCurrentYMaxRef.current })
        }
        u.redraw()
        return
      }

      u.setData(sData as any, false)
      if (timeZoomRange != null) {
        u.setScale("x", { min: timeZoomRange.min, max: timeZoomRange.max })
      } else if (timeCurrentXMinRef.current != null && timeCurrentXMaxRef.current != null) {
        u.setScale("x", { min: timeCurrentXMinRef.current, max: timeCurrentXMaxRef.current })
      } else {
        const xSeries = timeSeriesChartData.series[0] as number[]
        if (xSeries && xSeries.length > 0) {
          const minX = xSeries[0] ?? 0
          const maxX = xSeries[xSeries.length - 1] ?? (timeSeriesChartData.duration || 1)
          u.setScale("x", { min: minX, max: maxX > minX ? maxX : minX + 0.001 })
        }
      }

      if (timeYScale != null) {
        u.setScale("y", { min: timeYScale.min, max: timeYScale.max })
      } else if (timeCurrentYMinRef.current != null && timeCurrentYMaxRef.current != null) {
        u.setScale("y", { min: timeCurrentYMinRef.current, max: timeCurrentYMaxRef.current })
      } else {
        const [yMin, yMax] = computeTimeDomainYRange(timeSeriesChartData.series)
        u.setScale("y", { min: yMin, max: yMax })
      }

      u.redraw()
      return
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

      if (isLiveRef.current) {
        isTimeDraggingRef.current = true
        timeCurrentXMinRef.current = currentXMin
        timeCurrentXMaxRef.current = currentXMax
        timeCurrentYMinRef.current = currentYMin
        timeCurrentYMaxRef.current = currentYMax
      }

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

      if (isLiveRef.current) {
        timeCurrentXMinRef.current = currentXMin
        timeCurrentXMaxRef.current = currentXMax
        timeCurrentYMinRef.current = currentYMin
        timeCurrentYMaxRef.current = currentYMax
      }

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
      if (isLiveRef.current) {
        isTimeDraggingRef.current = false
      }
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
      <WorkstationHeader
        leftPanelCollapsed={leftPanelCollapsed}
        onToggleLeftPanel={() => setLeftPanelCollapsed((prev) => !prev)}
        machines={machines}
        selectedMachineId={selectedMachineId}
        availableSensors={availableSensors}
        selectedMasterId={selectedMasterId}
        workstationMode={workstationMode}
        onSelectWorkstationMode={(mode) => setWorkstationMode(mode)}
        isLive={isLive}
        activeCheckpointId={activeCheckpointId}
        liveElapsedSec={liveElapsedSec}
        onToggleLive={handleToggleLive}
        showTimeSeries={showTimeSeries}
        onToggleTimeSeries={() => setShowTimeSeries((prev) => !prev)}
        showKpiBanner={showKpiBanner}
        onToggleKpiBanner={() => setShowKpiBanner((prev) => !prev)}
        trendHorizon={trendHorizon}
        onSelectTrendHorizon={setTrendHorizon}
        onRefreshTrendData={fetchTrendData}
        trendLoading={trendLoading}
        isSettingsOpen={isSettingsOpen}
        onToggleSettings={() => setIsSettingsOpen((prev) => !prev)}
        onNavigateToFleet={onNavigateToFleet}
      />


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

            {!isLive && (
              <CheckpointFilterBar
                machines={machines}
                selectedMachineId={selectedMachineId}
                onSelectMachineId={(val) => setSelectedMachineId(val)}
                availableSensors={availableSensors}
                selectedMasterId={selectedMasterId}
                onSelectMasterId={(val) => setSelectedMasterId(val)}
                currentBaseCheckpoint={currentBaseCheckpoint}
                currentCp={currentCp}
                activeCheckpointId={activeCheckpointId}
                isSettingBase={isSettingBase}
                onSetSelectedAsBase={handleSetSelectedAsBase}
                onClearBase={handleClearBase}
                isFilterOpen={isFilterOpen}
                onToggleFilterOpen={() => setIsFilterOpen((p) => !p)}
                isDateOrPresetFilterActive={isDateOrPresetFilterActive}
                timestampFilterPreset={timestampFilterPreset}
                startDateFilter={startDateFilter}
                endDateFilter={endDateFilter}
                onSelectFilterPreset={(key) => {
                  setTimestampFilterPreset(key)
                  const range = getOneMonthAgoRange()
                  if (key === "1m") {
                    setStartDateFilter(range.start)
                    setEndDateFilter(range.end)
                  } else if (key === "today") {
                    setStartDateFilter(range.end)
                    setEndDateFilter(range.end)
                  } else if (key === "latest10") {
                    setStartDateFilter("")
                    setEndDateFilter("")
                  }
                }}
                onSelectDateRange={(start, end) => {
                  setStartDateFilter(start)
                  setEndDateFilter(end)
                  const range = getOneMonthAgoRange()
                  if (start === range.start && end === range.end) {
                    setTimestampFilterPreset("1m")
                  } else if (start === range.end && end === range.end) {
                    setTimestampFilterPreset("today")
                  } else {
                    setTimestampFilterPreset("custom" as any)
                  }
                }}
                onResetDateAndPresetFilter={() => {
                  const range = getOneMonthAgoRange()
                  setTimestampFilterPreset("1m")
                  setStartDateFilter(range.start)
                  setEndDateFilter(range.end)
                }}
                checkpointsCount={checkpoints.length}
                availableDatesWithCounts={availableDatesWithCounts}
                formatTimestamp={formatTimestamp}
              />
            )}

            {!isLive ? (
              <>

                {/* Timestamps List Section */}
                <CheckpointVirtualTable
                  checkpoints={checkpoints}
                  filteredCheckpoints={filteredCheckpoints}
                  isFilterActive={isFilterActive}
                  isDeleteMode={isDeleteMode}
                  selectedDeleteIds={selectedDeleteIds}
                  isManualFilter={isManualFilter}
                  activeCheckpointId={activeCheckpointId}
                  workstationMode={workstationMode}
                  selectedWaterfallIds={selectedWaterfallIds}
                  sortField={sortField}
                  sortDirection={sortDirection}
                  virtualTotalHeight={virtualTotalHeight}
                  virtualVisibleItems={virtualVisibleItems}
                  expandedRows={expandedRows}
                  isRefreshingEntries={isRefreshingEntries}
                  selectedMasterId={selectedMasterId}
                  triggerTypeFilter={triggerTypeFilter}
                  tableScrollContainerRef={tableScrollContainerRef}
                  onTableScroll={handleTableScroll}
                  onToggleDeleteMode={() => {
                    setIsDeleteMode((prev) => {
                      if (prev) {
                        setSelectedDeleteIds(new Set())
                        setLastSelectedId(null)
                      }
                      return !prev
                    })
                  }}
                  onClearActiveCheckpoint={() => {
                    setActiveCheckpointId(null)
                    if (workstationMode === "waterfall") {
                      setSelectedWaterfallIds(new Set())
                    }
                  }}
                  onRefreshCheckpoints={refreshCheckpoints}
                  onToggleSelectAll={handleToggleSelectAll}
                  onRequestOpenDeleteModal={() => setIsDeleteDialogOpen(true)}
                  onChangeTriggerTypeFilter={(tabId) => setTriggerTypeFilter(tabId)}
                  onSortChange={(field) => {
                    if (sortField === field) {
                      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                    } else {
                      setSortField(field)
                      setSortDirection(field === "name" || field === "tag" ? "asc" : "desc")
                    }
                  }}
                  onToggleRowSelect={(id, shiftKey) => handleToggleRowSelect(id, shiftKey)}
                  onSetActiveCheckpointId={(id) => setActiveCheckpointId(id)}
                  onToggleWaterfallId={(id) => handleToggleWaterfallId(id)}
                  onToggleRowExpand={(id, e) => toggleRowExpand(id, e)}
                  formatTimestamp={formatTimestamp}
                  onSelectAllWaterfall={(select) => {
                    if (select) {
                      const withWaveform = filteredCheckpoints.filter((cp) => cp.has_waveform !== false)
                      setSelectedWaterfallIds(new Set(withWaveform.map((cp) => cp.id)))
                    } else {
                      setSelectedWaterfallIds(new Set())
                    }
                  }}
                />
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

                  <LiveCurrentMonitorPanel
                    liveStats={liveStats}
                    currentSensor={currentSensor}
                    liveStatusMsg={liveStatusMsg}
                    isCurrentNodeConnected={isCurrentNodeConnected}
                    mappedStateNodeConfig={mappedStateNodeConfig}
                    liveCurrentTelemetry={liveCurrentTelemetry}
                    isRecording={isRecording}
                    recordingElapsedSec={recordingElapsedSec}
                    dominantPeaksCount={dominantPeaksCount}
                    onChangeDominantPeaksCount={setDominantPeaksCount}
                    onStartRecording={handleStartRecording}
                    onStopRecording={handleStopRecording}
                  />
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
              <DiagnosticKpiBanner
                isOpen={showKpiBanner}
                isLive={isLive}
                currentCp={currentCp}
                isCurrentNodeConnected={isCurrentNodeConnected}
                liveCurrentTelemetry={liveCurrentTelemetry}
                mappedStateNodeConfig={mappedStateNodeConfig}
                fftData={fftData}
                timeData={timeData}
                currentDefectFreqs={currentDefectFreqs}
              />

          {/* Central Charts Stack (FFT + Resizable Divider + Waveform) */}
          <div className="flex-1 min-h-0 flex flex-col gap-1 overflow-hidden">
            {/* Main Analysis Chart Card (Flex-1 Responsive) */}
            <div className="bg-card border border-border/70 rounded-md p-2 shadow-none flex flex-col flex-1 min-h-[160px] overflow-hidden">
              {/* Workstation Toolbar */}
              <DiagnosticToolbar
                mode={mode}
                spectrumType={spectrumType}
                onToggleSpectrumType={handleToggleSpectrumType}
                selectedAxes={selectedAxes}
                selectedTimeAxis={selectedTimeAxis}
                onToggleFftAxis={handleToggleFftAxis}
                onToggleTimeAxis={handleToggleTimeAxis}
                selectedUnit={selectedUnit}
                onSelectUnit={handleSelectUnit}
                amplitudeScale={amplitudeScale}
                onSelectAmplitudeScale={setAmplitudeScale}
                showPeaks={showPeaks}
                onToggleShowPeaks={() => setShowPeaks((prev) => !prev)}
                dominantPeaksCount={dominantPeaksCount}
                onChangeDominantPeaksCount={setDominantPeaksCount}
                showDominant={showDominant}
                onToggleShowDominant={() => {
                  setShowDominant((prev) => {
                    if (prev) {
                      setManualHarmonicFreq(null)
                      manualHarmonicFreqRef.current = null
                    }
                    return !prev
                  })
                }}
                manualHarmonicFreq={manualHarmonicFreq}
                onResetHarmonicFreq={handleResetHarmonicFreq}
                harmonicOrdersCount={harmonicOrdersCount}
                showDefects={showDefects}
                onToggleShowDefects={() => setShowDefects((prev) => !prev)}
                showBaseline={showBaseline}
                onToggleShowBaseline={() => setShowBaseline((prev) => !prev)}
                baseLoading={baseLoading}
                hasBaseFftData={Boolean(baseFftData)}
                fftAutoscaleY={fftAutoscaleY}
                fftManualYMax={fftManualYMax}
                onToggleAutoscale={() => {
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
                onResetFftZoom={handleResetFftZoom}
                isDark={isDark}
              />

              {/* Canvas Plot Container (Permanently Mounted with Smooth Shimmer Overlay) */}
              <SpectrumPlotViewport
                chartContainerRef={chartContainerRef}
                loading={loading}
                error={error}
                chartSeriesData={chartSeriesData}
                briefCheckpoints={briefCheckpoints}
                activeCheckpointId={activeCheckpointId}
                onSelectCheckpoint={(id) => setActiveCheckpointId(id)}
                onRetry={fetchData}
                mode={mode}
                selectedAxis={selectedAxis}
                selectedTimeAxis={selectedTimeAxis}
              />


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
              <TimeDomainWaveformCard
                timeSeriesHeight={timeSeriesHeight}
                selectedTimeAxis={selectedTimeAxis}
                onToggleTimeAxis={handleToggleTimeAxis}
                isDark={isDark}
                timeData={timeData}
                timeYScale={timeYScale}
                onResetTimeYScale={() => {
                  setTimeYScale(null)
                  if (timeUplotInstanceRef.current) {
                    timeUplotInstanceRef.current.setScale("y", { auto: true } as any)
                  }
                }}
                timeChartContainerRef={timeChartContainerRef}
                loading={loading}
                timeZoomLoading={timeZoomLoading}
                timeSeriesChartData={timeSeriesChartData}
                activeCheckpointId={activeCheckpointId}
              />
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
          freqMin={waterfallFreqMin}
          onChangeFreqMin={setWaterfallFreqMin}
          freqMax={waterfallFreqMax}
          onChangeFreqMax={setWaterfallFreqMax}
          cutoff={waterfallFreqMax}
          onChangeCutoff={(val) => {
            setWaterfallFreqMax(val)
            setWaterfallCutoff(val)
          }}
          windowFunction={windowFunction}
          onChangeWindowFunction={setWindowFunction}
          fftLines={fftLines}
          onChangeFftLines={setFftLines}
          hpCutoffFreq={hpCutoffFreq}
          onChangeHpCutoffFreq={setHpCutoffFreq}
          spectrumType={spectrumType}
          onToggleSpectrumType={handleToggleSpectrumType}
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
          reloadTrigger={waterfallReloadTrigger}
        />
      )}
    </div>

        {/* Right Column: Professional High-Clarity Analyzer Settings Drawer */}
        <AnalyzerSettingsDrawer
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          workstationMode={workstationMode}
          applyPreset={applyPreset}
          spectrumType={spectrumType}
          onToggleSpectrumType={handleToggleSpectrumType}
          windowFunction={windowFunction}
          onChangeWindowFunction={setWindowFunction}
          fftLines={fftLines}
          onChangeFftLines={setFftLines}
          hpCutoffFreq={hpCutoffFreq}
          onChangeHpCutoffFreq={setHpCutoffFreq}
          xScaleType={xScaleType}
          onChangeXScaleType={(type) => {
            setXScaleType(type)
            if (fftData && fftData.frequencies.length > 0) {
              if (type === "linear") {
                setSliderMin(fftData.frequencies[0])
                setSliderMax(Math.min(fftData.frequencies[fftData.frequencies.length - 1], 10000))
              } else {
                const minPos = fftData.frequencies.find((f) => f > 0) || 1.0
                setSliderMin(minPos)
                setSliderMax(Math.min(fftData.frequencies[fftData.frequencies.length - 1], 10000))
              }
            }
          }}
          yScaleType={yScaleType}
          onChangeYScaleType={(type) => {
            setYScaleType(type)
            setFftAutoscaleY(true)
            setFftManualYMax(null)
            setFftManualYMin(null)
          }}
          mode={mode}
          amplitudeScale={amplitudeScale}
          onChangeAmplitudeScale={setAmplitudeScale}
          harmonicOrdersCount={harmonicOrdersCount}
          onChangeHarmonicOrdersCount={setHarmonicOrdersCount}
          manualStartSec={manualStartSec}
          onChangeManualStartSec={setManualStartSec}
          manualEndSec={manualEndSec}
          onChangeManualEndSec={setManualEndSec}
          onApplyManualZoom={handleApplyManualZoom}
          onResetTimeZoom={handleResetTimeZoom}
          trendHorizon={trendHorizon}
          onChangeTrendHorizon={setTrendHorizon}
          trendMetricMode={trendMetricMode}
          onChangeTrendMetricMode={setTrendMetricMode}
          trendScaleMode={trendScaleMode}
          onChangeTrendScaleMode={setTrendScaleMode}
          trendShowThresholds={trendShowThresholds}
          onToggleTrendThresholds={() => setTrendShowThresholds((p) => !p)}
          trendShowForecast={trendShowForecast}
          onToggleTrendForecast={() => setTrendShowForecast((p) => !p)}
          trendPoints={trendPoints}
          waterfallAxis={waterfallAxis}
          onChangeWaterfallAxis={setWaterfallAxis}
          waterfallUnit={waterfallUnit}
          onChangeWaterfallUnit={setWaterfallUnit}
          waterfallFreqMin={waterfallFreqMin}
          onChangeWaterfallFreqMin={setWaterfallFreqMin}
          waterfallFreqMax={waterfallFreqMax}
          onChangeWaterfallFreqMax={setWaterfallFreqMax}
          waterfallCutoff={waterfallFreqMax}
          onChangeWaterfallCutoff={(val) => {
            setWaterfallFreqMax(val)
            setWaterfallCutoff(val)
          }}
          waterfallStyle={waterfallStyle}
          onChangeWaterfallStyle={setWaterfallStyle}
          waterfallColormap={waterfallColormap}
          onChangeWaterfallColormap={setWaterfallColormap}
          waterfallHeightScale={waterfallHeightScale}
          onChangeWaterfallHeightScale={setWaterfallHeightScale}
          waterfallAmpScale={waterfallAmpScale}
          onChangeWaterfallAmpScale={setWaterfallAmpScale}
          waterfallCameraPreset={waterfallCameraPreset}
          onChangeWaterfallCameraPreset={setWaterfallCameraPreset}
          waterfallAutoRotate={waterfallAutoRotate}
          onToggleWaterfallAutoRotate={() => setWaterfallAutoRotate((p) => !p)}
          briefCheckpoints={briefCheckpoints}
          selectedWaterfallIds={selectedWaterfallIds}
          onSelectWaterfallIds={setSelectedWaterfallIds}
          onReloadFftCache={() => {
            setWaterfallReloadTrigger((prev) => prev + 1)
          }}
        />

        {/* Modal Prompt: Session Name on Recording Stop (Tag MAN) */}
        <SaveRecordingModal
          isOpen={showNameModal}
          recordingCheckpointId={recordingCheckpointId}
          sessionNameInput={sessionNameInput}
          isSavingName={isSavingName}
          onChangeSessionName={setSessionNameInput}
          onSave={handleSaveSessionName}
          onClose={() => {
            setShowNameModal(false)
            setSessionNameInput("")
          }}
        />

        {/* Delete Confirmation Modal */}
        <DeleteCheckpointsModal
          isOpen={isDeleteDialogOpen}
          count={selectedDeleteIds.size}
          measurementPoint={currentSensor?.measurement_point}
          deleteErrorMessage={deleteErrorMessage}
          isDeleting={isDeletingCheckpoints}
          onClose={() => {
            setIsDeleteDialogOpen(false)
            setDeleteErrorMessage(null)
          }}
          onConfirm={handleConfirmDelete}
        />
      </div>
    </div>
  )
}
