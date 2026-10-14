import React, { useState, useEffect, useMemo, useRef } from "react"
import {
  Layers,
  Box,
  Palette,
  Camera,
  ChevronDown,
  RefreshCw,
  Sliders,
} from "lucide-react"
import {
  api,
  CheckpointBrief,
  FftPlotResponse,
} from "@/services/api"
import { FrequencyDualSlider } from "@/components/vibration/FrequencyDualSlider"
import { FftSettingsSection } from "@/components/vibration/workstation/drawer/FftSettingsSection"
import {
  Waterfall3DPlot,
  WaterfallSlice,
  WaterfallStyle,
  ColormapTheme,
  CameraPreset,
  ViewSplitMode,
} from "@/components/vibration/Waterfall3DPlot"
import { useTheme } from "@/context/ThemeContext"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"

export interface WorkstationWaterfallProps {
  selectedMachineId: number | null
  selectedMasterId: number | null
  activeCheckpointId: number | null
  onSelectCheckpoint: (id: number) => void
  availableCheckpoints: CheckpointBrief[]
  selectedWaterfallIds: Set<number>
  onToggleWaterfallId: (id: number) => void
  onSelectWaterfallIds: (ids: Set<number>) => void
  axis: "z" | "x" | "y" | "triaxial"
  onChangeAxis: (ax: "z" | "x" | "y" | "triaxial") => void
  unit: "vel" | "accel"
  onChangeUnit: (u: "vel" | "accel") => void
  freqMin?: number
  onChangeFreqMin?: (min: number) => void
  freqMax?: number
  onChangeFreqMax?: (max: number) => void
  cutoff?: number
  onChangeCutoff?: (c: number) => void
  spectrumType?: "fft" | "psd"
  onToggleSpectrumType?: (mode: "fft" | "psd") => void
  windowFunction?: string
  onChangeWindowFunction?: (val: string) => void
  fftLines?: number
  onChangeFftLines?: (val: number) => void
  hpCutoffFreq?: number
  onChangeHpCutoffFreq?: (val: number) => void
  style: WaterfallStyle
  onChangeStyle: (s: WaterfallStyle) => void
  colormap: ColormapTheme
  onChangeColormap: (c: ColormapTheme) => void
  heightScale: number
  onChangeHeightScale: (h: number) => void
  ampScale: "linear" | "sqrt" | "log"
  onChangeAmpScale: (a: "linear" | "sqrt" | "log") => void
  cameraPreset: CameraPreset
  onChangeCameraPreset: (p: CameraPreset) => void
  autoRotate: boolean
  onToggleAutoRotate: () => void
  viewMode: ViewSplitMode
  onChangeViewMode: (v: ViewSplitMode) => void
  selectedSliceIdx: number | null
  onChangeSelectedSliceIdx: (idx: number | null) => void
  reloadTrigger?: number
}

