import React from "react"
import { Activity, RefreshCw, RotateCcw } from "lucide-react"
import type { AxisType } from "../types"
import { AXIS_THEME } from "../types"
import type { TimeDomainPlotResponse } from "@/services/api"

export interface TimeDomainWaveformCardProps {
  timeSeriesHeight: number
  selectedTimeAxis: AxisType
  onToggleTimeAxis: (ax: AxisType) => void
  isDark: boolean
  timeData: TimeDomainPlotResponse | null
  timeYScale: { min: number; max: number } | null
  onResetTimeYScale: () => void
  timeChartContainerRef: React.RefObject<HTMLDivElement | null>
  loading: boolean
  timeZoomLoading: boolean
  timeSeriesChartData: { x: number[]; [key: string]: any } | null
  activeCheckpointId: number | null
}

export const TimeDomainWaveformCard: React.FC<TimeDomainWaveformCardProps> = ({
  timeSeriesHeight,
  selectedTimeAxis,
  onToggleTimeAxis,
  isDark,
  timeData,
  timeYScale,
  onResetTimeYScale,
  timeChartContainerRef,
  loading,
  timeZoomLoading,
  timeSeriesChartData,
  activeCheckpointId,
}) => {
  return (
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
                    onClick={() => onToggleTimeAxis(ax)}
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
                onClick={onResetTimeYScale}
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
            <span className="text-xs font-bold text-foreground">
              {activeCheckpointId ? "No Time Series Buffers" : "No Checkpoint Selected"}
            </span>
            <p className="text-[10px] text-muted-foreground">
              {activeCheckpointId
                ? `No waveform chunk recorded for Checkpoint #${activeCheckpointId} on ${selectedTimeAxis.toUpperCase()} axis.`
                : "Select a checkpoint from the table to view time-domain waveform."}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
