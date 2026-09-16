import React, { useState, useEffect, useRef, useMemo, useCallback } from "react"
import uPlot from "uplot"
import "uplot/dist/uPlot.min.css"
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Filter,
  GripHorizontal,
  Layers,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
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
} from "@/services/api"

interface VibrationWorkstationProps {
  machines: Machine[]
  masterTables: MasterTable[]
  initialMachineId?: number
  initialCheckpointId?: number
  onNavigateToFleet?: () => void
}

type AnalysisMode = "fft" | "timedomain" | "defects"
type VibrationUnit = "accel" | "vel" | "disp"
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
  accent: "#0ea5e9", // Technical Sky/Cyan (Current Spectrum)
  baseline: "#e11d48", // Flat Subdued Rose (Baseline Reference)
  dominant: "#38bdf8", // Subtle Sky/Cyan for dominant frequency cursor (1X)
}

export const VibrationWorkstation: React.FC<VibrationWorkstationProps> = ({
  machines,
  masterTables,
  initialMachineId,
  initialCheckpointId,
  onNavigateToFleet,
}) => {
  // Cascading Selection State
  const [selectedMachineId, setSelectedMachineId] = useState<number | null>(
    initialMachineId ?? (machines.length > 0 ? machines[0].id : null)
  )
  const [selectedMasterId, setSelectedMasterId] = useState<number | null>(null)
  const [briefCheckpoints, setBriefCheckpoints] = useState<CheckpointBrief[]>([])
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([])
  const [activeCheckpointId, setActiveCheckpointId] = useState<number | null>(initialCheckpointId ?? null)

  // Left Side Panel UI States
  const [searchFilter, setSearchFilter] = useState<string>("")
  const [sortField, setSortField] = useState<"date" | "time" | "rms">("date")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")
  const [expandedRows, setExpandedRows] = useState<Record<number, boolean>>({})
  const [isFilterOpen, setIsFilterOpen] = useState<boolean>(false)

  // Diagnostics Controls
  const [mode, setMode] = useState<AnalysisMode>("fft")
  const [selectedAxis, setSelectedAxis] = useState<AxisType>("z")
  const [selectedUnit, setSelectedUnit] = useState<VibrationUnit>("accel")
  const [showBaseline, setShowBaseline] = useState<boolean>(false)
  const [showDefects, setShowDefects] = useState<boolean>(false)
  const [showDominant, setShowDominant] = useState<boolean>(false)
  const [showTimeSeries, setShowTimeSeries] = useState<boolean>(true)
  const [isSettingBase, setIsSettingBase] = useState<boolean>(false)

  // Plot Data
  const [fftData, setFftData] = useState<FftPlotResponse | null>(null)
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
  const [amplitudeScaling, setAmplitudeScaling] = useState<"linear" | "db">("linear")
  const [xScaleType, setXScaleType] = useState<"linear" | "log">("linear")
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
  const sliderTrackRef = useRef<HTMLDivElement>(null)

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
  const amplitudeScalingRef = useRef<"linear" | "db">(amplitudeScaling)
  amplitudeScalingRef.current = amplitudeScaling
  const xScaleTypeRef = useRef<"linear" | "log">(xScaleType)
  xScaleTypeRef.current = xScaleType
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
        if (sliderMax <= sliderMin || sliderMax === 0 || sliderMax > fn * 1.5 || sliderMin < effMin) {
          setSliderMin(effMin)
          setSliderMax(fn)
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
        if (sliderMax <= sliderMin || sliderMax === 0 || sliderMax > maxT * 1.5) {
          setSliderMin(minT)
          setSliderMax(maxT)
        }
      }
    }
  }, [fftData, timeData, mode, xScaleType])

  // uPlot DOM References (Main Spectrum Chart)
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const uplotInstanceRef = useRef<uPlot | null>(null)
  const tooltipElementRef = useRef<HTMLDivElement | null>(null)

  // uPlot DOM References (Bottom Time Series Waveform Chart)
  const timeChartContainerRef = useRef<HTMLDivElement>(null)
  const timeUplotInstanceRef = useRef<uPlot | null>(null)
  const timeTooltipElementRef = useRef<HTMLDivElement | null>(null)

  // Stable tracking refs to avoid chart snapping & re-creation
  const lastModeRef = useRef<AnalysisMode>(mode)
  const lastUnitRef = useRef<VibrationUnit>(selectedUnit)
  const lastBaselineRef = useRef<boolean>(showBaseline)
  const lastTimeBaselineRef = useRef<boolean>(showBaseline)
  const lastScalingRef = useRef<"linear" | "db">(amplitudeScaling)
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
    currentDefectFreqs: any
    faultBPFO: boolean
    faultBPFI: boolean
    faultBSF: boolean
    faultFTF: boolean
    harmonicOrdersCount: number
    mode: AnalysisMode
    fftData: FftPlotResponse | null
  }>({
    showDominant,
    showDefects,
    currentDefectFreqs: null,
    faultBPFO,
    faultBPFI,
    faultBSF,
    faultFTF,
    harmonicOrdersCount,
    mode,
    fftData,
  })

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
    if (!selectedMasterId) {
      setBriefCheckpoints([])
      setCheckpoints([])
      setActiveCheckpointId(null)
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
            return briefs[0].id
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
      } else {
        setActiveCheckpointId(null)
      }
    })

    return () => {
      isMounted = false
    }
  }, [selectedMasterId, initialCheckpointId])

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

  // Filtered & Sorted Checkpoints for Left Panel Table
  const filteredCheckpoints = useMemo(() => {
    let list = [...checkpoints]
    if (searchFilter.trim()) {
      const q = searchFilter.toLowerCase().trim()
      list = list.filter((cp) => {
        const dt = formatTimestamp(cp.start)
        return (
          String(cp.id).includes(q) ||
          dt.date.toLowerCase().includes(q) ||
          dt.time.toLowerCase().includes(q) ||
          dt.full.toLowerCase().includes(q) ||
          (cp.iso_zone && cp.iso_zone.toLowerCase().includes(q))
        )
      })
    }

    list.sort((a, b) => {
      if (sortField === "date" || sortField === "time") {
        const timeA = a.start ? new Date(a.start).getTime() : 0
        const timeB = b.start ? new Date(b.start).getTime() : 0
        return sortDirection === "asc" ? timeA - timeB : timeB - timeA
      } else if (sortField === "rms") {
        const rmsA = a.accel_rms ?? a.velocity_rms ?? 0
        const rmsB = b.accel_rms ?? b.velocity_rms ?? 0
        return sortDirection === "asc" ? rmsA - rmsB : rmsB - rmsA
      }
      return 0
    })

    return list
  }, [checkpoints, searchFilter, sortField, sortDirection, formatTimestamp])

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

  const ROW_HEIGHT_COLLAPSED = 30
  const ROW_HEIGHT_EXPANDED = 88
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
    if (!activeCheckpointId) return
    setLoading(true)
    setError(null)
    setTimeZoomRange(null)

    try {
      // Fetch both FFT spectrum and Time-Domain waveform concurrently (capped at 10kHz max)
      const fftReq = api.getFftPlot(
        activeCheckpointId,
        selectedAxis,
        fftLines,
        0,
        10000,
        selectedUnit,
        windowFunction,
        hpCutoffFreq,
        amplitudeScaling
      )
      const timeReq = api.getTimeDomainPlot(activeCheckpointId, selectedAxis, 2500)

      let baseFftReq = Promise.resolve<FftPlotResponse | null>(null)
      let baseTimeReq = Promise.resolve<TimeDomainPlotResponse | null>(null)

      if (showBaseline && selectedMasterId) {
        setBaseLoading(true)
        baseFftReq = api
          .getRecentBaseFftPlot(
            selectedMasterId,
            selectedAxis,
            fftLines,
            0,
            10000,
            selectedUnit,
            windowFunction,
            hpCutoffFreq,
            amplitudeScaling
          )
          .catch(() => null)
        baseTimeReq = api
          .getRecentBaseTimeDomainPlot(selectedMasterId, selectedAxis, 2500)
          .catch(() => null)
      }

      const [fftRes, timeRes, baseFftRes, baseTimeRes] = await Promise.all([
        fftReq,
        timeReq,
        baseFftReq,
        baseTimeReq,
      ])

      setFftData(fftRes)
      setTimeData(timeRes)
      setBaseFftData(baseFftRes)
      setBaseTimeData(baseTimeRes)

      // Only initialize/reset slider range if checkpoint, sensor, or axis changed
      const isNewCheckpointOrSensor =
        prevCheckpointRef.current !== activeCheckpointId ||
        prevMasterRef.current !== selectedMasterId ||
        prevAxisRef.current !== selectedAxis
      prevCheckpointRef.current = activeCheckpointId
      prevMasterRef.current = selectedMasterId
      prevAxisRef.current = selectedAxis

      if (isNewCheckpointOrSensor) {
        if (mode === "fft" || mode === "defects") {
          if (fftRes.frequencies.length > 0) {
            setSliderMin(fftRes.frequencies[0])
            setSliderMax(Math.min(fftRes.frequencies[fftRes.frequencies.length - 1], 10000))
          }
        } else if (mode === "timedomain") {
          if (timeRes.values.length > 0) {
            const minT = timeRes.times && timeRes.times.length > 0 ? timeRes.times[0] : 0
            const maxT =
              timeRes.total_session_duration ||
              (timeRes.times && timeRes.times.length > 0
                ? timeRes.times[timeRes.times.length - 1]
                : timeRes.values.length / (timeRes.sample_rate || 26666.666))
            setSliderMin(minT)
            setSliderMax(maxT)
          }
        }
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || "Failed to load vibration telemetry")
    } finally {
      setLoading(false)
      setBaseLoading(false)
    }
  }, [activeCheckpointId, selectedAxis, selectedUnit, mode, showBaseline, selectedMasterId, fftLines, windowFunction, hpCutoffFreq, amplitudeScaling])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // Dynamic Time Zoom Callbacks
  const handleApplyTimeZoom = useCallback(
    async (minSec: number, maxSec: number) => {
      if (!activeCheckpointId) return
      setTimeZoomLoading(true)
      try {
        const zoomTimeReq = api.getTimeDomainPlot(activeCheckpointId, selectedAxis, 2500, minSec, maxSec)
        let zoomBaseReq = Promise.resolve<TimeDomainPlotResponse | null>(null)
        if (showBaseline && selectedMasterId) {
          zoomBaseReq = api
            .getRecentBaseTimeDomainPlot(selectedMasterId, selectedAxis, 2500, minSec, maxSec)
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
    [activeCheckpointId, selectedAxis, showBaseline, selectedMasterId]
  )

  const handleResetTimeZoom = useCallback(async () => {
    setTimeYScale(null)
    if (timeUplotInstanceRef.current) {
      timeUplotInstanceRef.current.setScale("y", { auto: true } as any)
    }
    if (!activeCheckpointId) return
    setTimeZoomLoading(true)
    try {
      const fullTimeReq = api.getTimeDomainPlot(activeCheckpointId, selectedAxis, 2500)
      let fullBaseReq = Promise.resolve<TimeDomainPlotResponse | null>(null)
      if (showBaseline && selectedMasterId) {
        fullBaseReq = api
          .getRecentBaseTimeDomainPlot(selectedMasterId, selectedAxis, 2500)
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
  }, [activeCheckpointId, selectedAxis, showBaseline, selectedMasterId])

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
      setHpCutoffFreq(2.0)
      setWindowFunction("hann")
      setFftLines(2500)
      setAmplitudeScaling("linear")
      setShowDominant(true)
    } else if (preset === "bearing") {
      setSelectedUnit("accel")
      setHpCutoffFreq(2.0)
      setWindowFunction("hann")
      setFftLines(6400)
      setAmplitudeScaling("linear")
      setShowDefects(true)
      setFaultBPFO(true)
      setFaultBPFI(true)
      setFaultBSF(true)
      setFaultFTF(true)
    } else if (preset === "shock") {
      setSelectedUnit("accel")
      setHpCutoffFreq(0.0)
      setWindowFunction("rectangular")
      setFftLines(6400)
      setAmplitudeScaling("linear")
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
      if (!fftData || fftData.frequencies.length === 0) return null

      const indices: number[] = []
      for (let i = 0; i < fftData.frequencies.length; i++) {
        const f = fftData.frequencies[i]
        if (xScaleType === "log" && f <= 0) continue
        if (f > 10000) continue
        indices.push(i)
      }

      if (indices.length === 0) {
        for (let i = 0; i < fftData.frequencies.length; i++) indices.push(i)
      }

      const xVals = indices.map((i) => fftData.frequencies[i])
      const yVals = indices.map((i) => fftData.magnitudes[i])
      const seriesArrays: number[][] = [xVals, yVals]

      // If baseline available, interpolate or match closest frequency
      if (showBaseline && baseFftData && baseFftData.frequencies.length > 0) {
        let bIdx = 0
        const yBaseVals = xVals.map((f) => {
          while (
            bIdx < baseFftData.frequencies.length - 1 &&
            Math.abs(baseFftData.frequencies[bIdx + 1] - f) < Math.abs(baseFftData.frequencies[bIdx] - f)
          ) {
            bIdx++
          }
          return baseFftData.magnitudes[bIdx] || 0
        })
        seriesArrays.push(yBaseVals)
      }

      return {
        x: xVals,
        y: yVals,
        series: seriesArrays,
        unitSuffix: amplitudeScaling === "db" ? "dB" : selectedUnit === "vel" ? "mm/s" : selectedUnit === "disp" ? "µm" : "g",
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
      const seriesArrays: number[][] = [xVals, yVals]

      if (showBaseline && baseTimeData && baseTimeData.values.length > 0) {
        const yBaseVals = timeSecs.map((_, i) => baseTimeData.values[i] ?? 0)
        seriesArrays.push(yBaseVals)
      }

      return {
        x: xVals,
        y: yVals,
        series: seriesArrays,
        unitSuffix: "g",
      }
    }
  }, [mode, fftData, baseFftData, timeData, baseTimeData, showBaseline, selectedUnit, amplitudeScaling, xScaleType])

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
    const headers =
      mode === "fft"
        ? ["frequency_hz", "magnitude", ...(showBaseline ? ["baseline_magnitude"] : [])]
        : ["time_seconds", "acceleration_g", ...(showBaseline ? ["baseline_g"] : [])]

    const rows: string[] = [headers.join(",")]
    const xVals = chartSeriesData.series[0]
    const yVals = chartSeriesData.series[1]
    const yBase = showBaseline ? chartSeriesData.series[2] : null

    for (let i = 0; i < xVals.length; i++) {
      const row = [xVals[i].toFixed(4), yVals[i].toFixed(6)]
      if (yBase) row.push(yBase[i].toFixed(6))
      rows.push(row.join(","))
    }

    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.setAttribute("download", `wvm_${mode}_cp${activeCheckpointId}_axis_${selectedAxis}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Range Slider Pointer Drag Handler
  const handleSliderDrag = (handle: "min" | "max") => (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault()
    if (!sliderTrackRef.current) return

    const trackRect = sliderTrackRef.current.getBoundingClientRect()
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
    const span = fullMax - fullMin || 1

    const onMove = (ev: MouseEvent | TouchEvent) => {
      const clientX = "touches" in ev ? ev.touches[0].clientX : ev.clientX
      const ratio = Math.max(0, Math.min(1, (clientX - trackRect.left) / trackRect.width))
      const val = fullMin + ratio * span

      if (handle === "min") {
        setSliderMin(Math.max(fullMin, Math.min(val, sliderMax - span * 0.02)))
      } else {
        setSliderMax(Math.min(fullMax, Math.max(val, sliderMin + span * 0.02)))
      }
    }

    const onUp = () => {
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
      window.removeEventListener("touchmove", onMove)
      window.removeEventListener("touchend", onUp)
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
    if (!chartContainerRef.current) return

    // Destroy existing instance before recreating
    if (uplotInstanceRef.current) {
      uplotInstanceRef.current.destroy()
      uplotInstanceRef.current = null
    }

    // Floating Tooltip Plugin
    const tooltipPlugin = () => {
      return {
        hooks: {
          init: (u: uPlot) => {
            const tt = document.createElement("div")
            tt.className =
              "absolute hidden z-50 p-2.5 rounded-md border text-xs font-mono shadow-xl pointer-events-none transition-opacity duration-150 backdrop-blur-md bg-card/95 border-border text-foreground"
            u.root.appendChild(tt)
            tooltipElementRef.current = tt
          },
          setCursor: (u: uPlot) => {
            const { idx, left, top } = u.cursor
            const tt = tooltipElementRef.current
            if (!tt) return

            if (idx == null || idx < 0 || left == null || top == null || left < 0 || top < 0) {
              tt.style.display = "none"
              return
            }

            const xVal = u.data[0][idx]
            const yVal = u.data[1][idx]
            const yBase = showBaseline && u.data[2] ? u.data[2][idx] : null

            if (xVal == null || yVal == null) {
              tt.style.display = "none"
              return
            }

            const xLabel = mode === "fft" || mode === "defects" ? `${xVal.toFixed(2)} Hz` : `${xVal.toFixed(4)} s`
            const unit = amplitudeScaling === "db" ? "dB" : selectedUnit === "vel" ? "mm/s" : selectedUnit === "disp" ? "µm" : "g"

            let html = `
              <div class="font-bold text-foreground text-[11px] pb-1 border-b border-border/50 mb-1 flex items-center justify-between gap-3">
                <span>X: ${xLabel}</span>
                <span class="text-muted-foreground text-[10px]">Index: #${idx}</span>
              </div>
              <div class="flex items-center gap-2 text-cyan-500 font-semibold">
                <span class="h-2 w-2 rounded-full bg-cyan-500 inline-block"></span>
                <span>Current: ${yVal.toFixed(4)} ${unit}</span>
              </div>
            `

            if (yBase != null) {
              const diffPct = yBase !== 0 ? (((yVal - yBase) / yBase) * 100).toFixed(1) : "—"
              const diffColor = Number(diffPct) > 20 ? "text-rose-400" : "text-emerald-400"
              html += `
                <div class="flex items-center gap-2 text-rose-400 font-semibold mt-0.5">
                  <span class="h-2 w-2 rounded-full bg-rose-400 inline-block"></span>
                  <span>Baseline: ${yBase.toFixed(4)} ${unit}</span>
                </div>
                <div class="text-[10px] ${diffColor} mt-1 font-bold">
                  Δ vs Baseline: ${Number(diffPct) > 0 ? `+${diffPct}` : diffPct}%
                </div>
              `
            }

            tt.innerHTML = html
            tt.style.display = "block"
            tt.style.left = `${left + 16}px`
            tt.style.top = `${top + 12}px`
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
            // 1. Dominant Frequency & Harmonic Cursors (1X .. 10X)
            if (st.showDominant && st.fftData?.dominant_frequency_hz && (st.mode === "fft" || st.mode === "defects")) {
              const domFreq = st.fftData.dominant_frequency_hz
              const maxOrder = Math.max(1, Math.min(10, st.harmonicOrdersCount))
              for (let order = 1; order <= maxOrder; order++) {
                const hFreq = domFreq * order
                const xPos = u.valToPos(hFreq, "x", true)
                if (xPos >= u.bbox.left && xPos <= u.bbox.left + u.bbox.width) {
                  ctx.save()
                  ctx.beginPath()
                  ctx.setLineDash(order === 1 ? [4, 4] : [2, 3])
                  ctx.strokeStyle = order === 1 ? THEME.dominant : "rgba(56, 189, 248, 0.45)"
                  ctx.lineWidth = order === 1 ? 1.3 : 0.8
                  ctx.moveTo(xPos, u.bbox.top)
                  ctx.lineTo(xPos, u.bbox.top + u.bbox.height)
                  ctx.stroke()

                  ctx.fillStyle = order === 1 ? THEME.dominant : "rgba(56, 189, 248, 0.85)"
                  ctx.font = order === 1 ? "bold 9px monospace" : "8px monospace"
                  ctx.textAlign = "left"
                  ctx.fillText(
                    `${order}X (${hFreq.toFixed(1)} Hz)`,
                    xPos + 3,
                    u.bbox.top + (order === 1 ? 14 : 14 + (order % 3) * 10)
                  )
                  ctx.restore()
                }
              }
            }

            // 2. Bearing Defect Lines (BPFO, BPFI, BSF, FTF) with Distinct Diagnostic Theming
            if (st.showDefects && st.currentDefectFreqs && (st.mode === "fft" || st.mode === "defects")) {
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
                if (!item.enabled || item.freq == null || isNaN(item.freq) || item.freq <= 0) return

                const ordersToPlot = st.mode === "defects" ? [1, 2, 3] : [1]
                ordersToPlot.forEach((ord) => {
                  const targetFreq = item.freq! * ord
                  const xPos = u.valToPos(targetFreq, "x", true)

                  if (xPos >= u.bbox.left && xPos <= u.bbox.left + u.bbox.width) {
                    ctx.save()

                    // Vertical defect line
                    ctx.beginPath()
                    ctx.setLineDash(ord === 1 ? [5, 3] : [2, 3])
                    ctx.strokeStyle = ord === 1 ? item.theme.color : item.theme.colorMuted
                    ctx.lineWidth = ord === 1 ? 1.4 : 0.9
                    ctx.moveTo(xPos, u.bbox.top)
                    ctx.lineTo(xPos, u.bbox.top + u.bbox.height)
                    ctx.stroke()

                    // Contrast Pill Badge at Top
                    const labelText =
                      ord === 1
                        ? `${item.key} ${targetFreq.toFixed(1)}Hz`
                        : `${ord}×${item.key} ${targetFreq.toFixed(1)}Hz`

                    ctx.font = "bold 9px monospace"
                    const tw = ctx.measureText(labelText).width
                    const bw = tw + 14
                    const bh = 15
                    const by = u.bbox.top + 22 + (badgeIndex % 4) * 16

                    // Pill background box
                    ctx.fillStyle = "rgba(15, 23, 42, 0.92)"
                    ctx.strokeStyle = item.theme.color
                    ctx.lineWidth = 1
                    ctx.beginPath()
                    if (ctx.roundRect) {
                      ctx.roundRect(xPos + 2, by, bw, bh, 3)
                    } else {
                      ctx.rect(xPos + 2, by, bw, bh)
                    }
                    ctx.fill()
                    ctx.stroke()

                    // Colored indicator dot inside pill
                    ctx.fillStyle = item.theme.color
                    ctx.beginPath()
                    ctx.arc(xPos + 7, by + bh / 2, 2.5, 0, 2 * Math.PI)
                    ctx.fill()

                    // High-contrast white defect text
                    ctx.fillStyle = "#ffffff"
                    ctx.textAlign = "left"
                    ctx.textBaseline = "middle"
                    ctx.fillText(labelText, xPos + 12, by + bh / 2 + 0.5)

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
      cursor: {
        drag: { x: false, y: false },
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
          range: (u, min, max) => {
            if (!fftAutoscaleYRef.current && fftManualYMaxRef.current != null && fftManualYMaxRef.current > 0) {
              if (amplitudeScaling === "db") {
                const yMin = fftManualYMinRef.current ?? -80
                return [yMin, fftManualYMaxRef.current]
              }
              const yMin = fftManualYMinRef.current ?? 0
              return [yMin, fftManualYMaxRef.current]
            }

            let curYMax = max
            let curYMin = min

            if (!isFinite(curYMax) || !isFinite(curYMin) || curYMax <= 0) {
              const ySeries = u.data[1] as number[] | undefined
              if (ySeries && ySeries.length > 0) {
                curYMax = -Infinity
                curYMin = Infinity
                for (let i = 0; i < ySeries.length; i++) {
                  const val = ySeries[i]
                  if (val != null && isFinite(val)) {
                    if (val > curYMax) curYMax = val
                    if (val < curYMin) curYMin = val
                  }
                }
              }
            }

            if (showBaseline && u.data[2]) {
              const baseSeries = u.data[2] as number[] | undefined
              if (baseSeries && baseSeries.length > 0) {
                for (let i = 0; i < baseSeries.length; i++) {
                  const val = baseSeries[i]
                  if (val != null && isFinite(val)) {
                    if (val > curYMax) curYMax = val
                    if (val < curYMin) curYMin = val
                  }
                }
              }
            }

            const effMin = isFinite(curYMin) ? curYMin : 0
            const effMax = isFinite(curYMax) && curYMax > effMin ? curYMax : (effMin > 0 ? effMin * 1.5 : 1)

            if (amplitudeScaling === "db") {
              const floor = Math.floor(Math.min(effMin, -40) / 10) * 10
              const ceil = Math.ceil((effMax + 5) / 10) * 10
              return [floor, Math.max(ceil, 0)]
            }

            if (mode === "timedomain") {
              const pad = (effMax - effMin) * 0.1 || 0.1
              return [effMin - pad, effMax + pad]
            }

            return [0, effMax > 0 ? effMax * 1.15 : 1]
          },
        },
      },
      plugins: [tooltipPlugin(), annotationsPlugin()],
      series: [
        {}, // X axis series
        {
          label: mode === "fft" || mode === "defects" ? "Current Spectrum" : "Waveform",
          stroke: THEME.accent,
          width: 1.5,
          fill: amplitudeScaling === "db" ? undefined : "rgba(14, 165, 233, 0.06)",
        },
        ...(showBaseline
          ? [
            {
              label: "Baseline Reference",
              stroke: THEME.baseline,
              width: 1.2,
              dash: [4, 3],
              fill: "rgba(225, 29, 72, 0.04)",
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
          labelFont: "bold 10px Inter, system-ui, sans-serif",
          font: "10px Inter, system-ui, sans-serif",
          stroke: "#94a3b8",
          grid: { stroke: "rgba(148, 163, 184, 0.08)", width: 1 },
          ticks: { stroke: "rgba(148, 163, 184, 0.2)", width: 1, size: 4 },
          gap: 4,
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
              ? amplitudeScaling === "db"
                ? selectedUnit === "vel"
                  ? "Velocity (dB RMS)"
                  : selectedUnit === "disp"
                    ? "Displacement (dB pk-pk)"
                    : "Acceleration (dB pk)"
                : selectedUnit === "vel"
                  ? "Velocity (mm/s RMS)"
                  : selectedUnit === "disp"
                    ? "Displacement (µm pk-pk)"
                    : "Acceleration (g pk)"
              : "Acceleration (g)",
          labelSize: 18,
          labelFont: "bold 10px Inter, system-ui, sans-serif",
          font: "10px Inter, system-ui, sans-serif",
          stroke: "#94a3b8",
          grid: { stroke: "rgba(148, 163, 184, 0.08)", width: 1 },
          ticks: { stroke: "rgba(148, 163, 184, 0.2)", width: 1, size: 4 },
          gap: 6,
          size: 68,
          values: (_u: uPlot, ticks: number[]) => ticks.map((t) => {
            if (t == null || !isFinite(t)) return ""
            return t < 0.01 && t > 0 ? t.toExponential(1) : t.toFixed(3)
          }),
        },
      ],
      legend: { show: false },
    }

    const initData = (chartSeriesData?.series && chartSeriesData.series.length > 0)
      ? chartSeriesData.series
      : showBaseline ? [[], [], []] : [[], []]

    const plot = new uPlot(opts, initData as any, chartContainerRef.current)
    uplotInstanceRef.current = plot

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
        }
      }
    })

    resizeObserver.observe(chartContainerRef.current)

    return () => {
      resizeObserver.disconnect()
      if (uplotInstanceRef.current) {
        uplotInstanceRef.current.destroy()
        uplotInstanceRef.current = null
      }
    }
  }, [showBaseline, mode, selectedUnit, amplitudeScaling, xScaleType, showTimeSeries])

  // In-Place Data Update Effect for Main Spectrum (Zero Canvas Rebuilding / Zero Flashing)
  useEffect(() => {
    if (uplotInstanceRef.current && chartSeriesData && chartSeriesData.series) {
      uplotInstanceRef.current.setData(chartSeriesData.series as any, true)
      if (sliderMax > sliderMin) {
        uplotInstanceRef.current.setScale("x", { min: sliderMin, max: sliderMax })
      }
      uplotInstanceRef.current.redraw()
    }
  }, [chartSeriesData])

  // In-Place X Scale Update Effect (Range Slider / Zoom Presets)
  useEffect(() => {
    if (uplotInstanceRef.current && sliderMax > sliderMin) {
      uplotInstanceRef.current.setScale("x", { min: sliderMin, max: sliderMax })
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
      if (!u) return

      const rect = container.getBoundingClientRect()
      const mouseX = e.clientX - rect.left

      const bboxLeft = u.bbox?.left ?? 68
      const isOverYAxis = mouseX < bboxLeft || (e.shiftKey && !e.ctrlKey)

      const zoomFactor = e.deltaY < 0 ? 0.85 : 1.18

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

        if (amplitudeScalingRef.current === "db") {
          const span = Math.max(10, (curMax - curMin) * zoomFactor)
          newMax = curMax
          newMin = curMax - span
        } else {
          const span = Math.max(0.0001, (curMax - curMin) * zoomFactor)
          newMin = curMin
          newMax = curMin + span
        }

        setFftAutoscaleY(false)
        setFftManualYMin(newMin)
        setFftManualYMax(newMax)
        u.setScale("y", { min: newMin, max: newMax })
      } else {
        // Zoom X-Axis (Frequency)
        const fullMin = xScaleTypeRef.current === "log" ? 1 : 0
        const fullMax = mode === "timedomain" ? (timeSeriesChartDataRef.current?.duration || 1000) : 10000

        const curMin = sliderMinRef.current
        const curMax = sliderMaxRef.current
        const curSpan = curMax - curMin

        let cursorFreq = u.posToVal(mouseX, "x")
        if (cursorFreq == null || isNaN(cursorFreq) || cursorFreq < curMin || cursorFreq > curMax) {
          cursorFreq = (curMin + curMax) / 2
        }

        if (xScaleTypeRef.current === "log") {
          const logCursor = Math.log10(Math.max(1, cursorFreq))
          const logMin = Math.log10(Math.max(1, curMin))
          const logMax = Math.log10(Math.max(1, curMax))
          const logSpan = Math.max(0.15, (logMax - logMin) * zoomFactor)
          const ratio = (logCursor - logMin) / (logMax - logMin || 1)
          const newLogMin = Math.max(Math.log10(fullMin), logCursor - logSpan * ratio)
          const newLogMax = Math.min(Math.log10(fullMax), logCursor + logSpan * (1 - ratio))
          if (newLogMax > newLogMin) {
            setSliderMin(Math.pow(10, newLogMin))
            setSliderMax(Math.pow(10, newLogMax))
          }
        } else {
          const minRatio = (cursorFreq - curMin) / (curSpan || 1)
          const maxRatio = (curMax - cursorFreq) / (curSpan || 1)
          const newSpan = Math.max(1, curSpan * zoomFactor)
          const newMin = Math.max(fullMin, cursorFreq - newSpan * minRatio)
          const newMax = Math.min(fullMax, cursorFreq + newSpan * maxRatio)
          if (newMax > newMin) {
            setSliderMin(newMin)
            setSliderMax(newMax)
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
      if (amplitudeScalingRef.current !== "db" && mode !== "timedomain") {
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
    annotationsStateRef.current = {
      showDominant,
      showDefects,
      currentDefectFreqs,
      faultBPFO,
      faultBPFI,
      faultBSF,
      faultFTF,
      harmonicOrdersCount,
      mode,
      fftData,
    }
    if (uplotInstanceRef.current) {
      uplotInstanceRef.current.redraw()
    }
  }, [showDefects, showDominant, currentDefectFreqs, faultBPFO, faultBPFI, faultBSF, faultFTF, harmonicOrdersCount, mode, fftData])

  // Time Series uPlot Render & Lifecycle Effect (Only recreates on structure change)
  useEffect(() => {
    if (!showTimeSeries || !timeChartContainerRef.current) return

    if (timeUplotInstanceRef.current) {
      timeUplotInstanceRef.current.destroy()
      timeUplotInstanceRef.current = null
    }

    const timeTooltipPlugin = () => {
      return {
        hooks: {
          init: (u: uPlot) => {
            const tt = document.createElement("div")
            tt.className =
              "absolute hidden z-50 p-2.5 rounded-md border text-xs font-mono shadow-xl pointer-events-none transition-opacity duration-150 backdrop-blur-md bg-card/95 border-border text-foreground"
            u.root.appendChild(tt)
            timeTooltipElementRef.current = tt
          },
          setCursor: (u: uPlot) => {
            const { idx, left, top } = u.cursor
            const tt = timeTooltipElementRef.current
            if (!tt) return

            if (idx == null || idx < 0 || left == null || top == null || left < 0 || top < 0) {
              tt.style.display = "none"
              return
            }

            const xVal = u.data[0][idx]
            const yVal = u.data[1][idx]
            const yBase = showBaseline && u.data[2] ? u.data[2][idx] : null

            if (xVal == null || yVal == null) {
              tt.style.display = "none"
              return
            }

            let html = `
              <div class="font-bold text-foreground text-[11px] pb-1 border-b border-border/50 mb-1 flex items-center justify-between gap-3">
                <span>Time: ${xVal.toFixed(4)} s</span>
                <span class="text-muted-foreground text-[10px]">Sample: #${idx}</span>
              </div>
              <div class="flex items-center gap-2 text-cyan-400 font-semibold">
                <span class="h-2 w-2 rounded-full bg-cyan-400 inline-block"></span>
                <span>Accel: ${yVal.toFixed(4)} g</span>
              </div>
            `

            if (yBase != null) {
              html += `
                <div class="flex items-center gap-2 text-rose-400 font-semibold mt-0.5">
                  <span class="h-2 w-2 rounded-full bg-rose-400 inline-block"></span>
                  <span>Baseline: ${yBase.toFixed(4)} g</span>
                </div>
              `
            }

            tt.innerHTML = html
            tt.style.display = "block"
            tt.style.left = `${left + 16}px`
            tt.style.top = `${top + 12}px`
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
        x: { time: false, auto: timeZoomRangeRef.current == null },
        y: {
          auto: timeYScaleRef.current == null,
          range: timeYScaleRef.current != null ? [timeYScaleRef.current.min, timeYScaleRef.current.max] : undefined,
        },
      },
      plugins: [timeTooltipPlugin()],
      series: [
        {}, // X axis
        {
          label: "Waveform Accel",
          stroke: THEME.accent,
          width: 1.3,
          fill: "rgba(14, 165, 233, 0.05)",
        },
        ...(showBaseline
          ? [
            {
              label: "Baseline Reference",
              stroke: THEME.baseline,
              width: 1.1,
              dash: [4, 3],
              fill: "rgba(225, 29, 72, 0.04)",
            },
          ]
          : []),
      ],
      axes: [
        {
          label: "Time (seconds)",
          labelSize: 16,
          labelFont: "bold 10px Inter, system-ui, sans-serif",
          font: "10px Inter, system-ui, sans-serif",
          stroke: "#94a3b8",
          grid: { stroke: "rgba(148, 163, 184, 0.08)", width: 1 },
          ticks: { stroke: "rgba(148, 163, 184, 0.2)", width: 1, size: 4 },
          gap: 4,
          size: 40,
          values: (_u, ticks) => {
            const span = (ticks[ticks.length - 1] || 0) - (ticks[0] || 0)
            const decimals = span < 0.01 ? 5 : span < 0.1 ? 4 : span < 1 ? 3 : 2
            return ticks.map((t) => `${t.toFixed(decimals)}s`)
          },
        },
        {
          label: "Acceleration (g)",
          labelSize: 18,
          labelFont: "bold 10px Inter, system-ui, sans-serif",
          font: "10px Inter, system-ui, sans-serif",
          stroke: "#94a3b8",
          grid: { stroke: "rgba(148, 163, 184, 0.08)", width: 1 },
          ticks: { stroke: "rgba(148, 163, 184, 0.2)", width: 1, size: 4 },
          gap: 6,
          size: 68,
          values: (_u, ticks) => ticks.map((t) => `${t.toFixed(2)}`),
        },
      ],
      legend: { show: false },
    }

    const initTimeData = (timeSeriesChartData?.series && timeSeriesChartData.series.length > 0)
      ? timeSeriesChartData.series
      : showBaseline ? [[], [], []] : [[], []]

    const plot = new uPlot(opts, initTimeData as any, timeChartContainerRef.current)
    timeUplotInstanceRef.current = plot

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

    return () => {
      resizeObserver.disconnect()
      if (timeUplotInstanceRef.current) {
        timeUplotInstanceRef.current.destroy()
        timeUplotInstanceRef.current = null
      }
    }
  }, [showTimeSeries, showBaseline, handleApplyTimeZoom, handleResetTimeZoom])

  // In-Place Data Update Effect for Time Series
  useEffect(() => {
    if (timeUplotInstanceRef.current && timeSeriesChartData && timeSeriesChartData.series) {
      timeUplotInstanceRef.current.setData(timeSeriesChartData.series as any, true)
      timeUplotInstanceRef.current.redraw()
    }
  }, [timeSeriesChartData])

  // In-Place Scale Update Effect for Time Series
  useEffect(() => {
    if (timeUplotInstanceRef.current) {
      if (timeZoomRange != null) {
        timeUplotInstanceRef.current.setScale("x", { min: timeZoomRange.min, max: timeZoomRange.max })
      } else {
        timeUplotInstanceRef.current.setScale("x", { auto: true } as any)
      }
    }
  }, [timeZoomRange])

  useEffect(() => {
    if (timeUplotInstanceRef.current) {
      if (timeYScale != null) {
        timeUplotInstanceRef.current.setScale("y", { min: timeYScale.min, max: timeYScale.max })
      } else {
        timeUplotInstanceRef.current.setScale("y", { auto: true } as any)
      }
    }
  }, [timeYScale])

  // Dedicated Wheel Zoom Effect for Time Waveform Plot (Independent X and Y Axis Zoom)
  useEffect(() => {
    const container = timeChartContainerRef.current
    if (!container || !showTimeSeries) return

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const u = timeUplotInstanceRef.current
      if (!u) return

      const rect = container.getBoundingClientRect()
      const mouseX = e.clientX - rect.left

      const bboxLeft = u.bbox?.left ?? 68
      const isOverYAxis = mouseX < bboxLeft || (e.shiftKey && !e.ctrlKey)

      const zoomFactor = e.deltaY < 0 ? 0.85 : 1.18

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
      } else {
        // Zoom X-Axis (Time in seconds)
        const tData = timeSeriesChartDataRef.current
        const fullMin = 0
        const fullMax = tData?.duration || 1
        const curXScale = u.scales.x
        const curMin = curXScale?.min ?? (timeZoomRangeRef.current?.min ?? 0)
        const curMax = curXScale?.max ?? (timeZoomRangeRef.current?.max ?? fullMax)
        const curSpan = curMax - curMin

        let cursorTime = u.posToVal(mouseX, "x")
        if (cursorTime == null || isNaN(cursorTime) || cursorTime < curMin || cursorTime > curMax) {
          cursorTime = (curMin + curMax) / 2
        }

        const minRatio = (cursorTime - curMin) / (curSpan || 1)
        const maxRatio = (curMax - cursorTime) / (curSpan || 1)
        const newSpan = Math.max(0.0002, curSpan * zoomFactor)

        const newMin = Math.max(fullMin, cursorTime - newSpan * minRatio)
        const newMax = Math.min(fullMax, cursorTime + newSpan * maxRatio)

        if (newMax - newMin > 0.0001) {
          u.setScale("x", { min: newMin, max: newMax })
          setTimeZoomRange({ min: newMin, max: newMax })
          setManualStartSec(newMin.toFixed(4))
          setManualEndSec(newMax.toFixed(4))

          if (timeDebounceTimerRef.current) {
            clearTimeout(timeDebounceTimerRef.current)
          }
          timeDebounceTimerRef.current = setTimeout(() => {
            handleApplyTimeZoom(newMin, newMax)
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

  // Dedicated Wheel Zoom Effect for Time Waveform Plot (Independent X and Y Axis Zoom)
  useEffect(() => {
    const container = timeChartContainerRef.current
    if (!container || !showTimeSeries) return

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const u = timeUplotInstanceRef.current
      if (!u) return

      const rect = container.getBoundingClientRect()
      const mouseX = e.clientX - rect.left

      const bboxLeft = u.bbox?.left ?? 68
      const isOverYAxis = mouseX < bboxLeft || (e.shiftKey && !e.ctrlKey)

      const zoomFactor = e.deltaY < 0 ? 0.85 : 1.18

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
      } else {
        // Zoom X-Axis (Time in seconds)
        const tData = timeSeriesChartDataRef.current
        const fullMin = 0
        const fullMax = tData?.duration || 1
        const curXScale = u.scales.x
        const curMin = curXScale?.min ?? (timeZoomRangeRef.current?.min ?? 0)
        const curMax = curXScale?.max ?? (timeZoomRangeRef.current?.max ?? fullMax)
        const curSpan = curMax - curMin

        let cursorTime = u.posToVal(mouseX, "x")
        if (cursorTime == null || isNaN(cursorTime) || cursorTime < curMin || cursorTime > curMax) {
          cursorTime = (curMin + curMax) / 2
        }

        const minRatio = (cursorTime - curMin) / (curSpan || 1)
        const maxRatio = (curMax - cursorTime) / (curSpan || 1)
        const newSpan = Math.max(0.0002, curSpan * zoomFactor)

        const newMin = Math.max(fullMin, cursorTime - newSpan * minRatio)
        const newMax = Math.min(fullMax, cursorTime + newSpan * maxRatio)

        if (newMax - newMin > 0.0001) {
          u.setScale("x", { min: newMin, max: newMax })
          setTimeZoomRange({ min: newMin, max: newMax })
          setManualStartSec(newMin.toFixed(4))
          setManualEndSec(newMax.toFixed(4))

          if (timeDebounceTimerRef.current) {
            clearTimeout(timeDebounceTimerRef.current)
          }
          timeDebounceTimerRef.current = setTimeout(() => {
            handleApplyTimeZoom(newMin, newMax)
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

      const xSpan = initXMax - initXMin
      const ySpan = initYMax - initYMin

      const deltaXVal = (dx / (plotW || 1)) * xSpan
      const deltaYVal = (dy / (plotH || 1)) * ySpan

      currentXMin = initXMin - deltaXVal
      currentXMax = initXMax - deltaXVal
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


  // Compute slider percentage
  const sliderPercentage = useMemo(() => {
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
    const span = fullMax - fullMin || 1

    const left = Math.max(0, Math.min(100, ((sliderMin - fullMin) / span) * 100))
    const right = Math.max(0, Math.min(100, 100 - ((sliderMax - fullMin) / span) * 100))
    return { left, right }
  }, [mode, fftData, timeData, sliderMin, sliderMax])

  return (
    <div className="flex flex-col gap-1.5 h-full w-full overflow-hidden select-none animate-in fade-in duration-200">
      {/* Top Workstation Bar (Clean Context & Actions) */}
      <div className="bg-card border border-border/70 rounded-md px-2.5 py-1.5 shadow-none flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Left: Active Machine & Point Breadcrumb / Context */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2 py-1 bg-muted/30 border border-border/50 rounded text-xs font-mono">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Target:</span>
            <span className="font-bold text-foreground">
              {machines.find((m) => m.id === selectedMachineId)?.model ||
                machines.find((m) => m.id === selectedMachineId)?.type ||
                `Machine #${selectedMachineId ?? "—"}`}
            </span>
            <span className="text-muted-foreground">/</span>
            <span className="text-sky-500 font-semibold">
              {availableSensors.find((s) => s.id === selectedMasterId)?.measurement_point ||
                `Point #${selectedMasterId ?? "—"}`}
            </span>
            {activeCheckpointId && (
              <>
                <span className="text-muted-foreground">/</span>
                <span className="text-foreground font-semibold">Capture #{activeCheckpointId}</span>
              </>
            )}
          </div>
        </div>

        {/* Action Controls Right */}
        <div className="flex items-center gap-1.5">
          {/* Baseline Overlay Toggle Button */}
          <Button
            variant={showBaseline ? "default" : "outline"}
            size="sm"
            onClick={() => setShowBaseline((prev) => !prev)}
            className={`h-7 px-2.5 text-xs font-medium gap-1.5 rounded transition-all cursor-pointer ${showBaseline
              ? "bg-rose-600 hover:bg-rose-700 text-white shadow-none"
              : "text-muted-foreground hover:text-foreground border-border/60"
              }`}
            title="Overlay Baseline Spectrum/Waveform on Graphs"
          >
            <Target className="h-3 w-3" />
            Baseline Overlay: {showBaseline ? "ON" : "OFF"}
          </Button>

          {/* Time Series Toggle Button */}
          <Button
            variant={showTimeSeries ? "default" : "outline"}
            size="sm"
            onClick={() => setShowTimeSeries((prev) => !prev)}
            className={`h-7 px-2.5 text-xs font-medium gap-1.5 rounded transition-all cursor-pointer ${showTimeSeries
              ? "bg-sky-600 hover:bg-sky-700 text-white shadow-none"
              : "text-muted-foreground hover:text-foreground border-border/60"
              }`}
            title="Toggle Bottom Time Series Waveform"
          >
            <Activity className="h-3 w-3" />
            Time Series: {showTimeSeries ? "ON" : "OFF"}
          </Button>

          {/* Refresh Button */}
          <Button
            variant="ghost"
            size="icon"
            onClick={fetchData}
            disabled={loading}
            className="h-7 w-7 rounded text-muted-foreground hover:text-foreground"
            title="Reload Spectrum Telemetry"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-sky-500" : ""}`} />
          </Button>

          {/* Export CSV */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCSV}
            disabled={!chartSeriesData}
            className="h-7 px-2.5 text-xs gap-1 rounded border-border/60"
          >
            <Download className="h-3 w-3" />
            CSV
          </Button>

          {/* Professional Analyzer Settings Toggle */}
          <Button
            variant={isSettingsOpen ? "default" : "outline"}
            size="sm"
            onClick={() => setIsSettingsOpen((prev) => !prev)}
            className={`h-7 px-2.5 text-xs font-semibold gap-1.5 rounded transition-all cursor-pointer ${isSettingsOpen
              ? "bg-sky-600 hover:bg-sky-700 text-white shadow-none"
              : "text-muted-foreground hover:text-foreground border-border/60"
              }`}
            title="Toggle Professional Analyzer DSP Configuration Panel"
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>Settings</span>
          </Button>

          {onNavigateToFleet ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={onNavigateToFleet}
              className="h-7 px-2.5 text-xs gap-1 rounded"
            >
              Fleet
              <ArrowRight className="h-3 w-3" />
            </Button>
          ) : null}
        </div>
      </div>

      {/* Main Workspace Row: Left Panel (Selection & Timestamps) + Central Workspace (Telemetry + Charts) + Right Panel (Settings Drawer) */}
      <div className="flex-1 min-h-0 flex flex-row overflow-hidden gap-1.5">
        {/* Left Side Panel: Machine, Point, Baseline, Filters, and Checkpoint Timestamps Table */}
        <div className="w-[305px] xl:w-[330px] shrink-0 flex flex-col gap-2 bg-card border border-border/70 rounded-md p-2.5 overflow-hidden h-full">
          {/* Top Section: Machine & Point Selector */}
          <div className="space-y-1.5 shrink-0">
            {/* Machine Selector */}
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-mono shrink-0">
                Machine:
              </span>
              <Select
                value={selectedMachineId != null ? String(selectedMachineId) : ""}
                onValueChange={(val) => setSelectedMachineId(Number(val) || null)}
              >
                <SelectTrigger className="h-7 px-2 py-0.5 text-xs font-medium rounded border border-border/60 bg-muted/20 hover:bg-muted/40 text-foreground focus:ring-1 focus:ring-sky-500 cursor-pointer w-[205px] xl:w-[225px] gap-1.5 shadow-none truncate">
                  <SelectValue placeholder="Select Machine" />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border text-foreground shadow-xl z-50 max-h-64">
                  {machines.map((m) => (
                    <SelectItem key={m.id} value={String(m.id)} className="text-xs font-medium cursor-pointer">
                      {m.model || m.type || `Machine #${m.id}`} {m.make ? `(${m.make})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Point / Sensor Selector */}
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-mono shrink-0">
                Point:
              </span>
              <Select
                value={selectedMasterId != null ? String(selectedMasterId) : ""}
                onValueChange={(val) => setSelectedMasterId(Number(val) || null)}
                disabled={availableSensors.length === 0}
              >
                <SelectTrigger className="h-7 px-2 py-0.5 text-xs font-medium rounded border border-border/60 bg-muted/20 hover:bg-muted/40 text-foreground focus:ring-1 focus:ring-sky-500 cursor-pointer w-[205px] xl:w-[225px] gap-1.5 disabled:opacity-50 shadow-none truncate">
                  <SelectValue placeholder="Select Point" />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border text-foreground shadow-xl z-50 max-h-64">
                  {availableSensors.map((s) => (
                    <SelectItem key={s.id} value={String(s.id)} className="text-xs font-medium cursor-pointer">
                      {s.measurement_point || `Point #${s.id}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Compact Minimal Baseline Option */}
          <div className="flex items-center justify-between gap-1.5 px-2 py-1 bg-muted/20 border border-border/60 rounded text-xs font-mono shrink-0">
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

          {/* Collapsible Filter Timestamps Card */}
          <div className="border border-border/70 rounded-md bg-card overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => setIsFilterOpen((prev) => !prev)}
              className="w-full px-2.5 py-1.5 flex items-center justify-between text-[10.5px] font-bold font-mono uppercase tracking-wider text-muted-foreground hover:bg-muted/30 transition-colors"
            >
              <div className="flex items-center gap-1.5">
                <Filter className="h-3 w-3 text-sky-500" />
                <span>Filter Timestamps</span>
              </div>
              <span className="text-[10.5px] font-normal text-sky-500 flex items-center gap-0.5 lowercase font-sans">
                {isFilterOpen ? "Collapse" : "Expand"}
                {isFilterOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </span>
            </button>
            {isFilterOpen && (
              <div className="p-2 border-t border-border/50 bg-muted/10">
                <div className="relative">
                  <Search className="absolute left-2 top-1.5 h-3 w-3 text-muted-foreground" />
                  <input
                    type="text"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="Filter date, time, status..."
                    className="w-full h-6 pl-6 pr-5 text-[11px] rounded border border-border/70 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-sky-500 font-mono"
                  />
                  {searchFilter && (
                    <button
                      type="button"
                      onClick={() => setSearchFilter("")}
                      className="absolute right-1.5 top-1.5 text-muted-foreground hover:text-foreground"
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
              <span className="text-[10.5px] font-bold font-mono uppercase tracking-wider text-foreground">
                Timestamps List{" "}
                <span className="text-sky-500 font-semibold">
                  ({filteredCheckpoints.length > 0 && activeCheckpointId ? `1/${filteredCheckpoints.length}` : `0/${filteredCheckpoints.length}`})
                </span>
              </span>
              {activeCheckpointId && (
                <button
                  type="button"
                  onClick={() => setActiveCheckpointId(null)}
                  className="text-[10px] font-semibold text-sky-500 hover:text-sky-400 hover:underline"
                >
                  Clear Selection
                </button>
              )}
            </div>

            {/* Column Headers */}
            <div className="grid grid-cols-[24px_1fr_1fr_44px_24px] items-center px-1 py-1 bg-muted/20 border-b border-border/60 text-[9.5px] font-bold font-mono uppercase tracking-wider text-muted-foreground select-none shrink-0">
              <div className="text-center"></div>
              <div
                onClick={() => {
                  if (sortField === "date") setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                  else {
                    setSortField("date")
                    setSortDirection("desc")
                  }
                }}
                className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500 text-sky-600 dark:text-sky-400"
              >
                <span>DATE</span>
                {sortField === "date" ? (
                  sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
                ) : (
                  <ArrowUpDown className="h-2 w-2 opacity-50" />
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
                className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500"
              >
                <span>TIME</span>
                {sortField === "time" ? (
                  sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
                ) : (
                  <ArrowUpDown className="h-2 w-2 opacity-50" />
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
                className="text-right cursor-pointer hover:text-sky-500 pr-1"
              >
                RMS
              </div>
              <div></div>
            </div>

            {/* Virtualized Checkpoints Scroll Area */}
            <div
              ref={tableScrollContainerRef}
              onScroll={handleTableScroll}
              className="flex-1 overflow-y-auto min-h-0 relative select-none"
            >
              {filteredCheckpoints.length === 0 ? (
                <div className="p-3 text-center text-xs text-muted-foreground font-mono">
                  {selectedMasterId ? "No checkpoints found." : "Select a machine and point."}
                </div>
              ) : (
                <div style={{ height: `${virtualTotalHeight}px`, position: "relative", width: "100%" }}>
                  {virtualVisibleItems.map(({ cp, top, height }) => {
                    const isSelected = cp.id === activeCheckpointId
                    const isExpanded = !!expandedRows[cp.id]
                    const dt = formatTimestamp(cp.start)
                    const rmsVal = cp.accel_rms ?? cp.velocity_rms ?? null
                    const isAlert = cp.iso_zone === "D" || (rmsVal != null && rmsVal > 15)

                    return (
                      <div
                        key={cp.id}
                        style={{
                          position: "absolute",
                          top: `${top}px`,
                          left: 0,
                          right: 0,
                          height: `${height}px`,
                        }}
                        className={`transition-colors border-b border-border/40 overflow-hidden ${isSelected ? "bg-sky-500/10 dark:bg-sky-950/40" : "hover:bg-muted/30"
                          }`}
                      >
                        {/* Table Row Main */}
                        <div
                          onClick={() => setActiveCheckpointId(cp.id)}
                          className="grid grid-cols-[24px_1fr_1fr_44px_24px] items-center px-1 py-1.5 cursor-pointer text-[11px] font-mono h-[30px]"
                        >
                          {/* Selection Checkbox */}
                          <div className="flex items-center justify-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => setActiveCheckpointId(cp.id)}
                              onClick={(e) => e.stopPropagation()}
                              className="h-3.5 w-3.5 rounded border-border text-sky-600 focus:ring-sky-500 cursor-pointer"
                            />
                          </div>

                          {/* Date */}
                          <div className="font-semibold text-foreground flex items-center gap-1 truncate">
                            <span className="truncate">{dt.date}</span>
                            {cp.is_base && (
                              <span className="text-[7.5px] px-1 py-0.2 rounded bg-rose-500/20 text-rose-500 border border-rose-500/30 font-bold shrink-0">
                                BASE
                              </span>
                            )}
                          </div>

                          {/* Time */}
                          <div className="text-muted-foreground truncate">{dt.time}</div>

                          {/* RMS */}
                          <div
                            className={`text-right font-semibold pr-1 ${isAlert ? "text-rose-500 font-bold" : "text-foreground"
                              }`}
                          >
                            {rmsVal != null ? rmsVal.toFixed(1) : "—"}
                          </div>

                          {/* Expand Accordion Button */}
                          <div className="flex items-center justify-center">
                            <button
                              type="button"
                              onClick={(e) => toggleRowExpand(cp.id, e)}
                              className={`p-0.5 rounded border border-border/70 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors ${isExpanded ? "bg-sky-500 text-white border-sky-600" : ""
                                }`}
                              title={isExpanded ? "Collapse KPI details" : "Expand KPI details"}
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-2.5 w-2.5" />
                              ) : (
                                <ChevronDown className="h-2.5 w-2.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Expandable Accordion KPI Details */}
                        {isExpanded && (
                          <div className="bg-muted/40 dark:bg-muted/20 border-t border-border/50 p-2 space-y-1.5 text-[10.5px] font-mono select-text h-[58px]">
                            <div className="grid grid-cols-3 gap-1">
                              <div>
                                <div className="text-[8px] uppercase tracking-wider text-muted-foreground font-sans font-bold truncate">
                                  MEAN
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
                                  RIPPLE
                                </div>
                                <div className="font-semibold text-foreground truncate">
                                  {cp.accel_p2p != null
                                    ? `${cp.accel_p2p.toFixed(2)} g`
                                    : "—"}
                                </div>
                              </div>
                            </div>

                            <div className="border-t border-dashed border-border/60 pt-1 text-[9.5px] font-mono text-muted-foreground whitespace-nowrap overflow-hidden flex items-center justify-between">
                              <div className="truncate">
                                <span className="text-muted-foreground">Window: </span>
                                <span className="text-foreground">
                                  {formatTimestamp(cp.start).time} → {formatTimestamp(cp.end).time}
                                </span>
                              </div>
                              {cp.duration != null ? (
                                <span className="text-sky-500 font-semibold shrink-0 ml-1">
                                  ({cp.duration.toFixed(1)}s)
                                </span>
                              ) : null}
                            </div>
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

        {/* Center Column: Telemetry Strip + Spectrum & Time Series Stack */}
        <div className="flex-1 min-w-0 flex flex-col gap-1.5 overflow-hidden">
          {/* Top Telemetry & Diagnostics Banner: Separated into Vibration/Signal Metrics and Bearing Fault Kinematics */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-1.5 shrink-0 select-none">
            {/* 1. Overall Vibration & Signal Metrics Card (7 Columns on XL) */}
            <div className="xl:col-span-7 bg-card border border-border/70 rounded-md p-2 shadow-none flex flex-col justify-between">
              {/* Card Header */}
              <div className="flex items-center justify-between pb-1 mb-1 border-b border-border/40">
                <div className="flex items-center gap-1.5">
                  <Activity className="h-3 w-3 text-sky-400 shrink-0" />
                  <span className="text-[9.5px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    Vibration & Signal Metrics
                  </span>
                </div>
                {fftData && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[8.5px] font-mono text-muted-foreground">ISO 10816:</span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[8.5px] font-bold font-mono border ${fftData.rms > 4.5
                        ? "bg-rose-500/10 text-rose-400 border-rose-500/30"
                        : fftData.rms > 2.8
                          ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                          : fftData.rms > 1.4
                            ? "bg-sky-500/10 text-sky-400 border-sky-500/30"
                            : "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                        }`}
                    >
                      Zone {fftData.rms > 4.5 ? "D (Danger)" : fftData.rms > 2.8 ? "C (Alert)" : fftData.rms > 1.4 ? "B (Acceptable)" : "A (Good)"}
                    </span>
                  </div>
                )}
              </div>

              {/* Metrics Grid */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-x-2 gap-y-1 text-xs divide-x-0 sm:divide-x divide-border/30">
                {/* Velocity RMS */}
                <div className="flex flex-col">
                  <span className="text-[8.5px] font-mono uppercase text-muted-foreground">RMS Velocity</span>
                  <div className="flex items-baseline gap-1 font-mono mt-0.5">
                    <span className="text-xs font-bold text-foreground">
                      {fftData?.rms != null ? fftData.rms.toFixed(3) : "—"}
                    </span>
                    <span className="text-[9px] text-muted-foreground">mm/s</span>
                  </div>
                </div>

                {/* Acceleration RMS (g) */}
                <div className="flex flex-col sm:pl-2">
                  <span className="text-[8.5px] font-mono uppercase text-muted-foreground">RMS Accel</span>
                  <div className="flex items-baseline gap-1 font-mono mt-0.5">
                    <span className="text-xs font-bold text-foreground">
                      {timeData?.rms != null ? timeData.rms.toFixed(3) : "—"}
                    </span>
                    <span className="text-[9px] text-muted-foreground">g</span>
                  </div>
                </div>

                {/* Peak Acceleration (0-pk) */}
                <div className="flex flex-col sm:pl-2">
                  <span className="text-[8.5px] font-mono uppercase text-muted-foreground">Peak (0-pk)</span>
                  <div className="flex items-baseline gap-1 font-mono mt-0.5">
                    <span className="text-xs font-bold text-foreground">
                      {timeData?.peak != null ? timeData.peak.toFixed(3) : "—"}
                    </span>
                    <span className="text-[9px] text-muted-foreground">g</span>
                  </div>
                </div>

                {/* Peak-to-Peak (P-P) */}
                <div className="flex flex-col sm:pl-2">
                  <span className="text-[8.5px] font-mono uppercase text-muted-foreground">Peak-to-Peak</span>
                  <div className="flex items-baseline gap-1 font-mono mt-0.5">
                    <span className="text-xs font-bold text-foreground">
                      {timeData?.p2p != null ? timeData.p2p.toFixed(3) : "—"}
                    </span>
                    <span className="text-[9px] text-muted-foreground">g</span>
                  </div>
                </div>

                {/* Crest Factor & Kurtosis */}
                <div className="flex flex-col sm:pl-2">
                  <span className="text-[8.5px] font-mono uppercase text-muted-foreground">Crest / Kurt</span>
                  <div className="flex items-baseline gap-1 font-mono mt-0.5 text-xs font-bold text-foreground">
                    <span>{timeData?.crest_factor != null ? timeData.crest_factor.toFixed(1) : "—"}</span>
                    <span className="text-muted-foreground font-normal">/</span>
                    <span>{timeData?.kurtosis != null ? timeData.kurtosis.toFixed(1) : "—"}</span>
                  </div>
                </div>

                {/* Running Speed & Dominant Peak */}
                <div className="flex flex-col sm:pl-2">
                  <span className="text-[8.5px] font-mono uppercase text-muted-foreground">Speed (1X)</span>
                  <div className="flex items-baseline gap-1 font-mono mt-0.5">
                    <span className="text-xs font-bold text-foreground">
                      {fftData?.rpm != null
                        ? `${fftData.rpm.toFixed(0)}`
                        : currentSensor?.rpm != null
                          ? `${currentSensor.rpm.toFixed(0)}`
                          : "—"}
                    </span>
                    <span className="text-[8.5px] text-muted-foreground">
                      RPM {fftData?.rpm ? `(${(fftData.rpm / 60).toFixed(1)}Hz)` : ""}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Bearing Fault Kinematics Card (5 Columns on XL) */}
            <div className="xl:col-span-5 bg-card border border-border/70 rounded-md p-2 shadow-none flex flex-col justify-between">
              {/* Card Header */}
              <div className="flex items-center justify-between pb-1 mb-1 border-b border-border/40">
                <div className="flex items-center gap-1.5">
                  <Layers className="h-3 w-3 text-amber-400 shrink-0" />
                  <span className="text-[9.5px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    Bearing Fault Kinematics
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[8.5px] font-mono text-muted-foreground/70">ISO 15243</span>
                </div>
              </div>

              {/* Defects Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-2 gap-y-1 text-xs divide-x-0 sm:divide-x divide-border/30">
                {/* BPFO */}
                <div className="flex flex-col">
                  <div className="flex items-center justify-between text-[8.5px] font-mono uppercase">
                    <span className="flex items-center gap-1 text-rose-400 font-bold">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-500 shrink-0" />
                      BPFO (Outer)
                    </span>
                    {currentDefectFreqs?.bpfo_orders != null && (
                      <span className="text-[8.5px] text-rose-400/80 font-mono font-semibold">
                        {currentDefectFreqs.bpfo_orders.toFixed(2)}X
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1 font-mono mt-0.5">
                    <span className="text-xs font-bold text-foreground">
                      {currentDefectFreqs?.bpfo_hz != null && !isNaN(currentDefectFreqs.bpfo_hz)
                        ? currentDefectFreqs.bpfo_hz.toFixed(1)
                        : "—"}
                    </span>
                    <span className="text-[9px] text-muted-foreground">Hz</span>
                  </div>
                </div>

                {/* BPFI */}
                <div className="flex flex-col sm:pl-2">
                  <div className="flex items-center justify-between text-[8.5px] font-mono uppercase">
                    <span className="flex items-center gap-1 text-orange-400 font-bold">
                      <span className="h-1.5 w-1.5 rounded-full bg-orange-500 shrink-0" />
                      BPFI (Inner)
                    </span>
                    {currentDefectFreqs?.bpfi_orders != null && (
                      <span className="text-[8.5px] text-orange-400/80 font-mono font-semibold">
                        {currentDefectFreqs.bpfi_orders.toFixed(2)}X
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1 font-mono mt-0.5">
                    <span className="text-xs font-bold text-foreground">
                      {currentDefectFreqs?.bpfi_hz != null && !isNaN(currentDefectFreqs.bpfi_hz)
                        ? currentDefectFreqs.bpfi_hz.toFixed(1)
                        : "—"}
                    </span>
                    <span className="text-[9px] text-muted-foreground">Hz</span>
                  </div>
                </div>

                {/* BSF */}
                <div className="flex flex-col sm:pl-2">
                  <div className="flex items-center justify-between text-[8.5px] font-mono uppercase">
                    <span className="flex items-center gap-1 text-cyan-400 font-bold">
                      <span className="h-1.5 w-1.5 rounded-full bg-cyan-500 shrink-0" />
                      BSF (Ball)
                    </span>
                    {currentDefectFreqs?.bsf_orders != null && (
                      <span className="text-[8.5px] text-cyan-400/80 font-mono font-semibold">
                        {currentDefectFreqs.bsf_orders.toFixed(2)}X
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1 font-mono mt-0.5">
                    <span className="text-xs font-bold text-foreground">
                      {currentDefectFreqs?.bsf_hz != null && !isNaN(currentDefectFreqs.bsf_hz)
                        ? currentDefectFreqs.bsf_hz.toFixed(1)
                        : "—"}
                    </span>
                    <span className="text-[9px] text-muted-foreground">Hz</span>
                  </div>
                </div>

                {/* FTF */}
                <div className="flex flex-col sm:pl-2">
                  <div className="flex items-center justify-between text-[8.5px] font-mono uppercase">
                    <span className="flex items-center gap-1 text-emerald-400 font-bold">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                      FTF (Cage)
                    </span>
                    {currentDefectFreqs?.ftf_orders != null && (
                      <span className="text-[8.5px] text-emerald-400/80 font-mono font-semibold">
                        {currentDefectFreqs.ftf_orders.toFixed(2)}X
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1 font-mono mt-0.5">
                    <span className="text-xs font-bold text-foreground">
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

          {/* Central Charts Stack (FFT + Resizable Divider + Waveform) */}
          <div className="flex-1 min-h-0 flex flex-col gap-1 overflow-hidden">
            {/* Main Analysis Chart Card (Flex-1 Responsive) */}
            <div className="bg-card border border-border/70 rounded-md p-2 shadow-none flex flex-col flex-1 min-h-[160px] overflow-hidden">
              {/* Workstation Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-border/50 shrink-0">
                {/* Header Title */}
                <div className="flex items-center gap-2 overflow-hidden">
                  <span className="h-1.5 w-1.5 rounded-full bg-sky-500 shrink-0" />
                  <span className="font-bold text-[10px] uppercase tracking-wider text-foreground font-mono shrink-0">
                    FFT Spectrum
                  </span>
                </div>

                {/* Tri-Axial Selector */}
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-mono font-medium uppercase text-muted-foreground mr-0.5">
                    Axis:
                  </span>
                  {(["x", "y", "z"] as AxisType[]).map((ax) => (
                    <button
                      key={ax}
                      type="button"
                      onClick={() => setSelectedAxis(ax)}
                      className={`w-6 h-6 rounded text-[11px] font-mono font-bold uppercase transition-colors cursor-pointer border ${selectedAxis === ax
                        ? "bg-foreground text-background border-foreground font-black"
                        : "bg-muted/30 text-muted-foreground hover:text-foreground border-transparent"
                        }`}
                    >
                      {ax}
                    </button>
                  ))}
                </div>

                {/* Engineering Units Selector */}
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-mono font-medium uppercase text-muted-foreground mr-0.5">
                    Unit:
                  </span>
                  <div className="flex items-center bg-muted/30 p-0.5 rounded border border-border/50 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSelectedUnit("accel")}
                      className={`px-2 py-0.5 rounded font-mono font-medium transition-colors cursor-pointer ${selectedUnit === "accel"
                        ? "bg-background text-foreground font-bold shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                        }`}
                      title="Acceleration g Peak"
                    >
                      Accel (g)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedUnit("vel")}
                      className={`px-2 py-0.5 rounded font-mono font-medium transition-colors cursor-pointer ${selectedUnit === "vel"
                        ? "bg-background text-foreground font-bold shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                        }`}
                      title="Velocity mm/s RMS (ISO 10816 Severity)"
                    >
                      Velocity (mm/s)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedUnit("disp")}
                      className={`px-2 py-0.5 rounded font-mono font-medium transition-colors cursor-pointer ${selectedUnit === "disp"
                        ? "bg-background text-foreground font-bold shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                        }`}
                      title="Displacement microns Peak-to-Peak"
                    >
                      Disp (µm)
                    </button>
                  </div>
                </div>

                {/* Overlays Toggle Buttons */}
                <div className="flex items-center gap-1">
                  {/* Baseline Overlay Toggle */}
                  <button
                    type="button"
                    onClick={() => setShowBaseline((prev) => !prev)}
                    className={`h-6 px-2 rounded text-[11px] font-medium border flex items-center gap-1 transition-colors cursor-pointer ${showBaseline
                      ? "bg-rose-500/10 border-rose-500/40 text-rose-500 font-semibold"
                      : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${showBaseline ? "bg-rose-500 animate-pulse" : "bg-muted-foreground"
                        }`}
                    />
                    Baseline
                    {baseLoading && <RefreshCw className="h-2.5 w-2.5 animate-spin" />}
                  </button>

                  {/* Bearing Defect Harmonics Toggle */}
                  {(mode === "fft" || mode === "defects") && (
                    <button
                      type="button"
                      onClick={() => setShowDefects((prev) => !prev)}
                      className={`h-6 px-2 rounded text-[11px] font-medium border flex items-center gap-1.5 transition-colors cursor-pointer ${showDefects
                        ? "bg-amber-500/10 border-amber-500/40 text-amber-400 font-semibold"
                        : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground"
                        }`}
                      title="Toggle ISO 15243 Kinematic Defect Markers (BPFO, BPFI, BSF, FTF)"
                    >
                      <Layers className="h-3 w-3" />
                      <span>Defects</span>
                      {showDefects && (
                        <span className="flex items-center gap-0.5 ml-0.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" title="BPFO" />
                          <span className="h-1.5 w-1.5 rounded-full bg-orange-500" title="BPFI" />
                          <span className="h-1.5 w-1.5 rounded-full bg-cyan-500" title="BSF" />
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" title="FTF" />
                        </span>
                      )}
                    </button>
                  )}

                  {/* Dominant Peak Marker Toggle */}
                  {(mode === "fft" || mode === "defects") && (
                    <button
                      type="button"
                      onClick={() => setShowDominant((prev) => !prev)}
                      className={`h-6 px-2 rounded text-[11px] font-medium border flex items-center gap-1 transition-colors cursor-pointer ${showDominant
                        ? "bg-sky-500/10 border-sky-500/40 text-sky-500 font-semibold"
                        : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground"
                        }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      Dominant Peak
                    </button>
                  )}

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
                      className={`h-6 px-2 rounded text-[11px] font-mono font-medium border flex items-center gap-1 transition-colors cursor-pointer ${fftAutoscaleY
                        ? "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground"
                        : "bg-amber-500/10 border-amber-500/40 text-amber-400 font-semibold hover:bg-amber-500/20"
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
                  <div className="absolute top-2 right-2 z-20 flex items-center gap-1.5 px-2 py-1 rounded bg-card/90 border border-sky-500/40 text-[10px] font-mono text-foreground shadow-md backdrop-blur-sm pointer-events-none animate-in fade-in duration-100">
                    <RefreshCw className="h-3 w-3 animate-spin text-sky-400" />
                    <span>Updating spectrum...</span>
                  </div>
                )}

                {/* Error State */}
                {error && (
                  <div className="absolute inset-0 bg-background/90 z-30 flex flex-col items-center justify-center gap-2 py-6 text-center max-w-md mx-auto">
                    <AlertTriangle className="h-5 w-5 text-rose-500" />
                    <span className="text-xs font-bold text-foreground">Spectrum Data Unavailable</span>
                    <p className="text-[11px] text-muted-foreground">{error}</p>
                    <Button variant="outline" size="sm" onClick={fetchData} className="mt-1 text-xs h-7 rounded">
                      Retry Query
                    </Button>
                  </div>
                )}

                {/* Empty State */}
                {!loading && !error && (!chartSeriesData || chartSeriesData.x.length === 0) && (
                  <div className="absolute inset-0 bg-card z-10 flex flex-col items-center justify-center gap-2 py-8 text-muted-foreground text-center">
                    <Activity className="h-6 w-6 opacity-30 text-sky-500" />
                    <span className="text-xs font-bold text-foreground">No Telemetry Buffers</span>
                    <p className="text-[10px] text-muted-foreground">
                      No waveform chunk recorded for Checkpoint #{activeCheckpointId} on {selectedAxis.toUpperCase()} axis.
                    </p>
                  </div>
                )}
              </div>

              {/* Dual-Handle Client-Side Range Zoom Scrub Bar (Dense & Compact) */}
              {chartSeriesData && (
                <div className="pt-1 border-t border-border/50 flex items-center gap-2 shrink-0">
                  {/* Range Slider Track */}
                  <div
                    ref={sliderTrackRef}
                    onWheel={handleSliderWheel}
                    className="relative flex-1 h-2 bg-muted/40 rounded cursor-ew-resize overflow-hidden group hover:bg-muted/60 transition-colors"
                    title="Drag handles or scroll mouse wheel over track to zoom X-axis"
                  >
                    {/* Active Selection Fill */}
                    <div
                      className="absolute top-0 bottom-0 bg-sky-500/20 border-x border-sky-500/80"
                      style={{
                        left: `${sliderPercentage.left}%`,
                        right: `${sliderPercentage.right}%`,
                      }}
                    />

                    {/* Left Handle */}
                    <div
                      onMouseDown={handleSliderDrag("min")}
                      onTouchStart={handleSliderDrag("min")}
                      className="absolute top-0 bottom-0 w-2.5 bg-sky-500 rounded-l cursor-ew-resize flex items-center justify-center hover:bg-sky-400 transition-colors"
                      style={{ left: `calc(${sliderPercentage.left}% - 5px)` }}
                    />

                    {/* Right Handle */}
                    <div
                      onMouseDown={handleSliderDrag("max")}
                      onTouchStart={handleSliderDrag("max")}
                      className="absolute top-0 bottom-0 w-2.5 bg-sky-500 rounded-r cursor-ew-resize flex items-center justify-center hover:bg-sky-400 transition-colors"
                      style={{ right: `calc(${sliderPercentage.right}% - 5px)` }}
                    />
                  </div>

                  {/* Reset Button next to the slider */}
                  <button
                    type="button"
                    onClick={handleResetFftZoom}
                    className="h-5 px-1.5 rounded text-[10px] font-mono text-muted-foreground hover:text-foreground hover:bg-muted/40 flex items-center gap-1 cursor-pointer transition-colors border border-border/60 shrink-0"
                    title="Reset Zoom & Scales to default"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    <span>Reset</span>
                  </button>
                </div>
              )}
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
                <div className="flex items-center justify-between pb-1 border-b border-border/50 shrink-0">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500 shrink-0" />
                    <span className="font-bold text-[10px] uppercase tracking-wider text-foreground font-mono shrink-0">
                      Time Series Waveform
                    </span>
                    {timeData && (
                      <div className="flex items-center gap-1.5 overflow-hidden">
                        {timeZoomLoading && (
                          <RefreshCw className="h-3 w-3 animate-spin text-sky-400 shrink-0" />
                        )}
                      </div>
                    )}
                  </div>

                  {timeData && (
                    <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground shrink-0">
                      <span>RMS: <strong className="text-foreground">{timeData.rms != null ? timeData.rms.toFixed(4) : "—"} g</strong></span>
                      <span>Peak: <strong className="text-foreground">{timeData.peak != null ? timeData.peak.toFixed(4) : "—"} g</strong></span>
                      <span>P2P: <strong className="text-foreground">{timeData.p2p != null ? timeData.p2p.toFixed(4) : "—"} g</strong></span>
                      {timeData.crest_factor != null && (
                        <span>Crest: <strong className="text-foreground">{timeData.crest_factor.toFixed(2)}</strong></span>
                      )}
                      {timeData.kurtosis != null && (
                        <span>Kurt: <strong className="text-foreground">{timeData.kurtosis.toFixed(2)}</strong></span>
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
                          className="text-[10px] bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30 px-1.5 py-0.5 rounded flex items-center gap-1 ml-1 cursor-pointer font-medium shadow-sm transition-colors font-mono"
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
                    <div className="absolute top-2 right-2 z-20 flex items-center gap-1.5 px-2 py-1 rounded bg-card/90 border border-sky-500/40 text-[10px] font-mono text-foreground shadow-md backdrop-blur-sm pointer-events-none animate-in fade-in duration-100">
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
                        No waveform chunk recorded for Checkpoint #{activeCheckpointId} on {selectedAxis.toUpperCase()} axis.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Professional Analyzer Settings Drawer (Occupies Full Height till Header) */}
        {isSettingsOpen && (
          <div className="w-[315px] shrink-0 bg-card border border-border/80 rounded-md flex flex-col overflow-hidden shadow-2xl z-20">
            {/* Panel Header */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-border/70 bg-muted/20 shrink-0">
              <div className="flex items-center gap-2">
                <div className="h-6 w-6 rounded bg-sky-500/10 border border-sky-500/30 flex items-center justify-center">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-[11px] text-foreground uppercase tracking-wider block leading-tight">
                      Analyzer Config
                    </span>
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" title="DSP Active" />
                  </div>
                  <span className="text-[9px] text-muted-foreground font-mono">DSP Engine & Transforms</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/40 cursor-pointer transition-colors"
                title="Close Configuration Panel"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Scrollable Settings Content */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-3 text-[11px] font-mono select-none">
              {/* Quick Presets */}
              <div className="space-y-1.5">
                <span className="text-[9px] uppercase tracking-wider font-bold text-muted-foreground block">
                  Diagnostic Presets
                </span>
                <div className="grid grid-cols-3 gap-1 bg-muted/20 p-0.5 rounded border border-border/50">
                  <button
                    type="button"
                    onClick={() => applyPreset("iso")}
                    className="px-1 py-1 rounded hover:bg-sky-500/10 text-[9.5px] text-foreground font-medium text-center cursor-pointer transition-colors"
                  >
                    ISO Standard
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset("bearing")}
                    className="px-1 py-1 rounded hover:bg-sky-500/10 text-[9.5px] text-foreground font-medium text-center cursor-pointer transition-colors"
                  >
                    Bearing Fault
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset("shock")}
                    className="px-1 py-1 rounded hover:bg-sky-500/10 text-[9.5px] text-foreground font-medium text-center cursor-pointer transition-colors"
                  >
                    Transient
                  </button>
                </div>
              </div>

              {/* Spectral (FFT) Settings */}
              <div className="space-y-1.5 pt-2 border-t border-border/50">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] uppercase tracking-wider font-bold text-muted-foreground">
                    Window Function
                  </span>
                  <span className="text-[9px] text-sky-400 capitalize font-semibold">{windowFunction}</span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {["hann", "hamming", "flattop", "blackman", "rectangular"].map((win) => (
                    <button
                      key={win}
                      type="button"
                      onClick={() => setWindowFunction(win)}
                      className={`px-1 py-1 rounded border text-[9.5px] font-medium text-center capitalize cursor-pointer transition-colors ${windowFunction === win
                        ? "bg-sky-500 text-white border-sky-400 font-bold shadow-xs"
                        : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                        }`}
                    >
                      {win === "flattop" ? "Flat Top" : win === "rectangular" ? "Uniform" : win}
                    </button>
                  ))}
                </div>
              </div>

              {/* Spectral Lines (Expanded Options) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] uppercase tracking-wider font-bold text-muted-foreground">
                    FFT Spectral Lines
                  </span>
                  <span className="text-[9px] text-sky-400 font-bold">{fftLines.toLocaleString()} Lines</span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[400, 800, 1600, 2500, 3200, 6400, 12800, 20000].map((lines) => (
                    <button
                      key={lines}
                      type="button"
                      onClick={() => setFftLines(lines)}
                      className={`py-1 rounded border text-[9.5px] font-mono font-medium text-center cursor-pointer transition-colors ${fftLines === lines
                        ? "bg-sky-500 text-white border-sky-400 font-bold shadow-xs"
                        : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                        }`}
                    >
                      {lines >= 1000 ? `${(lines / 1000).toFixed(lines % 1000 === 0 ? 0 : 1)}k` : lines}
                    </button>
                  ))}
                </div>
              </div>

              {/* AC High-Pass Filter */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] uppercase tracking-wider font-bold text-muted-foreground">
                    AC High-Pass Cutoff
                  </span>
                  <span className="text-[9px] text-sky-400 font-semibold">{hpCutoffFreq} Hz</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[0.0, 1.0, 2.0, 5.0, 10.0].map((hz) => (
                    <button
                      key={hz}
                      type="button"
                      onClick={() => setHpCutoffFreq(hz)}
                      className={`py-1 rounded border text-[9.5px] font-medium text-center cursor-pointer transition-colors ${hpCutoffFreq === hz
                        ? "bg-sky-500 text-white border-sky-400 font-bold shadow-xs"
                        : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                        }`}
                    >
                      {hz === 0 ? "DC" : `${hz}Hz`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Coordinate Axis Scaling (X & Y Independent) */}
              <div className="space-y-2 pt-2 border-t border-border/50">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] uppercase tracking-wider font-bold text-muted-foreground">
                    Axis Coordinate Scaling
                  </span>
                  <span className="text-[8.5px] text-muted-foreground/70 font-mono">X · Y Independent</span>
                </div>

                {/* X-Axis Scale */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[9px]">
                    <span className="text-muted-foreground">X-Axis (Frequency)</span>
                    <span className="text-sky-400 capitalize font-medium">{xScaleType}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 bg-muted/20 p-0.5 rounded border border-border/50">
                    <button
                      type="button"
                      onClick={() => {
                        setXScaleType("linear")
                        if (fftData && fftData.frequencies.length > 0) {
                          setSliderMin(fftData.frequencies[0])
                          setSliderMax(Math.min(fftData.frequencies[fftData.frequencies.length - 1], 10000))
                        }
                      }}
                      className={`py-1 rounded text-[9.5px] font-medium text-center cursor-pointer transition-colors ${xScaleType === "linear"
                        ? "bg-background text-foreground font-bold shadow-xs border border-border/60"
                        : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                      Linear (Hz)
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
                      className={`py-1 rounded text-[9.5px] font-medium text-center cursor-pointer transition-colors ${xScaleType === "log"
                        ? "bg-background text-foreground font-bold shadow-xs border border-border/60"
                        : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                      Logarithmic (Decades)
                    </button>
                  </div>
                </div>

                {/* Y-Axis Scale */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[9px]">
                    <span className="text-muted-foreground">Y-Axis (Amplitude)</span>
                    <span className="text-sky-400 capitalize font-medium">
                      {amplitudeScaling === "db" ? "Decibel (dB)" : "Linear"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 bg-muted/20 p-0.5 rounded border border-border/50">
                    <button
                      type="button"
                      onClick={() => setAmplitudeScaling("linear")}
                      className={`py-1 rounded text-[9.5px] font-medium text-center cursor-pointer transition-colors ${amplitudeScaling === "linear"
                        ? "bg-background text-foreground font-bold shadow-xs border border-border/60"
                        : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                      Linear (Engineering)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAmplitudeScaling("db")}
                      className={`py-1 rounded text-[9.5px] font-medium text-center cursor-pointer transition-colors ${amplitudeScaling === "db"
                        ? "bg-background text-foreground font-bold shadow-xs border border-border/60"
                        : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                      Decibel (dB Log)
                    </button>
                  </div>
                </div>

                {/* FFT Y-Axis Autoscale Toggle & Range Controls */}
                <div className="space-y-1.5 pt-1.5 border-t border-border/40">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] uppercase tracking-wider font-bold text-muted-foreground flex items-center gap-1.5">
                      <span className={`h-1.5 w-1.5 rounded-full ${fftAutoscaleY ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} />
                      FFT Y-Axis Autoscale
                    </span>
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
                          setFftAutoscaleY(false)
                        }
                      }}
                      className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer transition-colors border ${fftAutoscaleY
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/25"
                        : "bg-amber-500/15 border-amber-500/40 text-amber-400 hover:bg-amber-500/25"
                        }`}
                    >
                      {fftAutoscaleY ? "AUTOSCALE: ON" : "AUTOSCALE: OFF"}
                    </button>
                  </div>

                  <div className="text-[8.5px] text-muted-foreground">
                    {fftAutoscaleY ? (
                      <span className="text-emerald-400/90 font-mono">
                        ✓ Dynamic scaling (+15% headroom above peak)
                      </span>
                    ) : (
                      <span className="text-amber-400/90 font-mono">
                        ⚠ Fixed scale: {fftManualYMax != null ? `${fftManualYMax.toFixed(3)} ${chartSeriesData?.unitSuffix ?? ""}` : "Manual / Zoomed"}
                      </span>
                    )}
                  </div>

                  {/* Manual Y Limits Quick Presets when Autoscale is OFF */}
                  {!fftAutoscaleY && (
                    <div className="space-y-1.5 bg-muted/10 p-1.5 rounded border border-border/60 animate-in fade-in duration-150">
                      <div className="flex items-center justify-between text-[8.5px] text-muted-foreground font-mono">
                        <span>Quick Y-Max Limit:</span>
                        <button
                          type="button"
                          onClick={() => {
                            setFftAutoscaleY(true)
                            setFftManualYMax(null)
                            setFftManualYMin(null)
                            if (uplotInstanceRef.current) {
                              uplotInstanceRef.current.setScale("y", { auto: true } as any)
                            }
                          }}
                          className="text-sky-400 hover:underline cursor-pointer"
                        >
                          Reset Auto
                        </button>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        {(amplitudeScaling === "db"
                          ? [20, 40, 60, 80]
                          : selectedUnit === "vel"
                            ? [1, 5, 10, 25, 50, 100, 200, 500]
                            : selectedUnit === "disp"
                              ? [10, 50, 100, 250, 500, 1000, 2000, 5000]
                              : [0.1, 0.5, 1.0, 2.0, 5.0, 10.0, 20.0, 50.0]
                        ).map((limit) => (
                          <button
                            key={limit}
                            type="button"
                            onClick={() => {
                              setFftAutoscaleY(false)
                              setFftManualYMax(limit)
                              setFftManualYMin(amplitudeScaling === "db" ? -limit : 0)
                              if (uplotInstanceRef.current) {
                                uplotInstanceRef.current.setScale("y", {
                                  min: amplitudeScaling === "db" ? -limit : 0,
                                  max: limit,
                                })
                              }
                            }}
                            className={`py-0.5 rounded border text-[9px] font-mono text-center cursor-pointer transition-colors ${fftManualYMax === limit
                              ? "bg-sky-500 text-white border-sky-400 font-bold"
                              : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                              }`}
                          >
                            {limit}{amplitudeScaling === "db" ? "dB" : ""}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1 pt-1">
                        <div className="flex-1 flex items-center bg-muted/20 border border-border/60 rounded px-1.5 py-0.5">
                          <span className="text-[8.5px] text-muted-foreground mr-1">Max:</span>
                          <input
                            type="number"
                            step="any"
                            value={fftCustomYInput}
                            onChange={(e) => setFftCustomYInput(e.target.value)}
                            placeholder={fftManualYMax != null ? String(fftManualYMax.toFixed(2)) : "e.g. 5.0"}
                            className="w-full bg-transparent text-[9.5px] font-mono focus:outline-none"
                          />
                          <span className="text-[8.5px] text-muted-foreground ml-1">
                            {chartSeriesData?.unitSuffix ?? ""}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const val = parseFloat(fftCustomYInput)
                            if (!isNaN(val) && val > 0) {
                              setFftAutoscaleY(false)
                              setFftManualYMax(val)
                              setFftManualYMin(0)
                              if (uplotInstanceRef.current) {
                                uplotInstanceRef.current.setScale("y", { min: 0, max: val })
                              }
                            }
                          }}
                          className="px-2 py-0.5 rounded bg-sky-500 text-white hover:bg-sky-600 text-[9px] font-medium cursor-pointer transition-colors"
                        >
                          Set
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Interactive Zoom Gestures Guide */}
                <div className="space-y-1 pt-1.5 border-t border-border/40">
                  <span className="text-[8.5px] uppercase tracking-wider font-bold text-muted-foreground block">
                    Independent Zoom Controls
                  </span>
                  <div className="bg-muted/10 p-1.5 rounded border border-border/50 text-[8.5px] font-mono text-muted-foreground space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sky-400 font-bold">Left Axis (Y):</span>
                      <span>Scroll to zoom Y (Amplitude)</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sky-400 font-bold">Bottom Axis (X):</span>
                      <span>Scroll to zoom X (Freq / Time)</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sky-400 font-bold">Scrub Bar:</span>
                      <span>Drag or scroll wheel to zoom</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sky-400 font-bold">Plot Canvas:</span>
                      <span>Scroll for X · Shift+Scroll for Y</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sky-400 font-bold">Double-Click:</span>
                      <span>Reset all zoom and scales</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Kinematic Defect Markers (Refined Diagnostic List Layout) */}
              <div className="space-y-1.5 pt-2 border-t border-border/50">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] uppercase tracking-wider font-bold text-muted-foreground">
                    Kinematic Fault Markers
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setFaultBPFO(true)
                        setFaultBPFI(true)
                        setFaultBSF(true)
                        setFaultFTF(true)
                      }}
                      className="px-1.5 py-0.5 rounded text-[8.5px] font-mono text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
                    >
                      All
                    </button>
                    <span className="text-[8px] text-muted-foreground/40">|</span>
                    <button
                      type="button"
                      onClick={() => {
                        setFaultBPFO(false)
                        setFaultBPFI(false)
                        setFaultBSF(false)
                        setFaultFTF(false)
                      }}
                      className="px-1.5 py-0.5 rounded text-[8.5px] font-mono text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
                    >
                      None
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  {[
                    {
                      key: "BPFO",
                      name: "Outer Race",
                      state: faultBPFO,
                      setter: setFaultBPFO,
                      theme: BEARING_DEFECT_THEMES.BPFO,
                      hz: currentDefectFreqs?.bpfo_hz,
                      order: currentDefectFreqs?.bpfo_orders,
                    },
                    {
                      key: "BPFI",
                      name: "Inner Race",
                      state: faultBPFI,
                      setter: setFaultBPFI,
                      theme: BEARING_DEFECT_THEMES.BPFI,
                      hz: currentDefectFreqs?.bpfi_hz,
                      order: currentDefectFreqs?.bpfi_orders,
                    },
                    {
                      key: "BSF",
                      name: "Ball Spin",
                      state: faultBSF,
                      setter: setFaultBSF,
                      theme: BEARING_DEFECT_THEMES.BSF,
                      hz: currentDefectFreqs?.bsf_hz,
                      order: currentDefectFreqs?.bsf_orders,
                    },
                    {
                      key: "FTF",
                      name: "Cage (Train)",
                      state: faultFTF,
                      setter: setFaultFTF,
                      theme: BEARING_DEFECT_THEMES.FTF,
                      hz: currentDefectFreqs?.ftf_hz,
                      order: currentDefectFreqs?.ftf_orders,
                    },
                  ].map((item) => (
                    <div
                      key={item.key}
                      onClick={() => item.setter((p) => !p)}
                      className={`flex items-center justify-between px-2 py-1.5 rounded border text-[9.5px] cursor-pointer transition-all ${item.state
                        ? "bg-card hover:bg-muted/30 border-border/80 text-foreground"
                        : "bg-muted/10 hover:bg-muted/25 border-border/40 text-muted-foreground/50 opacity-60"
                        }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`px-1 py-0.2 rounded text-[8.5px] font-bold border ${item.theme.bgClass} ${item.theme.textClass} ${item.theme.borderClass}`}
                        >
                          {item.key}
                        </span>
                        <span className="truncate text-[9.5px] font-medium text-foreground/90">{item.name}</span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right font-mono text-[9px] leading-tight text-muted-foreground">
                          {item.hz != null && !isNaN(item.hz) ? (
                            <span>
                              <span className="text-foreground/90 font-semibold">{item.hz.toFixed(1)}</span>Hz
                              {item.order != null && (
                                <span className="text-muted-foreground/70 ml-1">({item.order.toFixed(2)}X)</span>
                              )}
                            </span>
                          ) : (
                            <span>—</span>
                          )}
                        </div>

                        <div
                          className={`h-3.5 w-6 rounded-full p-0.5 flex items-center transition-colors ${item.state ? "bg-sky-500 justify-end" : "bg-muted/80 justify-start"
                            }`}
                        >
                          <div
                            className={`h-2.5 w-2.5 rounded-full transition-transform ${item.state ? "bg-white shadow-xs" : "bg-muted-foreground/40"
                              }`}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Harmonic Cursors */}
              <div className="space-y-1.5 pt-2 border-t border-border/50">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] uppercase tracking-wider font-bold text-muted-foreground">
                    Harmonic Cursors
                  </span>
                  <span className="text-[9px] text-sky-400 font-semibold">
                    {harmonicOrdersCount} Orders (1X..{harmonicOrdersCount}X)
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {[1, 3, 5, 8, 10].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setHarmonicOrdersCount(count)}
                      className={`flex-1 py-1 rounded border text-[9.5px] font-medium text-center cursor-pointer transition-colors ${harmonicOrdersCount === count
                        ? "bg-sky-500 text-white border-sky-400 font-bold shadow-xs"
                        : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                        }`}
                    >
                      {count}X
                    </button>
                  ))}
                </div>
              </div>

              {/* Time Window Zoom */}
              <div className="space-y-1.5 pt-2 border-t border-border/50">
                <span className="text-[9px] uppercase tracking-wider font-bold text-muted-foreground block">
                  Time Domain Range
                </span>
                <div className="flex items-center gap-1">
                  <div className="flex-1 flex items-center bg-muted/20 border border-border/60 rounded px-1.5 py-0.5">
                    <span className="text-[8.5px] text-muted-foreground mr-1">Start:</span>
                    <input
                      type="text"
                      value={manualStartSec}
                      onChange={(e) => setManualStartSec(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-transparent text-[9.5px] font-mono focus:outline-none"
                    />
                    <span className="text-[8.5px] text-muted-foreground">s</span>
                  </div>
                  <div className="flex-1 flex items-center bg-muted/20 border border-border/60 rounded px-1.5 py-0.5">
                    <span className="text-[8.5px] text-muted-foreground mr-1">End:</span>
                    <input
                      type="text"
                      value={manualEndSec}
                      onChange={(e) => setManualEndSec(e.target.value)}
                      placeholder="1.00"
                      className="w-full bg-transparent text-[9.5px] font-mono focus:outline-none"
                    />
                    <span className="text-[8.5px] text-muted-foreground">s</span>
                  </div>
                </div>
                <div className="flex items-center gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={handleApplyManualZoom}
                    className="flex-1 py-1 rounded bg-sky-500/10 border border-sky-500/30 text-sky-400 hover:bg-sky-500/20 text-[9.5px] font-medium text-center cursor-pointer transition-colors"
                  >
                    Apply Range
                  </button>
                  <button
                    type="button"
                    onClick={handleResetTimeZoom}
                    className="px-2 py-1 rounded border border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40 text-[9.5px] font-medium text-center cursor-pointer transition-colors"
                  >
                    Reset Full
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
