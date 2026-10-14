import React, { useState, useEffect, useMemo, useCallback, useRef } from "react"
import {
  TrendingUp,
  Activity,
  RefreshCw,
  Sliders,
  PanelLeftClose,
  PanelLeftOpen,
  Box,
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
import { TimeHorizon, AxisFilter, TriggerFilter } from "./analytics/types"
import { TrendsSidebar } from "./analytics/TrendsSidebar"
import { WaterfallSidebar } from "./analytics/WaterfallSidebar"

interface AnalyticsPageProps {
  machines: Machine[]
  masterTables: MasterTable[]
  initialMachineId?: number
  onNavigateToDiagnostics: (machineId?: number, checkpointId?: number) => void
}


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
  const [waterfallFreqMin, setWaterfallFreqMin] = useState<number>(0)
  const [waterfallFreqMax, setWaterfallFreqMax] = useState<number>(1000)
  const [waterfallCutoff, setWaterfallCutoff] = useState<number>(1000)
  const [waterfallStyle, setWaterfallStyle] = useState<WaterfallStyle>("lines")
  const [waterfallColormap, setWaterfallColormap] = useState<ColormapTheme>("neon")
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
  const [waterfallSpectrumType, setWaterfallSpectrumType] = useState<"fft" | "psd">("fft")
  const [waterfallWindowFunction, setWaterfallWindowFunction] = useState<string>("hann")
  const [waterfallFftLines, setWaterfallFftLines] = useState<number>(2000)
  const [waterfallHpCutoffFreq, setWaterfallHpCutoffFreq] = useState<number>(2.0)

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

  const hasInitializedSelectionRef = useRef<boolean>(false)

  // Auto-select latest 10 checkpoints on initial load
  useEffect(() => {
    if (displayCheckpoints.length === 0) return
    if (!hasInitializedSelectionRef.current) {
      hasInitializedSelectionRef.current = true
      const withWaveform = displayCheckpoints.filter((c) => c.has_waveform !== false)
      const list = withWaveform.length > 0 ? withWaveform : displayCheckpoints
      const latest = list.slice(0, 10)
      setSelectedCheckpointIds(new Set(latest.map((c) => c.id)))
    }
  }, [displayCheckpoints])

  // Quick checkpoint selection actions
  const handleSelectLatest = (count: number) => {
    const withWaveform = displayCheckpoints.filter((c) => c.has_waveform !== false)
    const list = withWaveform.length > 0 ? withWaveform : displayCheckpoints
    const subset = list.slice(0, count)
    setSelectedCheckpointIds(new Set(subset.map((c) => c.id)))
  }

  // Smart Spaced Sampling (Equidistant slices across history)
  const handleSelectSpaced = (count = 10) => {
    const withWaveform = displayCheckpoints.filter((c) => c.has_waveform !== false)
    const list = withWaveform.length > 0 ? withWaveform : displayCheckpoints
    if (list.length <= count) {
      setSelectedCheckpointIds(new Set(list.map((c) => c.id)))
      return
    }
    const n = list.length
    const step = (n - 1) / (count - 1)
    const selected = new Set<number>()
    for (let i = 0; i < count; i++) {
      const idx = Math.round(i * step)
      selected.add(list[idx].id)
    }
    setSelectedCheckpointIds(selected)
  }

  const handleSelectAll = () => {
    const withWaveform = displayCheckpoints.filter((c) => c.has_waveform !== false)
    const list = withWaveform.length > 0 ? withWaveform : displayCheckpoints
    setSelectedCheckpointIds(new Set(list.map((c) => c.id)))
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
          if (chkInfo && chkInfo.has_waveform === false) {
            return []
          }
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
              const cacheKey = `${chkId}_${ax}_${unitParam}_${waterfallFreqMin}_${waterfallFreqMax}_${waterfallWindowFunction}_${waterfallFftLines}_${waterfallHpCutoffFreq}_${waterfallSpectrumType}`
              let fft = cache.get(cacheKey)
              if (!fft) {
                fft = await api
                  .getFftPlot(
                    chkId,
                    ax,
                    waterfallFftLines,
                    waterfallFreqMin,
                    waterfallFreqMax,
                    unitParam,
                    waterfallWindowFunction,
                    waterfallHpCutoffFreq,
                    "linear",
                    waterfallSpectrumType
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
            const cacheKey = `${chkId}_${waterfallAxis}_${unitParam}_${waterfallFreqMin}_${waterfallFreqMax}_${waterfallWindowFunction}_${waterfallFftLines}_${waterfallHpCutoffFreq}_${waterfallSpectrumType}`
            let fft = cache.get(cacheKey)
            if (!fft) {
              fft = await api
                .getFftPlot(
                  chkId,
                  waterfallAxis,
                  waterfallFftLines,
                  waterfallFreqMin,
                  waterfallFreqMax,
                  unitParam,
                  waterfallWindowFunction,
                  waterfallHpCutoffFreq,
                  "linear",
                  waterfallSpectrumType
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
    waterfallFreqMin,
    waterfallFreqMax,
    waterfallSpectrumType,
    waterfallWindowFunction,
    waterfallFftLines,
    waterfallHpCutoffFreq,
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
              <TrendsSidebar
                summary={summary}
                currentIsoZone={currentIsoZone}
                inspectedPoint={inspectedPoint}
                selectedMachineId={selectedMachineId}
                onCloseSidebar={() => setShowSidebar(false)}
                onSwitchToWaterfall={() => setAnalyticsViewMode("waterfall")}
                onNavigateToDiagnostics={onNavigateToDiagnostics}
              />
            ) : (
              <WaterfallSidebar
                selectedCheckpointIds={selectedCheckpointIds}
                filteredWaterfallCheckpoints={filteredWaterfallCheckpoints}
                displayCheckpoints={displayCheckpoints}
                waterfallSlices={waterfallSlices}
                selectedWaterfallSliceIdx={selectedWaterfallSliceIdx}
                hoveredSliceIdx={hoveredSliceIdx}
                waterfallHorizon={waterfallHorizon}
                waterfallTriggerFilter={waterfallTriggerFilter}
                waterfallSearchText={waterfallSearchText}
                waterfallAxis={waterfallAxis}
                waterfallUnit={waterfallUnit}
                waterfallFreqMin={waterfallFreqMin}
                setWaterfallFreqMin={setWaterfallFreqMin}
                waterfallFreqMax={waterfallFreqMax}
                setWaterfallFreqMax={setWaterfallFreqMax}
                waterfallCutoff={waterfallFreqMax}
                setWaterfallCutoff={(c) => {
                  setWaterfallFreqMax(c)
                  setWaterfallCutoff(c)
                }}
                waterfallAmpScale={waterfallAmpScale}
                waterfallStyle={waterfallStyle}
                waterfallColormap={waterfallColormap}
                waterfallHeightScale={waterfallHeightScale}
                waterfallAutoRotate={waterfallAutoRotate}
                waterfallCameraPreset={waterfallCameraPreset}
                collapsedSections={collapsedSections}
                allDisplayedSelected={allDisplayedSelected}
                toggleSection={toggleSection}
                onCloseSidebar={() => setShowSidebar(false)}
                setWaterfallHorizon={setWaterfallHorizon}
                setWaterfallTriggerFilter={setWaterfallTriggerFilter}
                setWaterfallSearchText={setWaterfallSearchText}
                handleSelectLatest={handleSelectLatest}
                handleSelectSpaced={handleSelectSpaced}
                handleSelectAll={handleSelectAll}
                handleClearSelection={handleClearSelection}
                handleToggleAllDisplayed={handleToggleAllDisplayed}
                handleToggleCheckpoint={handleToggleCheckpoint}
                handleInspectCheckpoint={handleInspectCheckpoint}
                setHoveredSliceIdx={setHoveredSliceIdx}
                setWaterfallAxis={setWaterfallAxis}
                setWaterfallUnit={setWaterfallUnit}
                setWaterfallAmpScale={setWaterfallAmpScale}
                setWaterfallStyle={setWaterfallStyle}
                setWaterfallColormap={setWaterfallColormap}
                setWaterfallHeightScale={setWaterfallHeightScale}
                setWaterfallAutoRotate={setWaterfallAutoRotate}
                setWaterfallCameraPreset={setWaterfallCameraPreset}
                spectrumType={waterfallSpectrumType}
                onToggleSpectrumType={setWaterfallSpectrumType}
                windowFunction={waterfallWindowFunction}
                onChangeWindowFunction={setWaterfallWindowFunction}
                fftLines={waterfallFftLines}
                onChangeFftLines={setWaterfallFftLines}
                hpCutoffFreq={waterfallHpCutoffFreq}
                onChangeHpCutoffFreq={setWaterfallHpCutoffFreq}
              />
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
                freqMin={waterfallFreqMin}
                freqMax={waterfallFreqMax}
                ampScale={waterfallAmpScale}
                unitSuffix={waterfallUnit === "vel" ? "mm/s" : "g"}
                hpCutoffFreq={waterfallHpCutoffFreq}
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