export const WorkstationWaterfallView: React.FC<WorkstationWaterfallProps> = ({
  selectedMachineId,
  selectedMasterId,
  activeCheckpointId,
  onSelectCheckpoint,
  availableCheckpoints,
  selectedWaterfallIds,
  axis,
  unit,
  freqMin = 0,
  onChangeFreqMin,
  freqMax = 1000,
  onChangeFreqMax,
  cutoff,
  onChangeCutoff,
  spectrumType = "fft",
  onToggleSpectrumType,
  windowFunction = "hann",
  onChangeWindowFunction,
  fftLines = 2500,
  onChangeFftLines,
  hpCutoffFreq = 2.0,
  onChangeHpCutoffFreq,
  style,
  colormap,
  heightScale,
  ampScale,
  cameraPreset,
  autoRotate,
  viewMode,
  onChangeViewMode,
  selectedSliceIdx,
  onChangeSelectedSliceIdx,
  reloadTrigger = 0,
}) => {
  const { theme } = useTheme()
  const isDark = theme === "dark" || (theme === "system" && typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches)

  const effectiveFreqMin = Math.max(0, freqMin ?? 0)
  const effectiveFreqMax = Math.max(effectiveFreqMin + 10, freqMax ?? cutoff ?? 1000)

  const handleFreqMinChange = (val: number) => {
    onChangeFreqMin?.(val)
  }
  const handleFreqMaxChange = (val: number) => {
    onChangeFreqMax?.(val)
    onChangeCutoff?.(val)
  }

  const [hoveredSliceIdx, setHoveredSliceIdx] = useState<number | null>(null)
  const [waterfallSlices, setWaterfallSlices] = useState<WaterfallSlice[]>([])
  const [loadingSpectra, setLoadingSpectra] = useState<boolean>(false)
  const [loadingMsg, setLoadingMsg] = useState<string>("Loading FFT spectra...")
  const fftCacheRef = useRef<Map<string, FftPlotResponse>>(new Map())
  const prevReloadRef = useRef<number>(reloadTrigger)

  // Clear cache whenever reloadTrigger changes
  useEffect(() => {
    if (prevReloadRef.current !== reloadTrigger) {
      prevReloadRef.current = reloadTrigger
      fftCacheRef.current.clear()
    }
  }, [reloadTrigger])

  // Fetch Real High-Density FFT Spectra for Selected Checkpoints (Matching Diagnostics Mode Resolution)
  useEffect(() => {
    if (selectedWaterfallIds.size === 0) {
      setWaterfallSlices([])
      return
    }

    let isMounted = true
    const ids = Array.from(selectedWaterfallIds).sort((a, b) => a - b)

    const fetchSpectra = async () => {
      setLoadingSpectra(true)
      setLoadingMsg(`Acquiring FFT spectra for ${ids.length} checkpoints...`)

      const unitParam = unit === "vel" ? "vel" : "accel"
      const cache = fftCacheRef.current

      try {
        const promises = ids.map(async (chkId) => {
          const chkInfo = availableCheckpoints.find((c) => c.id === chkId)
          if (chkInfo && chkInfo.has_waveform === false) {
            return []
          }
          const dateStr = chkInfo?.start
            ? new Date(chkInfo.start).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })
            : ""
          const timeStr = chkInfo?.start
            ? new Date(chkInfo.start).toLocaleTimeString(undefined, {
                hour: "2-digit",
                minute: "2-digit",
              })
            : ""

          if (axis === "triaxial") {
            const axes: ("x" | "y" | "z")[] = ["x", "y", "z"]
            const axisSlices: WaterfallSlice[] = []

            for (const ax of axes) {
              const cacheKey = `${chkId}_${ax}_${unitParam}_${effectiveFreqMin}_${effectiveFreqMax}_${windowFunction}_${fftLines}_${hpCutoffFreq}_${spectrumType}`
              let fft = cache.get(cacheKey)
              if (!fft) {
                fft = await api
                  .getFftPlot(
                    chkId,
                    ax,
                    fftLines,
                    effectiveFreqMin,
                    effectiveFreqMax,
                    unitParam,
                    windowFunction,
                    hpCutoffFreq,
                    "linear",
                    spectrumType
                  )
                  .catch(() => null as any)
                if (fft) cache.set(cacheKey, fft)
              }

              if (fft && fft.frequencies && fft.frequencies.length > 0) {
                axisSlices.push({
                  checkpointId: chkId,
                  timestamp: chkInfo?.start,
                  label: `#${chkId} [${ax.toUpperCase()}]`,
                  subLabel: `${dateStr} ${timeStr} · ${
                    fft.dominant_frequency_hz ? `${fft.dominant_frequency_hz.toFixed(1)} Hz` : "—"
                  }`,
                  frequencies: fft.frequencies,
                  magnitudes: fft.magnitudes,
                  rms: fft.rms,
                  dominantFreq: fft.dominant_frequency_hz,
                  isBase: chkInfo?.is_base,
                })
              }
            }
            return axisSlices
          } else {
            const cacheKey = `${chkId}_${axis}_${unitParam}_${effectiveFreqMin}_${effectiveFreqMax}_${windowFunction}_${fftLines}_${hpCutoffFreq}_${spectrumType}`
            let fft = cache.get(cacheKey)
            if (!fft) {
              fft = await api
                .getFftPlot(
                  chkId,
                  axis,
                  fftLines,
                  effectiveFreqMin,
                  effectiveFreqMax,
                  unitParam,
                  windowFunction,
                  hpCutoffFreq,
                  "linear",
                  spectrumType
                )
                .catch(() => null as any)
              if (fft) cache.set(cacheKey, fft)
            }

            if (fft && fft.frequencies && fft.frequencies.length > 0) {
              const slice: WaterfallSlice = {
                checkpointId: chkId,
                timestamp: chkInfo?.start,
                label: `#${chkId} · ${dateStr} ${timeStr}`,
                subLabel: `${fft.dominant_frequency_hz ? `${fft.dominant_frequency_hz.toFixed(1)} Hz` : "—"} · RMS ${
                  fft.rms ? fft.rms.toFixed(2) : "—"
                }`,
                frequencies: fft.frequencies,
                magnitudes: fft.magnitudes,
                rms: fft.rms,
                dominantFreq: fft.dominant_frequency_hz,
                isBase: chkInfo?.is_base,
              }
              return [slice]
            }
            return []
          }
        })

        const results = await Promise.all(promises)
        if (!isMounted) return

        const flattened = results.flat()
        // Sort slices chronologically (Oldest in back Z, Newest in front Z=0)
        flattened.sort((a, b) => {
          const tA = a.timestamp ? new Date(a.timestamp).getTime() : a.checkpointId
          const tB = b.timestamp ? new Date(b.timestamp).getTime() : b.checkpointId
          return tA - tB
        })

        setWaterfallSlices(flattened)

        // If slice selected previously is outside range, select latest (frontmost)
        if (flattened.length > 0) {
          if (selectedSliceIdx == null || selectedSliceIdx < 0 || selectedSliceIdx >= flattened.length) {
            onChangeSelectedSliceIdx(flattened.length - 1)
          }
        }
      } catch (err) {
        console.error("Failed to fetch waterfall spectra:", err)
      } finally {
        if (isMounted) setLoadingSpectra(false)
      }
    }

    fetchSpectra()

    return () => {
      isMounted = false
    }
  }, [
    selectedWaterfallIds,
    axis,
    unit,
    effectiveFreqMin,
    effectiveFreqMax,
    windowFunction,
    fftLines,
    hpCutoffFreq,
    spectrumType,
    availableCheckpoints,
    onChangeSelectedSliceIdx,
    reloadTrigger,
  ])

  // Active slice data
  const activeSlice =
    selectedSliceIdx != null && waterfallSlices[selectedSliceIdx]
      ? waterfallSlices[selectedSliceIdx]
      : null

  // Auto-scroll left panel to active slice checkpoint row when slice is clicked in 3D
  const handleSliceClick = (idx: number | null) => {
    onChangeSelectedSliceIdx(idx)
    if (idx != null && waterfallSlices[idx]) {
      const chkId = waterfallSlices[idx].checkpointId
      onSelectCheckpoint(chkId)
      const el = document.getElementById(`checkpoint-row-${chkId}`)
      if (el) {
        el.scrollIntoView({ block: "nearest", behavior: "smooth" })
      }
    }
  }

  return (
    <div className="flex-1 min-h-0 bg-card border border-border/70 rounded-md overflow-hidden relative flex flex-col">
      {waterfallSlices.length === 0 && !loadingSpectra ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center select-none">
          <Box className="h-10 w-10 text-muted-foreground/40 mb-2" />
          <h4 className="text-sm font-semibold text-foreground">No Waterfall Slices Selected</h4>
          <p className="text-xs text-muted-foreground max-w-md mt-1">
            Select one or more checkpoints from the left checklist to construct the interactive 3D spectral waterfall.
          </p>
        </div>
      ) : (
        <div className="flex-1 min-h-0 w-full h-full overflow-hidden">
          <Waterfall3DPlot
            slices={waterfallSlices}
            loading={loadingSpectra}
            loadingMessage={loadingMsg}
            unitSuffix={unit === "vel" ? "mm/s" : "g"}
            style={style}
            colormap={colormap}
            heightScale={heightScale}
            freqMin={effectiveFreqMin}
            freqMax={effectiveFreqMax}
            hpCutoffFreq={hpCutoffFreq}
            ampScale={ampScale}
            isDark={isDark}
            cameraPreset={cameraPreset}
            autoRotate={autoRotate}
            selectedSliceIndex={selectedSliceIdx}
            onSelectSliceIndex={handleSliceClick}
            hoveredIndex={hoveredSliceIdx}
            onHoverIndex={setHoveredSliceIdx}
            viewMode={viewMode}
            onChangeViewMode={onChangeViewMode}
          />
        </div>
      )}
    </div>
  )
}

