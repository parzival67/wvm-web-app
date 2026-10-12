import React from "react"
import { Button } from "@/components/ui/button"
import { Zap, Circle, Square } from "lucide-react"
import { CurrentSparklineView } from "../CurrentSparklineView"
import { formatLiveElapsed } from "../types"

export interface LiveStatsData {
  deviceId?: string
  accel_rms: number
  velocity_rms: number
  accel_peak: number
  accel_p2p: number
  crest_factor: number
  kurtosis: number
  dominant_frequency_hz: number
  top_peaks?: Array<{ freq: number; amp: number }>
}

export interface LiveCurrentMonitorPanelProps {
  liveStats: LiveStatsData
  currentSensor?: { device_id?: string | null; measurement_point?: string | null } | null
  liveStatusMsg?: string | null
  isCurrentNodeConnected: boolean
  mappedStateNodeConfig?: {
    deviceId: string
    channel: string
    idleMin?: number | null
    idleMax?: number | null
    idleCurrent?: number | null
  } | null
  liveCurrentTelemetry?: {
    deviceId: string
    name?: string
    channels: Record<string, number>
    history: Array<{ time: number; value: number }>
  } | null
  isRecording: boolean
  recordingElapsedSec: number
  dominantPeaksCount: number
  onChangeDominantPeaksCount: (val: number) => void
  onStartRecording: () => void
  onStopRecording: () => void
}

export const LiveCurrentMonitorPanel: React.FC<LiveCurrentMonitorPanelProps> = ({
  liveStats,
  currentSensor,
  liveStatusMsg,
  isCurrentNodeConnected,
  mappedStateNodeConfig,
  liveCurrentTelemetry,
  isRecording,
  recordingElapsedSec,
  dominantPeaksCount,
  onChangeDominantPeaksCount,
  onStartRecording,
  onStopRecording,
}) => {
  return (
    <>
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
                  const raw =
                    liveCurrentTelemetry.channels[mappedStateNodeConfig.channel] ??
                    liveCurrentTelemetry.channels[mappedStateNodeConfig.channel.toUpperCase()] ??
                    0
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
                      {ch.toUpperCase()}:{" "}
                      <span className="tabular-nums font-semibold">
                        {typeof val === "number" ? val.toFixed(2) : val}A
                      </span>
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
              onClick={onStopRecording}
              className="h-7 px-2.5 text-xs font-sans font-semibold gap-1.5 rounded cursor-pointer shadow-xs"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              <span>Stop</span>
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={onStartRecording}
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
                onChangeDominantPeaksCount(val)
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
                      {p.amp ? p.amp.toFixed(4) : "--"}{" "}
                      <span className="text-[9.5px] text-muted-foreground font-normal">g</span>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
