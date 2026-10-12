import React, { useState, useEffect, useMemo, useCallback, useRef } from "react"
import {
  TrendingUp,
  Activity,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  AlertOctagon,
  CheckCircle2,
  Sliders,
  PanelLeftClose,
  PanelLeftOpen,
  Gauge,
  Info,
  Box,
  Palette,
  Camera,
  RotateCw,
  Calendar,
  Layers,
  CheckSquare,
  Square,
  Search,
  Eye,
  X,
  SlidersHorizontal,
  Sparkles,
  ChevronDown,
} from "lucide-react"
import {
  api,
  Machine,
  MasterTable,
  TrendPoint,
  TrendAnalyticsSummary,
  FftPlotResponse,
  CheckpointBrief,
} from "@/services/api"
import { TrendingChart, TrendMetricMode, TrendScaleMode } from "@/components/vibration/TrendingChart"
import {
  Waterfall3DPlot,
  WaterfallSlice,
  WaterfallStyle,
  ColormapTheme,
  CameraPreset,
} from "@/components/vibration/Waterfall3DPlot"
import { useTheme } from "@/context/ThemeContext"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface AnalyticsPageProps {
  machines: Machine[]
  masterTables: MasterTable[]
  initialMachineId?: number
  onNavigateToDiagnostics: (machineId?: number, checkpointId?: number) => void
}

type TimeHorizon = "24h" | "7d" | "30d" | "90d" | "all"
type AxisFilter = "ALL" | "X" | "Y" | "Z"
type TriggerFilter = "all" | "idle" | "interval" | "manual"