export interface WorkstationWaterfallSettingsProps {
  axis: "z" | "x" | "y" | "triaxial"
  onChangeAxis: (ax: "z" | "x" | "y" | "triaxial") => void
  unit: "vel" | "accel"
  onChangeUnit: (u: "vel" | "accel") => void
  freqMin?: number
  onChangeFreqMin?: (min: number) => void
  freqMax?: number
  onChangeFreqMax?: (max: number) => void
  cutoff?: number
  onChangeCutoff?: (c: number) => void
  spectrumType?: "fft" | "psd"
  onToggleSpectrumType?: (mode: "fft" | "psd") => void
  windowFunction?: string
  onChangeWindowFunction?: (val: string) => void
  fftLines?: number
  onChangeFftLines?: (val: number) => void
  hpCutoffFreq?: number
  onChangeHpCutoffFreq?: (val: number) => void
  style: WaterfallStyle
  onChangeStyle: (s: WaterfallStyle) => void
  colormap: ColormapTheme
  onChangeColormap: (c: ColormapTheme) => void
  heightScale: number
  onChangeHeightScale: (h: number) => void
  ampScale: "linear" | "sqrt" | "log"
  onChangeAmpScale: (a: "linear" | "sqrt" | "log") => void
  cameraPreset: CameraPreset
  onChangeCameraPreset: (p: CameraPreset) => void
  autoRotate: boolean
  onToggleAutoRotate: () => void
  availableCheckpoints: CheckpointBrief[]
  selectedWaterfallIds: Set<number>
  onSelectWaterfallIds: (ids: Set<number>) => void
  onReloadFftCache: () => void
}

