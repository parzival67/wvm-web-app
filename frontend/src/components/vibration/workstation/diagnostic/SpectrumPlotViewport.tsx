import React from "react"
import { Activity, AlertTriangle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { AnalysisMode, AxisType } from "../types"
import type { CheckpointBrief } from "@/services/api"

export interface SpectrumPlotViewportProps {
  chartContainerRef: React.RefObject<HTMLDivElement | null>
  loading: boolean
  error: string | null
  chartSeriesData: { x: number[]; [key: string]: any } | null
  briefCheckpoints: CheckpointBrief[]
  activeCheckpointId: number | null
  onSelectCheckpoint: (id: number) => void
  onRetry: () => void
  mode: AnalysisMode
  selectedAxis: AxisType
  selectedTimeAxis: AxisType
}

export const SpectrumPlotViewport: React.FC<SpectrumPlotViewportProps> = ({
  chartContainerRef,
  loading,
  error,
  chartSeriesData,
  briefCheckpoints,
  activeCheckpointId,
  onSelectCheckpoint,
  onRetry,
  mode,
  selectedAxis,
  selectedTimeAxis,
}) => {
  return (
    <div className="relative flex-1 w-full min-h-[200px] overflow-hidden">
      {/* Always-Mounted Canvas Container */}
      <div ref={chartContainerRef} className="absolute inset-0 w-full h-full" />

      {/* Non-Disruptive Top Gradient Loading Indicator */}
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
          <AlertTriangle
            className={`h-5 w-5 ${
              error.includes("summary metrics") ? "text-amber-500" : "text-rose-500"
            }`}
          />
          <span className="text-xs font-bold text-foreground">Spectrum Data Unavailable</span>
          <p className="text-[11px] text-muted-foreground px-4">{error}</p>
          {error.includes("summary metrics") ? (
            <Button
              variant="default"
              size="sm"
              onClick={() => {
                const latestWithWaveform = briefCheckpoints.find((b) => b.has_waveform !== false)
                if (latestWithWaveform) {
                  onSelectCheckpoint(latestWithWaveform.id)
                }
              }}
              className="mt-1 text-xs h-7 rounded bg-sky-600 hover:bg-sky-500 text-white"
            >
              Switch to Latest Available Waveform
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={onRetry} className="mt-1 text-xs h-7 rounded">
              Retry Query
            </Button>
          )}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && (!chartSeriesData || chartSeriesData.x.length === 0) && (
        <div className="absolute inset-0 bg-card z-10 flex flex-col items-center justify-center gap-2 py-8 text-muted-foreground text-center">
          <Activity className="h-6 w-6 opacity-30 text-sky-500" />
          <span className="text-xs font-bold text-foreground">
            {activeCheckpointId ? "No Telemetry Buffers" : "No Checkpoint Selected"}
          </span>
          <p className="text-[10px] text-muted-foreground">
            {activeCheckpointId
              ? `No waveform chunk recorded for Checkpoint #${activeCheckpointId} on ${(mode === "timedomain" ? selectedTimeAxis : selectedAxis).toUpperCase()} axis.`
              : "Select a checkpoint from the table to view vibration spectrum analysis."}
          </p>
        </div>
      )}
    </div>
  )
}
