import React, { useState, useEffect, useMemo, useCallback } from "react"
import {
  TrendingUp,
  Activity,
  Calendar,
  AlertTriangle,
  ShieldCheck,
  Download,
  Info,
  ChevronDown,
  Layers,
  Sparkles,
  RefreshCw,
} from "lucide-react"
import {
  api,
  TrendPoint,
  TrendAnalyticsSummary,
} from "@/services/api"
import {
  TrendingChart,
  TrendMetricMode,
  TrendScaleMode,
} from "@/components/vibration/TrendingChart"
import { Button } from "@/components/ui/button"

export type TimeHorizon = "24h" | "7d" | "30d" | "90d" | "all"
export type AxisFilter = "ALL" | "X" | "Y" | "Z"
export type TriggerFilter = "all" | "idle" | "interval" | "manual"

export interface WorkstationTrendingProps {
  selectedMachineId: number | null
  selectedMasterId: number | null
  activeCheckpointId: number | null
  onSelectCheckpoint: (id: number) => void
  horizon: TimeHorizon
  onChangeHorizon: (h: TimeHorizon) => void
  metricMode: TrendMetricMode
  onChangeMetricMode: (m: TrendMetricMode) => void
  scaleMode: TrendScaleMode
  onChangeScaleMode: (s: TrendScaleMode) => void
  showThresholds: boolean
  onToggleThresholds: () => void
  showForecast: boolean
  onToggleForecast: () => void
  trendPoints: TrendPoint[]
  trendSummary: TrendAnalyticsSummary | null
  loading: boolean
  onRefresh: () => void
}

