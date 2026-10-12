import React from "react"
import {
  Activity,
  TrendingUp,
  Layers,
  PanelLeftOpen,
  PanelLeftClose,
  Square,
  Radio,
  Gauge,
  RefreshCw,
  SlidersHorizontal,
  ArrowRight,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Machine, MasterTable } from "@/services/api"
import { TimeHorizon } from "@/components/vibration/WorkstationTrendingView"
import { WorkstationMode, formatLiveElapsed } from "../types"

interface WorkstationHeaderProps {
  leftPanelCollapsed: boolean
  onToggleLeftPanel: () => void
  machines: Machine[]
  selectedMachineId: number | null
  availableSensors: MasterTable[]
  selectedMasterId: number | null
  workstationMode: WorkstationMode
  onSelectWorkstationMode: (mode: WorkstationMode) => void
  isLive: boolean
  activeCheckpointId: number | null
  liveElapsedSec: number
  onToggleLive: () => void
  showTimeSeries: boolean
  onToggleTimeSeries: () => void
  showKpiBanner: boolean
  onToggleKpiBanner: () => void
  trendHorizon: TimeHorizon
  onSelectTrendHorizon: (h: TimeHorizon) => void
  onRefreshTrendData: () => void
  trendLoading: boolean
  isSettingsOpen: boolean
  onToggleSettings: () => void
  onNavigateToFleet?: () => void
}

export const WorkstationHeader: React.FC<WorkstationHeaderProps> = ({
  leftPanelCollapsed,
  onToggleLeftPanel,
  machines,
  selectedMachineId,
  availableSensors,
  selectedMasterId,
  workstationMode,
  onSelectWorkstationMode,
  isLive,
  activeCheckpointId,
  liveElapsedSec,
  onToggleLive,
  showTimeSeries,
  onToggleTimeSeries,
  showKpiBanner,
  onToggleKpiBanner,
  trendHorizon,
  onSelectTrendHorizon,
  onRefreshTrendData,
  trendLoading,
  isSettingsOpen,
  onToggleSettings,
  onNavigateToFleet,
}) => {
  return (
    <div className="bg-card border border-border/70 rounded-md px-2.5 py-1.5 shadow-none flex flex-wrap items-center justify-between gap-2 shrink-0">
      {/* Left: Active Machine & Point Breadcrumb / Context + Mode Switcher */}
      <div className="flex items-center gap-2">
        {/* Toggle Left Panel Button */}
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleLeftPanel}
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
            onClick={() => onSelectWorkstationMode("diagnostic")}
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
            onClick={() => onSelectWorkstationMode("trending")}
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
            onClick={() => onSelectWorkstationMode("waterfall")}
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
                onClick={onToggleLive}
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
                onClick={onToggleLive}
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
              onClick={onToggleTimeSeries}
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
              onClick={onToggleKpiBanner}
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
                  onClick={() => onSelectTrendHorizon(h)}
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
              onClick={onRefreshTrendData}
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
          onClick={onToggleSettings}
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
  )
}
