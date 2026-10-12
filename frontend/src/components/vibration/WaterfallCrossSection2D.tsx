import React, { useState, useMemo, useRef } from "react"
import {
  RotateCcw,
  Activity,
  Layers,
  GripVertical,
} from "lucide-react"
import { WaterfallSlice, ColormapTheme } from "./Waterfall3DPlot"
import { Button } from "@/components/ui/button"
import { FftSpectrumChart, SpectrumSeriesItem } from "./FftSpectrumChart"
import { CrossSectionSliceChart } from "./CrossSectionSliceChart"
import { convertFftMagnitudes } from "./fftDsp"
import { THEME, AXIS_THEME } from "./workstation/types"

export interface WaterfallCrossSection2DProps {
  slice: WaterfallSlice | null
  hoveredSlice?: WaterfallSlice | null
  allSlices: WaterfallSlice[]
  currentIndex: number
  hoveredIndex?: number | null
  onSelectIndex: (idx: number) => void
  unitSuffix?: string
  freqMin?: number
  freqMax?: number
  hpCutoffFreq?: number
  maxFreqCutoff?: number
  ampScale?: "linear" | "sqrt" | "log"
  colormap?: ColormapTheme
  isDark?: boolean
  crossSectionFreq?: number
  onChangeCrossSectionFreq?: (freq: number) => void
}

const getAxisBadgeTheme = (axis: "x" | "y" | "z", isDark: boolean) => {
  const t = AXIS_THEME[axis] || AXIS_THEME.z
  return {
    stroke: isDark ? t.dark : t.light,
    bg: isDark ? t.bgDark : t.bgLight,
    border: isDark ? t.borderDark : t.borderLight,
  }
}

class WaterfallErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback?: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode; fallback?: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("WaterfallCrossSection2D error caught:", error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      return (
        this.props.fallback || (
          <div className="flex flex-col items-center justify-center w-full h-full p-4 text-center bg-card text-muted-foreground select-none">
            <Activity className="h-6 w-6 opacity-40 text-rose-500 mb-1" />
            <span className="text-xs font-semibold text-foreground">Cross-Section 2D View</span>
            <p className="text-[10px] text-muted-foreground/70 max-w-sm mt-0.5">
              Chart rendering encountered an issue. Try selecting another slice or resetting the view.
            </p>
          </div>
        )
      )
    }
    return this.props.children
  }
}

