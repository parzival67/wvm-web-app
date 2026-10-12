import React from "react"
import { SlidersHorizontal, X } from "lucide-react"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type {
  WorkstationMode,
  AnalysisMode,
  SpectrumType,
  AmplitudeScale,
  AxisType,
  VibrationUnit,
} from "../types"
import type { CheckpointBrief, TrendPoint } from "@/services/api"
import {
  WorkstationTrendingSettings,
  TimeHorizon,
} from "@/components/vibration/WorkstationTrendingView"
import {
  WorkstationWaterfallSettings,
} from "@/components/vibration/WorkstationWaterfallView"
import type {
  TrendMetricMode,
  TrendScaleMode,
} from "@/components/vibration/TrendingChart"
import type {
  WaterfallStyle,
  ColormapTheme,
  CameraPreset,
} from "@/components/vibration/Waterfall3DPlot"

export interface AnalyzerSettingsDrawerProps {
  isOpen: boolean
  onClose: () => void
  workstationMode: WorkstationMode
  applyPreset: (type: "iso" | "bearing" | "shock") => void
  spectrumType: SpectrumType
  onToggleSpectrumType: (type: SpectrumType) => void
  windowFunction: string
  onChangeWindowFunction: (val: string) => void
  fftLines: number
  onChangeFftLines: (val: number) => void
  hpCutoffFreq: number
  onChangeHpCutoffFreq: (val: number) => void
  xScaleType: "linear" | "log"
  onChangeXScaleType: (type: "linear" | "log") => void
  yScaleType: "linear" | "log"
  onChangeYScaleType: (type: "linear" | "log") => void
  mode: AnalysisMode
  amplitudeScale: AmplitudeScale
  onChangeAmplitudeScale: (scale: AmplitudeScale) => void
  harmonicOrdersCount: number
  onChangeHarmonicOrdersCount: (count: number) => void
  manualStartSec: string
  onChangeManualStartSec: (val: string) => void
  manualEndSec: string
  onChangeManualEndSec: (val: string) => void
  onApplyManualZoom: () => void
  onResetTimeZoom: () => void
  trendHorizon: TimeHorizon
  onChangeTrendHorizon: (h: TimeHorizon) => void
  trendMetricMode: TrendMetricMode
  onChangeTrendMetricMode: (m: TrendMetricMode) => void
  trendScaleMode: TrendScaleMode
  onChangeTrendScaleMode: (s: TrendScaleMode) => void
  trendShowThresholds: boolean
  onToggleTrendThresholds: () => void
  trendShowForecast: boolean
  onToggleTrendForecast: () => void
  trendPoints: TrendPoint[]
  waterfallAxis: "z" | "x" | "y" | "triaxial"
  onChangeWaterfallAxis: (ax: "z" | "x" | "y" | "triaxial") => void
  waterfallUnit: "vel" | "accel"
  onChangeWaterfallUnit: (u: "vel" | "accel") => void
  waterfallCutoff: number
  onChangeWaterfallCutoff: (c: number) => void
  waterfallStyle: WaterfallStyle
  onChangeWaterfallStyle: (s: WaterfallStyle) => void
  waterfallColormap: ColormapTheme
  onChangeWaterfallColormap: (cm: ColormapTheme) => void
  waterfallHeightScale: number
  onChangeWaterfallHeightScale: (hs: number) => void
  waterfallAmpScale: "linear" | "sqrt" | "log"
  onChangeWaterfallAmpScale: (as: "linear" | "sqrt" | "log") => void
  waterfallCameraPreset: CameraPreset
  onChangeWaterfallCameraPreset: (cp: CameraPreset) => void
  waterfallAutoRotate: boolean
  onToggleWaterfallAutoRotate: () => void
  briefCheckpoints: CheckpointBrief[]
  selectedWaterfallIds: Set<number>
  onSelectWaterfallIds: (ids: Set<number> | ((prev: Set<number>) => Set<number>)) => void
  onReloadFftCache: () => void
}

