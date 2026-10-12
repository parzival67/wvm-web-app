import React from "react"
import { Activity, Zap, Layers } from "lucide-react"
import { Checkpoint, FftPlotResponse, TimeDomainPlotResponse } from "@/services/api"

export interface DiagnosticKpiBannerProps {
  isOpen: boolean
  isLive: boolean
  currentCp?: Checkpoint | null
  isCurrentNodeConnected: boolean
  liveCurrentTelemetry?: { channels: Record<string, number> } | null
  mappedStateNodeConfig?: { deviceId: string; channel: string } | null
  fftData?: FftPlotResponse | null
  timeData?: TimeDomainPlotResponse | null
  currentDefectFreqs?: {
    bpfo_hz?: number
    bpfi_hz?: number
    bsf_hz?: number
    ftf_hz?: number
    bpfo_orders?: number
    bpfi_orders?: number
    bsf_orders?: number
    ftf_orders?: number
  } | null
}

export const DiagnosticKpiBanner: React.FC<DiagnosticKpiBannerProps> = ({
  isOpen,
  isLive,
  currentCp,
  isCurrentNodeConnected,
  liveCurrentTelemetry,
  mappedStateNodeConfig,
  fftData,
  timeData,
  currentDefectFreqs,
}) => {
  if (!isOpen) return null

  return (
    <div className="bg-card border border-border/70 rounded-md p-2 shadow-none shrink-0 select-none">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-2 xl:gap-3 items-stretch">
        {/* Section 1: Vibration & Signal Metrics (7 Columns on XL) */}
        <div className="xl:col-span-7 flex flex-col justify-between min-w-0">
          {/* Section Header */}
          <div className="flex items-center justify-between pb-1 mb-1 border-b border-border/40">
            <div className="flex items-center gap-1.5 truncate">
              <Activity className="h-3 w-3 text-sky-500/80 shrink-0" />
              <span className="text-[9.5px] font-sans font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                Vibration & Signal Metrics
              </span>
              {!isLive && currentCp && (currentCp.trigger_type === "manual" || currentCp.name) && (
                <div className="flex items-center gap-1.5 ml-2 pl-2 border-l border-border/50 text-[10px] font-sans truncate">
                  <span className="inline-flex items-center justify-center w-[26px] h-[14px] rounded-[3px] text-[8px] font-bold font-sans border leading-none bg-purple-50 text-purple-700 border-purple-200/90 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/80 shrink-0">
                    MAN
                  </span>
                  {currentCp.name ? (
                    <span
                      className="text-sky-600 dark:text-sky-400 font-semibold truncate max-w-[200px] xl:max-w-[320px]"
                      title={currentCp.name}
                    >
                      {currentCp.name}
                    </span>
                  ) : null}
                </div>
              )}
              {isLive && isCurrentNodeConnected && liveCurrentTelemetry && (
                <div className="flex items-center gap-1.5 ml-2 pl-2 border-l border-border/50 text-[10px] font-sans">
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[8.5px] font-mono font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30"
                    title={`Current Node ${mappedStateNodeConfig?.deviceId}`}
                  >
                    <Zap className="h-2.5 w-2.5 fill-current" />
                    {mappedStateNodeConfig?.channel.toUpperCase()}:{" "}
                    {(liveCurrentTelemetry.channels[mappedStateNodeConfig?.channel || "ch0"] ?? 0).toFixed(2)}A
                  </span>
                </div>
              )}
            </div>
            {fftData && (
              <div className="flex items-center gap-1.5 text-[8.5px] font-sans">
                <span className="text-muted-foreground/70">ISO 10816:</span>
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[8.5px] font-bold font-sans border ${
                    fftData.rms > 4.5
                      ? "bg-rose-500/10 text-rose-400 border-rose-500/30"
                      : fftData.rms > 2.8
                      ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                      : fftData.rms > 1.4
                      ? "bg-sky-500/10 text-sky-400 border-sky-500/30"
                      : "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      fftData.rms > 4.5
                        ? "bg-rose-500 animate-pulse"
                        : fftData.rms > 2.8
                        ? "bg-amber-500"
                        : fftData.rms > 1.4
                        ? "bg-sky-500"
                        : "bg-emerald-500"
                    }`}
                  />
                  Zone{" "}
                  {fftData.rms > 4.5
                    ? "D (Danger)"
                    : fftData.rms > 2.8
                    ? "C (Alert)"
                    : fftData.rms > 1.4
                    ? "B (Acceptable)"
                    : "A (Good)"}
                </span>
              </div>
            )}
          </div>

          {/* Metrics Grid */}
          <div className="grid grid-cols-3 sm:grid-cols-7 gap-x-2 gap-y-1 text-xs divide-x-0 sm:divide-x divide-border/30">
            {/* Velocity RMS */}
            <div className="flex flex-col">
              <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">RMS Velocity</span>
              <div className="flex items-baseline gap-1 font-sans mt-0.5">
                <span className="text-xs font-bold text-foreground tabular-nums">
                  {fftData?.rms != null ? fftData.rms.toFixed(3) : "—"}
                </span>
                <span className="text-[9px] text-muted-foreground">mm/s</span>
              </div>
            </div>

            {/* Acceleration RMS (g) */}
            <div className="flex flex-col sm:pl-2">
              <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">RMS Accel</span>
              <div className="flex items-baseline gap-1 font-sans mt-0.5">
                <span className="text-xs font-bold text-foreground tabular-nums">
                  {timeData?.rms != null ? timeData.rms.toFixed(3) : "—"}
                </span>
                <span className="text-[9px] text-muted-foreground">g</span>
              </div>
            </div>

            {/* Peak Acceleration (0-pk) */}
            <div className="flex flex-col sm:pl-2">
              <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">Peak (0-pk)</span>
              <div className="flex items-baseline gap-1 font-sans mt-0.5">
                <span className="text-xs font-bold text-foreground tabular-nums">
                  {timeData?.peak != null ? timeData.peak.toFixed(3) : "—"}
                </span>
                <span className="text-[9px] text-muted-foreground">g</span>
              </div>
            </div>

            {/* Peak-to-Peak (P-P) */}
            <div className="flex flex-col sm:pl-2">
              <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">Peak-to-Peak</span>
              <div className="flex items-baseline gap-1 font-sans mt-0.5">
                <span className="text-xs font-bold text-foreground tabular-nums">
                  {timeData?.p2p != null ? timeData.p2p.toFixed(3) : "—"}
                </span>
                <span className="text-[9px] text-muted-foreground">g</span>
              </div>
            </div>

            {/* Crest Factor */}
            <div className="flex flex-col sm:pl-2">
              <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">Crest Factor</span>
              <div className="flex items-baseline gap-1 font-sans mt-0.5">
                <span className="text-xs font-bold text-foreground tabular-nums">
                  {timeData?.crest_factor != null ? timeData.crest_factor.toFixed(2) : "—"}
                </span>
              </div>
            </div>

            {/* Kurtosis */}
            <div className="flex flex-col sm:pl-2">
              <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">Kurtosis</span>
              <div className="flex items-baseline gap-1 font-sans mt-0.5">
                <span className="text-xs font-bold text-foreground tabular-nums">
                  {timeData?.kurtosis != null ? timeData.kurtosis.toFixed(2) : "—"}
                </span>
              </div>
            </div>

            {/* Peak Frequency */}
            <div className="flex flex-col sm:pl-2">
              <span className="text-[8.5px] font-sans uppercase text-muted-foreground font-medium">Peak Frequency</span>
              <div className="flex items-baseline gap-1 font-sans mt-0.5">
                <span className="text-xs font-bold text-foreground tabular-nums">
                  {fftData?.dominant_frequency_hz != null
                    ? fftData.dominant_frequency_hz >= 1000
                      ? `${(fftData.dominant_frequency_hz / 1000).toFixed(2)}k`
                      : fftData.dominant_frequency_hz.toFixed(1)
                    : "—"}
                </span>
                <span className="text-[9px] text-muted-foreground">Hz</span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Kinematic Defect Frequencies (5 Columns on XL) */}
        <div className="xl:col-span-5 flex flex-col justify-between min-w-0">
          {/* Section Header */}
          <div className="flex items-center justify-between pb-1 mb-1 border-b border-border/40">
            <div className="flex items-center gap-1.5">
              <Layers className="h-3 w-3 text-amber-500/80 shrink-0" />
              <span className="text-[9.5px] font-sans font-bold uppercase tracking-wider text-muted-foreground">
                Bearing Fault Kinematics
              </span>
            </div>
            <span className="text-[8.5px] font-sans text-muted-foreground/70">ISO 15243</span>
          </div>

          {/* Defects Grid: Subdued, Minimal, No Loud Rainbow Distraction */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-2 gap-y-1 text-xs divide-x-0 sm:divide-x divide-border/30">
            {/* BPFO */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between text-[8.5px] font-sans">
                <span className="flex items-center gap-1 text-muted-foreground font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500/80 shrink-0" />
                  BPFO
                  <span className="text-[7.5px] text-muted-foreground/60 font-normal">Outer</span>
                </span>
                {currentDefectFreqs?.bpfo_orders != null && (
                  <span className="text-[8px] text-muted-foreground font-sans tabular-nums">
                    {currentDefectFreqs.bpfo_orders.toFixed(2)}X
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1 font-sans mt-0.5">
                <span className="text-xs font-bold text-foreground tabular-nums">
                  {currentDefectFreqs?.bpfo_hz != null && !isNaN(currentDefectFreqs.bpfo_hz)
                    ? currentDefectFreqs.bpfo_hz.toFixed(1)
                    : "—"}
                </span>
                <span className="text-[9px] text-muted-foreground">Hz</span>
              </div>
            </div>

            {/* BPFI */}
            <div className="flex flex-col sm:pl-2">
              <div className="flex items-center justify-between text-[8.5px] font-sans">
                <span className="flex items-center gap-1 text-muted-foreground font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-orange-500/80 shrink-0" />
                  BPFI
                  <span className="text-[7.5px] text-muted-foreground/60 font-normal">Inner</span>
                </span>
                {currentDefectFreqs?.bpfi_orders != null && (
                  <span className="text-[8px] text-muted-foreground font-sans tabular-nums">
                    {currentDefectFreqs.bpfi_orders.toFixed(2)}X
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1 font-sans mt-0.5">
                <span className="text-xs font-bold text-foreground tabular-nums">
                  {currentDefectFreqs?.bpfi_hz != null && !isNaN(currentDefectFreqs.bpfi_hz)
                    ? currentDefectFreqs.bpfi_hz.toFixed(1)
                    : "—"}
                </span>
                <span className="text-[9px] text-muted-foreground">Hz</span>
              </div>
            </div>

            {/* BSF */}
            <div className="flex flex-col sm:pl-2">
              <div className="flex items-center justify-between text-[8.5px] font-sans">
                <span className="flex items-center gap-1 text-muted-foreground font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-500/80 shrink-0" />
                  BSF
                  <span className="text-[7.5px] text-muted-foreground/60 font-normal">Ball</span>
                </span>
                {currentDefectFreqs?.bsf_orders != null && (
                  <span className="text-[8px] text-muted-foreground font-sans tabular-nums">
                    {currentDefectFreqs.bsf_orders.toFixed(2)}X
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1 font-sans mt-0.5">
                <span className="text-xs font-bold text-foreground tabular-nums">
                  {currentDefectFreqs?.bsf_hz != null && !isNaN(currentDefectFreqs.bsf_hz)
                    ? currentDefectFreqs.bsf_hz.toFixed(1)
                    : "—"}
                </span>
                <span className="text-[9px] text-muted-foreground">Hz</span>
              </div>
            </div>

            {/* FTF */}
            <div className="flex flex-col sm:pl-2">
              <div className="flex items-center justify-between text-[8.5px] font-sans">
                <span className="flex items-center gap-1 text-muted-foreground font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/80 shrink-0" />
                  FTF
                  <span className="text-[7.5px] text-muted-foreground/60 font-normal">Cage</span>
                </span>
                {currentDefectFreqs?.ftf_orders != null && (
                  <span className="text-[8px] text-muted-foreground font-sans tabular-nums">
                    {currentDefectFreqs.ftf_orders.toFixed(2)}X
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1 font-sans mt-0.5">
                <span className="text-xs font-bold text-foreground tabular-nums">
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
    </div>
  )
}
