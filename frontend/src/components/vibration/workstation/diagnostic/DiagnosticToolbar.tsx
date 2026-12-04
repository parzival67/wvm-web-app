import React from "react"
import {
  Activity,
  Crosshair,
  Layers,
  RefreshCw,
  RotateCcw,
  Target,
} from "lucide-react"
import type {
  AnalysisMode,
  SpectrumType,
  VibrationUnit,
  AmplitudeScale,
  AxisType,
} from "../types"
import { AXIS_THEME } from "../types"

export interface DiagnosticToolbarProps {
  mode: AnalysisMode
  onSetMode?: (mode: AnalysisMode) => void
  spectrumType: SpectrumType
  onToggleSpectrumType: (type: SpectrumType) => void
  selectedAxes: Record<AxisType, boolean>
  selectedTimeAxis: AxisType
  onToggleFftAxis: (axis: AxisType) => void
  onToggleTimeAxis: (axis: AxisType) => void
  selectedUnit: VibrationUnit
  onSelectUnit: (unit: VibrationUnit) => void
  amplitudeScale: AmplitudeScale
  onSelectAmplitudeScale: (scale: AmplitudeScale) => void
  showPeaks: boolean
  onToggleShowPeaks: () => void
  dominantPeaksCount: number
  onChangeDominantPeaksCount: (count: number) => void
  showDominant: boolean
  onToggleShowDominant: () => void
  manualHarmonicFreq?: number | null
  onResetHarmonicFreq?: () => void
  harmonicOrdersCount: number
  showDefects: boolean
  onToggleShowDefects: () => void
  showBaseline: boolean
  onToggleShowBaseline: () => void
  baseLoading: boolean
  hasBaseFftData: boolean
  fftAutoscaleY: boolean
  fftManualYMax: number | null
  onToggleAutoscale: () => void
  onResetFftZoom: () => void
  isDark: boolean
}

