import React, { useState, useMemo, useRef, useEffect, useCallback } from "react"
import uPlot from "uplot"
import "uplot/dist/uPlot.min.css"
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  RotateCcw,
  Activity,
  Layers,
} from "lucide-react"
import { WaterfallSlice, ColormapTheme } from "./Waterfall3DPlot"
import { Button } from "@/components/ui/button"

export interface WaterfallCrossSection2DProps {
  slice: WaterfallSlice | null
  allSlices: WaterfallSlice[]
  currentIndex: number
  onSelectIndex: (idx: number) => void
  unitSuffix?: string
  maxFreqCutoff?: number
  ampScale?: "linear" | "sqrt" | "log"
  colormap?: ColormapTheme
  isDark?: boolean
}

// Axis colors matching Diagnostics AXIS_THEME
const AXIS_COLORS: Record<string, { stroke: string; bg: string; border: string }> = {
  x: { stroke: "#fb7185", bg: "rgba(251, 113, 133, 0.15)", border: "rgba(251, 113, 133, 0.4)" },
  y: { stroke: "#38bdf8", bg: "rgba(56, 189, 248, 0.15)", border: "rgba(56, 189, 248, 0.4)" },
  z: { stroke: "#34d399", bg: "rgba(52, 211, 153, 0.15)", border: "rgba(52, 211, 153, 0.4)" },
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
  allSlices,
  currentIndex,
  onSelectIndex,
  unitSuffix = "mm/s",
  maxFreqCutoff = 500,
  ampScale = "linear",
  isDark = true,
}) => {
  const [isPlaying, setIsPlaying] = useState<boolean>(false)
  const [hoveredPoint, setHoveredPoint] = useState<{ freq: number; amp: number } | null>(null)

  const chartContainerRef = useRef<HTMLDivElement>(null)
  const uplotInstanceRef = useRef<uPlot | null>(null)

  // Auto-play timeline scrubber
  useEffect(() => {
    if (!isPlaying || allSlices.length <= 1) return
    const interval = setInterval(() => {
      onSelectIndex((currentIndex + 1) % allSlices.length)
    }, 1200)
    return () => clearInterval(interval)
  }, [isPlaying, currentIndex, allSlices.length, onSelectIndex])

  // Extract detected axis from slice label (e.g. "#425 [Z]" -> "z")
  const detectedAxis = useMemo(() => {
    if (!slice?.label) return "z"
    const match = slice.label.match(/\[([XYZxyz])\]/)
    return (match ? match[1].toLowerCase() : "z") as "x" | "y" | "z"
  }, [slice?.label])

  const axisTheme = AXIS_COLORS[detectedAxis] || AXIS_COLORS.z

  // Filter frequencies and amplitudes according to cutoff
  const { frequencies, amplitudes, maxAmp, dominantFreq, peakFreq } = useMemo(() => {
    if (!slice || !slice.frequencies || slice.frequencies.length === 0) {
      return { frequencies: [], amplitudes: [], maxAmp: 0, dominantFreq: 0, peakFreq: 0 }
    }

    const freqs: number[] = []
    const amps: number[] = []
    let mA = 0
    let pF = 0

    for (let i = 0; i < slice.frequencies.length; i++) {
      const f = slice.frequencies[i]
      if (f >= 0.5 && f <= maxFreqCutoff) {
        let a = slice.magnitudes[i] ?? 0
        if (a < 0) a = 0

        // Optional amplitude dynamic scaling
        if (ampScale === "sqrt") {
          a = Math.sqrt(a)
        }

        freqs.push(f)
        amps.push(a)

        if (a > mA) {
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
      peakFreq: pF,
    }
  }, [slice, maxFreqCutoff, ampScale])

  // Tooltip & Crosshair Plugin
  const tooltipPlugin = useCallback((): uPlot.Plugin => {
    return {
      hooks: {
        setCursor: (u) => {
          const idx = u.cursor.idx
          if (idx != null && u.data[0] && u.data[1] && idx < (u.data[0] as number[]).length) {
            const f = (u.data[0] as number[])[idx]
            const a = (u.data[1] as number[])[idx]
            if (f != null && a != null) {
              setHoveredPoint({ freq: f, amp: a })
              return
            }
          }
          setHoveredPoint(null)
        },
      },
    }
  }, [])

  // Dominant Peak Cursor Annotation Hook
  const annotationsPlugin = useCallback((): uPlot.Plugin => {
    return {
      hooks: {
        draw: (u) => {
          if (!dominantFreq || dominantFreq <= 0 || dominantFreq > maxFreqCutoff) return
          const ctx = u.ctx
          if (!ctx || !u.bbox) return
          const plotTop = u.bbox.top
          const plotHeight = u.bbox.height
          const plotLeft = u.bbox.left
          const plotWidth = u.bbox.width
          if (
            plotTop == null ||
            plotHeight == null ||
            plotLeft == null ||
            plotWidth == null ||
            !Number.isFinite(plotTop) ||
            !Number.isFinite(plotHeight) ||
            !Number.isFinite(plotLeft) ||
            !Number.isFinite(plotWidth)
          ) {
            return
          }
          const xPos = u.valToPos(dominantFreq, "x", true)
          if (!Number.isFinite(xPos) || xPos < plotLeft || xPos > plotLeft + plotWidth) return

          ctx.save()
          // Amber vertical dashed line for 1X Dominant frequency
          ctx.beginPath()
          ctx.setLineDash([4, 4])
          ctx.strokeStyle = "#f59e0b"
          ctx.lineWidth = 1.2
          ctx.moveTo(xPos, plotTop)
          ctx.lineTo(xPos, plotTop + plotHeight)
          ctx.stroke()

          // Draw small triangle marker on top axis
          ctx.fillStyle = "#f59e0b"
          ctx.beginPath()
          ctx.moveTo(xPos - 4, plotTop)
          ctx.lineTo(xPos + 4, plotTop)
          ctx.lineTo(xPos, plotTop + 6)
          ctx.closePath()
          ctx.fill()

          ctx.restore()
        },
      },
    }
  }, [dominantFreq, maxFreqCutoff])

  // Reset Zoom
  const handleResetZoom = () => {
    if (uplotInstanceRef.current) {
      uplotInstanceRef.current.setScale("x", { min: 0, max: maxFreqCutoff })
      uplotInstanceRef.current.setScale("y", { min: 0, max: maxAmp > 0 ? maxAmp * 1.15 : 0.1 })
    }
  }

  // Initialize and update uPlot chart
  useEffect(() => {
    if (!chartContainerRef.current) return

    const container = chartContainerRef.current
    const rect = container.getBoundingClientRect()
    const containerW = Math.max(Math.floor(rect.width) || container.clientWidth || 600, 300)
    const containerH = Math.max(Math.floor(rect.height) || container.clientHeight || 180, 120)

    const yLabel =
      unitSuffix === "mm/s"
        ? "Velocity (mm/s RMS)"
        : unitSuffix === "g"
        ? "Acceleration (g pk)"
        : `Amplitude (${unitSuffix})`

    const opts: uPlot.Options = {
      width: containerW,
      height: containerH,
      padding: [8, 28, 4, 0],
      legend: { show: false, live: false },
      cursor: {
        drag: { x: false, y: false },
        points: { show: false },
      },
      scales: {
        x: {
          time: false,
          auto: false,
          range: [0, maxFreqCutoff && Number.isFinite(maxFreqCutoff) && maxFreqCutoff > 0 ? maxFreqCutoff : 500],
        },
        y: {
          auto: true,
          range: (_u, _min, max) => {
            const effMax = isFinite(max) && max > 0 ? max * 1.15 : 0.1
            return [0, effMax]
          },
        },
      },
      plugins: [tooltipPlugin(), annotationsPlugin()],
      series: [
        {}, // X axis (frequencies)
        {
          label: yLabel,
          stroke: isDark ? "#38bdf8" : "#0ea5e9", // Precision Ice-Cyan identical to Diagnostics
          width: 1.25,
          fill: (u: uPlot) => {
            const ctx = u.ctx
            const fallbackColor = isDark ? "rgba(56, 189, 248, 0.15)" : "rgba(14, 165, 233, 0.15)"
            if (!ctx || !u.bbox) return fallbackColor
            const plotTop = u.bbox.top
            const plotHeight = u.bbox.height
            if (
              plotTop == null ||
              plotHeight == null ||
              !Number.isFinite(plotTop) ||
              !Number.isFinite(plotHeight) ||
              plotHeight <= 0
            ) {
              return fallbackColor
            }
            try {
              const grad = ctx.createLinearGradient(0, plotTop, 0, plotTop + plotHeight)
              grad.addColorStop(0, isDark ? "rgba(56, 189, 248, 0.22)" : "rgba(14, 165, 233, 0.20)")
              grad.addColorStop(0.7, isDark ? "rgba(56, 189, 248, 0.05)" : "rgba(14, 165, 233, 0.04)")
              grad.addColorStop(1, "rgba(56, 189, 248, 0.0)")
              return grad
            } catch {
              return fallbackColor
            }
          },
        },
      ],
      axes: [
        {
          label: "Frequency (Hz)",
          labelSize: 16,
          labelFont: "500 11px 'Noto Sans', system-ui, -apple-system, sans-serif",
          font: "10px 'Noto Sans', system-ui, -apple-system, sans-serif",
          stroke: isDark ? "#a1a1aa" : "#475569",
          grid: {
            stroke: isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.08)",
            width: 1,
          },
          ticks: {
            stroke: isDark ? "rgba(255, 255, 255, 0.18)" : "rgba(15, 23, 42, 0.18)",
            width: 1,
            size: 4,
          },
          gap: 4,
          size: 32,
          values: (_u: uPlot, ticks: number[]) =>
            ticks.map((t) => {
              if (t == null || !isFinite(t)) return ""
              return t >= 1000
                ? `${(t / 1000).toFixed(t % 1000 === 0 ? 0 : 1)}k`
                : `${t.toFixed(t < 10 && t % 1 !== 0 ? 1 : 0)}`
            }),
        },
        {
          label: yLabel,
          labelSize: 20,
          labelFont: "500 11px 'Noto Sans', system-ui, -apple-system, sans-serif",
          font: "10px 'Noto Sans', system-ui, -apple-system, sans-serif",
          stroke: isDark ? "#a1a1aa" : "#475569",
          grid: {
            stroke: isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.08)",
            width: 1,
          },
          ticks: {
            stroke: isDark ? "rgba(255, 255, 255, 0.18)" : "rgba(15, 23, 42, 0.18)",
            width: 1,
            size: 4,
          },
          gap: 4,
          size: 52,
          values: (_u: uPlot, ticks: number[]) =>
            ticks.map((t) =>
              t == null || !isFinite(t)
                ? ""
                : t >= 10
                ? t.toFixed(1)
                : t >= 1
                ? t.toFixed(2)
                : t.toFixed(3)
            ),
        },
      ],
    }

    // Chart initial data
    const chartData: [number[], number[]] = [
      frequencies.length > 0 ? frequencies : [0, maxFreqCutoff && Number.isFinite(maxFreqCutoff) && maxFreqCutoff > 0 ? maxFreqCutoff : 500],
      amplitudes.length > 0 ? amplitudes : [0, 0],
    ]

    let plot: uPlot | null = null
    let resizeObserver: ResizeObserver | null = null

    try {
      container.innerHTML = ""
      plot = new uPlot(opts, chartData, container)
      uplotInstanceRef.current = plot

      // ResizeObserver
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect
          if (width > 0 && height > 0 && plot) {
            plot.setSize({
              width: Math.floor(width),
              height: Math.floor(height),
            })
          }
        }
      })
      resizeObserver.observe(container)
    } catch (err) {
      console.warn("Failed to initialize WaterfallCrossSection2D uPlot chart:", err)
    }

    return () => {
      if (resizeObserver) resizeObserver.disconnect()
      if (plot) plot.destroy()
      uplotInstanceRef.current = null
    }
  }, [
    isDark,
    unitSuffix,
    maxFreqCutoff,
    tooltipPlugin,
    annotationsPlugin,
  ])

  // Update chart data whenever slice data changes
  useEffect(() => {
    if (!uplotInstanceRef.current) return
    const chartData: [number[], number[]] = [
      frequencies.length > 0 ? frequencies : [0, maxFreqCutoff && Number.isFinite(maxFreqCutoff) && maxFreqCutoff > 0 ? maxFreqCutoff : 500],
      amplitudes.length > 0 ? amplitudes : [0, 0],
    ]
    try {
      uplotInstanceRef.current.setData(chartData)
    } catch (err) {
      console.warn("Failed to update WaterfallCrossSection2D data:", err)
    }
  }, [frequencies, amplitudes, maxFreqCutoff])

  return (
    <div className="flex flex-col w-full h-full bg-card border-t border-border/70 overflow-hidden select-none shrink-0">
      {/* 1. Header Toolbar: Clean, Minimal, Relevant Spectrum Telemetry */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border/50 bg-muted/15 text-xs shrink-0 select-none">
        {/* Left: Title, Axis badge, Unit & Capture details */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
            <span className="font-semibold text-xs text-foreground font-sans tracking-tight">
              Cross-Section Spectrum
            </span>
          </div>

          {/* Axis Badge */}
          <span
            className="px-1.5 py-0.2 rounded font-mono font-bold text-[10px] uppercase border"
            style={{
              color: axisTheme.stroke,
              backgroundColor: axisTheme.bg,
              borderColor: axisTheme.border,
            }}
            title={`Vibration Axis: ${detectedAxis.toUpperCase()}`}
          >
            {detectedAxis.toUpperCase()}
          </span>

          {/* Unit Indicator */}
          <span className="text-[11px] text-muted-foreground/80 font-sans">
            {unitSuffix === "mm/s" ? "mm/s RMS" : "g pk"}
          </span>

          {/* Capture Details */}
          {slice && (
            <div className="items-center gap-1.5 text-[11px] font-sans text-muted-foreground truncate hidden sm:flex ml-0.5">
              <span className="text-muted-foreground/40">·</span>
              <span className="text-muted-foreground">
                Capture #{slice.checkpointId}
              </span>
              {slice.timestamp && (
                <span className="text-muted-foreground/60 font-mono text-[10px]">
                  ({new Date(slice.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })})
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right: Stepper, Play, Unified Peak Telemetry & Zoom Reset */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Slice Stepper & Interactive Scrubber Slider */}
          <div className="flex items-center bg-card/60 rounded border border-border/60 text-[10.5px]">
            <button
              type="button"
              onClick={() => onSelectIndex(Math.max(0, currentIndex - 1))}
              disabled={currentIndex <= 0}
              className="p-1 rounded-l hover:bg-muted/50 disabled:opacity-30 cursor-pointer text-muted-foreground hover:text-foreground transition-colors"
              title="Previous cross-section"
            >
              <ChevronLeft className="h-3 w-3" />
            </button>
            <span className="px-1.5 font-mono text-[10.5px] text-muted-foreground">
              <strong className="text-sky-400 font-semibold">{allSlices.length > 0 ? currentIndex + 1 : 0}</strong>
              <span className="opacity-50">/{allSlices.length}</span>
            </span>
            <button
              type="button"
              onClick={() => onSelectIndex(Math.min(allSlices.length - 1, currentIndex + 1))}
              disabled={currentIndex >= allSlices.length - 1}
              className="p-1 rounded-r hover:bg-muted/50 disabled:opacity-30 cursor-pointer text-muted-foreground hover:text-foreground transition-colors"
              title="Next cross-section"
            >
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>

          {/* Interactive Scrub Slider */}
          {allSlices.length > 1 && (
            <div className="hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded bg-muted/40 border border-border/50">
              <input
                type="range"
                min={0}
                max={allSlices.length - 1}
                value={currentIndex}
                onChange={(e) => onSelectIndex(Number(e.target.value))}
                className="w-20 md:w-28 h-1.5 accent-sky-400 cursor-pointer bg-muted rounded"
                title="Drag slider to scrub cross-section slices"
              />
            </div>
          )}

          {/* Auto-Play Toggle */}
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className={`h-6 px-2 rounded text-[10.5px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${
              isPlaying
                ? "bg-amber-500/15 border-amber-500/30 text-amber-500"
                : "border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/30"
            }`}
            title="Auto-step through timeline slices"
          >
            {isPlaying ? <Pause className="h-2.5 w-2.5" /> : <Play className="h-2.5 w-2.5" />}
            <span className="hidden md:inline">{isPlaying ? "Pause" : "Play"}</span>
          </button>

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

          {/* Live Cursor Readout (if hovering) */}
          {hoveredPoint && (
            <div className="hidden lg:flex items-center gap-1 px-2 py-0.5 rounded bg-card border border-sky-500/40 text-[10.5px] font-mono text-foreground shadow-2xs">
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

      {/* 2. Main uPlot Spectrum Canvas Container */}
      <div className="flex-1 min-h-0 relative w-full h-full overflow-hidden bg-card/60">
        {frequencies.length === 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center p-4 text-muted-foreground select-none">
            <Activity className="h-6 w-6 opacity-40 text-sky-500" />
            <span className="text-xs font-semibold text-foreground">No Spectral Buffers</span>
            <p className="text-[10px] max-w-sm">
              Acquiring FFT data for Checkpoint #{slice?.checkpointId ?? "—"}...
            </p>
          </div>
        ) : (
          <div
            ref={chartContainerRef}
            className="w-full h-full flex-1 min-h-0"
          />
        )}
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

