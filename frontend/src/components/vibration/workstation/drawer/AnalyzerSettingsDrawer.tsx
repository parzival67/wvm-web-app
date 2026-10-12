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
import { FftSettingsSection } from "./FftSettingsSection"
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
  waterfallFreqMin?: number
  onChangeWaterfallFreqMin?: (f: number) => void
  waterfallFreqMax?: number
  onChangeWaterfallFreqMax?: (f: number) => void
  waterfallCutoff?: number
  onChangeWaterfallCutoff?: (c: number) => void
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
  waterfallFreqMin = 0,
  onChangeWaterfallFreqMin,
  waterfallFreqMax = 1000,
  onChangeWaterfallFreqMax,
  waterfallCutoff = 1000,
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
    <div className="w-[330px] shrink-0 bg-card/95 backdrop-blur-md border border-border/80 rounded-lg flex flex-col overflow-hidden z-20 transition-all shadow-xl">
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
          <div className="pt-2 border-t border-border/60">
            <FftSettingsSection
              spectrumType={spectrumType}
              onToggleSpectrumType={onToggleSpectrumType}
              windowFunction={windowFunction}
              onChangeWindowFunction={onChangeWindowFunction}
              fftLines={fftLines}
              onChangeFftLines={onChangeFftLines}
              hpCutoffFreq={hpCutoffFreq}
              onChangeHpCutoffFreq={onChangeHpCutoffFreq}
            />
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
          freqMin={waterfallFreqMin}
          onChangeFreqMin={onChangeWaterfallFreqMin}
          freqMax={waterfallFreqMax}
          onChangeFreqMax={onChangeWaterfallFreqMax}
          cutoff={waterfallCutoff}
          onChangeCutoff={onChangeWaterfallCutoff}
          spectrumType={spectrumType}
          onToggleSpectrumType={onToggleSpectrumType}
          windowFunction={windowFunction}
          onChangeWindowFunction={onChangeWindowFunction}
          fftLines={fftLines}
          onChangeFftLines={onChangeFftLines}
          hpCutoffFreq={hpCutoffFreq}
          onChangeHpCutoffFreq={onChangeHpCutoffFreq}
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
