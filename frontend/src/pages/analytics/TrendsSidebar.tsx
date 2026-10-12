import React from "react"
import {
  ShieldCheck,
  PanelLeftClose,
  Activity,
  Gauge,
  Box,
  ExternalLink,
  Info,
} from "lucide-react"
import { TrendPoint, TrendAnalyticsSummary } from "@/services/api"
import { Button } from "@/components/ui/button"
import { ISO_ZONES, getIsoZoneBadge } from "./types"

interface TrendsSidebarProps {
  summary: TrendAnalyticsSummary | null
  currentIsoZone: string
  inspectedPoint: TrendPoint | null
  selectedMachineId: number | null
  onCloseSidebar: () => void
  onSwitchToWaterfall: () => void
  onNavigateToDiagnostics: (machineId?: number, checkpointId?: number) => void
}

export const TrendsSidebar: React.FC<TrendsSidebarProps> = ({
  summary,
  currentIsoZone,
  inspectedPoint,
  selectedMachineId,
  onCloseSidebar,
  onSwitchToWaterfall,
  onNavigateToDiagnostics,
}) => {
  return (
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
            onClick={onCloseSidebar}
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
                onClick={onSwitchToWaterfall}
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
  )
}