const WaterfallCrossSection2DContent: React.FC<WaterfallCrossSection2DProps> = ({
  slice,
  hoveredSlice = null,
  allSlices,
  currentIndex,
  hoveredIndex = null,
  onSelectIndex,
  unitSuffix = "mm/s",
  freqMin = 0,
  freqMax = 1000,
  hpCutoffFreq = 2.0,
  maxFreqCutoff,
  ampScale = "linear",
  colormap = "neon",
  isDark = true,
  crossSectionFreq,
  onChangeCrossSectionFreq,
}) => {
  const [hoveredPoint, setHoveredPoint] = useState<{ freq: number; amp: number } | null>(null)
  const [resetKey, setResetKey] = useState<number>(0)

  // Resizable Divider State between Left FFT & Right Cross-Section Profile
  const [leftPanePercent, setLeftPanePercent] = useState<number>(50)
  const [, setIsDraggingHorizontalDivider] = useState<boolean>(false)
  const dualPaneContainerRef = useRef<HTMLDivElement>(null)

  const handleHorizontalDragStart = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingHorizontalDivider(true)

    const onMove = (moveEv: MouseEvent) => {
      if (!dualPaneContainerRef.current) return
      const rect = dualPaneContainerRef.current.getBoundingClientRect()
      const totalW = rect.width
      if (totalW <= 0) return

      const offsetX = moveEv.clientX - rect.left
      // Carefully enforced min widths: FFT min 260px, Cross-Section min 260px
      const minLeftPx = 260
      const minRightPx = 260

      const clampedX = Math.max(minLeftPx, Math.min(totalW - minRightPx, offsetX))
      const nextPct = (clampedX / totalW) * 100
      setLeftPanePercent(nextPct)
    }

    const onUp = () => {
      setIsDraggingHorizontalDivider(false)
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }

    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
  }

  // Extract detected axis from slice label (e.g. "#425 [Z]" -> "z")
  const detectedAxis = useMemo(() => {
    if (!slice?.label) return "z"
    const match = slice.label.match(/\[([XYZxyz])\]/)
    return (match ? match[1].toLowerCase() : "z") as "x" | "y" | "z"
  }, [slice?.label])

  const axisTheme = useMemo(
    () => getAxisBadgeTheme(detectedAxis, isDark),
    [detectedAxis, isDark]
  )

  // 2D Theme synced exactly with Diagnostics FFT Spectrum colors
  const colormapTheme2D = useMemo(() => {
    if (colormap === "mono") {
      return {
        stroke: isDark ? "#ffffff" : "#0f172a",
        fill: undefined,
        width: isDark ? 0.8 : 0.7,
      }
    }
    if (colormap === "magma") {
      return {
        stroke: isDark ? "#f59e0b" : "#be123c",
        fill: undefined,
        width: isDark ? 0.75 : 0.65,
      }
    }
    if (colormap === "viridis") {
      return {
        stroke: isDark ? "#10b981" : "#059669",
        fill: undefined,
        width: isDark ? 0.75 : 0.65,
      }
    }
    if (colormap === "turbo") {
      return {
        stroke: isDark ? "#38bdf8" : "#2563eb",
        fill: undefined,
        width: isDark ? 0.75 : 0.65,
      }
    }

    // Default / Neon: EXACT Diagnostics Blue (#38bdf8 for dark mode, #0284c7 for light mode)
    const strokeColor =
      detectedAxis && AXIS_THEME[detectedAxis]
        ? (isDark ? AXIS_THEME[detectedAxis].dark : AXIS_THEME[detectedAxis].light)
        : (isDark ? THEME.accent : THEME.accentLight)

    return {
      stroke: strokeColor,
      fill: undefined, // Identical to Diagnostics: clean, crisp stroke with zero muddy fill
      width: isDark ? 0.75 : 0.65,
    }
  }, [colormap, detectedAxis, isDark])

  const fMin = Math.max(0, freqMin ?? 0)
  const fMax = Math.max(fMin + 1, freqMax ?? maxFreqCutoff ?? 1000)

  // Filter frequencies and amplitudes for ACTIVE slice
  const { frequencies, amplitudes, maxAmp, dominantFreq } = useMemo(() => {
    if (!slice || !slice.frequencies || slice.frequencies.length === 0) {
      return { frequencies: [], amplitudes: [], maxAmp: 0, dominantFreq: 0 }
    }

    const rawFreqs = slice.frequencies
    const rawMags = slice.magnitudes || []

    const converted = convertFftMagnitudes({
      frequencies: rawFreqs,
      magnitudes: rawMags,
      sourceUnit: unitSuffix.includes("g") ? "accel" : "vel",
      targetUnit: unitSuffix.includes("g") ? "accel" : "vel",
      hpCutoffFreq,
      amplitudeScale: "standard",
      spectrumType: "fft",
    })

    const freqs: number[] = []
    const amps: (number | null)[] = []
    let mA = 0
    let pF = 0

    for (let i = 0; i < rawFreqs.length; i++) {
      const f = rawFreqs[i]
      if (f >= fMin && f <= fMax) {
        let a = converted[i] ?? 0
        if (a != null && a < 0) a = 0
        if (a != null && ampScale === "sqrt") a = Math.sqrt(a)

        freqs.push(f)
        amps.push(a)

        if (a != null && a > mA) {
          mA = a
          pF = f
        }
      }
    }

    const domF = slice.dominantFreq ?? pF
    return {
      frequencies: freqs,
      amplitudes: amps,
      maxAmp: mA,
      dominantFreq: domF,
    }
  }, [slice, fMin, fMax, hpCutoffFreq, ampScale, unitSuffix])

  // Filter frequencies and amplitudes for HOVERED slice (SciChart style transparent preview)
  const hoveredAmplitudes = useMemo(() => {
    if (!hoveredSlice || !hoveredSlice.frequencies || hoveredSlice.frequencies.length === 0) {
      return null
    }
    // Only overlay if distinct from selected slice
    if (slice && hoveredSlice.checkpointId === slice.checkpointId) {
      return null
    }

    const rawFreqs = hoveredSlice.frequencies
    const rawMags = hoveredSlice.magnitudes || []

    const converted = convertFftMagnitudes({
      frequencies: rawFreqs,
      magnitudes: rawMags,
      sourceUnit: unitSuffix.includes("g") ? "accel" : "vel",
      targetUnit: unitSuffix.includes("g") ? "accel" : "vel",
      hpCutoffFreq,
      amplitudeScale: "standard",
      spectrumType: "fft",
    })

    const amps: (number | null)[] = []
    for (let i = 0; i < rawFreqs.length; i++) {
      const f = rawFreqs[i]
      if (f >= fMin && f <= fMax) {
        let a = converted[i] ?? 0
        if (a != null && a < 0) a = 0
        if (a != null && ampScale === "sqrt") a = Math.sqrt(a)
        amps.push(a)
      }
    }
    return amps
  }, [hoveredSlice, slice, fMin, fMax, hpCutoffFreq, ampScale, unitSuffix])

  // Target frequency for orthogonal cross-section (defaults to dominant peak or 50Hz)
  const targetCrossFreq = useMemo(() => {
    if (crossSectionFreq != null && crossSectionFreq >= fMin && crossSectionFreq <= fMax) {
      return crossSectionFreq
    }
    if (dominantFreq > 0 && dominantFreq >= fMin && dominantFreq <= fMax) {
      return dominantFreq
    }
    return Math.min(fMax, Math.max(fMin, 50))
  }, [crossSectionFreq, dominantFreq, fMin, fMax])

  // Compute Cross-Section Slice data points across all slices at targetCrossFreq (SciChart right chart)
  const crossSectionData = useMemo(() => {
    if (!allSlices || allSlices.length === 0) return []

    return allSlices.map((s, idx) => {
      const freqs = s.frequencies || []
      const rawMags = s.magnitudes || []
      let amp = 0

      if (freqs.length > 0 && rawMags.length > 0) {
        if (targetCrossFreq <= freqs[0]) {
          amp = rawMags[0] ?? 0
        } else if (targetCrossFreq >= freqs[freqs.length - 1]) {
          amp = rawMags[rawMags.length - 1] ?? 0
        } else {
          for (let k = 0; k < freqs.length - 1; k++) {
            if (targetCrossFreq >= freqs[k] && targetCrossFreq <= freqs[k + 1]) {
              const f0 = freqs[k]
              const f1 = freqs[k + 1]
              const frac = (targetCrossFreq - f0) / (f1 - f0 || 1)
              const m0 = rawMags[k] ?? 0
              const m1 = rawMags[k + 1] ?? 0
              amp = m0 + (m1 - m0) * frac
              break
            }
          }
        }
      }

      if (hpCutoffFreq > 0 && targetCrossFreq < hpCutoffFreq) {
        amp = 0
      }

      return {
        index: idx,
        checkpointId: s.checkpointId,
        label: s.label,
        amplitude: amp,
      }
    })
  }, [allSlices, targetCrossFreq, hpCutoffFreq])

  // Prepare FFT spectrum series: active slice in WHITE + hovered slice in LIGHT BLUE
  const fftSeries = useMemo(() => {
    const selectedColor = isDark ? "#ffffff" : "#0284c7"
    const hoveredColor = isDark ? "#38bdf8" : "#0ea5e9"

    const list: SpectrumSeriesItem[] = [
      {
        id: "sliceSeries",
        label: slice?.label || `#${slice?.checkpointId ?? "Selected"}`,
        stroke: selectedColor,
        fill: isDark ? undefined : "rgba(2, 132, 199, 0.08)",
        width: isDark ? 0.9 : 1.0,
        values: amplitudes,
      },
    ]

    if (hoveredAmplitudes && hoveredSlice) {
      list.push({
        id: "hoveredSeries",
        label: `Hovered #${hoveredSlice.checkpointId}`,
        stroke: hoveredColor,
        fill: isDark ? "rgba(56, 189, 248, 0.08)" : "rgba(14, 165, 233, 0.05)",
        width: isDark ? 0.8 : 0.7,
        values: hoveredAmplitudes,
      })
    }

    return list
  }, [slice, hoveredSlice, amplitudes, hoveredAmplitudes, isDark])

  const handleResetZoom = () => {
    setResetKey((prev) => prev + 1)
  }

  return (
    <div className="flex flex-col w-full h-full bg-card border-t border-border/80 select-none overflow-hidden">
      {/* 1. Header Toolbar: Slice Navigator & Metrics */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-muted/25 border-b border-border/60 shrink-0 text-xs gap-2">
        {/* Left: Section Title & Active Slice Info */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1 shrink-0">
            <Layers className="h-3.5 w-3.5 text-sky-400" />
            <span className="font-semibold text-foreground tracking-tight text-[11px] uppercase">
              2D Spectral Analysis
            </span>
          </div>

          {/* Active Slice Badge with detected Axis */}
          {slice && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="px-1.5 py-0.2 rounded font-mono font-bold text-[10.5px] border shrink-0"
                style={{
                  color: axisTheme.stroke,
                  backgroundColor: axisTheme.bg,
                  borderColor: axisTheme.border,
                }}
              >
                {slice.label}
              </span>
              <span className="text-muted-foreground text-[10px] font-sans truncate hidden sm:inline max-w-[120px]">
                {slice.subLabel || slice.timestamp || ""}
              </span>
            </div>
          )}
        </div>

        {/* Right: Peak Readout & Reset */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Unified Peak Readout Pill */}
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-muted/40 border border-border/50 text-[10.5px] font-mono">
            <span className="text-muted-foreground text-[10px] font-sans">Peak:</span>
            <span className="text-foreground font-semibold">
              {maxAmp.toFixed(3)} {unitSuffix}
            </span>
            {dominantFreq > 0 && (
              <>
                <span className="text-muted-foreground/40">·</span>
                <span className="text-amber-500 font-medium" title="1X Dominant frequency">
                  {dominantFreq.toFixed(1)} Hz
                </span>
              </>
            )}
          </div>

          {/* Live Cursor Readout */}
          {hoveredPoint && (
            <div className="hidden 2xl:flex items-center gap-1 px-2 py-0.5 rounded bg-card border border-sky-500/40 text-[10.5px] font-mono text-foreground shadow-2xs">
              <span className="text-sky-400 font-semibold">{hoveredPoint.freq.toFixed(1)} Hz</span>
              <span className="text-muted-foreground/50">·</span>
              <span>{hoveredPoint.amp.toFixed(3)} {unitSuffix}</span>
            </div>
          )}

          {/* Reset Zoom Button */}
          <Button
            variant="ghost"
            size="icon"
            onClick={handleResetZoom}
            className="h-6 w-6 text-muted-foreground hover:text-foreground hover:bg-muted/40 cursor-pointer"
            title="Reset Frequency and Amplitude Zoom"
          >
            <RotateCcw className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {/* 2. Dual Pane Layout: Left FFT Spectrum + Resizable Divider + Right Cross Section Slice (SciChart-Style) */}
      <div
        ref={dualPaneContainerRef}
        className="flex-1 min-h-0 w-full h-full flex flex-row p-1.5 overflow-hidden bg-card/60 gap-0"
      >
        {/* Left Pane: FFT Spectrum (Selected + Transparent Hovered Checkpoint) */}
        <div
          style={{ width: `${leftPanePercent}%`, minWidth: 260 }}
          className="flex flex-col h-full min-h-0 bg-background/50 rounded-md border border-border/60 overflow-hidden relative shadow-2xs shrink-0"
        >
          <div className="flex items-center justify-between px-2.5 py-1 bg-muted/30 border-b border-border/50 text-[11px] shrink-0">
            <span className="font-semibold text-foreground flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-sky-400" />
              <span>Spectral Slice (FFT)</span>
            </span>

            {/* Legend: Selected Checkpoint (White) vs Hovered Checkpoint (Light Blue) */}
            <div className="flex items-center gap-2.5 text-[10px]">
              <span className="flex items-center gap-1 font-mono text-foreground font-semibold">
                <span
                  className="w-2 h-2 rounded-full inline-block border border-border/80"
                  style={{ backgroundColor: isDark ? "#ffffff" : "#0f172a" }}
                />
                <span>#{slice?.checkpointId ?? "—"}</span>
              </span>

              {hoveredSlice && slice && hoveredSlice.checkpointId !== slice.checkpointId && (
                <span className="flex items-center gap-1 font-mono text-sky-400 font-medium">
                  <span className="w-2 h-2 rounded-full border border-sky-400 bg-sky-400 inline-block shadow-[0_0_4px_rgba(56,189,248,0.6)]" />
                  <span>Hovered #{hoveredSlice.checkpointId}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0 relative w-full h-full overflow-hidden">
            {frequencies.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center p-4 text-muted-foreground select-none">
                <Activity className="h-6 w-6 opacity-40 text-sky-500" />
                <span className="text-xs font-semibold text-foreground">No Spectral Buffers</span>
                <p className="text-[10px] max-w-sm">
                  Acquiring FFT data for Checkpoint #{slice?.checkpointId ?? "—"}...
                </p>
              </div>
            ) : (
              <FftSpectrumChart
                key={resetKey}
                frequencies={frequencies}
                series={fftSeries}
                freqMin={fMin}
                freqMax={fMax}
                unitSuffix={unitSuffix}
                isDark={isDark}
                dominantFreq={dominantFreq}
                crossSectionFreq={targetCrossFreq}
                onHoverPoint={setHoveredPoint}
              />
            )}
          </div>
        </div>

        {/* Resizable Divider between Left FFT & Right Cross-Section Profile */}
        <div
          onMouseDown={handleHorizontalDragStart}
          className="w-2 -mx-0.5 flex flex-col items-center justify-center cursor-col-resize select-none group z-20 hover:bg-sky-500/10 transition-colors rounded shrink-0"
          title="Drag left/right to resize Spectral Slice and Cross-Section Profile (Min Left: 260px, Min Right: 260px)"
        >
          <div className="h-16 w-1 rounded-full bg-border/80 group-hover:bg-sky-500 transition-colors flex items-center justify-center">
            <GripVertical className="h-2.5 w-2.5 text-muted-foreground group-hover:text-sky-500 opacity-60" />
          </div>
        </div>

        {/* Right Pane: Cross Section Slice across All Checkpoints (SciChart-Style - Rose Theme) */}
        <div
          style={{ width: `calc(${100 - leftPanePercent}% - 6px)`, minWidth: 260 }}
          className="flex flex-col h-full min-h-0 bg-background/50 rounded-md border border-border/60 overflow-hidden relative shadow-2xs flex-1"
        >
          <div className="flex items-center justify-between px-2.5 py-1 bg-muted/30 border-b border-border/50 text-[11px] shrink-0">
            <span className="font-semibold text-foreground flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-rose-400" />
              <span>Cross-Section Profile</span>
            </span>

            <div className="flex items-center gap-2 text-[10px]">
              <span className="font-mono font-bold text-rose-400 bg-rose-500/10 px-1.5 py-0.2 rounded border border-rose-500/25">
                f = {targetCrossFreq.toFixed(1)} Hz
              </span>
              <span className="text-muted-foreground/60 hidden sm:inline">
                Click timeline to jump slice
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-0 relative w-full h-full overflow-hidden">
            {crossSectionData.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center p-4 text-muted-foreground select-none">
                <Layers className="h-6 w-6 opacity-40 text-amber-500" />
                <span className="text-xs font-semibold text-foreground">No Checkpoint Slices</span>
                <p className="text-[10px] max-w-sm">
                  Waiting for waterfall buffer data...
                </p>
              </div>
            ) : (
              <CrossSectionSliceChart
                data={crossSectionData}
                activeSliceIdx={currentIndex}
                hoveredSliceIdx={hoveredIndex}
                crossSectionFreq={targetCrossFreq}
                unitSuffix={unitSuffix}
                isDark={isDark}
                onSelectIndex={onSelectIndex}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export const WaterfallCrossSection2D: React.FC<WaterfallCrossSection2DProps> = (props) => {
  return (
    <WaterfallErrorBoundary>
      <WaterfallCrossSection2DContent {...props} />
    </WaterfallErrorBoundary>
  )
}

export default WaterfallCrossSection2D