export const WorkstationWaterfallSettings: React.FC<WorkstationWaterfallSettingsProps> = ({
  axis,
  onChangeAxis,
  unit,
  onChangeUnit,
  freqMin = 0,
  onChangeFreqMin,
  freqMax = 1000,
  onChangeFreqMax,
  cutoff,
  onChangeCutoff,
  spectrumType = "fft",
  onToggleSpectrumType,
  windowFunction = "hann",
  onChangeWindowFunction,
  fftLines = 2500,
  onChangeFftLines,
  hpCutoffFreq = 2.0,
  onChangeHpCutoffFreq,
  style,
  onChangeStyle,
  colormap,
  onChangeColormap,
  heightScale,
  onChangeHeightScale,
  ampScale,
  onChangeAmpScale,
  cameraPreset,
  onChangeCameraPreset,
  autoRotate,
  onToggleAutoRotate,
  availableCheckpoints,
  selectedWaterfallIds,
  onSelectWaterfallIds,
  onReloadFftCache,
}) => {
  const [collapsed, setCollapsed] = useState({
    sampling: false,
    dsp: false,
    visuals: false,
    camera: false,
  })

  const toggle = (k: keyof typeof collapsed) => {
    setCollapsed((p) => ({ ...p, [k]: !p[k] }))
  }

  // Quick sampling helpers (filter for checkpoints with waveform data)
  const validCheckpoints = useMemo(
    () => availableCheckpoints.filter((c) => c.has_waveform !== false),
    [availableCheckpoints]
  )

  const handleSelectLatest = (count: number) => {
    const list = validCheckpoints.length > 0 ? validCheckpoints : availableCheckpoints
    const subset = list.slice(0, count)
    onSelectWaterfallIds(new Set(subset.map((c) => c.id)))
  }

  const handleSelectSpaced = (count = 10) => {
    const list = validCheckpoints.length > 0 ? validCheckpoints : availableCheckpoints
    if (list.length <= count) {
      onSelectWaterfallIds(new Set(list.map((c) => c.id)))
      return
    }
    const n = list.length
    const step = (n - 1) / (count - 1)
    const set = new Set<number>()
    for (let i = 0; i < count; i++) {
      const idx = Math.round(i * step)
      set.add(list[idx].id)
    }
    onSelectWaterfallIds(set)
  }

  const handleSelectAll = () => {
    const list = validCheckpoints.length > 0 ? validCheckpoints : availableCheckpoints
    onSelectWaterfallIds(new Set(list.map((c) => c.id)))
  }

  const handleClear = () => {
    onSelectWaterfallIds(new Set())
  }

  return (
    <div className="flex-1 overflow-y-auto p-2.5 space-y-2 text-xs select-none custom-scrollbar">
      {/* Group 1: Batch Slices & Quick Sampling */}
      <div className="rounded-lg border border-border/50 bg-card/60 backdrop-blur-xs overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("sampling")}
          className="w-full flex items-center justify-between px-2.5 py-1.5 text-left bg-muted/20 hover:bg-muted/40 transition-colors font-semibold text-foreground cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-sky-400" />
            <span className="text-[10.5px] uppercase tracking-wider font-semibold text-foreground/90">
              Slice Batching
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded border border-sky-500/30 bg-sky-500/10 text-sky-400 font-semibold">
              {selectedWaterfallIds.size} / {availableCheckpoints.length}
            </span>
            <ChevronDown
              className={`h-3 w-3 text-muted-foreground transition-transform duration-200 ${
                collapsed.sampling ? "-rotate-90" : ""
              }`}
            />
          </div>
        </button>

        {!collapsed.sampling && (
          <div className="p-2 space-y-2 border-t border-border/40">
            <div>
              <span className="text-[9px] uppercase tracking-wider font-semibold text-muted-foreground block mb-1">
                Quick Selection
              </span>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { label: "Latest 5", action: () => handleSelectLatest(5) },
                  { label: "Latest 10", action: () => handleSelectLatest(10) },
                  { label: "Latest 20", action: () => handleSelectLatest(20) },
                  { label: "Spaced 10", action: () => handleSelectSpaced(10), highlight: true },
                  { label: `All (${availableCheckpoints.length})`, action: handleSelectAll },
                  { label: "Clear", action: handleClear, danger: true },
                ].map((btn, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={btn.action}
                    className={`h-6 rounded text-[10px] font-medium transition-colors cursor-pointer border ${
                      btn.highlight
                        ? "bg-sky-500/15 border-sky-500/30 text-sky-400 hover:bg-sky-500/25 font-semibold"
                        : btn.danger
                        ? "bg-muted/20 border-border/40 text-muted-foreground hover:bg-rose-500/20 hover:text-rose-400 hover:border-rose-500/40"
                        : "bg-muted/30 border-border/40 text-foreground/80 hover:bg-muted/60 hover:text-foreground"
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={onReloadFftCache}
              className="w-full h-7 text-[11px] gap-1.5 bg-background/50 border-border/60 hover:bg-sky-500/10 hover:text-sky-400 hover:border-sky-500/40 cursor-pointer transition-colors"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Re-Acquire FFT Cache</span>
            </Button>
          </div>
        )}
      </div>

      {/* Group 2: DSP & Spectral Bandwidth */}
      <div className="rounded-lg border border-border/50 bg-card/60 backdrop-blur-xs overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("dsp")}
          className="w-full flex items-center justify-between px-2.5 py-1.5 text-left bg-muted/20 hover:bg-muted/40 transition-colors font-semibold text-foreground cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Sliders className="h-3.5 w-3.5 text-cyan-400" />
            <span className="text-[10.5px] uppercase tracking-wider font-semibold text-foreground/90">
              DSP &amp; Spectral Bandwidth
            </span>
          </div>
          <ChevronDown
            className={`h-3 w-3 text-muted-foreground transition-transform duration-200 ${
              collapsed.dsp ? "-rotate-90" : ""
            }`}
          />
        </button>

        {!collapsed.dsp && (
          <div className="p-2 space-y-2 border-t border-border/40">
            {/* Spectral Axis Filter */}
            <div>
              <span className="text-[9px] uppercase tracking-wider font-semibold text-muted-foreground block mb-1">
                Spectral Axis
              </span>
              <div className="grid grid-cols-4 gap-0.5 p-0.5 bg-muted/30 rounded border border-border/50">
                {(["z", "x", "y", "triaxial"] as const).map((ax) => (
                  <button
                    key={ax}
                    type="button"
                    onClick={() => onChangeAxis(ax)}
                    className={`h-6 text-[10px] rounded transition-all cursor-pointer font-medium ${
                      axis === ax
                        ? "bg-sky-500 text-white font-semibold shadow-xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                    }`}
                  >
                    {ax === "triaxial" ? "Triaxial" : ax.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {/* Engineering Unit */}
            <div>
              <span className="text-[9px] uppercase tracking-wider font-semibold text-muted-foreground block mb-1">
                Vibration Unit
              </span>
              <div className="grid grid-cols-2 gap-0.5 p-0.5 bg-muted/30 rounded border border-border/50">
                {[
                  { id: "vel", label: "Velocity (mm/s)" },
                  { id: "accel", label: "Accel (g)" },
                ].map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onChangeUnit(u.id as "vel" | "accel")}
                    className={`h-6 text-[10px] rounded transition-all cursor-pointer font-medium ${
                      unit === u.id
                        ? "bg-sky-500 text-white font-semibold shadow-xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Modern Sleek Frequency Dual Slider */}
            <FrequencyDualSlider
              freqMin={Math.max(0, freqMin ?? 0)}
              freqMax={Math.max((freqMin ?? 0) + 10, freqMax ?? cutoff ?? 1000)}
              onChangeFreqMin={(min) => onChangeFreqMin?.(min)}
              onChangeFreqMax={(max) => {
                onChangeFreqMax?.(max)
                onChangeCutoff?.(max)
              }}
              onChangeRange={(min, max) => {
                onChangeFreqMin?.(min)
                onChangeFreqMax?.(max)
                onChangeCutoff?.(max)
              }}
            />

            {/* Amplitude Dynamics */}
            <div>
              <span className="text-[9px] uppercase tracking-wider font-semibold text-muted-foreground block mb-1">
                Amplitude Scale
              </span>
              <div className="grid grid-cols-3 gap-0.5 p-0.5 bg-muted/30 rounded border border-border/50">
                {[
                  { id: "sqrt", label: "Sqrt (Subtle)" },
                  { id: "linear", label: "Linear" },
                  { id: "log", label: "Log (dB)" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onChangeAmpScale(s.id as "linear" | "sqrt" | "log")}
                    className={`h-6 text-[10px] rounded transition-all cursor-pointer font-medium ${
                      ampScale === s.id
                        ? "bg-sky-500 text-white font-semibold shadow-xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* FFT Settings & Transform Section */}
            <div className="pt-1 border-t border-border/40">
              <FftSettingsSection
                spectrumType={spectrumType}
                onToggleSpectrumType={(s) => onToggleSpectrumType?.(s)}
                windowFunction={windowFunction}
                onChangeWindowFunction={(w) => onChangeWindowFunction?.(w)}
                fftLines={fftLines}
                onChangeFftLines={(l) => onChangeFftLines?.(l)}
                hpCutoffFreq={hpCutoffFreq}
                onChangeHpCutoffFreq={(c) => onChangeHpCutoffFreq?.(c)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Group 3: 3D Visualization & Palette */}
      <div className="rounded-lg border border-border/50 bg-card/60 backdrop-blur-xs overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("visuals")}
          className="w-full flex items-center justify-between px-2.5 py-1.5 text-left bg-muted/20 hover:bg-muted/40 transition-colors font-semibold text-foreground cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Palette className="h-3.5 w-3.5 text-purple-400" />
            <span className="text-[10.5px] uppercase tracking-wider font-semibold text-foreground/90">
              3D Surface &amp; Palette
            </span>
          </div>
          <ChevronDown
            className={`h-3 w-3 text-muted-foreground transition-transform duration-200 ${
              collapsed.visuals ? "-rotate-90" : ""
            }`}
          />
        </button>

        {!collapsed.visuals && (
          <div className="p-2 space-y-2 border-t border-border/40">
            {/* Geometry Representation */}
            <div>
              <span className="text-[9px] uppercase tracking-wider font-semibold text-muted-foreground block mb-1">
                Geometry Representation
              </span>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { id: "ribbons", label: "Ribbons" },
                  { id: "lines", label: "Lines" },
                  { id: "surface", label: "Continuous" },
                  { id: "wireframe", label: "Wireframe" },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onChangeStyle(st.id as WaterfallStyle)}
                    className={`h-6.5 rounded text-[10px] font-medium transition-all cursor-pointer border ${
                      style === st.id
                        ? "bg-sky-500/20 text-sky-400 border-sky-500/50 font-semibold shadow-2xs"
                        : "bg-muted/20 text-muted-foreground hover:text-foreground border-border/40 hover:bg-muted/40"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Colormap Theme */}
            <div>
              <span className="text-[9px] uppercase tracking-wider font-semibold text-muted-foreground block mb-1">
                Color Scale
              </span>
              <div className="grid grid-cols-5 gap-1">
                {[
                  { id: "neon", label: "Neon", bar: "bg-gradient-to-r from-blue-900 via-sky-400 to-white" },
                  { id: "magma", label: "Thermal", bar: "bg-gradient-to-r from-purple-950 via-rose-500 to-amber-200" },
                  { id: "viridis", label: "Viridis", bar: "bg-gradient-to-r from-purple-800 via-teal-500 to-yellow-300" },
                  { id: "turbo", label: "Turbo", bar: "bg-gradient-to-r from-indigo-700 via-emerald-400 to-red-500" },
                  { id: "mono", label: "Mono", bar: "bg-gradient-to-r from-neutral-900 via-neutral-500 to-neutral-100" },
                ].map((cm) => (
                  <button
                    key={cm.id}
                    type="button"
                    onClick={() => onChangeColormap(cm.id as ColormapTheme)}
                    className={`h-8.5 rounded p-1 flex flex-col items-center justify-center gap-1 transition-all cursor-pointer border ${
                      colormap === cm.id
                        ? "bg-sky-500/15 text-sky-400 border-sky-500/60 font-semibold shadow-2xs"
                        : "bg-muted/20 text-muted-foreground hover:text-foreground border-border/40 hover:bg-muted/40"
                    }`}
                  >
                    <span className="text-[9.5px] leading-none truncate">{cm.label}</span>
                    <span className={`w-full h-1 rounded-full ${cm.bar}`} />
                  </button>
                ))}
              </div>
            </div>

            {/* Sleek Radix Height Scale Slider */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[9px] uppercase tracking-wider font-semibold text-muted-foreground">
                  Extrusion Height
                </span>
                <span className="text-[10px] font-mono text-foreground font-semibold bg-muted/40 border border-border/50 px-1 py-0.2 rounded">
                  {heightScale.toFixed(1)}x
                </span>
              </div>
              <div className="px-1 py-0.5">
                <Slider
                  min={0.3}
                  max={3.0}
                  step={0.1}
                  value={[heightScale]}
                  onValueChange={([val]) => onChangeHeightScale(val)}
                  className="w-full"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Group 4: Camera & Orbit Controls */}
      <div className="rounded-lg border border-border/50 bg-card/60 backdrop-blur-xs overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("camera")}
          className="w-full flex items-center justify-between px-2.5 py-1.5 text-left bg-muted/20 hover:bg-muted/40 transition-colors font-semibold text-foreground cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Camera className="h-3.5 w-3.5 text-amber-400" />
            <span className="text-[10.5px] uppercase tracking-wider font-semibold text-foreground/90">
              Camera Presets &amp; Orbit
            </span>
          </div>
          <ChevronDown
            className={`h-3 w-3 text-muted-foreground transition-transform duration-200 ${
              collapsed.camera ? "-rotate-90" : ""
            }`}
          />
        </button>

        {!collapsed.camera && (
          <div className="p-2 space-y-2 border-t border-border/40">
            <div>
              <span className="text-[9px] uppercase tracking-wider font-semibold text-muted-foreground block mb-1">
                View Angles
              </span>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { id: "iso", label: "Isometric" },
                  { id: "front", label: "Front" },
                  { id: "side", label: "Side" },
                  { id: "top", label: "Top" },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChangeCameraPreset(p.id as CameraPreset)}
                    className={`h-6 text-[10px] font-medium text-center rounded transition-all cursor-pointer border ${
                      cameraPreset === p.id
                        ? "bg-sky-500 text-white border-sky-500 font-semibold shadow-xs"
                        : "bg-muted/20 border-border/40 text-muted-foreground hover:text-foreground hover:bg-muted/50"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sleek Auto-Rotate Radix Switch */}
            <div className="flex items-center justify-between pt-1 border-t border-border/40">
              <span className="text-[11px] font-medium text-foreground">Auto-Rotate 3D View</span>
              <Switch checked={autoRotate} onCheckedChange={onToggleAutoRotate} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