export const DiagnosticToolbar: React.FC<DiagnosticToolbarProps> = ({
  mode,
  onSetMode,
  spectrumType,
  onToggleSpectrumType,
  selectedAxes,
  selectedTimeAxis,
  onToggleFftAxis,
  onToggleTimeAxis,
  selectedUnit,
  onSelectUnit,
  amplitudeScale,
  onSelectAmplitudeScale,
  showPeaks,
  onToggleShowPeaks,
  dominantPeaksCount,
  onChangeDominantPeaksCount,
  showDominant,
  onToggleShowDominant,
  manualHarmonicFreq,
  onResetHarmonicFreq,
  harmonicOrdersCount,
  showDefects,
  onToggleShowDefects,
  showBaseline,
  onToggleShowBaseline,
  baseLoading,
  hasBaseFftData,
  fftAutoscaleY,
  fftManualYMax,
  onToggleAutoscale,
  onResetFftZoom,
  isDark,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 pb-1 border-b border-border/50 shrink-0 min-w-0">
      {/* Left: Signal Definition (Title + Axis + Engineering Units) */}
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {/* Spectrum & Waveform Analysis Toggle Buttons (Matching Reference UI) */}
        <div className="flex items-center bg-slate-100 dark:bg-muted/40 p-0.5 rounded border border-slate-200 dark:border-border/60 text-xs shrink-0 select-none">
          <button
            type="button"
            onClick={() => onSetMode?.("fft")}
            className={`px-2 py-0.5 rounded text-[11px] font-sans transition-all cursor-pointer ${
              mode === "fft" || mode === "defects"
                ? "bg-blue-600 text-white font-semibold shadow-xs dark:bg-sky-500"
                : "text-slate-600 dark:text-muted-foreground hover:text-slate-900 dark:hover:text-foreground hover:bg-slate-200/50 dark:hover:bg-muted/50 font-medium"
            }`}
            title="Frequency Spectrum View (FFT / PSD)"
          >
            Spectrum
          </button>
          <button
            type="button"
            onClick={() => onSetMode?.("timedomain")}
            className={`px-2 py-0.5 rounded text-[11px] font-sans transition-all cursor-pointer ${
              mode === "timedomain"
                ? "bg-blue-600 text-white font-semibold shadow-xs dark:bg-sky-500"
                : "text-slate-600 dark:text-muted-foreground hover:text-slate-900 dark:hover:text-foreground hover:bg-slate-200/50 dark:hover:bg-muted/50 font-medium"
            }`}
            title="Time-Domain Waveform View"
          >
            Waveform
          </button>
        </div>

        {/* FFT / PSD Toggle */}
        {(mode === "fft" || mode === "defects") && (
          <div className="flex items-center bg-muted/20 p-0.5 rounded border border-border/60 text-[11px] shrink-0">
            <button
              type="button"
              onClick={() => onToggleSpectrumType("fft")}
              className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${
                spectrumType === "fft"
                  ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
              }`}
              title="Fast Fourier Transform Amplitude Spectrum"
            >
              FFT
            </button>
            <button
              type="button"
              onClick={() => onToggleSpectrumType("psd")}
              className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${
                spectrumType === "psd"
                  ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
              }`}
              title="Power Spectral Density (Energy per unit bandwidth: g²/Hz, (mm/s)²/Hz, µm²/Hz)"
            >
              PSD
            </button>
          </div>
        )}

        <div className="h-3.5 w-px bg-border/60 shrink-0" />

        {/* Tri-Axial Channel Selector (Minimal & Compact) */}
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[9px] font-sans font-medium uppercase text-muted-foreground/80 mr-0.5">
            {mode === "timedomain" ? "Axis:" : "Axes:"}
          </span>
          <div className="flex items-center bg-muted/20 p-0.5 rounded border border-border/50 text-[10px] gap-0.5">
            {(["x", "y", "z"] as AxisType[]).map((ax) => {
              const isChecked = mode === "timedomain" ? selectedTimeAxis === ax : selectedAxes[ax]
              const theme = AXIS_THEME[ax]
              const color = isDark ? theme.dark : theme.light
              const bgActive = isDark ? theme.bgDark : theme.bgLight
              const borderActive = isDark ? theme.borderDark : theme.borderLight
              return (
                <button
                  key={ax}
                  type="button"
                  onClick={() => (mode === "timedomain" ? onToggleTimeAxis(ax) : onToggleFftAxis(ax))}
                  className={`h-[18px] px-1.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer flex items-center gap-1 border select-none ${
                    isChecked
                      ? "shadow-xs"
                      : "border-transparent text-muted-foreground/50 hover:text-muted-foreground hover:bg-card/30"
                  }`}
                  style={isChecked ? { backgroundColor: bgActive, borderColor: borderActive, color } : undefined}
                  title={
                    mode === "timedomain"
                      ? `Switch to ${ax.toUpperCase()} axis waveform`
                      : `Toggle ${ax.toUpperCase()} axis spectrum (${isChecked ? "Active" : "Disabled"})`
                  }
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

        <div className="h-3.5 w-px bg-border/60 shrink-0" />

        {/* Engineering Units Selector */}
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[10px] font-sans font-medium uppercase text-muted-foreground mr-0.5">
            Unit:
          </span>
          <div className="flex items-center bg-muted/20 p-0.5 rounded border border-border/60 text-[11px]">
            <button
              type="button"
              onClick={() => onSelectUnit("accel")}
              className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${
                selectedUnit === "accel"
                  ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
              }`}
              title={spectrumType === "psd" ? "Acceleration Power Spectral Density (g²/Hz)" : "Acceleration g Peak"}
            >
              {spectrumType === "psd" ? "Accel (g²/Hz)" : "Accel (g)"}
            </button>
            <button
              type="button"
              onClick={() => onSelectUnit("vel")}
              className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${
                selectedUnit === "vel"
                  ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
              }`}
              title={spectrumType === "psd" ? "Velocity Power Spectral Density ((mm/s)²/Hz)" : "Velocity mm/s RMS (ISO 10816 Severity)"}
            >
              {spectrumType === "psd" ? "Vel ((mm/s)²/Hz)" : "Vel (mm/s)"}
            </button>
            <button
              type="button"
              onClick={() => onSelectUnit("disp")}
              className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${
                selectedUnit === "disp"
                  ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
              }`}
              title={spectrumType === "psd" ? "Displacement Power Spectral Density (µm²/Hz)" : "Displacement microns Peak-to-Peak"}
            >
              {spectrumType === "psd" ? "Disp (µm²/Hz)" : "Disp (µm)"}
            </button>
          </div>
        </div>

        {/* FFT Amplitude Scale Selector (Auto / Peak / RMS / Pk-Pk) */}
        {(mode === "fft" || mode === "defects") && spectrumType !== "psd" && (
          <>
            <div className="h-3.5 w-px bg-border/60 shrink-0" />
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-[10px] font-sans font-medium uppercase text-muted-foreground mr-0.5">
                Scale:
              </span>
              <div className="flex items-center bg-muted/20 p-0.5 rounded border border-border/60 text-[11px]">
                {(["standard", "peak", "rms", "pk-pk"] as AmplitudeScale[]).map((scale) => {
                  const label = scale === "standard" ? "Auto" : scale === "peak" ? "Peak" : scale === "rms" ? "RMS" : "Pk-Pk"
                  const tooltip =
                    scale === "standard"
                      ? "Standard ISO Convention (Accel: Peak, Vel: RMS, Disp: Pk-Pk)"
                      : scale === "peak"
                        ? "Peak (0-Pk) Amplitude"
                        : scale === "rms"
                          ? "RMS Amplitude"
                          : "Peak-to-Peak Amplitude"
                  return (
                    <button
                      key={scale}
                      type="button"
                      onClick={() => onSelectAmplitudeScale(scale)}
                      className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border ${
                        amplitudeScale === scale
                          ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                      }`}
                      title={tooltip}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Right: Overlays & Display Tools */}
      <div className="flex flex-wrap items-center gap-1.5 shrink-0 ml-auto">
        {/* Markers & Overlays Segmented Group */}
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[10px] font-sans font-medium uppercase text-muted-foreground mr-0.5">
            Markers:
          </span>
          <div className="flex items-center bg-muted/20 p-0.5 rounded border border-border/60 text-[11px]">
            {/* Dominant Peaks Marker Toggle + Number Input */}
            {(mode === "fft" || mode === "defects") && (
              <div
                className={`flex items-center rounded border transition-all ${
                  showPeaks
                    ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40 font-medium"
                }`}
              >
                <button
                  type="button"
                  onClick={onToggleShowPeaks}
                  className="px-1.5 py-0.5 flex items-center gap-1 font-sans text-[11px] cursor-pointer"
                  title={`Toggle Dominant Peak Markers (× on top ${dominantPeaksCount} peaks)`}
                >
                  <Crosshair className="h-3 w-3" />
                  <span>Peaks</span>
                </button>
                {showPeaks && (
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={dominantPeaksCount}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10)
                      if (!isNaN(val)) {
                        onChangeDominantPeaksCount(Math.max(1, Math.min(10, val)))
                      }
                    }}
                    className="w-5 h-4 px-0.5 text-[10px] font-sans font-semibold text-center border-l border-border/60 bg-transparent text-foreground focus:outline-none tabular-nums"
                    title="Number of dominant peaks to mark on curve (1-10)"
                  />
                )}
              </div>
            )}

            {/* Harmonics / Peak Cursor Toggle */}
            {(mode === "fft" || mode === "defects") && (
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={onToggleShowDominant}
                  className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border flex items-center gap-1 ${
                    showDominant
                      ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                      : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                  }`}
                  title={`Toggle Harmonic Order Cursors (${harmonicOrdersCount}X from Fundamental Peak. Drag ↔ 1X bar to slide all orders).`}
                >
                  <Target className="h-3 w-3" />
                  <span>Harmonics</span>
                </button>
                {showDominant && manualHarmonicFreq != null && onResetHarmonicFreq && (
                  <button
                    type="button"
                    onClick={onResetHarmonicFreq}
                    className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium flex items-center gap-1 bg-neutral-800/60 border border-neutral-700/60 text-neutral-300 dark:text-neutral-300 hover:bg-neutral-700/70 transition-all cursor-pointer shadow-xs"
                    title={`1X slid to ${manualHarmonicFreq.toFixed(1)} Hz. Click to reset back to auto-detected peak.`}
                  >
                    <span>1X: {manualHarmonicFreq >= 1000 ? `${(manualHarmonicFreq / 1000).toFixed(2)}k` : manualHarmonicFreq.toFixed(1)}Hz</span>
                    <RotateCcw className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            )}

            {/* Bearing Defect Markers Toggle */}
            {(mode === "fft" || mode === "defects") && (
              <button
                type="button"
                onClick={onToggleShowDefects}
                className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border flex items-center gap-1 ${
                  showDefects
                    ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
                }`}
                title="Toggle Bearing Defect Markers (BPFO, BPFI, BSF, FTF)"
              >
                <Layers className="h-3 w-3" />
                <span>Defects</span>
              </button>
            )}

            {/* Baseline Overlay Toggle */}
            <button
              type="button"
              onClick={onToggleShowBaseline}
              className={`px-1.5 py-0.5 rounded font-sans font-medium transition-all cursor-pointer border flex items-center gap-1 ${
                showBaseline
                  ? "bg-card text-sky-600 dark:text-sky-400 border-border/70 font-semibold shadow-xs"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-card/40"
              }`}
              title={
                showBaseline && !baseLoading && !hasBaseFftData
                  ? "No baseline capture found for this measurement point. Set a checkpoint as baseline in the left panel to compare."
                  : "Toggle Baseline Reference Spectrum Overlay"
              }
            >
              <Activity className="h-3 w-3" />
              <span>Baseline</span>
              {baseLoading && <RefreshCw className="h-2.5 w-2.5 animate-spin ml-0.5" />}
              {showBaseline && !baseLoading && !hasBaseFftData && (
                <span className="text-[9px] text-amber-500/90 font-normal ml-0.5">
                  (None)
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="h-3.5 w-px bg-border/60 shrink-0" />

        {/* FFT Y-Axis Autoscale / Manual Status Button */}
        {(mode === "fft" || mode === "defects") && (
          <button
            type="button"
            onClick={onToggleAutoscale}
            className={`h-6 px-1.5 rounded text-[11px] font-sans font-medium border flex items-center gap-1 transition-all cursor-pointer ${
              fftAutoscaleY
                ? "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                : "bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-400 font-semibold hover:bg-amber-500/25 shadow-xs"
            }`}
            title={
              fftAutoscaleY
                ? "Y-Axis: Auto-scaling (Dynamic Peak +15%). Click to open Settings"
                : `Y-Axis: Manual (${fftManualYMax != null ? fftManualYMax.toFixed(3) : "Custom"}). Click to reset to Auto`
            }
          >
            <span className={`h-1.5 w-1.5 rounded-full ${fftAutoscaleY ? "bg-emerald-400" : "bg-amber-400 animate-pulse"}`} />
            <span>Y: {fftAutoscaleY ? "Auto" : fftManualYMax != null ? `${fftManualYMax.toFixed(2)}` : "Manual"}</span>
            {!fftAutoscaleY && <RotateCcw className="h-2.5 w-2.5 ml-0.5" />}
          </button>
        )}

        {/* Reset Zoom Button */}
        <button
          type="button"
          onClick={onResetFftZoom}
          className="h-6 px-1.5 rounded text-[11px] font-sans font-medium border border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40 flex items-center gap-1 transition-all cursor-pointer"
          title="Reset Zoom & Scales to default"
        >
          <RotateCcw className="h-2.5 w-2.5" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  )
}