export const AnalyzerSettingsDrawer: React.FC<AnalyzerSettingsDrawerProps> = ({
  isOpen,
  onClose,
  workstationMode,
  applyPreset,
  spectrumType,
  onToggleSpectrumType,
  windowFunction,
  onChangeWindowFunction,
  fftLines,
  onChangeFftLines,
  hpCutoffFreq,
  onChangeHpCutoffFreq,
  xScaleType,
  onChangeXScaleType,
  yScaleType,
  onChangeYScaleType,
  mode,
  amplitudeScale,
  onChangeAmplitudeScale,
  harmonicOrdersCount,
  onChangeHarmonicOrdersCount,
  manualStartSec,
  onChangeManualStartSec,
  manualEndSec,
  onChangeManualEndSec,
  onApplyManualZoom,
  onResetTimeZoom,
  trendHorizon,
  onChangeTrendHorizon,
  trendMetricMode,
  onChangeTrendMetricMode,
  trendScaleMode,
  onChangeTrendScaleMode,
  trendShowThresholds,
  onToggleTrendThresholds,
  trendShowForecast,
  onToggleTrendForecast,
  trendPoints,
  waterfallAxis,
  onChangeWaterfallAxis,
  waterfallUnit,
  onChangeWaterfallUnit,
  waterfallCutoff,
  onChangeWaterfallCutoff,
  waterfallStyle,
  onChangeWaterfallStyle,
  waterfallColormap,
  onChangeWaterfallColormap,
  waterfallHeightScale,
  onChangeWaterfallHeightScale,
  waterfallAmpScale,
  onChangeWaterfallAmpScale,
  waterfallCameraPreset,
  onChangeWaterfallCameraPreset,
  waterfallAutoRotate,
  onToggleWaterfallAutoRotate,
  briefCheckpoints,
  selectedWaterfallIds,
  onSelectWaterfallIds,
  onReloadFftCache,
}) => {
  if (!isOpen) return null

  return (
    <div className="w-[325px] shrink-0 bg-card border border-border/80 rounded-lg flex flex-col overflow-hidden z-20 transition-all">
      {/* Panel Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border/70 bg-muted/20 shrink-0">
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded-md bg-sky-500/10 border border-sky-500/30 flex items-center justify-center">
            <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-xs text-foreground uppercase tracking-wider block">
              {workstationMode === "diagnostic"
                ? "Analyzer Config"
                : workstationMode === "trending"
                ? "Trending Config"
                : "Waterfall Config"}
            </span>
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" title="DSP Engine Active" />
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="h-6 w-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50 cursor-pointer transition-colors"
          title="Close Configuration Panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Settings Content (Mode-Dependent) */}
      {workstationMode === "diagnostic" && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3.5 text-xs select-none custom-scrollbar">
          {/* Diagnostic Presets */}
          <div className="space-y-1.5">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground block">
              Diagnostic Presets
            </span>
            <div className="grid grid-cols-3 gap-1 bg-muted/20 p-1 rounded-md border border-border/60">
              <button
                type="button"
                onClick={() => applyPreset("iso")}
                className="py-1.5 rounded text-xs text-foreground font-medium hover:bg-sky-500/15 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-500/30 border border-transparent text-center cursor-pointer transition-all"
              >
                ISO Std
              </button>
              <button
                type="button"
                onClick={() => applyPreset("bearing")}
                className="py-1.5 rounded text-xs text-foreground font-medium hover:bg-sky-500/15 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-500/30 border border-transparent text-center cursor-pointer transition-all"
              >
                Bearing
              </button>
              <button
                type="button"
                onClick={() => applyPreset("shock")}
                className="py-1.5 rounded text-xs text-foreground font-medium hover:bg-sky-500/15 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-500/30 border border-transparent text-center cursor-pointer transition-all"
              >
                Transient
              </button>
            </div>
          </div>

          {/* DSP & FFT Parameters */}
          <div className="space-y-2 pt-2 border-t border-border/60">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground block">
              DSP & Transform
            </span>

            <div className="bg-muted/20 p-2.5 rounded-lg border border-border/60 space-y-2.5">
              {/* Spectrum Analysis Mode: FFT vs PSD */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground/80">Spectrum Mode:</span>
                <div className="flex items-center bg-background/90 p-0.5 rounded border border-border/80 text-xs w-[175px]">
                  <button
                    type="button"
                    onClick={() => onToggleSpectrumType("fft")}
                    className={`flex-1 py-1 rounded font-sans text-[11px] text-center transition-all cursor-pointer ${
                      spectrumType === "fft"
                        ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/30"
                        : "text-muted-foreground hover:text-foreground border border-transparent"
                    }`}
                    title="Fast Fourier Transform Amplitude Spectrum"
                  >
                    FFT
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSpectrumType("psd")}
                    className={`flex-1 py-1 rounded font-sans text-[11px] text-center transition-all cursor-pointer ${
                      spectrumType === "psd"
                        ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/30"
                        : "text-muted-foreground hover:text-foreground border border-transparent"
                    }`}
                    title="Power Spectral Density (Energy per unit bandwidth)"
                  >
                    PSD
                  </button>
                </div>
              </div>

              {/* Window Function */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground/80">Window:</span>
                <Select value={windowFunction} onValueChange={onChangeWindowFunction}>
                  <SelectTrigger className="h-7 w-[175px] text-xs bg-background/90 border-border/80 font-medium font-sans">
                    <SelectValue placeholder="Window Function" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hann" className="text-xs font-sans">Hann (Standard)</SelectItem>
                    <SelectItem value="hamming" className="text-xs font-sans">Hamming</SelectItem>
                    <SelectItem value="flattop" className="text-xs font-sans">Flat Top (Peak Amp)</SelectItem>
                    <SelectItem value="blackman" className="text-xs font-sans">Blackman</SelectItem>
                    <SelectItem value="rectangular" className="text-xs font-sans">Uniform (Rectangular)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Spectral Lines */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground/80">FFT Lines:</span>
                <Select value={String(fftLines)} onValueChange={(v) => onChangeFftLines(Number(v))}>
                  <SelectTrigger className="h-7 w-[175px] text-xs bg-background/90 border-border/80 font-medium font-sans">
                    <div className="grid grid-cols-[82px_1fr] items-center text-left w-full pr-1">
                      <span className="text-foreground font-medium truncate">
                        {fftLines.toLocaleString()} Lines
                      </span>
                      <span className="text-[11px] font-sans text-muted-foreground text-right tabular-nums">
                        {[
                          { lines: 400, df: "25.0 Hz" },
                          { lines: 800, df: "12.5 Hz" },
                          { lines: 1600, df: "6.25 Hz" },
                          { lines: 2500, df: "4.00 Hz" },
                          { lines: 3200, df: "3.13 Hz" },
                          { lines: 6400, df: "1.56 Hz" },
                          { lines: 12800, df: "0.78 Hz" },
                          { lines: 20000, df: "0.50 Hz" },
                        ].find((opt) => opt.lines === fftLines)?.df || `${(10000 / fftLines).toFixed(1)} Hz`}
                      </span>
                    </div>
                  </SelectTrigger>
                  <SelectContent className="w-[215px]" align="end">
                    {[
                      { lines: 400, df: "25.0 Hz" },
                      { lines: 800, df: "12.5 Hz" },
                      { lines: 1600, df: "6.25 Hz" },
                      { lines: 2500, df: "4.00 Hz" },
                      { lines: 3200, df: "3.13 Hz" },
                      { lines: 6400, df: "1.56 Hz" },
                      { lines: 12800, df: "0.78 Hz" },
                      { lines: 20000, df: "0.50 Hz" },
                    ].map((opt) => (
                      <SelectItem key={opt.lines} value={String(opt.lines)} className="text-xs py-1.5 cursor-pointer">
                        <div className="grid grid-cols-[88px_1fr] items-center gap-2 w-full">
                          <span className="font-medium text-foreground font-sans">
                            {opt.lines.toLocaleString()} Lines
                          </span>
                          <span className="text-[11px] font-sans text-muted-foreground text-right tabular-nums">
                            {opt.df}
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* HP Cutoff */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground/80">HP Cutoff:</span>
                <Select value={String(hpCutoffFreq)} onValueChange={(v) => onChangeHpCutoffFreq(Number(v))}>
                  <SelectTrigger className="h-7 w-[175px] text-xs bg-background/90 border-border/80 font-medium font-sans">
                    <SelectValue placeholder="Cutoff" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0" className="text-xs font-sans">DC (0.0 Hz)</SelectItem>
                    <SelectItem value="1" className="text-xs font-sans">1.0 Hz</SelectItem>
                    <SelectItem value="2" className="text-xs font-sans">2.0 Hz (Standard)</SelectItem>
                    <SelectItem value="5" className="text-xs font-sans">5.0 Hz</SelectItem>
                    <SelectItem value="10" className="text-xs font-sans">10.0 Hz</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Axis Coordinate Scaling */}
          <div className="space-y-2 pt-2 border-t border-border/60">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground block font-sans">
              Axis Scaling
            </span>

            <div className="bg-muted/20 p-2.5 rounded-lg border border-border/60 space-y-2.5">
              {/* X-Axis Scale */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground/80">X-Axis (Freq):</span>
                <div className="flex items-center bg-muted/30 border border-border/70 rounded-md p-0.5 w-[175px]">
                  <button
                    type="button"
                    onClick={() => onChangeXScaleType("linear")}
                    className={`flex-1 py-1 rounded text-xs font-medium text-center transition-all cursor-pointer border font-sans ${
                      xScaleType === "linear"
                        ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                        : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                    }`}
                  >
                    Linear
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeXScaleType("log")}
                    className={`flex-1 py-1 rounded text-xs font-medium text-center transition-all cursor-pointer border font-sans ${
                      xScaleType === "log"
                        ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                        : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                    }`}
                  >
                    Log
                  </button>
                </div>
              </div>

              {/* Y-Axis Scale */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground/80">Y-Axis (Amp):</span>
                <div className="flex items-center bg-muted/30 border border-border/70 rounded-md p-0.5 w-[175px]">
                  <button
                    type="button"
                    onClick={() => onChangeYScaleType("linear")}
                    className={`flex-1 py-1 rounded text-xs font-medium text-center transition-all cursor-pointer border font-sans ${
                      yScaleType === "linear"
                        ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                        : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                    }`}
                  >
                    Linear
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeYScaleType("log")}
                    className={`flex-1 py-1 rounded text-xs font-medium text-center transition-all cursor-pointer border font-sans ${
                      yScaleType === "log"
                        ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                        : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                    }`}
                  >
                    Log
                  </button>
                </div>
              </div>

              {/* Amplitude Detection Scaling (Standard vs Peak vs RMS vs Pk-Pk) */}
              {(mode === "fft" || mode === "defects") && spectrumType !== "psd" && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground/80" title="FFT Amplitude Detection Scale">
                    Amp Detect:
                  </span>
                  <div className="flex items-center bg-muted/30 border border-border/70 rounded-md p-0.5 w-[175px]">
                    <button
                      type="button"
                      onClick={() => onChangeAmplitudeScale("standard")}
                      className={`flex-1 py-1 rounded text-[11px] font-medium text-center transition-all cursor-pointer border font-sans ${
                        amplitudeScale === "standard"
                          ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                      }`}
                      title="Standard ISO Convention (Accel: Peak, Velocity: RMS, Displacement: Pk-Pk)"
                    >
                      Auto
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeAmplitudeScale("peak")}
                      className={`flex-1 py-1 rounded text-[11px] font-medium text-center transition-all cursor-pointer border font-sans ${
                        amplitudeScale === "peak"
                          ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                      }`}
                      title="Peak Amplitude (0-Pk) across all units"
                    >
                      Peak
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeAmplitudeScale("rms")}
                      className={`flex-1 py-1 rounded text-[11px] font-medium text-center transition-all cursor-pointer border font-sans ${
                        amplitudeScale === "rms"
                          ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                      }`}
                      title="Root-Mean-Square (RMS) Amplitude across all units"
                    >
                      RMS
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeAmplitudeScale("pk-pk")}
                      className={`flex-1 py-1 rounded text-[11px] font-medium text-center transition-all cursor-pointer border font-sans ${
                        amplitudeScale === "pk-pk"
                          ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                      }`}
                      title="Peak-to-Peak (2×Peak) Amplitude across all units"
                    >
                      Pk-Pk
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Harmonic Cursors */}
          <div className="space-y-1.5 pt-2 border-t border-border/60">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground/80">Harmonics:</span>
              <div className="flex items-center bg-muted/30 border border-border/70 rounded-md p-0.5 w-[175px]">
                {[1, 3, 5, 8, 10].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => onChangeHarmonicOrdersCount(count)}
                    className={`flex-1 py-0.5 text-[11px] font-sans font-medium rounded text-center transition-all cursor-pointer border ${
                      harmonicOrdersCount === count
                        ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-xs"
                        : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
                    }`}
                  >
                    {count}X
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Time Window Zoom */}
          <div className="space-y-2 pt-2 border-t border-border/60">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground block font-sans">
              Time Domain Window
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center bg-muted/30 border border-border/70 rounded-md px-2 py-1 focus-within:border-sky-500/60">
                <span className="text-xs text-muted-foreground font-sans mr-1.5">T0:</span>
                <input
                  type="text"
                  value={manualStartSec}
                  onChange={(e) => onChangeManualStartSec(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-transparent text-xs font-sans focus:outline-none text-foreground"
                />
                <span className="text-[11px] text-muted-foreground font-sans">s</span>
              </div>
              <div className="flex items-center bg-muted/30 border border-border/70 rounded-md px-2 py-1 focus-within:border-sky-500/60">
                <span className="text-xs text-muted-foreground font-sans mr-1.5">T1:</span>
                <input
                  type="text"
                  value={manualEndSec}
                  onChange={(e) => onChangeManualEndSec(e.target.value)}
                  placeholder="1.00"
                  className="w-full bg-transparent text-xs font-sans focus:outline-none text-foreground"
                />
                <span className="text-[11px] text-muted-foreground font-sans">s</span>
              </div>
            </div>
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={onApplyManualZoom}
                className="flex-1 py-1.5 rounded-md bg-sky-500/15 border border-sky-500/40 text-sky-400 hover:bg-sky-500/25 text-xs font-semibold text-center cursor-pointer transition-colors shadow-xs"
              >
                Apply Window
              </button>
              <button
                type="button"
                onClick={onResetTimeZoom}
                className="px-3 py-1.5 rounded-md border border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted/50 text-xs font-medium text-center cursor-pointer transition-colors"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {workstationMode === "trending" && (
        <WorkstationTrendingSettings
          horizon={trendHorizon}
          onChangeHorizon={onChangeTrendHorizon}
          metricMode={trendMetricMode}
          onChangeMetricMode={onChangeTrendMetricMode}
          scaleMode={trendScaleMode}
          onChangeScaleMode={onChangeTrendScaleMode}
          showThresholds={trendShowThresholds}
          onToggleThresholds={onToggleTrendThresholds}
          showForecast={trendShowForecast}
          onToggleForecast={onToggleTrendForecast}
          trendPoints={trendPoints}
        />
      )}

      {workstationMode === "waterfall" && (
        <WorkstationWaterfallSettings
          axis={waterfallAxis}
          onChangeAxis={onChangeWaterfallAxis}
          unit={waterfallUnit}
          onChangeUnit={onChangeWaterfallUnit}
          cutoff={waterfallCutoff}
          onChangeCutoff={onChangeWaterfallCutoff}
          style={waterfallStyle}
          onChangeStyle={onChangeWaterfallStyle}
          colormap={waterfallColormap}
          onChangeColormap={onChangeWaterfallColormap}
          heightScale={waterfallHeightScale}
          onChangeHeightScale={onChangeWaterfallHeightScale}
          ampScale={waterfallAmpScale}
          onChangeAmpScale={onChangeWaterfallAmpScale}
          cameraPreset={waterfallCameraPreset}
          onChangeCameraPreset={onChangeWaterfallCameraPreset}
          autoRotate={waterfallAutoRotate}
          onToggleAutoRotate={onToggleWaterfallAutoRotate}
          availableCheckpoints={briefCheckpoints}
          selectedWaterfallIds={selectedWaterfallIds}
          onSelectWaterfallIds={onSelectWaterfallIds}
          onReloadFftCache={onReloadFftCache}
        />
      )}
    </div>
  )
}