export const ISO_ZONES = [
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

export const WorkstationTrendingView: React.FC<WorkstationTrendingProps> = ({
  selectedMachineId,
  selectedMasterId,
  activeCheckpointId,
  onSelectCheckpoint,
  metricMode,
  scaleMode,
  showThresholds,
  showForecast,
  trendPoints,
  trendSummary,
  loading,
  onRefresh,
}) => {
  const [selectedPoint, setSelectedPoint] = useState<TrendPoint | null>(null)

  // Sync selected checkpoint to selected trend point
  useEffect(() => {
    if (activeCheckpointId != null && trendPoints.length > 0) {
      const match = trendPoints.find((p) => p.checkpoint_id === activeCheckpointId)
      if (match) setSelectedPoint(match)
    }
  }, [activeCheckpointId, trendPoints])

  const handlePointSelect = (p: TrendPoint) => {
    setSelectedPoint(p)
    if (p.checkpoint_id) {
      onSelectCheckpoint(p.checkpoint_id)
    }
  }

  // Active ISO zone calculation from latest velocity
  const latestPoint = trendPoints.length > 0 ? trendPoints[trendPoints.length - 1] : null
  const currentVel = latestPoint?.velocity_rms ?? null
  const activeIsoZone = useMemo(() => {
    if (currentVel == null) return null
    if (currentVel < 2.3) return ISO_ZONES[0]
    if (currentVel < 4.5) return ISO_ZONES[1]
    if (currentVel < 7.1) return ISO_ZONES[2]
    return ISO_ZONES[3]
  }, [currentVel])

  const maxRecordedVelocity = useMemo(() => {
    return trendPoints.reduce((max, p) => (p.velocity_rms != null ? Math.max(max, p.velocity_rms) : max), 0)
  }, [trendPoints])

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
      {/* Top Telemetry & Health Summary Banner */}
      <div className="bg-card border border-border/70 rounded-md p-2 shadow-none shrink-0 select-none">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-2 items-center text-xs">
          {/* ISO 10816 Status */}
          <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col justify-between">
            <span className="text-[9px] uppercase tracking-wider text-muted-foreground font-sans font-bold">
              ISO 10816-3 Status
            </span>
            <div className="flex items-center gap-1.5 mt-0.5">
              {activeIsoZone ? (
                <span className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-bold font-sans border ${activeIsoZone.badgeClass}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${activeIsoZone.dotColor}`} />
                  Zone {activeIsoZone.zone} ({activeIsoZone.condition})
                </span>
              ) : (
                <span className="text-muted-foreground text-xs">—</span>
              )}
            </div>
          </div>

          {/* Current Velocity RMS */}
          <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col justify-between">
            <span className="text-[9px] uppercase tracking-wider text-muted-foreground font-sans font-bold">
              Current Velocity
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-sm font-bold text-foreground font-sans tabular-nums">
                {currentVel != null ? currentVel.toFixed(2) : "—"}
              </span>
              <span className="text-[9.5px] text-muted-foreground">mm/s</span>
            </div>
          </div>

          {/* Mean Velocity RMS */}
          <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col justify-between">
            <span className="text-[9px] uppercase tracking-wider text-muted-foreground font-sans font-bold">
              Mean Velocity RMS
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-sm font-bold text-foreground font-sans tabular-nums">
                {trendSummary?.mean_velocity_rms != null ? trendSummary.mean_velocity_rms.toFixed(2) : "—"}
              </span>
              <span className="text-[9.5px] text-muted-foreground">mm/s</span>
            </div>
          </div>

          {/* Max Peak Velocity */}
          <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col justify-between">
            <span className="text-[9px] uppercase tracking-wider text-muted-foreground font-sans font-bold">
              Max Peak Recorded
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-sm font-bold text-amber-500 font-sans tabular-nums">
                {maxRecordedVelocity > 0 ? maxRecordedVelocity.toFixed(2) : (currentVel != null ? currentVel.toFixed(2) : "—")}
              </span>
              <span className="text-[9.5px] text-muted-foreground">mm/s</span>
            </div>
          </div>

          {/* Trend Slope / Velocity Delta */}
          <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col justify-between">
            <span className="text-[9px] uppercase tracking-wider text-muted-foreground font-sans font-bold">
              Trend Drift Rate
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className={`text-sm font-bold font-sans tabular-nums ${
                (trendSummary?.velocity_slope_per_day ?? 0) > 0.05
                  ? "text-rose-500"
                  : (trendSummary?.velocity_slope_per_day ?? 0) > 0
                  ? "text-amber-500"
                  : "text-emerald-500"
              }`}>
                {trendSummary?.velocity_slope_per_day != null
                  ? `${trendSummary.velocity_slope_per_day > 0 ? "+" : ""}${trendSummary.velocity_slope_per_day.toFixed(3)}`
                  : "—"}
              </span>
              <span className="text-[9px] text-muted-foreground">mm/s/day</span>
            </div>
          </div>

          {/* Projected Days to Warning */}
          <div className="bg-muted/20 border border-border/40 rounded p-1.5 flex flex-col justify-between">
            <span className="text-[9px] uppercase tracking-wider text-muted-foreground font-sans font-bold">
              Days to Zone C/D
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className={`text-sm font-bold font-sans tabular-nums ${
                trendSummary?.projected_days_to_alert != null && trendSummary.projected_days_to_alert <= 30
                  ? "text-rose-500 animate-pulse"
                  : "text-foreground"
              }`}>
                {trendSummary?.projected_days_to_alert != null
                  ? `${Math.round(trendSummary.projected_days_to_alert)} d`
                  : "Stable"}
              </span>
              <span className="text-[9.5px] text-muted-foreground">forecast</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Trending Chart Area */}
      <div className="flex-1 min-h-0 bg-card border border-border/70 rounded-md p-2 flex flex-col overflow-hidden relative">
        {loading && (
          <div className="absolute inset-0 bg-background/60 backdrop-blur-xs flex items-center justify-center z-20">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-card border border-border shadow-md text-xs font-sans text-foreground">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-sky-500" />
              <span>Loading trend telemetry...</span>
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 w-full">
          <TrendingChart
            points={trendPoints}
            metricMode={metricMode}
            scaleMode={scaleMode}
            showThresholds={showThresholds}
            showForecast={showForecast}
            selectedCheckpointId={selectedPoint?.checkpoint_id ?? activeCheckpointId ?? undefined}
            onSelectPoint={handlePointSelect}
            baselineVelocity={trendSummary?.baseline_velocity_rms ?? undefined}
            baselineAccel={trendSummary?.baseline_accel_rms ?? undefined}
            velocitySlopePerDay={trendSummary?.velocity_slope_per_day ?? undefined}
            projectedDaysToAlert={trendSummary?.projected_days_to_alert ?? undefined}
            statLimit2Sigma={trendSummary?.stat_limit_2sigma ?? undefined}
            statLimitBaseline50Pct={trendSummary?.stat_limit_baseline_50pct ?? undefined}
          />
        </div>

        {/* Selected Data Point Inspector Strip */}
        {selectedPoint && (
          <div className="mt-1.5 pt-1.5 border-t border-border/40 px-2 py-1 bg-muted/20 rounded flex items-center justify-between text-xs font-sans shrink-0">
            <div className="flex items-center gap-3">
              <span className="text-[10px] uppercase font-bold text-sky-500">
                Selected Capture #{selectedPoint.checkpoint_id}:
              </span>
              <span className="text-foreground font-mono">
                {new Date(selectedPoint.timestamp).toLocaleString()}
              </span>
              <span className="text-border">|</span>
              <span className="text-muted-foreground">
                Velocity RMS: <strong className="text-foreground font-mono">{selectedPoint.velocity_rms?.toFixed(2) ?? "—"} mm/s</strong>
              </span>
              <span className="text-border">|</span>
              <span className="text-muted-foreground">
                Accel RMS: <strong className="text-foreground font-mono">{selectedPoint.accel_rms?.toFixed(2) ?? "—"} g</strong>
              </span>
              <span className="text-border">|</span>
              <span className="text-muted-foreground">
                Trigger: <strong className="text-foreground uppercase">{selectedPoint.trigger_type || "interval"}</strong>
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedPoint(null)}
              className="h-5 px-1.5 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Clear
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

export interface WorkstationTrendingSettingsProps {
  horizon: TimeHorizon
  onChangeHorizon: (h: TimeHorizon) => void
  metricMode: TrendMetricMode
  onChangeMetricMode: (m: TrendMetricMode) => void
  scaleMode: TrendScaleMode
  onChangeScaleMode: (s: TrendScaleMode) => void
  showThresholds: boolean
  onToggleThresholds: () => void
  showForecast: boolean
  onToggleForecast: () => void
  trendPoints: TrendPoint[]
}

export const WorkstationTrendingSettings: React.FC<WorkstationTrendingSettingsProps> = ({
  horizon,
  onChangeHorizon,
  metricMode,
  onChangeMetricMode,
  scaleMode,
  onChangeScaleMode,
  showThresholds,
  onToggleThresholds,
  showForecast,
  onToggleForecast,
  trendPoints,
}) => {
  const [collapsed, setCollapsed] = useState({
    timeMetrics: false,
    isoThresholds: false,
    forecasting: false,
    export: false,
  })

  const toggle = (k: keyof typeof collapsed) => {
    setCollapsed((p) => ({ ...p, [k]: !p[k] }))
  }

  // Export CSV handler
  const handleExportCsv = () => {
    if (trendPoints.length === 0) return
    const headers = [
      "Checkpoint ID",
      "Timestamp",
      "Velocity RMS (mm/s)",
      "Accel RMS (g)",
      "Accel Peak (g)",
      "Accel P2P (g)",
      "Crest Factor",
      "Kurtosis",
      "ISO Zone",
      "Trigger",
    ]
    const rows = trendPoints.map((p) => [
      p.checkpoint_id,
      p.timestamp,
      p.velocity_rms?.toFixed(3) ?? "",
      p.accel_rms?.toFixed(3) ?? "",
      p.accel_peak?.toFixed(3) ?? "",
      p.accel_p2p?.toFixed(3) ?? "",
      p.crest_factor?.toFixed(2) ?? "",
      p.kurtosis?.toFixed(2) ?? "",
      p.iso_zone ?? "",
      p.trigger_type ?? "",
    ])
    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n")
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement("a")
    link.setAttribute("href", encodedUri)
    link.setAttribute("download", `wvm_trend_data_${Date.now()}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs select-none custom-scrollbar">
      {/* Group 1: Time Horizon & Metric Channel */}
      <div className="rounded border border-border/60 bg-muted/20 overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("timeMetrics")}
          className="w-full flex items-center justify-between p-2 text-left bg-muted/30 font-semibold text-foreground hover:bg-muted/50 cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-sky-500" />
            <span className="text-[11px] uppercase tracking-wider font-bold">Horizon & Metrics</span>
          </div>
          <ChevronDown className={`h-3 w-3 text-muted-foreground transition-transform ${collapsed.timeMetrics ? "-rotate-90" : ""}`} />
        </button>

        {!collapsed.timeMetrics && (
          <div className="p-2 space-y-2 border-t border-border/40">
            {/* Horizon */}
            <div>
              <span className="text-[9.5px] uppercase font-bold text-muted-foreground block mb-1">Time Horizon</span>
              <div className="grid grid-cols-5 gap-1">
                {(["24h", "7d", "30d", "90d", "all"] as TimeHorizon[]).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => onChangeHorizon(h)}
                    className={`py-1 text-[10px] font-sans font-medium rounded text-center transition-all cursor-pointer ${
                      horizon === h
                        ? "bg-sky-500 text-white font-bold shadow-2xs"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground hover:bg-muted/70"
                    }`}
                  >
                    {h.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {/* Metric Mode */}
            <div>
              <span className="text-[9.5px] uppercase font-bold text-muted-foreground block mb-1">Telemetry Channel</span>
              <div className="grid grid-cols-2 gap-1">
                {[
                  { id: "velocity", label: "Velocity RMS (mm/s)" },
                  { id: "accel", label: "Accel RMS (g)" },
                  { id: "peak", label: "Peak Accel (g)" },
                  { id: "p2p", label: "Peak-to-Peak (g)" },
                  { id: "crest", label: "Crest Factor" },
                  { id: "kurtosis", label: "Kurtosis" },
                  { id: "temp", label: "Temperature (°C)" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeMetricMode(m.id as TrendMetricMode)}
                    className={`py-1 px-1.5 text-[10px] font-sans rounded text-left truncate transition-all cursor-pointer ${
                      metricMode === m.id
                        ? "bg-sky-500/15 text-sky-400 border border-sky-500/35 font-semibold"
                        : "bg-muted/30 text-muted-foreground hover:text-foreground border border-transparent"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Scale Mode */}
            <div>
              <span className="text-[9.5px] uppercase font-bold text-muted-foreground block mb-1">Y-Axis Scale</span>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { id: "iso", label: "ISO Limits" },
                  { id: "auto", label: "Auto-Fit" },
                  { id: "log", label: "Logarithmic" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onChangeScaleMode(s.id as TrendScaleMode)}
                    className={`py-1 text-[10px] font-sans rounded text-center transition-all cursor-pointer ${
                      scaleMode === s.id
                        ? "bg-sky-500 text-white font-bold"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Group 2: ISO 10816 Thresholds */}
      <div className="rounded border border-border/60 bg-muted/20 overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("isoThresholds")}
          className="w-full flex items-center justify-between p-2 text-left bg-muted/30 font-semibold text-foreground hover:bg-muted/50 cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span className="text-[11px] uppercase tracking-wider font-bold">ISO 10816-3 Thresholds</span>
          </div>
          <ChevronDown className={`h-3 w-3 text-muted-foreground transition-transform ${collapsed.isoThresholds ? "-rotate-90" : ""}`} />
        </button>

        {!collapsed.isoThresholds && (
          <div className="p-2 space-y-2 border-t border-border/40">
            <label className="flex items-center justify-between cursor-pointer py-0.5">
              <span className="text-[10.5px] font-medium text-foreground">Show ISO Severity Zones</span>
              <input
                type="checkbox"
                checked={showThresholds}
                onChange={onToggleThresholds}
                className="h-3.5 w-3.5 accent-sky-500 cursor-pointer"
              />
            </label>

            <div className="space-y-1 pt-1 border-t border-border/40">
              {ISO_ZONES.map((z) => (
                <div key={z.zone} className="flex items-center justify-between py-0.5 text-[10px]">
                  <div className="flex items-center gap-1.5">
                    <span className={`h-2 w-2 rounded-full ${z.dotColor}`} />
                    <span className="font-bold text-foreground">Zone {z.zone} ({z.condition})</span>
                  </div>
                  <span className="text-muted-foreground font-mono">{z.range} mm/s</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Group 3: Statistical Forecasting */}
      <div className="rounded border border-border/60 bg-muted/20 overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("forecasting")}
          className="w-full flex items-center justify-between p-2 text-left bg-muted/30 font-semibold text-foreground hover:bg-muted/50 cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            <span className="text-[11px] uppercase tracking-wider font-bold">Predictive Extrapolation</span>
          </div>
          <ChevronDown className={`h-3 w-3 text-muted-foreground transition-transform ${collapsed.forecasting ? "-rotate-90" : ""}`} />
        </button>

        {!collapsed.forecasting && (
          <div className="p-2 space-y-2 border-t border-border/40">
            <label className="flex items-center justify-between cursor-pointer py-0.5">
              <span className="text-[10.5px] font-medium text-foreground">Show 30-Day Forecast Vector</span>
              <input
                type="checkbox"
                checked={showForecast}
                onChange={onToggleForecast}
                className="h-3.5 w-3.5 accent-sky-500 cursor-pointer"
              />
            </label>
            <p className="text-[9.5px] text-muted-foreground leading-normal">
              Linear regression of historical points projects forward trajectory to estimate time to Alarm Limit (Zone C/D).
            </p>
          </div>
        )}
      </div>

      {/* Group 4: Export Data */}
      <div className="rounded border border-border/60 bg-muted/20 overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("export")}
          className="w-full flex items-center justify-between p-2 text-left bg-muted/30 font-semibold text-foreground hover:bg-muted/50 cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Download className="h-3.5 w-3.5 text-sky-400" />
            <span className="text-[11px] uppercase tracking-wider font-bold">Data Export</span>
          </div>
          <ChevronDown className={`h-3 w-3 text-muted-foreground transition-transform ${collapsed.export ? "-rotate-90" : ""}`} />
        </button>

        {!collapsed.export && (
          <div className="p-2 space-y-2 border-t border-border/40">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={trendPoints.length === 0}
              className="w-full h-7 text-xs font-sans gap-1.5 bg-card border-border/70 hover:bg-muted/50 cursor-pointer"
            >
              <Download className="h-3 w-3" />
              <span>Export Telemetry (CSV)</span>
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
