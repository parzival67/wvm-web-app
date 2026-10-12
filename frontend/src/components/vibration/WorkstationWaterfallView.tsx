import React, { useState, useEffect, useMemo, useRef } from "react"
import {
  Layers,
  Box,
  Palette,
  Camera,
  RotateCw,
  ChevronDown,
  RefreshCw,
  Search,
  Sparkles,
  Sliders,
  CheckSquare,
  Square,
  Info,
} from "lucide-react"
import {
  api,
  CheckpointBrief,
  FftPlotResponse,
} from "@/services/api"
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
  cutoff: number
  onChangeCutoff: (c: number) => void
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
  cutoff,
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
}) => {
  const { theme } = useTheme()
  const isDark = theme === "dark" || (theme === "system" && typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches)

  const [hoveredSliceIdx, setHoveredSliceIdx] = useState<number | null>(null)
  const [waterfallSlices, setWaterfallSlices] = useState<WaterfallSlice[]>([])
  const [loadingSpectra, setLoadingSpectra] = useState<boolean>(false)
  const [loadingMsg, setLoadingMsg] = useState<string>("Loading FFT spectra...")
  const fftCacheRef = useRef<Map<string, FftPlotResponse>>(new Map())

  // Fetch Real FFT Spectra for Selected Checkpoints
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
              const cacheKey = `${chkId}_${ax}_${unitParam}_${cutoff}`
              let fft = cache.get(cacheKey)
              if (!fft) {
                fft = await api
                  .getFftPlot(chkId, ax, 120, 2.0, cutoff, unitParam, "hann", 2.0, "linear", "fft")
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
            const cacheKey = `${chkId}_${axis}_${unitParam}_${cutoff}`
            let fft = cache.get(cacheKey)
            if (!fft) {
              fft = await api
                .getFftPlot(chkId, axis, 120, 2.0, cutoff, unitParam, "hann", 2.0, "linear", "fft")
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
  }, [selectedWaterfallIds, axis, unit, cutoff, availableCheckpoints, onChangeSelectedSliceIdx])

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
            maxFreqCutoff={cutoff}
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
  cutoff: number
  onChangeCutoff: (c: number) => void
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
  cutoff,
  onChangeCutoff,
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

  // Quick sampling helpers
  const handleSelectLatest = (count: number) => {
    const subset = availableCheckpoints.slice(0, count)
    onSelectWaterfallIds(new Set(subset.map((c) => c.id)))
  }

  const handleSelectSpaced = (count = 10) => {
    if (availableCheckpoints.length <= count) {
      onSelectWaterfallIds(new Set(availableCheckpoints.map((c) => c.id)))
      return
    }
    const n = availableCheckpoints.length
    const step = (n - 1) / (count - 1)
    const set = new Set<number>()
    for (let i = 0; i < count; i++) {
      const idx = Math.round(i * step)
      set.add(availableCheckpoints[idx].id)
    }
    onSelectWaterfallIds(set)
  }

  const handleSelectAll = () => {
    onSelectWaterfallIds(new Set(availableCheckpoints.map((c) => c.id)))
  }

  const handleClear = () => {
    onSelectWaterfallIds(new Set())
  }

  return (
    <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs select-none custom-scrollbar">
      {/* Group 1: Batch Slices & Quick Sampling */}
      <div className="rounded border border-border/60 bg-muted/20 overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("sampling")}
          className="w-full flex items-center justify-between p-2 text-left bg-muted/30 font-semibold text-foreground hover:bg-muted/50 cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-sky-500" />
            <span className="text-[11px] uppercase tracking-wider font-bold">Slice Batching ({selectedWaterfallIds.size})</span>
          </div>
          <ChevronDown className={`h-3 w-3 text-muted-foreground transition-transform ${collapsed.sampling ? "-rotate-90" : ""}`} />
        </button>

        {!collapsed.sampling && (
          <div className="p-2 space-y-2 border-t border-border/40">
            <span className="text-[9.5px] uppercase font-bold text-muted-foreground block mb-1">
              Quick Slice Selection
            </span>
            <div className="grid grid-cols-3 gap-1 text-[10px]">
              <button
                type="button"
                onClick={() => handleSelectLatest(5)}
                className="py-1 rounded bg-muted/40 hover:bg-muted/70 text-foreground font-medium text-center cursor-pointer"
              >
                Latest 5
              </button>
              <button
                type="button"
                onClick={() => handleSelectLatest(10)}
                className="py-1 rounded bg-muted/40 hover:bg-muted/70 text-foreground font-medium text-center cursor-pointer"
              >
                Latest 10
              </button>
              <button
                type="button"
                onClick={() => handleSelectLatest(20)}
                className="py-1 rounded bg-muted/40 hover:bg-muted/70 text-foreground font-medium text-center cursor-pointer"
              >
                Latest 20
              </button>
              <button
                type="button"
                onClick={() => handleSelectSpaced(10)}
                className="py-1 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 font-semibold text-center cursor-pointer"
              >
                Spaced 10
              </button>
              <button
                type="button"
                onClick={handleSelectAll}
                className="py-1 rounded bg-muted/40 hover:bg-muted/70 text-foreground font-medium text-center cursor-pointer"
              >
                All ({availableCheckpoints.length})
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="py-1 rounded bg-muted/40 hover:bg-rose-500/20 text-muted-foreground hover:text-rose-400 font-medium text-center cursor-pointer"
              >
                Clear
              </button>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={onReloadFftCache}
              className="w-full h-7 text-xs font-sans gap-1.5 mt-1 bg-card border-border/70 hover:bg-muted/50 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Re-Acquire FFT Cache</span>
            </Button>
          </div>
        )}
      </div>

      {/* Group 2: DSP & Spectral Bandwidth */}
      <div className="rounded border border-border/60 bg-muted/20 overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("dsp")}
          className="w-full flex items-center justify-between p-2 text-left bg-muted/30 font-semibold text-foreground hover:bg-muted/50 cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Sliders className="h-3.5 w-3.5 text-sky-500" />
            <span className="text-[11px] uppercase tracking-wider font-bold">DSP & Spectral Bandwidth</span>
          </div>
          <ChevronDown className={`h-3 w-3 text-muted-foreground transition-transform ${collapsed.dsp ? "-rotate-90" : ""}`} />
        </button>

        {!collapsed.dsp && (
          <div className="p-2 space-y-2 border-t border-border/40">
            {/* Axis Filter */}
            <div>
              <span className="text-[9.5px] uppercase font-bold text-muted-foreground block mb-1">Spectral Axis</span>
              <div className="grid grid-cols-4 gap-1">
                {(["z", "x", "y", "triaxial"] as const).map((ax) => (
                  <button
                    key={ax}
                    type="button"
                    onClick={() => onChangeAxis(ax)}
                    className={`py-1 text-[10px] font-sans font-medium rounded text-center transition-all cursor-pointer ${
                      axis === ax
                        ? "bg-sky-500 text-white font-bold shadow-2xs"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground hover:bg-muted/70"
                    }`}
                  >
                    {ax === "triaxial" ? "Triaxial" : ax.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {/* Engineering Unit */}
            <div>
              <span className="text-[9.5px] uppercase font-bold text-muted-foreground block mb-1">Vibration Unit</span>
              <div className="grid grid-cols-2 gap-1">
                {[
                  { id: "vel", label: "Velocity (mm/s)" },
                  { id: "accel", label: "Accel (g)" },
                ].map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onChangeUnit(u.id as "vel" | "accel")}
                    className={`py-1 text-[10px] font-sans font-medium rounded text-center transition-all cursor-pointer ${
                      unit === u.id
                        ? "bg-sky-500 text-white font-bold"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Cutoff Frequency */}
            <div>
              <span className="text-[9.5px] uppercase font-bold text-muted-foreground block mb-1">Cutoff Frequency</span>
              <div className="grid grid-cols-5 gap-1">
                {[100, 200, 500, 1000, 2000].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => onChangeCutoff(f)}
                    className={`py-1 text-[10px] font-sans font-medium rounded text-center transition-all cursor-pointer ${
                      cutoff === f
                        ? "bg-sky-500 text-white font-bold"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {f >= 1000 ? `${f / 1000}k` : f}Hz
                  </button>
                ))}
              </div>
            </div>

            {/* Amplitude Scale */}
            <div>
              <span className="text-[9.5px] uppercase font-bold text-muted-foreground block mb-1">Amplitude Dynamics</span>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { id: "sqrt", label: "Sqrt (Subtle)" },
                  { id: "linear", label: "Linear" },
                  { id: "log", label: "Log (dB)" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onChangeAmpScale(s.id as "linear" | "sqrt" | "log")}
                    className={`py-1 text-[10px] font-sans font-medium rounded text-center transition-all cursor-pointer ${
                      ampScale === s.id
                        ? "bg-sky-500 text-white font-bold"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Group 3: 3D Visualization & Aesthetic Palette */}
      <div className="rounded border border-border/60 bg-muted/20 overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("visuals")}
          className="w-full flex items-center justify-between p-2 text-left bg-muted/30 font-semibold text-foreground hover:bg-muted/50 cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Palette className="h-3.5 w-3.5 text-purple-400" />
            <span className="text-[11px] uppercase tracking-wider font-bold">3D Surface & Palette</span>
          </div>
          <ChevronDown className={`h-3 w-3 text-muted-foreground transition-transform ${collapsed.visuals ? "-rotate-90" : ""}`} />
        </button>

        {!collapsed.visuals && (
          <div className="p-2 space-y-2 border-t border-border/40">
            {/* Style */}
            <div>
              <span className="text-[9.5px] uppercase font-bold text-muted-foreground block mb-1">Geometry Representation</span>
              <div className="grid grid-cols-2 gap-1">
                {[
                  { id: "ribbons", label: "3D Ribbons (SciChart)" },
                  { id: "surface", label: "Continuous Surface" },
                  { id: "lines", label: "Waterfall Lines" },
                  { id: "points", label: "Scatter Cloud" },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onChangeStyle(st.id as WaterfallStyle)}
                    className={`py-1 px-1.5 text-[10px] font-sans rounded text-left truncate transition-all cursor-pointer ${
                      style === st.id
                        ? "bg-sky-500/15 text-sky-400 border border-sky-500/35 font-semibold"
                        : "bg-muted/30 text-muted-foreground hover:text-foreground border border-transparent"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Colormap Theme */}
            <div>
              <span className="text-[9.5px] uppercase font-bold text-muted-foreground block mb-1">Color Scale</span>
              <div className="grid grid-cols-2 gap-1">
                {[
                  { id: "turbo", label: "Turbo (Industrial)" },
                  { id: "viridis", label: "Viridis (Standard)" },
                  { id: "plasma", label: "Plasma" },
                  { id: "inferno", label: "Inferno" },
                  { id: "jet", label: "Jet Classic" },
                  { id: "coolwarm", label: "Cool-Warm" },
                ].map((cm) => (
                  <button
                    key={cm.id}
                    type="button"
                    onClick={() => onChangeColormap(cm.id as ColormapTheme)}
                    className={`py-1 px-1.5 text-[10px] font-sans rounded text-left truncate transition-all cursor-pointer ${
                      colormap === cm.id
                        ? "bg-sky-500/15 text-sky-400 border border-sky-500/35 font-semibold"
                        : "bg-muted/30 text-muted-foreground hover:text-foreground border border-transparent"
                    }`}
                  >
                    {cm.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Height Scale */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[9.5px] uppercase font-bold text-muted-foreground">3D Extrusion Height</span>
                <span className="text-[10px] font-mono text-foreground font-semibold">{heightScale.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min="0.3"
                max="3.0"
                step="0.1"
                value={heightScale}
                onChange={(e) => onChangeHeightScale(parseFloat(e.target.value))}
                className="w-full accent-sky-500 cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>

      {/* Group 4: Camera & Orbit Controls */}
      <div className="rounded border border-border/60 bg-muted/20 overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("camera")}
          className="w-full flex items-center justify-between p-2 text-left bg-muted/30 font-semibold text-foreground hover:bg-muted/50 cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Camera className="h-3.5 w-3.5 text-sky-400" />
            <span className="text-[11px] uppercase tracking-wider font-bold">Camera Presets & Orbit</span>
          </div>
          <ChevronDown className={`h-3 w-3 text-muted-foreground transition-transform ${collapsed.camera ? "-rotate-90" : ""}`} />
        </button>

        {!collapsed.camera && (
          <div className="p-2 space-y-2 border-t border-border/40">
            <div className="grid grid-cols-2 gap-1 text-[10px]">
              {[
                { id: "iso", label: "Isometric" },
                { id: "front", label: "Front (Spectral)" },
                { id: "side", label: "Side (Time)" },
                { id: "top", label: "Top (Bird's Eye)" },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onChangeCameraPreset(p.id as CameraPreset)}
                  className={`py-1 text-center rounded transition-all cursor-pointer ${
                    cameraPreset === p.id
                      ? "bg-sky-500 text-white font-bold"
                      : "bg-muted/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <label className="flex items-center justify-between cursor-pointer pt-1 border-t border-border/40">
              <span className="text-[10.5px] font-medium text-foreground">Auto-Rotate 3D View</span>
              <input
                type="checkbox"
                checked={autoRotate}
                onChange={onToggleAutoRotate}
                className="h-3.5 w-3.5 accent-sky-500 cursor-pointer"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  )
}
