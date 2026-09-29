import React, { useState, useEffect, useMemo, useCallback } from "react"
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
} from "lucide-react"
import {
  api,
  Machine,
  MasterTable,
  TrendPoint,
  TrendAnalyticsSummary,
} from "@/services/api"
import { TrendingChart, TrendMetricMode, TrendScaleMode } from "@/components/vibration/TrendingChart"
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

  // Active point for the sidebar inspector: either selected by click, or defaults to the latest trend point
  const inspectedPoint = useMemo(() => {
    if (selectedPoint) return selectedPoint
    if (trendPoints.length > 0) return trendPoints[trendPoints.length - 1]
    return null
  }, [selectedPoint, trendPoints])

  return (
    <div className="flex flex-col h-full space-y-1.5 overflow-hidden select-none">
      {/* 1. All Options in Consolidated Top Deck (Dense, 2-tier unified control bar) */}
      <div className="flex flex-col gap-1.5 p-2 rounded-md border border-border/50 bg-card shrink-0">
        {/* Tier 1: Context, Asset, Point, Source Trigger, Horizon, Sidebar, Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Left: Sidebar Toggle + Branding + Asset Selector + Point Selector + Trigger Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Sidebar Toggle Button */}
            <button
              type="button"
              onClick={() => setShowSidebar((prev) => !prev)}
              className={`px-2 py-1 rounded text-[11px] border transition-all cursor-pointer flex items-center gap-1.5 ${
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
              <TrendingUp className="h-4 w-4 text-sky-400" />
              <span className="tracking-tight text-[13px]">Analytics &amp; Trends</span>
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

            {/* Source Trigger Pills */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-muted-foreground uppercase font-medium">Trigger:</span>
              <div className="flex items-center bg-muted/30 p-0.5 rounded border border-border/50 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => setSelectedTrigger("all")}
                  className={`px-1.5 py-0.5 rounded transition-all cursor-pointer ${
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
                  className={`px-1.5 py-0.5 rounded transition-all cursor-pointer ${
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
                  className={`px-1.5 py-0.5 rounded transition-all cursor-pointer ${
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
                  className={`px-1.5 py-0.5 rounded transition-all cursor-pointer ${
                    selectedTrigger === "manual"
                      ? "bg-background text-foreground font-semibold shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Manual ({triggerCounts.manual || 0})
                </button>
              </div>
            </div>
          </div>

          {/* Right: Horizon, Sidebar Toggle, Refresh */}
          <div className="flex items-center gap-2 text-xs">
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-muted-foreground uppercase font-medium">Horizon:</span>
              <div className="flex items-center bg-muted/30 p-0.5 rounded border border-border/50 text-[10px]">
                {(["24h", "7d", "30d", "90d", "all"] as TimeHorizon[]).map((hor) => (
                  <button
                    key={hor}
                    type="button"
                    onClick={() => setSelectedHorizon(hor)}
                    className={`px-1.5 py-0.5 rounded font-medium transition-all cursor-pointer uppercase ${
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



            {/* Refresh Button */}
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
          </div>
        </div>

        {/* Tier 2: Metric Mode, Axis Filter, Scale, Thresholds, Forecast Vector, Chart Navigation Guide */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border/40 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {/* Metric Mode Toggle */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-muted-foreground uppercase font-medium">Metric:</span>
              <div className="flex items-center bg-muted/30 p-0.5 rounded border border-border/50 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => setMetricMode("velocity")}
                  className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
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
                  className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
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
                  className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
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
                    className={`w-5 h-4.5 rounded font-bold uppercase transition-all cursor-pointer flex items-center justify-center ${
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
                  className={`px-1.5 py-0.5 rounded transition-all cursor-pointer ${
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
                  className={`px-1.5 py-0.5 rounded transition-all cursor-pointer ${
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
                  className={`px-1.5 py-0.5 rounded transition-all cursor-pointer ${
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
              className={`px-1.5 py-0.5 rounded text-[10.5px] border transition-all cursor-pointer flex items-center gap-1 ${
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
                className={`px-1.5 py-0.5 rounded text-[10.5px] border transition-all cursor-pointer flex items-center gap-1 ${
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
      </div>

      {/* 2. Main Analytics Workspace (Analytical Sidebar on Left + Chart on Right) */}
      <div className="flex flex-1 min-h-0 gap-2 overflow-hidden">
        {/* Left: Analytical Sidebar (ISO Table + Machine Health + Checkpoint Inspector) */}
        {showSidebar ? (
          <aside className="w-[320px] 2xl:w-[340px] shrink-0 flex flex-col gap-2 overflow-y-auto pr-0.5 custom-scrollbar">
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
                  className="h-5 w-5 rounded text-muted-foreground hover:text-foreground hover:bg-muted/50 flex items-center justify-center cursor-pointer transition-colors"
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
                          className={`transition-colors ${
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
                    {summary?.current_velocity_rms != null ? summary.current_velocity_rms.toFixed(2) : "—"} mm/s
                  </span>
                  {summary && (
                    <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold border ${getIsoZoneBadge(summary.current_iso_zone).color}`}>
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
                {/* Degradation Trajectory Badge */}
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

              {/* Grid of Key Analytical Metrics */}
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
                  {/* Context Bar: Timestamp & Trigger / Baseline status */}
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

                  {/* Grid of Key Analytical Metrics (2-column layout matching Card 2) */}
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

                  {/* Action Link to Diagnostics */}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onNavigateToDiagnostics(selectedMachineId || undefined, inspectedPoint.checkpoint_id)
                    }
                    className="w-full h-7 text-[11px] font-medium rounded gap-1.5 cursor-pointer bg-muted/20 hover:bg-muted/50 border-border/60 text-foreground transition-all hover:border-sky-500/40 hover:text-sky-400"
                  >
                    <span>Inspect Diagnostics</span>
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </>
              ) : (
                <div className="py-6 text-center text-xs text-muted-foreground flex flex-col items-center justify-center gap-1.5 border border-dashed border-border/40 rounded bg-muted/10">
                  <Info className="h-4 w-4 text-muted-foreground/60" />
                  <span>Click chart point to inspect checkpoint</span>
                </div>
              )}
            </div>
          </aside>
        ) : (
          <div
            onClick={() => setShowSidebar(true)}
            className="w-8 shrink-0 flex flex-col items-center py-2 bg-card border border-border/70 rounded-md cursor-pointer hover:border-sky-500/50 hover:bg-muted/20 transition-all h-full group select-none"
            title="Click to Expand Analytics Sidebar"
          >
            <Button
              variant="ghost"
              size="icon"
              onClick={(e) => {
                e.stopPropagation()
                setShowSidebar(true)
              }}
              className="h-6 w-6 rounded text-muted-foreground group-hover:text-sky-500 hover:bg-muted/50 mb-3 cursor-pointer"
              title="Expand Analytics Sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </Button>
            <div className="[writing-mode:vertical-lr] rotate-180 flex items-center gap-2 text-[10px] font-sans font-semibold tracking-wider text-muted-foreground group-hover:text-foreground uppercase">
              <span>Analytics Sidebar</span>
            </div>
          </div>
        )}

        {/* Right: Spacious Trend Chart Card */}
        <div className="bg-card border border-border/60 rounded-md p-2 shadow-none flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden">
          {trendPoints.length === 0 ? (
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