const ISO_ZONES = [
  {
    zone: "A",
    range: "< 2.30",
    condition: "Good",
    description: "Newly commissioned machines in prime condition",
    textColor: "text-emerald-500 dark:text-emerald-400",
    dotColor: "bg-emerald-500",
    activeBg: "bg-emerald-500/10 border-emerald-500/40",
    badgeClass: "text-emerald-500 bg-emerald-500/15 border-emerald-500/30",
  },
  {
    zone: "B",
    range: "2.30 – 4.50",
    condition: "Acceptable",
    description: "Unrestricted long-term continuous operation",
    textColor: "text-sky-500 dark:text-sky-400",
    dotColor: "bg-sky-500",
    activeBg: "bg-sky-500/10 border-sky-500/40",
    badgeClass: "text-sky-400 bg-sky-500/15 border-sky-500/30",
  },
  {
    zone: "C",
    range: "4.50 – 7.10",
    condition: "Warning",
    description: "Remedial action required; limited operation",
    textColor: "text-amber-500 dark:text-amber-400",
    dotColor: "bg-amber-500",
    activeBg: "bg-amber-500/10 border-amber-500/40",
    badgeClass: "text-amber-400 bg-amber-500/15 border-amber-500/30",
  },
  {
    zone: "D",
    range: "> 7.10",
    condition: "Critical",
    description: "Danger of damage; immediate shutdown recommended",
    textColor: "text-rose-500 dark:text-rose-400",
    dotColor: "bg-rose-500",
    activeBg: "bg-rose-500/10 border-rose-500/40",
    badgeClass: "text-rose-400 bg-rose-500/15 border-rose-500/30",
  },
]

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({
  machines,
  masterTables,
  initialMachineId,
  onNavigateToDiagnostics,
}) => {
  // Navigation & Filter States
  const [selectedMachineId, setSelectedMachineId] = useState<number | null>(() => {
    if (initialMachineId) return initialMachineId
    return machines.length > 0 ? machines[0].id : null
  })

  // Synchronize initialMachineId if provided
  useEffect(() => {
    if (initialMachineId) {
      setSelectedMachineId(initialMachineId)
    } else if (machines.length > 0 && selectedMachineId == null) {
      setSelectedMachineId(machines[0].id)
    }
  }, [initialMachineId, machines, selectedMachineId])

  const [selectedMasterId, setSelectedMasterId] = useState<number | null>(null)
  const [selectedAxis, setSelectedAxis] = useState<AxisFilter>("ALL")
  const [selectedTrigger, setSelectedTrigger] = useState<TriggerFilter>("all")
  const [selectedHorizon, setSelectedHorizon] = useState<TimeHorizon>("30d")
  const [metricMode, setMetricMode] = useState<TrendMetricMode>("velocity")
  const [scaleMode, setScaleMode] = useState<TrendScaleMode>("iso")
  const [showThresholds, setShowThresholds] = useState<boolean>(true)
  const [showForecast, setShowForecast] = useState<boolean>(true)
  const [showSidebar, setShowSidebar] = useState<boolean>(true)
  const { theme } = useTheme()
  const isDark = theme === "dark"

  // View Mode: Trends vs 3D Waterfall
  const [analyticsViewMode, setAnalyticsViewMode] = useState<"trends" | "waterfall">("trends")

  // -------------------------------------------------------------
  // 3D Waterfall Specific State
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
  const [hoveredSliceIdx, setHoveredSliceIdx] = useState<number | null>(null)
  const [selectedWaterfallSliceIdx, setSelectedWaterfallSliceIdx] = useState<number | null>(null)
  const [waterfallViewMode, setWaterfallViewMode] = useState<"split" | "3d" | "2d">("split")
  const [waterfallHorizon, setWaterfallHorizon] = useState<TimeHorizon>("30d")
  const [waterfallTriggerFilter, setWaterfallTriggerFilter] = useState<TriggerFilter>("all")
  const [waterfallSearchText, setWaterfallSearchText] = useState<string>("")

  // Collapsible Left Panel Section Toggles
  const [collapsedSections, setCollapsedSections] = useState<{
    checkpoints: boolean
    dsp: boolean
    visuals: boolean
    camera: boolean
  }>({
    checkpoints: false,
    dsp: false,
    visuals: false,
    camera: false,
  })

  const toggleSection = (key: keyof typeof collapsedSections) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const [selectedCheckpointIds, setSelectedCheckpointIds] = useState<Set<number>>(new Set())
  const [briefCheckpoints, setBriefCheckpoints] = useState<CheckpointBrief[]>([])
  const [waterfallSlices, setWaterfallSlices] = useState<WaterfallSlice[]>([])
  const [loadingWaterfallSpectra, setLoadingWaterfallSpectra] = useState<boolean>(false)
  const [waterfallSpectraMsg, setWaterfallSpectraMsg] = useState<string>("Loading FFT spectra...")
  const fftCacheRef = useRef<Map<string, FftPlotResponse>>(new Map())

  // Auto-scroll checkpoint table to active slice selected in 3D viewport
  useEffect(() => {
    if (selectedWaterfallSliceIdx == null || waterfallSlices.length === 0) return
    const activeSlice = waterfallSlices[selectedWaterfallSliceIdx]
    if (!activeSlice) return

    const rowEl = document.getElementById(`checkpoint-row-${activeSlice.checkpointId}`)
    if (rowEl) {
      rowEl.scrollIntoView({ block: "nearest", behavior: "smooth" })
    }
  }, [selectedWaterfallSliceIdx, waterfallSlices])

  // Data States
  const [trendPoints, setTrendPoints] = useState<TrendPoint[]>([])
  const [summary, setSummary] = useState<TrendAnalyticsSummary | null>(null)
  const [loading, setLoading] = useState<boolean>(false)
  const [selectedPoint, setSelectedPoint] = useState<TrendPoint | null>(null)

  // Available sensors for chosen machine
  const availableSensors = useMemo(() => {
    if (!selectedMachineId) return []
    return masterTables.filter((m) => m.machine_id === selectedMachineId)
  }, [masterTables, selectedMachineId])

  const currentSensor = useMemo(() => {
    if (selectedMasterId != null) {
      return availableSensors.find((s) => s.id === selectedMasterId) || null
    }
    return availableSensors[0] || null
  }, [selectedMasterId, availableSensors])

  // Reset sensor point filter if not in machine
  useEffect(() => {
    if (selectedMasterId != null) {
      const exists = availableSensors.some((s) => s.id === selectedMasterId)
      if (!exists) setSelectedMasterId(null)
    }
  }, [availableSensors, selectedMasterId])

  // Fetch Trends and Summary Data
  const fetchTrendData = useCallback(async () => {
    if (!selectedMachineId) {
      setTrendPoints([])
      setSummary(null)
      return
    }

    try {
      setLoading(true)
      const days =
        selectedHorizon === "24h"
          ? 1
          : selectedHorizon === "7d"
          ? 7
          : selectedHorizon === "30d"
          ? 30
          : selectedHorizon === "90d"
          ? 90
          : 365

      const axisParam = selectedAxis === "ALL" ? undefined : selectedAxis
      const triggerParam = selectedTrigger === "all" ? undefined : selectedTrigger

      if (selectedMasterId != null) {
        const [pointsData, summaryData] = await Promise.all([
          api.getMasterTrends(selectedMasterId, {
            days,
            axis: axisParam,
            triggerType: triggerParam,
          }),
          api.getMachineTrendsSummary(selectedMachineId, {
            masterId: selectedMasterId,
            days,
            axis: axisParam,
            triggerType: triggerParam,
          }),
        ])
        setTrendPoints(pointsData || [])
        setSummary(summaryData)
      } else {
        const [pointsData, summaryData] = await Promise.all([
          api.getMachineTrends(selectedMachineId, {
            days,
            axis: axisParam,
            triggerType: triggerParam,
          }),
          api.getMachineTrendsSummary(selectedMachineId, {
            days,
            axis: axisParam,
            triggerType: triggerParam,
          }),
        ])
        setTrendPoints(pointsData || [])
        setSummary(summaryData)
      }
    } catch (err) {
      console.error("Failed to load trend analytics data:", err)
    } finally {
      setLoading(false)
    }
  }, [selectedMachineId, selectedMasterId, selectedHorizon, selectedAxis, selectedTrigger])

  useEffect(() => {
    fetchTrendData()
  }, [fetchTrendData])

  // Fetch Checkpoints Brief when point/machine changes
  useEffect(() => {
    let isMounted = true
    const loadBrief = async () => {
      try {
        const data = await api.getCheckpointsBrief(selectedMasterId ?? undefined)
        if (isMounted && data) {
          setBriefCheckpoints(data)
        }
      } catch (err) {
        console.error("Failed to load brief checkpoints", err)
      }
    }
    loadBrief()
    return () => {
      isMounted = false
    }
  }, [selectedMasterId])

  // Checkpoints derived from trend points as fallback
  const waterfallCheckpointsFromTrends = useMemo<CheckpointBrief[]>(() => {
    const seen = new Set<number>()
    const list: CheckpointBrief[] = []
    trendPoints.forEach((p) => {
      if (!seen.has(p.checkpoint_id)) {
        seen.add(p.checkpoint_id)
        list.push({
          id: p.checkpoint_id,
          start: p.timestamp,
          is_base: p.is_base || false,
          velocity_rms: p.velocity_rms,
          trigger_type: p.trigger_type,
        })
      }
    })
    return list.sort((a, b) => new Date(b.start || 0).getTime() - new Date(a.start || 0).getTime())
  }, [trendPoints])

  // Merged available checkpoints list (Sorted Newest First)
  const allAvailableCheckpoints = useMemo(() => {
    const list = briefCheckpoints.length > 0 ? [...briefCheckpoints] : [...waterfallCheckpointsFromTrends]
    return list.sort((a, b) => new Date(b.start || 0).getTime() - new Date(a.start || 0).getTime())
  }, [briefCheckpoints, waterfallCheckpointsFromTrends])

  // Filter checkpoints by waterfall horizon
  const filteredWaterfallCheckpoints = useMemo(() => {
    if (waterfallHorizon === "all") return allAvailableCheckpoints
    const days =
      waterfallHorizon === "24h"
        ? 1
        : waterfallHorizon === "7d"
        ? 7
        : waterfallHorizon === "30d"
        ? 30
        : 90
    const cutoffTime = Date.now() - days * 86400000
    return allAvailableCheckpoints.filter((c) => {
      const t = c.start ? new Date(c.start).getTime() : 0
      return !isNaN(t) && t >= cutoffTime
    })
  }, [allAvailableCheckpoints, waterfallHorizon])

  // Filter by Trigger & Search Query for Waterfall Checklist
  const displayCheckpoints = useMemo(() => {
    return filteredWaterfallCheckpoints.filter((c) => {
      if (waterfallTriggerFilter !== "all" && (c.trigger_type || "interval") !== waterfallTriggerFilter) {
        return false
      }
      if (waterfallSearchText.trim()) {
        const q = waterfallSearchText.toLowerCase()
        return String(c.id).includes(q)
      }
      return true
    })
  }, [filteredWaterfallCheckpoints, waterfallTriggerFilter, waterfallSearchText])

  // Auto-select latest 10 checkpoints
  useEffect(() => {
    if (displayCheckpoints.length === 0) return
    setSelectedCheckpointIds((prev) => {
      const hasMatch = Array.from(prev).some((id) =>
        displayCheckpoints.some((c) => c.id === id)
      )
      if (hasMatch && prev.size > 0) return prev
      const latest = displayCheckpoints.slice(0, 10)
      return new Set(latest.map((c) => c.id))
    })
  }, [displayCheckpoints])

  // Quick checkpoint selection actions
  const handleSelectLatest = (count: number) => {
    const subset = displayCheckpoints.slice(0, count)
    setSelectedCheckpointIds(new Set(subset.map((c) => c.id)))
  }

  // Smart Spaced Sampling (Equidistant slices across history)
  const handleSelectSpaced = (count = 10) => {
    if (displayCheckpoints.length <= count) {
      setSelectedCheckpointIds(new Set(displayCheckpoints.map((c) => c.id)))
      return
    }
    const n = displayCheckpoints.length
    const step = (n - 1) / (count - 1)
    const selected = new Set<number>()
    for (let i = 0; i < count; i++) {
      const idx = Math.round(i * step)
      selected.add(displayCheckpoints[idx].id)
    }
    setSelectedCheckpointIds(selected)
  }

  const handleSelectAll = () => {
    setSelectedCheckpointIds(new Set(displayCheckpoints.map((c) => c.id)))
  }

  const handleClearSelection = () => {
    setSelectedCheckpointIds(new Set())
  }

  const handleToggleCheckpoint = (id: number) => {
    setSelectedCheckpointIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleInspectCheckpoint = (chkId: number) => {
    if (!selectedCheckpointIds.has(chkId)) {
      setSelectedCheckpointIds((prev) => new Set(prev).add(chkId))
    }
    const sliceIdx = waterfallSlices.findIndex((s) => s.checkpointId === chkId)
    if (sliceIdx >= 0) {
      setSelectedWaterfallSliceIdx(sliceIdx)
    }
  }

  const allDisplayedSelected =
    displayCheckpoints.length > 0 &&
    displayCheckpoints.every((c) => selectedCheckpointIds.has(c.id))

  const handleToggleAllDisplayed = () => {
    if (allDisplayedSelected) {
      setSelectedCheckpointIds((prev) => {
        const next = new Set(prev)
        displayCheckpoints.forEach((c) => next.delete(c.id))
        return next
      })
    } else {
      setSelectedCheckpointIds((prev) => {
        const next = new Set(prev)
        displayCheckpoints.forEach((c) => next.add(c.id))
        return next
      })
    }
  }

  const getIsoDotColor = (rms: number | null | undefined) => {
    if (rms == null) return "bg-muted-foreground/30"
    if (rms <= 1.8) return "bg-emerald-400 shadow-[0_0_4px_rgba(52,211,153,0.6)]"
    if (rms <= 4.5) return "bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.6)]"
    if (rms <= 11.0) return "bg-orange-500 shadow-[0_0_4px_rgba(249,115,22,0.6)]"
    return "bg-rose-500 shadow-[0_0_4px_rgba(244,63,94,0.6)]"
  }

  const getTriggerBadge = (trigger?: string | null, isBase?: boolean) => {
    if (isBase) {
      return (
        <span className="px-1 py-0.2 rounded text-[8.5px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">
          BASE
        </span>
      )
    }
    const t = (trigger || "interval").toLowerCase()
    if (t === "idle") {
      return (
        <span className="px-1 py-0.2 rounded text-[8.5px] font-medium bg-purple-500/20 text-purple-400 border border-purple-500/30">
          IDL
        </span>
      )
    }
    if (t === "manual") {
      return (
        <span className="px-1 py-0.2 rounded text-[8.5px] font-medium bg-amber-500/20 text-amber-400 border border-amber-500/30">
          MAN
        </span>
      )
    }
    return (
      <span className="px-1 py-0.2 rounded text-[8.5px] font-medium bg-sky-500/15 text-sky-400 border border-sky-500/30">
        INT
      </span>
    )
  }

  // -------------------------------------------------------------
  // Fetch Real FFT Spectra for Selected Checkpoints (Parallel + Cached)
  // -------------------------------------------------------------
  useEffect(() => {
    if (analyticsViewMode !== "waterfall" || selectedCheckpointIds.size === 0) {
      if (analyticsViewMode === "waterfall" && selectedCheckpointIds.size === 0) {
        setWaterfallSlices([])
      }
      return
    }

    let isMounted = true
    const ids = Array.from(selectedCheckpointIds).sort((a, b) => a - b)

    const fetchSpectra = async () => {
      setLoadingWaterfallSpectra(true)
      setWaterfallSpectraMsg(`Acquiring FFT spectra for ${ids.length} checkpoints...`)

      const unitParam = waterfallUnit === "vel" ? "vel" : "accel"
      const cache = fftCacheRef.current

      try {
        const promises = ids.map(async (chkId) => {
          const chkInfo = allAvailableCheckpoints.find((c) => c.id === chkId)
          const dateStr = chkInfo?.start
            ? new Date(chkInfo.start).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })
            : ""
          const timeStr = chkInfo?.start
            ? new Date(chkInfo.start).toLocaleTimeString(undefined, {
                hour: "2-digit",
                minute: "2-digit",
              })
            : ""

          if (waterfallAxis === "triaxial") {
            const axes: ("x" | "y" | "z")[] = ["x", "y", "z"]
            const axisSlices: WaterfallSlice[] = []

            for (const ax of axes) {
              const cacheKey = `${chkId}_${ax}_${unitParam}_${waterfallCutoff}`
              let fft = cache.get(cacheKey)
              if (!fft) {
                fft = await api
                  .getFftPlot(
                    chkId,
                    ax,
                    120, // maxPoints
                    2.0, // freqMin (drop DC offset)
                    waterfallCutoff,
                    unitParam,
                    "hann",
                    2.0,
                    "linear",
                    "fft"
                  )
                  .catch(() => null as any)
                if (fft) cache.set(cacheKey, fft)
              }

              if (fft && fft.frequencies && fft.frequencies.length > 0) {
                axisSlices.push({
                  checkpointId: chkId,
                  timestamp: chkInfo?.start,
                  label: `#${chkId} [${ax.toUpperCase()}]`,
                  subLabel: `${dateStr} ${timeStr} · ${
                    fft.dominant_frequency_hz ? `${fft.dominant_frequency_hz.toFixed(1)} Hz` : "—"
                  }`,
                  frequencies: fft.frequencies,
                  magnitudes: fft.magnitudes,
                  rms: fft.rms,
                  dominantFreq: fft.dominant_frequency_hz,
                  isBase: chkInfo?.is_base,
                })
              }
            }
            return axisSlices
          } else {
            const cacheKey = `${chkId}_${waterfallAxis}_${unitParam}_${waterfallCutoff}`
            let fft = cache.get(cacheKey)
            if (!fft) {
              fft = await api
                .getFftPlot(
                  chkId,
                  waterfallAxis,
                  120, // maxPoints
                  2.0, // freqMin (drop DC offset)
                  waterfallCutoff,
                  unitParam,
                  "hann",
                  2.0,
                  "linear",
                  "fft"
                )
                .catch(() => null as any)
              if (fft) cache.set(cacheKey, fft)
            }

            if (fft && fft.frequencies && fft.frequencies.length > 0) {
              return [
                {
                  checkpointId: chkId,
                  timestamp: chkInfo?.start,
                  label: `#${chkId} (${dateStr})`,
                  subLabel: `${timeStr} · RMS ${
                    chkInfo?.velocity_rms?.toFixed(2) || fft.rms?.toFixed(2) || "—"
                  }`,
                  frequencies: fft.frequencies,
                  magnitudes: fft.magnitudes,
                  rms: fft.rms,
                  dominantFreq: fft.dominant_frequency_hz,
                  isBase: chkInfo?.is_base,
                },
              ]
            }
            return []
          }
        })

        const results = await Promise.all(promises)
        if (!isMounted) return

        const combinedSlices = results.flat()
        setWaterfallSlices(combinedSlices)
      } catch (err) {
        console.error("Failed to load multi-checkpoint FFT spectra", err)
      } finally {
        if (isMounted) setLoadingWaterfallSpectra(false)
      }
    }

    fetchSpectra()
    return () => {
      isMounted = false
    }
  }, [
    analyticsViewMode,
    selectedCheckpointIds,
    waterfallAxis,
    waterfallUnit,
    waterfallCutoff,
    allAvailableCheckpoints,
  ])

  // Current ISO zone calculation
  const currentIsoZone = useMemo(() => {
    if (summary?.current_iso_zone) return summary.current_iso_zone.toUpperCase()
    if (summary?.current_velocity_rms != null) {
      const v = summary.current_velocity_rms
      if (v < 2.3) return "A"
      if (v < 4.5) return "B"
      if (v < 7.1) return "C"
      return "D"
    }
    return "A"
  }, [summary])

  // ISO Zone Styling Helpers
  const getIsoZoneBadge = (zone?: string | null) => {
    switch (zone?.toUpperCase()) {
      case "A":
        return {
          label: "Zone A (Good)",
          color: "text-emerald-500 bg-emerald-500/10 border-emerald-500/20",
          icon: ShieldCheck,
        }
      case "B":
        return {
          label: "Zone B (Acceptable)",
          color: "text-sky-400 bg-sky-500/10 border-sky-500/20",
          icon: CheckCircle2,
        }
      case "C":
        return {
          label: "Zone C (Warning)",
          color: "text-amber-400 bg-amber-500/10 border-amber-500/20",
          icon: AlertTriangle,
        }
      case "D":
        return {
          label: "Zone D (Critical)",
          color: "text-rose-400 bg-rose-500/10 border-rose-500/20",
          icon: AlertOctagon,
        }
      default:
        return {
          label: `Zone ${zone || "A"}`,
          color: "text-muted-foreground bg-muted border-border",
          icon: ShieldCheck,
        }
    }
  }

  const triggerCounts = summary?.trigger_counts || {}

  // Active point for the sidebar inspector
  const inspectedPoint = useMemo(() => {
    if (selectedPoint) return selectedPoint
    if (trendPoints.length > 0) return trendPoints[trendPoints.length - 1]
    return null
  }, [selectedPoint, trendPoints])

  return (
    <div className="flex flex-col h-full space-y-1.5 overflow-hidden select-none">
      {/* 1. Top Deck: Header & Control Bar */}
      <div className="flex flex-col gap-1.5 p-2 rounded-md border border-border/50 bg-card shrink-0">
        {/* Tier 1: Context, Asset, Point, [Trends | 3D Waterfall], Horizon/Status, Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Left: Sidebar Toggle + Title + Asset + Point + [Trends | 3D Waterfall] */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Sidebar Toggle Button */}
            <button
              type="button"
              onClick={() => setShowSidebar((prev) => !prev)}
              className={`px-2 py-1 rounded text-[11px] border cursor-pointer flex items-center gap-1.5 ${
                showSidebar
                  ? "bg-muted/40 text-foreground border-border/60 font-medium"
                  : "border-border/40 text-muted-foreground hover:text-foreground"
              }`}
              title={showSidebar ? "Collapse Sidebar" : "Expand Sidebar"}
            >
              {showSidebar ? (
                <PanelLeftClose className="h-3.5 w-3.5 text-sky-400" />
              ) : (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              )}
              <span>Sidebar</span>
            </button>

            <div className="flex items-center gap-1.5 font-semibold text-foreground mr-1">
              {analyticsViewMode === "waterfall" ? (
                <>
                  <Box className="h-4 w-4 text-sky-400" />
                  <span className="tracking-tight text-[13px]">3D Waterfall Studio</span>
                </>
              ) : (
                <>
                  <TrendingUp className="h-4 w-4 text-sky-400" />
                  <span className="tracking-tight text-[13px]">Analytics &amp; Trends</span>
                </>
              )}
            </div>

            <div className="h-3.5 w-px bg-border/60" />

            {/* Asset Selector */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-muted-foreground uppercase font-medium">Asset:</span>
              <Select
                value={selectedMachineId != null ? String(selectedMachineId) : ""}
                onValueChange={(val) => setSelectedMachineId(Number(val))}
              >
                <SelectTrigger className="h-6.5 w-[130px] text-xs bg-background border-border/60">
                  <SelectValue placeholder="Asset" />
                </SelectTrigger>
                <SelectContent>
                  {machines.map((m) => (
                    <SelectItem key={m.id} value={String(m.id)} className="text-xs">
                      {m.model || m.type || `Machine #${m.id}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Point Selector */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-muted-foreground uppercase font-medium">Point:</span>
              <Select
                value={selectedMasterId != null ? String(selectedMasterId) : "all"}
                onValueChange={(val) => setSelectedMasterId(val === "all" ? null : Number(val))}
              >
                <SelectTrigger className="h-6.5 w-[130px] text-xs bg-background border-border/60">
                  <SelectValue placeholder="All Points" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">
                    All Points ({availableSensors.length})
                  </SelectItem>
                  {availableSensors.map((s) => (
                    <SelectItem key={s.id} value={String(s.id)} className="text-xs">
                      {s.measurement_point || `Point #${s.id}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="h-3.5 w-px bg-border/60" />

            {/* View Mode Switcher: Trends vs 3D Waterfall (Immediately after Machine & Point!) */}
            <div className="flex items-center bg-muted/30 p-0.5 rounded border border-border/50 text-[10.5px]">
              <button
                type="button"
                onClick={() => setAnalyticsViewMode("trends")}
                className={`px-2 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border flex items-center gap-1.5 ${
                  analyticsViewMode === "trends"
                    ? "bg-background text-foreground font-semibold shadow-2xs border-border/60"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
                title="Historical Trend Curves (ISO 10816 Severity & Vibration Metrics over time)"
              >
                <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
                <span>Trends</span>
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsViewMode("waterfall")}
                className={`px-2 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border flex items-center gap-1.5 ${
                  analyticsViewMode === "waterfall"
                    ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 font-semibold shadow-2xs border-sky-500/40"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
                title="3D FFT Waterfall / Cascade Plot (Time-Frequency Spectral Evolution across Checkpoints)"
              >
                <Box className="h-3.5 w-3.5 text-sky-400" />
                <span>3D Waterfall</span>
              </button>
            </div>

            {/* Trends-only: Source Trigger Pills */}
            {analyticsViewMode === "trends" && (
              <>
                <div className="h-3.5 w-px bg-border/60" />
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-muted-foreground uppercase font-medium">Trigger:</span>
                  <div className="flex items-center bg-muted/30 p-0.5 rounded border border-border/50 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setSelectedTrigger("all")}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        selectedTrigger === "all"
                          ? "bg-background text-foreground font-semibold shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      All ({triggerCounts.all || trendPoints.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTrigger("idle")}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        selectedTrigger === "idle"
                          ? "bg-background text-foreground font-semibold shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                      title="Idle steady-state captures"
                    >
                      Idle ({triggerCounts.idle || 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTrigger("interval")}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        selectedTrigger === "interval"
                          ? "bg-background text-foreground font-semibold shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Interval ({triggerCounts.interval || 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTrigger("manual")}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        selectedTrigger === "manual"
                          ? "bg-background text-foreground font-semibold shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Manual ({triggerCounts.manual || 0})
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Right side of Tier 1 */}
          <div className="flex items-center gap-2 text-xs">
            {analyticsViewMode === "trends" ? (
              <>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-muted-foreground uppercase font-medium">Horizon:</span>
                  <div className="flex items-center bg-muted/30 p-0.5 rounded border border-border/50 text-[10px]">
                    {(["24h", "7d", "30d", "90d", "all"] as TimeHorizon[]).map((hor) => (
                      <button
                        key={hor}
                        type="button"
                        onClick={() => setSelectedHorizon(hor)}
                        className={`px-1.5 py-0.5 rounded font-medium cursor-pointer uppercase ${
                          selectedHorizon === hor
                            ? "bg-background text-foreground font-bold shadow-2xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {hor}
                      </button>
                    ))}
                  </div>
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={fetchTrendData}
                  disabled={loading}
                  className="h-6.5 w-6.5 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Refresh Trends"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-sky-400" : ""}`} />
                </Button>
              </>
            ) : (
              <>
                {/* Waterfall status badge */}
                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-muted/30 border border-border/50 text-[11px] font-mono">
                  <span className="text-sky-400 font-semibold">{waterfallSlices.length} Slices</span>
                  <span className="text-muted-foreground">·</span>
                  <span className="text-muted-foreground uppercase">
                    {waterfallAxis === "triaxial" ? "Tri-Axial" : `${waterfallAxis}-Axis`}
                  </span>
                  <span className="text-muted-foreground">·</span>
                  <span className="text-muted-foreground">
                    {waterfallUnit === "vel" ? "Velocity mm/s" : "Accel g"}
                  </span>
                  <span className="text-muted-foreground">·</span>
                  <span className="text-muted-foreground">{waterfallCutoff} Hz</span>
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    fftCacheRef.current.clear()
                    setSelectedCheckpointIds(new Set(selectedCheckpointIds))
                  }}
                  disabled={loadingWaterfallSpectra}
                  className="h-6.5 w-6.5 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Reload FFT Spectra"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingWaterfallSpectra ? "animate-spin text-sky-400" : ""}`}
                  />
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Tier 2: Trends ONLY (completely removed when Waterfall is active!) */}
        {analyticsViewMode === "trends" && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border/40 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {/* Metric Mode Toggle */}
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-muted-foreground uppercase font-medium">Metric:</span>
                <div className="flex items-center bg-muted/30 p-0.5 rounded border border-border/50 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => setMetricMode("velocity")}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      metricMode === "velocity"
                        ? "bg-background text-foreground font-semibold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Velocity RMS
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetricMode("accel")}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      metricMode === "accel"
                        ? "bg-background text-foreground font-semibold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Acceleration
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetricMode("impulsiveness")}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      metricMode === "impulsiveness"
                        ? "bg-background text-foreground font-semibold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Crest Factor &amp; Kurtosis
                  </button>
                </div>
              </div>

              <div className="h-3.5 w-px bg-border/60" />

              {/* Tri-Axial Filter */}
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-muted-foreground uppercase font-medium">Axis:</span>
                <div className="flex items-center bg-muted/30 p-0.5 rounded border border-border/50 text-[10px]">
                  {(["ALL", "X", "Y", "Z"] as AxisFilter[]).map((ax) => (
                    <button
                      key={ax}
                      type="button"
                      onClick={() => setSelectedAxis(ax)}
                      className={`w-5 h-4.5 rounded font-bold uppercase cursor-pointer flex items-center justify-center ${
                        selectedAxis === ax
                          ? "bg-background text-foreground font-bold shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {ax}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-3.5 w-px bg-border/60" />

              {/* Scale Toggle */}
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-muted-foreground uppercase font-medium">Scale:</span>
                <div className="flex items-center bg-muted/30 p-0.5 rounded border border-border/50 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => setScaleMode("iso")}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      scaleMode === "iso"
                        ? "bg-background text-foreground font-semibold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    title="ISO Focus (0–14 mm/s)"
                  >
                    ISO Focus
                  </button>
                  <button
                    type="button"
                    onClick={() => setScaleMode("auto")}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      scaleMode === "auto"
                        ? "bg-background text-foreground font-semibold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    title="Full Scale"
                  >
                    Auto
                  </button>
                  <button
                    type="button"
                    onClick={() => setScaleMode("log")}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      scaleMode === "log"
                        ? "bg-background text-foreground font-semibold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    title="Logarithmic Scale"
                  >
                    Log
                  </button>
                </div>
              </div>

              <div className="h-3.5 w-px bg-border/60" />

              {/* Threshold Lines Toggle */}
              <button
                type="button"
                onClick={() => setShowThresholds(!showThresholds)}
                className={`px-1.5 py-0.5 rounded text-[10.5px] border cursor-pointer flex items-center gap-1 ${
                  showThresholds
                    ? "bg-muted/40 text-foreground border-border/60 font-medium"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
                title="Toggle Threshold Reference Lines"
              >
                <Sliders className="h-3 w-3" />
                <span>Thresholds: {showThresholds ? "ON" : "OFF"}</span>
              </button>

              {/* Degradation Forecast Toggle */}
              {metricMode === "velocity" && (
                <button
                  type="button"
                  onClick={() => setShowForecast(!showForecast)}
                  className={`px-1.5 py-0.5 rounded text-[10.5px] border cursor-pointer flex items-center gap-1 ${
                    showForecast
                      ? "bg-muted/40 text-foreground border-border/60 font-medium"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                  title="Toggle Linear Degradation Forecast Vector"
                >
                  <span>Forecast: {showForecast ? "ON" : "OFF"}</span>
                </button>
              )}
            </div>

            {/* Right: Chart Navigation Hints */}
            <div className="hidden lg:flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
              <span>Wheel: Zoom</span>
              <span className="text-border">·</span>
              <span>Drag: Pan</span>
              <span className="text-border">·</span>
              <span>Dbl-click: Reset Range</span>
            </div>
          </div>
        )}
      </div>

      {/* 2. Main Analytics Workspace */}
      <div className="flex flex-1 min-h-0 gap-2 overflow-hidden">
        {/* Left Panel: Dynamic Swapping between Trends Inspector vs Waterfall Controls */}
        {showSidebar ? (
          <aside className="w-[330px] 2xl:w-[360px] shrink-0 flex flex-col gap-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
            {analyticsViewMode === "trends" ? (
              <>
                {/* Card 1: ISO 10816-3 Vibration Severity Reference Table */}
                <div className="rounded-md border border-border/60 bg-card p-2.5 flex flex-col gap-2 shrink-0">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
                      <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
                      <span>ISO 10816-3 Severity</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSidebar(false)}
                      className="h-5 w-5 rounded text-muted-foreground hover:text-foreground hover:bg-muted/50 flex items-center justify-center cursor-pointer"
                      title="Collapse Sidebar"
                    >
                      <PanelLeftClose className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Interactive ISO Standard Table */}
                  <div className="border border-border/40 rounded overflow-hidden">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-muted/40 border-b border-border/40 text-[10px] text-muted-foreground uppercase font-medium">
                          <th className="py-1 px-2.5 font-medium">Zone</th>
                          <th className="py-1 px-2.5 text-right font-medium">RMS (mm/s)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/30">
                        {ISO_ZONES.map((z) => {
                          const isActive = currentIsoZone === z.zone
                          return (
                            <tr
                              key={z.zone}
                              className={`${
                                isActive ? `${z.activeBg} font-medium` : "hover:bg-muted/20"
                              }`}
                              title={`${z.condition}: ${z.description}`}
                            >
                              <td className="py-1 px-2.5">
                                <span className={`inline-flex items-center gap-1.5 font-bold ${z.textColor}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${z.dotColor}`} />
                                  Zone {z.zone}
                                </span>
                              </td>
                              <td className="py-1 px-2.5 text-right font-mono text-[10.5px]">
                                {z.range}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Current Velocity RMS Readout */}
                  <div className="flex items-center justify-between text-[11px] p-1.5 rounded bg-muted/20 border border-border/40 font-mono">
                    <span className="text-muted-foreground font-sans text-[10.5px]">Current Velocity:</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-foreground">
                        {summary?.current_velocity_rms != null
                          ? summary.current_velocity_rms.toFixed(2)
                          : "—"}{" "}
                        mm/s
                      </span>
                      {summary && (
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] font-bold border ${
                            getIsoZoneBadge(summary.current_iso_zone).color
                          }`}
                        >
                          Zone {summary.current_iso_zone}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card 2: Machine Health & SPC Limits */}
                <div className="rounded-md border border-border/60 bg-card p-2.5 flex flex-col gap-2 shrink-0">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
                      <Activity className="h-3.5 w-3.5 text-sky-400" />
                      <span>Machine Health &amp; SPC</span>
                    </div>
                    {summary && (
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9.5px] font-bold uppercase tracking-wide border ${
                          summary.degradation_mode === "accelerated"
                            ? "text-amber-400 bg-amber-500/10 border-amber-500/30"
                            : summary.degradation_mode === "linear"
                            ? "text-sky-400 bg-sky-500/10 border-sky-500/20"
                            : "text-emerald-400 bg-emerald-500/10 border-emerald-500/20"
                        }`}
                      >
                        {summary.degradation_mode === "accelerated"
                          ? "Accelerating"
                          : summary.degradation_mode === "linear"
                          ? "Linear Wear"
                          : "Stable"}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                      <div className="text-[10px] text-muted-foreground uppercase font-medium">Baseline RMS</div>
                      <div className="font-mono font-semibold text-foreground mt-0.5">
                        {summary?.baseline_velocity_rms != null
                          ? `${summary.baseline_velocity_rms.toFixed(2)} mm/s`
                          : "—"}
                      </div>
                    </div>

                    <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                      <div className="text-[10px] text-muted-foreground uppercase font-medium">Weekly Drift</div>
                      <div className="font-mono font-semibold text-foreground mt-0.5">
                        {summary?.velocity_slope_per_day != null
                          ? `${summary.velocity_slope_per_day >= 0 ? "+" : ""}${(
                              summary.velocity_slope_per_day * 7
                            ).toFixed(3)} mm/s`
                          : "0.000 mm/s"}
                      </div>
                    </div>

                    <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                      <div className="text-[10px] text-muted-foreground uppercase font-medium">Peak Crest Factor</div>
                      <div className="font-mono font-semibold text-teal-400 mt-0.5">
                        {summary?.peak_crest_factor != null ? summary.peak_crest_factor.toFixed(2) : "—"}
                      </div>
                    </div>

                    <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                      <div className="text-[10px] text-muted-foreground uppercase font-medium">Mean Kurtosis</div>
                      <div className="font-mono font-semibold text-rose-400 mt-0.5">
                        {summary?.mean_kurtosis != null ? summary.mean_kurtosis.toFixed(2) : "—"}
                      </div>
                    </div>

                    <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                      <div className="text-[10px] text-muted-foreground uppercase font-medium">SPC Limit (μ+2σ)</div>
                      <div className="font-mono font-semibold text-foreground mt-0.5">
                        {summary?.stat_limit_2sigma != null
                          ? `${summary.stat_limit_2sigma.toFixed(2)} mm/s`
                          : "—"}
                      </div>
                    </div>

                    <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                      <div className="text-[10px] text-muted-foreground uppercase font-medium">Base +50% Limit</div>
                      <div className="font-mono font-semibold text-foreground mt-0.5">
                        {summary?.stat_limit_baseline_50pct != null
                          ? `${summary.stat_limit_baseline_50pct.toFixed(2)} mm/s`
                          : "—"}
                      </div>
                    </div>
                  </div>

                  {summary?.projected_days_to_alert != null && summary.projected_days_to_alert > 0 && (
                    <div className="p-1.5 rounded bg-amber-500/10 border border-amber-500/20 text-[11px] flex items-center justify-between">
                      <span className="text-amber-400 font-medium">Days to Warning:</span>
                      <span className="font-mono font-bold text-amber-300">
                        ~{summary.projected_days_to_alert} days
                      </span>
                    </div>
                  )}
                </div>

                {/* Card 3: Checkpoint Inspector */}
                <div className="rounded-md border border-border/60 bg-card p-2.5 flex flex-col gap-2 shrink-0">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
                      <Gauge className="h-3.5 w-3.5 text-sky-400" />
                      <span>Checkpoint Inspector</span>
                    </div>
                    {inspectedPoint ? (
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-muted-foreground">
                          #{inspectedPoint.checkpoint_id}
                        </span>
                        <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-muted/40 text-foreground border border-border/40 uppercase font-semibold">
                          {inspectedPoint.axis}-Axis
                        </span>
                        <span
                          className={`inline-flex items-center px-1.5 py-0.2 rounded text-[9.5px] font-bold uppercase tracking-wide border ${
                            getIsoZoneBadge(inspectedPoint.iso_zone).color
                          }`}
                        >
                          Zone {inspectedPoint.iso_zone}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[10px] text-muted-foreground font-mono">No point</span>
                    )}
                  </div>

                  {inspectedPoint ? (
                    <>
                      <div className="flex items-center justify-between text-[11px] p-1.5 rounded bg-muted/20 border border-border/40 font-mono">
                        <span className="text-muted-foreground font-sans text-[10px] truncate max-w-[190px]">
                          {new Date(inspectedPoint.timestamp).toLocaleString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </span>
                        <div className="flex items-center gap-1 font-sans shrink-0">
                          {inspectedPoint.is_base && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-400 border border-rose-500/30 uppercase tracking-wide">
                              Base
                            </span>
                          )}
                          <span className="text-[9.5px] font-medium px-1.5 py-0.2 rounded bg-muted/40 text-foreground/80 border border-border/40 capitalize">
                            {inspectedPoint.trigger_type || "interval"}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                          <div className="text-[10px] text-muted-foreground uppercase font-medium">Velocity RMS</div>
                          <div className="font-mono font-semibold text-foreground mt-0.5">
                            {inspectedPoint.velocity_rms != null
                              ? `${inspectedPoint.velocity_rms.toFixed(2)} mm/s`
                              : "—"}
                          </div>
                        </div>

                        <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                          <div className="text-[10px] text-muted-foreground uppercase font-medium">Accel Peak</div>
                          <div className="font-mono font-semibold text-foreground mt-0.5">
                            {inspectedPoint.accel_peak != null
                              ? `${inspectedPoint.accel_peak.toFixed(2)} g`
                              : "—"}
                          </div>
                        </div>

                        <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                          <div className="text-[10px] text-muted-foreground uppercase font-medium">Peak Crest Factor</div>
                          <div className="font-mono font-semibold text-teal-400 mt-0.5">
                            {inspectedPoint.crest_factor != null
                              ? inspectedPoint.crest_factor.toFixed(2)
                              : "—"}
                          </div>
                        </div>

                        <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                          <div className="text-[10px] text-muted-foreground uppercase font-medium">Kurtosis</div>
                          <div className="font-mono font-semibold text-rose-400 mt-0.5">
                            {inspectedPoint.kurtosis != null
                              ? inspectedPoint.kurtosis.toFixed(2)
                              : "—"}
                          </div>
                        </div>

                        <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                          <div className="text-[10px] text-muted-foreground uppercase font-medium">Accel RMS</div>
                          <div className="font-mono font-semibold text-foreground mt-0.5">
                            {inspectedPoint.accel_rms != null
                              ? `${inspectedPoint.accel_rms.toFixed(2)} g`
                              : "—"}
                          </div>
                        </div>

                        <div className="p-1.5 rounded bg-muted/20 border border-border/30">
                          <div className="text-[10px] text-muted-foreground uppercase font-medium">Accel P2P</div>
                          <div className="font-mono font-semibold text-foreground mt-0.5">
                            {inspectedPoint.accel_p2p != null
                              ? `${inspectedPoint.accel_p2p.toFixed(2)} g`
                              : "—"}
                          </div>
                        </div>
                      </div>

                      {/* Action Links */}
                      <div className="flex items-center gap-1.5 w-full">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setAnalyticsViewMode("waterfall")}
                          className="flex-1 h-7 text-[11px] font-medium rounded gap-1 cursor-pointer bg-muted/20 hover:bg-muted/50 border-border/60 text-foreground hover:text-sky-400"
                          title="Switch to 3D Waterfall spectrum cascade"
                        >
                          <Box className="h-3 w-3 text-sky-400" />
                          <span>3D Waterfall</span>
                        </Button>

                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            onNavigateToDiagnostics(selectedMachineId || undefined, inspectedPoint.checkpoint_id)
                          }
                          className="flex-1 h-7 text-[11px] font-medium rounded gap-1 cursor-pointer bg-muted/20 hover:bg-muted/50 border-border/60 text-foreground hover:border-sky-500/40 hover:text-sky-400"
                        >
                          <span>Diagnostics</span>
                          <ExternalLink className="h-3 w-3" />
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="py-6 text-center text-xs text-muted-foreground flex flex-col items-center justify-center gap-1.5 border border-dashed border-border/40 rounded bg-muted/10">
                      <Info className="h-4 w-4 text-muted-foreground/60" />
                      <span>Click chart point to inspect checkpoint</span>
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* ========================================================= */
              /* Dedicated 3D Waterfall Studio Settings & Checkpoints Panel */
              /* ========================================================= */
              <>
                {/* Header Bar */}
                <div className="rounded border border-border/60 bg-card px-2.5 py-1.5 flex items-center justify-between shrink-0 shadow-2xs">
                  <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
                    <Box className="h-3.5 w-3.5 text-sky-400" />
                    <span>Waterfall Studio</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-400 border border-sky-500/30 font-semibold">
                      {selectedCheckpointIds.size} / {filteredWaterfallCheckpoints.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSidebar(false)}
                      className="h-5 w-5 rounded text-muted-foreground hover:text-foreground hover:bg-muted/50 flex items-center justify-center cursor-pointer transition-colors"
                      title="Collapse Sidebar"
                    >
                      <PanelLeftClose className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Section 1: Checkpoint Explorer (Collapsible) */}
                <div className="rounded border border-border/60 bg-card overflow-hidden shrink-0 shadow-2xs">
                  {/* Collapsible Header */}
                  <div
                    onClick={() => toggleSection("checkpoints")}
                    className="px-2 py-1.5 bg-muted/20 hover:bg-muted/40 cursor-pointer flex items-center justify-between select-none transition-colors border-b border-border/40"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                      <Calendar className="h-3 w-3 text-sky-400" />
                      <span>Checkpoints</span>
                      <span className="text-[9.5px] font-mono font-normal text-muted-foreground">
                        ({selectedCheckpointIds.size} / {filteredWaterfallCheckpoints.length})
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ${
                          collapsedSections.checkpoints ? "-rotate-90" : "rotate-0"
                        }`}
                      />
                    </div>
                  </div>

                  {!collapsedSections.checkpoints && (
                    <div className="p-2 flex flex-col gap-1.5">
                      {/* Horizon Filter Chips */}
                      <div className="flex items-center justify-between">
                        <span className="text-[9.5px] text-muted-foreground uppercase font-semibold">Horizon:</span>
                        <div className="flex items-center bg-muted/40 p-0.5 rounded border border-border/50 text-[9.5px]">
                          {(["24h", "7d", "30d", "90d", "all"] as TimeHorizon[]).map((hor) => (
                            <button
                              key={hor}
                              type="button"
                              onClick={() => setWaterfallHorizon(hor)}
                              className={`px-1.5 py-0.2 rounded font-medium cursor-pointer uppercase transition-colors ${
                                waterfallHorizon === hor
                                  ? "bg-background text-foreground font-bold shadow-2xs"
                                  : "text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {hor}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Trigger Filter & Search Row */}
                      <div className="flex items-center gap-1.5">
                        <div className="flex items-center bg-muted/40 p-0.5 rounded border border-border/50 text-[9.5px] shrink-0">
                          {(["all", "interval", "idle", "manual"] as TriggerFilter[]).map((trg) => (
                            <button
                              key={trg}
                              type="button"
                              onClick={() => setWaterfallTriggerFilter(trg)}
                              className={`px-1.5 py-0.2 rounded font-medium cursor-pointer capitalize transition-colors ${
                                waterfallTriggerFilter === trg
                                  ? "bg-background text-foreground font-bold shadow-2xs"
                                  : "text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {trg === "interval" ? "Int" : trg === "manual" ? "Man" : trg}
                            </button>
                          ))}
                        </div>

                        {/* Search Input */}
                        <div className="relative flex-1 min-w-0">
                          <Search className="absolute left-1.5 top-1/2 -translate-y-1/2 h-2.5 w-2.5 text-muted-foreground pointer-events-none" />
                          <input
                            type="text"
                            value={waterfallSearchText}
                            onChange={(e) => setWaterfallSearchText(e.target.value)}
                            placeholder="Filter #ID..."
                            className="w-full h-5 pl-5 pr-4 text-[10px] font-mono bg-muted/20 border border-border/50 rounded focus:border-sky-500/50 focus:outline-none placeholder:text-muted-foreground/60 text-foreground"
                          />
                          {waterfallSearchText && (
                            <button
                              type="button"
                              onClick={() => setWaterfallSearchText("")}
                              className="absolute right-1 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground hover:text-foreground flex items-center justify-center cursor-pointer"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Smart Sampling Actions */}
                      <div className="grid grid-cols-5 gap-1 text-[9.5px]">
                        <button
                          type="button"
                          onClick={() => handleSelectLatest(10)}
                          className="py-0.5 rounded bg-muted/30 hover:bg-muted/70 border border-border/50 text-foreground font-medium text-center cursor-pointer transition-colors"
                          title="Select Latest 10 Checkpoints"
                        >
                          Latest 10
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectSpaced(10)}
                          className="py-0.5 rounded bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-400 font-semibold text-center cursor-pointer transition-colors"
                          title="Smart Spaced: Pick 10 equidistant checkpoints across time"
                        >
                          Spaced 10
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectSpaced(20)}
                          className="py-0.5 rounded bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-400 font-semibold text-center cursor-pointer transition-colors"
                          title="Smart Spaced: Pick 20 equidistant checkpoints across time"
                        >
                          Spaced 20
                        </button>
                        <button
                          type="button"
                          onClick={handleSelectAll}
                          className="py-0.5 rounded bg-muted/30 hover:bg-muted/70 border border-border/50 text-foreground font-medium text-center cursor-pointer transition-colors"
                          title="Select All Filtered Checkpoints"
                        >
                          All ({displayCheckpoints.length})
                        </button>
                        <button
                          type="button"
                          onClick={handleClearSelection}
                          className="py-0.5 rounded bg-muted/30 hover:bg-rose-500/20 border border-border/50 text-muted-foreground hover:text-rose-400 font-medium text-center cursor-pointer transition-colors"
                          title="Clear Selection"
                        >
                          Clear
                        </button>
                      </div>

                      {/* Checkpoint Data Table */}
                      <div className="border border-border/50 rounded overflow-hidden bg-card/60 flex flex-col">
                        <div className="flex items-center justify-between px-1.5 py-1 bg-muted/40 border-b border-border/50 text-[9.5px] font-semibold text-muted-foreground select-none">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleToggleAllDisplayed}
                              className="text-muted-foreground hover:text-foreground cursor-pointer"
                              title={allDisplayedSelected ? "Deselect All Filtered" : "Select All Filtered"}
                            >
                              {allDisplayedSelected ? (
                                <CheckSquare className="h-3 w-3 text-sky-400" />
                              ) : (
                                <Square className="h-3 w-3" />
                              )}
                            </button>
                            <span>#ID</span>
                            <span className="text-border/80">·</span>
                            <span>Time</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span>Trig</span>
                            <span className="text-border/80">·</span>
                            <span>RMS (mm/s)</span>
                          </div>
                        </div>

                        <div className="max-h-[170px] 2xl:max-h-[200px] overflow-y-auto custom-scrollbar divide-y divide-border/20">
                          {displayCheckpoints.length === 0 ? (
                            <div className="py-5 text-center text-[10.5px] text-muted-foreground">
                              No checkpoints match criteria.
                            </div>
                          ) : (
                            displayCheckpoints.map((chk) => {
                              const isSelected = selectedCheckpointIds.has(chk.id)
                              const sliceIdx = waterfallSlices.findIndex((s) => s.checkpointId === chk.id)
                              const isActiveSlice = sliceIdx >= 0 && sliceIdx === selectedWaterfallSliceIdx
                              const isHovered = sliceIdx >= 0 && sliceIdx === hoveredSliceIdx

                              const dateFormatted = chk.start
                                ? new Date(chk.start).toLocaleDateString(undefined, {
                                    month: "numeric",
                                    day: "numeric",
                                  }) +
                                  " " +
                                  new Date(chk.start).toLocaleTimeString(undefined, {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                    hour12: false,
                                  })
                                : "—"

                              return (
                                <div
                                  id={`checkpoint-row-${chk.id}`}
                                  key={chk.id}
                                  onClick={() => handleToggleCheckpoint(chk.id)}
                                  onMouseEnter={() => {
                                    if (sliceIdx >= 0) setHoveredSliceIdx(sliceIdx)
                                  }}
                                  onMouseLeave={() => setHoveredSliceIdx(null)}
                                  className={`flex items-center justify-between px-1.5 h-[23px] text-[10px] font-mono cursor-pointer transition-all select-none ${
                                    isActiveSlice
                                      ? "bg-sky-500/25 border-l-4 border-l-sky-400 font-bold text-foreground shadow-xs ring-1 ring-sky-500/30"
                                      : isHovered
                                      ? "bg-sky-500/12 border-l-2 border-l-sky-400/60"
                                      : isSelected
                                      ? "bg-sky-500/8 hover:bg-sky-500/15"
                                      : "hover:bg-muted/40 opacity-75 hover:opacity-100"
                                  }`}
                                >
                                  {/* Left: Checkbox + ID + Timestamp */}
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    {isSelected ? (
                                      <CheckSquare className="h-3 w-3 text-sky-400 shrink-0" />
                                    ) : (
                                      <Square className="h-3 w-3 text-muted-foreground shrink-0" />
                                    )}
                                    <span className="font-bold text-foreground w-8 shrink-0">
                                      #{chk.id}
                                    </span>
                                    <span className="text-[9.5px] text-muted-foreground truncate">
                                      {dateFormatted}
                                    </span>
                                  </div>

                                  {/* Right: Trigger + RMS with ISO dot + Inspect */}
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {getTriggerBadge(chk.trigger_type, chk.is_base)}
                                    <div className="flex items-center gap-1 w-14 justify-end">
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full inline-block shrink-0 ${getIsoDotColor(
                                          chk.velocity_rms
                                        )}`}
                                        title={
                                          chk.velocity_rms != null
                                            ? `RMS: ${chk.velocity_rms.toFixed(2)} mm/s`
                                            : "No RMS"
                                        }
                                      />
                                      <span className="text-foreground">
                                        {chk.velocity_rms != null ? chk.velocity_rms.toFixed(2) : "—"}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        handleInspectCheckpoint(chk.id)
                                      }}
                                      className={`p-0.5 rounded hover:bg-sky-500/20 text-muted-foreground hover:text-sky-400 cursor-pointer ${
                                        isActiveSlice ? "text-sky-400" : ""
                                      }`}
                                      title="Focus in 2D Cross-Section"
                                    >
                                      <Eye className="h-2.5 w-2.5" />
                                    </button>
                                  </div>
                                </div>
                              )
                            })
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Section 2: DSP & Acquisition (Collapsible) */}
                <div className="rounded border border-border/60 bg-card overflow-hidden shrink-0 shadow-2xs">
                  {/* Collapsible Header */}
                  <div
                    onClick={() => toggleSection("dsp")}
                    className="px-2 py-1.5 bg-muted/20 hover:bg-muted/40 cursor-pointer flex items-center justify-between select-none transition-colors border-b border-border/40"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                      <SlidersHorizontal className="h-3 w-3 text-sky-400" />
                      <span>DSP &amp; Acquisition</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-mono text-muted-foreground bg-muted/50 px-1 py-0.2 rounded border border-border/40">
                        {waterfallAxis.toUpperCase()} · {waterfallUnit === "vel" ? "Vel" : "Acc"} · {waterfallCutoff}Hz
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ${
                          collapsedSections.dsp ? "-rotate-90" : "rotate-0"
                        }`}
                      />
                    </div>
                  </div>

                  {!collapsedSections.dsp && (
                    <div className="p-2 flex flex-col gap-1.5">
                      {/* Axis & Unit */}
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[9px] text-muted-foreground uppercase font-semibold">Axis</span>
                          <div className="grid grid-cols-4 gap-0.5 text-[9.5px]">
                            {(["z", "x", "y", "triaxial"] as const).map((ax) => (
                              <button
                                key={ax}
                                type="button"
                                onClick={() => setWaterfallAxis(ax)}
                                className={`py-0.5 rounded font-medium cursor-pointer uppercase text-center border transition-colors ${
                                  waterfallAxis === ax
                                    ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                                    : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                                }`}
                              >
                                {ax === "triaxial" ? "Tri" : ax.toUpperCase()}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-col gap-0.5">
                          <span className="text-[9px] text-muted-foreground uppercase font-semibold">Unit</span>
                          <div className="grid grid-cols-2 gap-0.5 text-[9.5px]">
                            <button
                              type="button"
                              onClick={() => setWaterfallUnit("vel")}
                              className={`py-0.5 rounded font-medium cursor-pointer text-center border transition-colors ${
                                waterfallUnit === "vel"
                                  ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                                  : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                              }`}
                            >
                              Vel (mm/s)
                            </button>
                            <button
                              type="button"
                              onClick={() => setWaterfallUnit("accel")}
                              className={`py-0.5 rounded font-medium cursor-pointer text-center border transition-colors ${
                                waterfallUnit === "accel"
                                  ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                                  : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                              }`}
                            >
                              Acc (g)
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Frequency Cutoff */}
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center justify-between text-[9px]">
                          <span className="text-muted-foreground uppercase font-semibold">Frequency Cutoff</span>
                          <span className="font-mono font-bold text-sky-400">{waterfallCutoff} Hz</span>
                        </div>
                        <div className="grid grid-cols-6 gap-0.5 text-[9.5px]">
                          {[100, 200, 500, 1000, 2000, 5000].map((cut) => (
                            <button
                              key={cut}
                              type="button"
                              onClick={() => setWaterfallCutoff(cut)}
                              className={`py-0.5 rounded font-medium cursor-pointer text-center border transition-colors ${
                                waterfallCutoff === cut
                                  ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                                  : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                              }`}
                            >
                              {cut >= 1000 ? `${cut / 1000}k` : cut}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Amp Scale */}
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[9px] text-muted-foreground uppercase font-semibold">Amplitude Scale</span>
                        <div className="grid grid-cols-3 gap-0.5 text-[9.5px]">
                          {[
                            { key: "linear", label: "Linear" },
                            { key: "sqrt", label: "Sqrt (Enhanced)" },
                            { key: "log", label: "Log (dB)" },
                          ].map((m) => (
                            <button
                              key={m.key}
                              type="button"
                              onClick={() => setWaterfallAmpScale(m.key as any)}
                              className={`py-0.5 rounded font-medium cursor-pointer text-center border transition-colors ${
                                waterfallAmpScale === m.key
                                  ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                                  : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                              }`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Section 3: 3D Visualization & Geometry (Collapsible) */}
                <div className="rounded border border-border/60 bg-card overflow-hidden shrink-0 shadow-2xs">
                  {/* Collapsible Header */}
                  <div
                    onClick={() => toggleSection("visuals")}
                    className="px-2 py-1.5 bg-muted/20 hover:bg-muted/40 cursor-pointer flex items-center justify-between select-none transition-colors border-b border-border/40"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                      <Palette className="h-3 w-3 text-sky-400" />
                      <span>3D Display &amp; Palette</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-mono text-muted-foreground bg-muted/50 px-1 py-0.2 rounded border border-border/40 capitalize">
                        {waterfallStyle} · {waterfallColormap} · {waterfallHeightScale.toFixed(1)}x
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ${
                          collapsedSections.visuals ? "-rotate-90" : "rotate-0"
                        }`}
                      />
                    </div>
                  </div>

                  {!collapsedSections.visuals && (
                    <div className="p-2 flex flex-col gap-1.5">
                      {/* Render Style */}
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[9px] text-muted-foreground uppercase font-semibold">Render Style</span>
                        <div className="grid grid-cols-3 gap-0.5 text-[9.5px]">
                          {(["ribbons", "surface", "wireframe"] as WaterfallStyle[]).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setWaterfallStyle(st)}
                              className={`py-0.5 rounded font-medium cursor-pointer capitalize text-center border transition-colors ${
                                waterfallStyle === st
                                  ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                                  : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                              }`}
                            >
                              {st === "wireframe" ? "Wire" : st}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Colormap Palette */}
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[9px] text-muted-foreground uppercase font-semibold">Scientific Palette</span>
                        <div className="grid grid-cols-4 gap-0.5 text-[9.5px]">
                          {[
                            { key: "turbo", label: "Turbo", dot: "bg-gradient-to-r from-blue-500 via-green-400 to-red-500" },
                            { key: "viridis", label: "Viridis", dot: "bg-gradient-to-r from-purple-600 via-teal-500 to-yellow-400" },
                            { key: "magma", label: "Magma", dot: "bg-gradient-to-r from-purple-950 via-rose-500 to-amber-200" },
                            { key: "neon", label: "Neon", dot: "bg-gradient-to-r from-cyan-400 via-purple-500 to-pink-500" },
                          ].map((cm) => (
                            <button
                              key={cm.key}
                              type="button"
                              onClick={() => setWaterfallColormap(cm.key as ColormapTheme)}
                              className={`py-0.5 rounded font-medium cursor-pointer flex items-center justify-center gap-1 border transition-colors ${
                                waterfallColormap === cm.key
                                  ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                                  : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full inline-block ${cm.dot}`} />
                              <span>{cm.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Peak Gain & Turntable */}
                      <div className="grid grid-cols-2 gap-1.5 items-center">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center justify-between text-[9px]">
                            <span className="text-muted-foreground uppercase font-semibold">Peak Gain</span>
                            <span className="font-mono font-bold text-foreground">
                              {waterfallHeightScale.toFixed(1)}x
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0.5"
                            max="3.0"
                            step="0.1"
                            value={waterfallHeightScale}
                            onChange={(e) => setWaterfallHeightScale(parseFloat(e.target.value))}
                            className="w-full accent-sky-400 cursor-pointer h-1 bg-muted rounded"
                          />
                        </div>

                        <div className="flex flex-col gap-0.5">
                          <span className="text-[9px] text-muted-foreground uppercase font-semibold">Turntable</span>
                          <button
                            type="button"
                            onClick={() => setWaterfallAutoRotate((prev) => !prev)}
                            className={`py-0.5 rounded text-[9.5px] font-medium border flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                              waterfallAutoRotate
                                ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-semibold"
                                : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                            }`}
                          >
                            <RotateCw className={`h-2.5 w-2.5 ${waterfallAutoRotate ? "animate-spin" : ""}`} />
                            <span>{waterfallAutoRotate ? "Spinning: ON" : "Rotate: OFF"}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Section 4: Camera & Views (Collapsible) */}
                <div className="rounded border border-border/60 bg-card overflow-hidden shrink-0 shadow-2xs">
                  {/* Collapsible Header */}
                  <div
                    onClick={() => toggleSection("camera")}
                    className="px-2 py-1.5 bg-muted/20 hover:bg-muted/40 cursor-pointer flex items-center justify-between select-none transition-colors border-b border-border/40"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                      <Camera className="h-3 w-3 text-sky-400" />
                      <span>Camera Angles</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-mono text-muted-foreground bg-muted/50 px-1 py-0.2 rounded border border-border/40 uppercase">
                        {waterfallCameraPreset}
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ${
                          collapsedSections.camera ? "-rotate-90" : "rotate-0"
                        }`}
                      />
                    </div>
                  </div>

                  {!collapsedSections.camera && (
                    <div className="p-2 flex flex-col gap-1.5">
                      <div className="grid grid-cols-4 gap-0.5 text-[9.5px]">
                        {[
                          { key: "iso", label: "3D Iso" },
                          { key: "front", label: "Front" },
                          { key: "top", label: "Top" },
                          { key: "side", label: "Side" },
                        ].map((cam) => (
                          <button
                            key={cam.key}
                            type="button"
                            onClick={() => setWaterfallCameraPreset(cam.key as CameraPreset)}
                            className={`py-0.5 rounded font-medium cursor-pointer text-center border transition-colors ${
                              waterfallCameraPreset === cam.key
                                ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                                : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                            }`}
                          >
                            {cam.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </aside>
        ) : (
          <div
            onClick={() => setShowSidebar(true)}
            className="w-8 shrink-0 flex flex-col items-center py-2 bg-card border border-border/70 rounded-md cursor-pointer hover:border-sky-500/50 hover:bg-muted/20 h-full group select-none"
            title="Click to Expand Settings Sidebar"
          >
            <Button
              variant="ghost"
              size="icon"
              onClick={(e) => {
                e.stopPropagation()
                setShowSidebar(true)
              }}
              className="h-6 w-6 rounded text-muted-foreground group-hover:text-sky-500 hover:bg-muted/50 mb-3 cursor-pointer"
              title="Expand Settings Sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </Button>
            <div className="[writing-mode:vertical-lr] rotate-180 flex items-center gap-2 text-[10px] font-sans font-semibold tracking-wider text-muted-foreground group-hover:text-foreground uppercase">
              <span>{analyticsViewMode === "waterfall" ? "Waterfall Controls" : "Analytics Sidebar"}</span>
            </div>
          </div>
        )}

        {/* Right: Spacious Viewport (Trends or 3D Waterfall Edge-to-Edge) */}
        <div className="bg-card border border-border/60 rounded-md p-1 shadow-none flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden">
          {analyticsViewMode === "waterfall" ? (
            <div className="flex-1 min-h-0 w-full h-full overflow-hidden flex flex-col">
              <Waterfall3DPlot
                slices={waterfallSlices}
                loading={loadingWaterfallSpectra}
                loadingMessage={waterfallSpectraMsg}
                style={waterfallStyle}
                colormap={waterfallColormap}
                heightScale={waterfallHeightScale}
                maxFreqCutoff={waterfallCutoff}
                ampScale={waterfallAmpScale}
                unitSuffix={waterfallUnit === "vel" ? "mm/s" : "g"}
                isDark={isDark}
                cameraPreset={waterfallCameraPreset}
                autoRotate={waterfallAutoRotate}
                selectedSliceIndex={selectedWaterfallSliceIdx}
                onSelectSliceIndex={setSelectedWaterfallSliceIdx}
                hoveredIndex={hoveredSliceIdx}
                onHoverIndex={setHoveredSliceIdx}
                viewMode={waterfallViewMode}
                onChangeViewMode={setWaterfallViewMode}
              />
            </div>
          ) : trendPoints.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center p-6 space-y-2">
              <Activity className="h-8 w-8 text-muted-foreground/30" />
              <p className="text-xs text-muted-foreground font-sans">
                No telemetry checkpoints found matching your current filter selection.
              </p>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
              <TrendingChart
                points={trendPoints}
                metricMode={metricMode}
                scaleMode={scaleMode}
                showThresholds={showThresholds}
                showForecast={showForecast}
                selectedCheckpointId={selectedPoint?.checkpoint_id}
                onSelectPoint={(p) => setSelectedPoint(p)}
                baselineVelocity={summary?.baseline_velocity_rms}
                baselineAccel={summary?.baseline_accel_rms}
                velocitySlopePerDay={summary?.velocity_slope_per_day}
                projectedDaysToAlert={summary?.projected_days_to_alert}
                statLimit2Sigma={summary?.stat_limit_2sigma}
                statLimitBaseline50Pct={summary?.stat_limit_baseline_50pct}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
