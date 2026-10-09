import React, { useEffect, useRef } from "react"
import uPlot from "uplot"
import "uplot/dist/uPlot.min.css"
import { TrendPoint } from "@/services/api"
import { useTheme } from "@/context/ThemeContext"

export type TrendMetricMode = "velocity" | "accel" | "impulsiveness"
export type TrendScaleMode = "iso" | "log" | "auto"

interface TrendingChartProps {
  points: TrendPoint[]
  metricMode: TrendMetricMode
  scaleMode?: TrendScaleMode
  showThresholds?: boolean
  showForecast?: boolean
  selectedCheckpointId?: number | null
  onSelectPoint?: (point: TrendPoint) => void
  baselineVelocity?: number | null
  baselineAccel?: number | null
  velocitySlopePerDay?: number | null
  projectedDaysToAlert?: number | null
  statLimit2Sigma?: number | null
  statLimitBaseline50Pct?: number | null
}

// ISO 10816-3 Severity Thresholds for Rigid Industrial Machinery (Class II / Group 1)
const ISO_ZONE_B_LIMIT = 2.3 // Zone A: < 2.3 mm/s (Good boundary)
const ISO_ZONE_C_ALERT = 4.5 // Zone B: < 4.5 mm/s (Acceptable boundary -> Warning)
const ISO_ZONE_D_DANGER = 7.1 // Zone C: < 7.1 mm/s (Unsatisfactory -> Critical)
const ISO_FOCUS_MAX = 12.0 // Standard ISO focus ceiling

export const TrendingChart: React.FC<TrendingChartProps> = ({
  points,
  metricMode,
  scaleMode = "iso",
  showThresholds = true,
  showForecast = true,
  selectedCheckpointId,
  onSelectPoint,
  baselineVelocity,
  baselineAccel,
  velocitySlopePerDay,
  projectedDaysToAlert,
  statLimit2Sigma,
  statLimitBaseline50Pct,
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const plotRef = useRef<uPlot | null>(null)
  const tooltipElementRef = useRef<HTMLDivElement | null>(null)
  const { theme } = useTheme()
  const isDark = theme === "dark"

  const pointsRef = useRef<TrendPoint[]>(points)
  pointsRef.current = points

  const onSelectPointRef = useRef(onSelectPoint)
  onSelectPointRef.current = onSelectPoint

  const metricModeRef = useRef(metricMode)
  metricModeRef.current = metricMode

  const showThresholdsRef = useRef(showThresholds)
  showThresholdsRef.current = showThresholds

  const showForecastRef = useRef(showForecast)
  showForecastRef.current = showForecast

  const baselineVelocityRef = useRef(baselineVelocity)
  baselineVelocityRef.current = baselineVelocity

  const velocitySlopePerDayRef = useRef(velocitySlopePerDay)
  velocitySlopePerDayRef.current = velocitySlopePerDay

  const projectedDaysToAlertRef = useRef(projectedDaysToAlert)
  projectedDaysToAlertRef.current = projectedDaysToAlert

  const statLimit2SigmaRef = useRef(statLimit2Sigma)
  statLimit2SigmaRef.current = statLimit2Sigma

  const statLimitBaseline50PctRef = useRef(statLimitBaseline50Pct)
  statLimitBaseline50PctRef.current = statLimitBaseline50Pct

  const initialXRangeRef = useRef<[number, number] | null>(null)
  const initialYRangeRef = useRef<[number, number] | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container || points.length === 0) {
      if (plotRef.current) {
        plotRef.current.destroy()
        plotRef.current = null
      }
      return
    }

    if (plotRef.current) {
      plotRef.current.destroy()
      plotRef.current = null
    }

    const rect = container.getBoundingClientRect()
    const width = Math.max(Math.floor(rect.width) || container.clientWidth || 800, 320)
    const height = Math.max(Math.floor(rect.height) || container.clientHeight || 320, 260)

    // Parse timestamps & metric values
    const timestamps: number[] = []
    const velRms: (number | null)[] = []
    const accelRms: (number | null)[] = []
    const accelP2p: (number | null)[] = []
    const crestFactors: (number | null)[] = []
    const kurtoses: (number | null)[] = []

    points.forEach((p) => {
      const t = p.timestamp ? new Date(p.timestamp).getTime() / 1000 : 0
      timestamps.push(t)
      velRms.push(p.velocity_rms != null ? p.velocity_rms : null)
      accelRms.push(p.accel_rms != null ? p.accel_rms : null)
      accelP2p.push(p.accel_p2p != null ? p.accel_p2p : null)
      crestFactors.push(p.crest_factor != null ? p.crest_factor : null)
      kurtoses.push(p.kurtosis != null ? p.kurtosis : null)
    })

    const minTimestamp = timestamps[0] || 0
    const maxTimestamp = timestamps[timestamps.length - 1] || minTimestamp + 60

    // If forecast is enabled and slope > 0.005, extend X range into the near future so the trajectory is visible
    let effectiveMaxTimestamp = maxTimestamp
    const slope = velocitySlopePerDayRef.current
    const lastV = velRms[velRms.length - 1]
    if (
      showForecastRef.current &&
      metricMode === "velocity" &&
      slope != null &&
      slope > 0.005 &&
      lastV != null &&
      lastV < ISO_ZONE_C_ALERT
    ) {
      const daysToAlert = projectedDaysToAlertRef.current ?? (ISO_ZONE_C_ALERT - lastV) / slope
      if (daysToAlert > 0 && daysToAlert <= 180) {
        const futureSec = Math.min(daysToAlert * 86400 * 1.15, 14 * 86400)
        effectiveMaxTimestamp = Math.max(maxTimestamp, timestamps[timestamps.length - 1] + futureSec)
      }
    }

    const padTime = Math.max((effectiveMaxTimestamp - minTimestamp) * 0.02, 180)
    initialXRangeRef.current = [minTimestamp - padTime, effectiveMaxTimestamp + padTime]

    // High-precision minimalist dark/light palette
    const strokeColor = isDark ? "#71717a" : "#64748b"
    const gridColor = isDark ? "rgba(255, 255, 255, 0.04)" : "rgba(15, 23, 42, 0.05)"
    const tickColor = isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(15, 23, 42, 0.12)"

    let data: uPlot.AlignedData
    let series: uPlot.Series[]
    let axes: uPlot.Axis[]
    const scales: Record<string, uPlot.Scale> = {
      x: {
        time: false,
        range: () => initialXRangeRef.current || [minTimestamp, effectiveMaxTimestamp],
      },
    }

    // Format X-axis timestamps cleanly
    const formatXDateTick = (_u: uPlot, splits: number[]) => {
      return splits.map((s) => {
        if (s == null || !isFinite(s)) return ""
        const d = new Date(s * 1000)
        const dateStr = d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
        const hours = d.getHours().toString().padStart(2, "0")
        const mins = d.getMinutes().toString().padStart(2, "0")
        if (d.getHours() === 0 && d.getMinutes() === 0) {
          return dateStr
        }
        return `${dateStr} ${hours}:${mins}`
      })
    }

    // Gradient fill generator for clean area fills under curves
    const createGradientFill = (colorRgb: string) => {
      return (u: uPlot) => {
        const ctx = u.ctx
        if (!ctx || !u.bbox) return `rgba(${colorRgb}, 0.06)`
        const plotTop = u.bbox.top
        const plotHeight = u.bbox.height
        if (
          plotTop == null ||
          plotHeight == null ||
          !Number.isFinite(plotTop) ||
          !Number.isFinite(plotHeight) ||
          plotHeight <= 0
        ) {
          return `rgba(${colorRgb}, 0.06)`
        }
        const plotBottom = plotTop + plotHeight
        try {
          const grad = ctx.createLinearGradient(0, plotTop, 0, plotBottom)
          if (isDark) {
            grad.addColorStop(0, `rgba(${colorRgb}, 0.16)`)
            grad.addColorStop(0.85, `rgba(${colorRgb}, 0.02)`)
            grad.addColorStop(1, `rgba(${colorRgb}, 0.00)`)
          } else {
            grad.addColorStop(0, `rgba(${colorRgb}, 0.14)`)
            grad.addColorStop(0.85, `rgba(${colorRgb}, 0.02)`)
            grad.addColorStop(1, `rgba(${colorRgb}, 0.00)`)
          }
          return grad
        } catch {
          return `rgba(${colorRgb}, 0.06)`
        }
      }
    }

    if (metricMode === "velocity") {
      data = [timestamps, velRms]
      series = [
        {},
        {
          label: "Velocity RMS",
          stroke: isDark ? "#38bdf8" : "#0ea5e9", // Clean Precision Cyan/Sky
          width: isDark ? 1.4 : 1.0,
          fill: createGradientFill(isDark ? "56, 189, 248" : "14, 165, 233"),
          points: {
            show: true,
            size: 3,
            stroke: isDark ? "#0c4a6e" : "#e0f2fe",
            fill: isDark ? "#38bdf8" : "#0ea5e9",
            width: 1,
          },
          value: (_u, v) => (v != null ? `${v.toFixed(2)} mm/s` : "—"),
        },
      ]

      axes = [
        {
          scale: "x",
          labelSize: 14,
          font: "10px 'Noto Sans Mono', 'JetBrains Mono', ui-monospace, monospace",
          stroke: strokeColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: tickColor, width: 1, size: 3 },
          gap: 4,
          space: 85,
          values: formatXDateTick,
        },
        {
          scale: "y",
          label: "Velocity (mm/s RMS)",
          labelSize: 16,
          labelFont: "600 10px 'Noto Sans Mono', 'JetBrains Mono', ui-monospace, monospace",
          font: "10px 'Noto Sans Mono', 'JetBrains Mono', ui-monospace, monospace",
          stroke: strokeColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: tickColor, width: 1, size: 3 },
          gap: 4,
          values: (_u, ticks) =>
            ticks.map((v) => {
              if (v == null || !isFinite(v)) return ""
              return v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)
            }),
        },
      ]

      if (scaleMode === "iso") {
        initialYRangeRef.current = [0, ISO_FOCUS_MAX]
        scales.y = {
          auto: false,
          range: [0, ISO_FOCUS_MAX],
        }
      } else if (scaleMode === "log") {
        scales.y = {
          distr: 3,
          range: (_u, min, max) => {
            const low = Math.max(0.01, min > 0 ? min * 0.5 : 0.05)
            const high = Math.max(max * 1.25, 20.0)
            initialYRangeRef.current = [low, high]
            return [low, high]
          },
        }
      } else {
        scales.y = {
          auto: true,
          range: (_u, _min, max) => {
            const high = Math.max(max * 1.15, ISO_ZONE_D_DANGER + 1.0)
            initialYRangeRef.current = [0, high]
            return [0, high]
          },
        }
      }
    } else if (metricMode === "accel") {
      data = [timestamps, accelRms, accelP2p]
      series = [
        {},
        {
          label: "Accel RMS",
          stroke: isDark ? "#818cf8" : "#6366f1", // Indigo
          width: isDark ? 1.4 : 1.0,
          fill: createGradientFill(isDark ? "129, 140, 248" : "99, 102, 241"),
          points: {
            show: true,
            size: 3,
            stroke: isDark ? "#312e81" : "#e0e7ff",
            fill: isDark ? "#818cf8" : "#6366f1",
            width: 1,
          },
          value: (_u, v) => (v != null ? `${v.toFixed(3)} g` : "—"),
        },
        {
          label: "Accel Pk-Pk",
          stroke: isDark ? "#fbbf24" : "#f59e0b", // Amber
          width: isDark ? 1.2 : 0.9,
          points: {
            show: true,
            size: 2.5,
            stroke: isDark ? "#78350f" : "#fef3c7",
            fill: isDark ? "#fbbf24" : "#f59e0b",
            width: 1,
          },
          value: (_u, v) => (v != null ? `${v.toFixed(3)} g` : "—"),
        },
      ]

      axes = [
        {
          scale: "x",
          labelSize: 14,
          font: "10px 'Noto Sans Mono', 'JetBrains Mono', ui-monospace, monospace",
          stroke: strokeColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: tickColor, width: 1, size: 3 },
          gap: 4,
          space: 85,
          values: formatXDateTick,
        },
        {
          scale: "y",
          label: "Acceleration (g)",
          labelSize: 16,
          labelFont: "600 10px 'Noto Sans Mono', 'JetBrains Mono', ui-monospace, monospace",
          font: "10px 'Noto Sans Mono', 'JetBrains Mono', ui-monospace, monospace",
          stroke: strokeColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: tickColor, width: 1, size: 3 },
          gap: 4,
          size: 46,
          values: (_u, ticks) =>
            ticks.map((v) => (v != null && isFinite(v) ? (v >= 1 ? v.toFixed(2) : v.toFixed(3)) : "")),
        },
      ]

      scales.y = {
        distr: scaleMode === "log" ? 3 : 1,
        auto: true,
        range: (_u, min, max) => {
          const r: [number, number] =
            scaleMode === "log"
              ? [Math.max(0.001, min > 0 ? min * 0.5 : 0.01), Math.max(max * 1.3, 1.0)]
              : [0, Math.max(max * 1.15, 0.5)]
          initialYRangeRef.current = r
          return r
        },
      }
    } else {
      // Impulsiveness: Crest Factor & Kurtosis
      data = [timestamps, crestFactors, kurtoses]
      series = [
        {},
        {
          scale: "y",
          label: "Crest Factor (CF)",
          stroke: isDark ? "#2dd4bf" : "#14b8a6", // Teal
          width: isDark ? 1.4 : 1.0,
          fill: createGradientFill(isDark ? "45, 212, 191" : "20, 184, 166"),
          points: {
            show: true,
            size: 3,
            stroke: isDark ? "#134e4a" : "#ccfbf1",
            fill: isDark ? "#2dd4bf" : "#14b8a6",
            width: 1,
          },
          value: (_u, v) => (v != null ? `${v.toFixed(2)}` : "—"),
        },
        {
          scale: "y2",
          label: "Kurtosis (Ku)",
          stroke: isDark ? "#fb7185" : "#f43f5e", // Rose
          width: isDark ? 1.2 : 0.9,
          points: {
            show: true,
            size: 3,
            stroke: isDark ? "#881337" : "#ffe4e6",
            fill: isDark ? "#fb7185" : "#f43f5e",
            width: 1,
          },
          value: (_u, v) => (v != null ? `${v.toFixed(2)}` : "—"),
        },
      ]

      axes = [
        {
          scale: "x",
          labelSize: 14,
          font: "10px 'Noto Sans Mono', 'JetBrains Mono', ui-monospace, monospace",
          stroke: strokeColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: tickColor, width: 1, size: 3 },
          gap: 4,
          space: 85,
          values: formatXDateTick,
        },
        {
          scale: "y",
          stroke: isDark ? "#2dd4bf" : "#0d9488",
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: isDark ? "#2dd4bf" : "#0d9488", width: 1, size: 3 },
          font: "10px 'Noto Sans Mono', 'JetBrains Mono', ui-monospace, monospace",
          label: "Crest Factor",
          labelSize: 14,
          labelFont: "600 10px 'Noto Sans Mono', 'JetBrains Mono', ui-monospace, monospace",
          size: 40,
          values: (_u, ticks) => ticks.map((v) => (v != null && isFinite(v) ? `${v.toFixed(1)}` : "")),
        },
        {
          scale: "y2",
          side: 1,
          stroke: isDark ? "#fb7185" : "#e11d48",
          grid: { show: false },
          ticks: { stroke: isDark ? "#fb7185" : "#e11d48", width: 1, size: 3 },
          font: "10px 'Noto Sans Mono', 'JetBrains Mono', ui-monospace, monospace",
          label: "Kurtosis",
          labelSize: 14,
          labelFont: "600 10px 'Noto Sans Mono', 'JetBrains Mono', ui-monospace, monospace",
          size: 40,
          values: (_u, ticks) => ticks.map((v) => (v != null && isFinite(v) ? `${v.toFixed(1)}` : "")),
        },
      ]

      scales.y = {
        distr: scaleMode === "log" ? 3 : 1,
        auto: true,
        range: (_u, _min, max) => [0, Math.max(max * 1.15, 6.0)],
      }
      scales.y2 = {
        distr: scaleMode === "log" ? 3 : 1,
        auto: true,
        range: (_u, _min, max) => [0, Math.max(max * 1.15, 10.0)],
      }
    }

    // High-Density Crosshair Snapping & Minimal Floating Tooltip Plugin
    const workstationTooltipPlugin = () => {
      return {
        hooks: {
          init: (u: uPlot) => {
            u.over.style.cursor = "crosshair"
            const tt = document.createElement("div")
            tt.className = isDark
              ? "absolute hidden z-50 pointer-events-none select-none rounded-[4px] bg-[#121316]/95 text-neutral-100 border border-neutral-700/80 shadow-md backdrop-blur-md px-2 py-1 text-[11px] font-mono whitespace-nowrap"
              : "absolute hidden z-50 pointer-events-none select-none rounded-[4px] bg-white/95 text-slate-900 border border-slate-300 shadow-lg backdrop-blur-md px-2 py-1 text-[11px] font-mono whitespace-nowrap"
            u.over.appendChild(tt)
            tooltipElementRef.current = tt
          },
          setCursor: (u: uPlot) => {
            const { idx, left, top } = u.cursor
            const tt = tooltipElementRef.current

            let dot = u.over.querySelector(".u-snap-pt") as HTMLElement | null
            if (!dot) {
              dot = document.createElement("div")
              dot.className = "u-snap-pt pointer-events-none absolute z-40 rounded-full"
              dot.style.width = "6px"
              dot.style.height = "6px"
              dot.style.transform = "translate(-50%, -50%)"
              dot.style.backgroundColor = isDark ? "#38bdf8" : "#0284c7"
              dot.style.border = isDark ? "1.5px solid #09090b" : "1.5px solid #ffffff"
              dot.style.boxShadow = isDark
                ? "0 0 6px rgba(56, 189, 248, 0.7)"
                : "0 0 6px rgba(2, 132, 199, 0.5)"
              u.over.appendChild(dot)
            }

            if (!tt) return

            if (idx == null || idx < 0 || left == null || top == null || left < 0 || top < 0) {
              tt.style.display = "none"
              if (dot) dot.style.display = "none"
              return
            }

            const xVal = u.data[0][idx]
            const yVal = u.data[1][idx]
            const pt = pointsRef.current[idx]

            if (xVal == null || yVal == null || !pt) {
              tt.style.display = "none"
              if (dot) dot.style.display = "none"
              return
            }

            const ptX = u.valToPos(xVal, "x")
            const ptY = u.valToPos(yVal, "y")

            if (ptX == null || !isFinite(ptX) || ptY == null || !isFinite(ptY)) {
              tt.style.display = "none"
              if (dot) dot.style.display = "none"
              return
            }

            // Snap crosshair lines to exact curve point
            const curY = u.over.querySelector(".u-cursor-y") as HTMLElement | null
            if (curY) {
              curY.style.top = "0px"
              curY.style.transform = `translateY(${Math.round(ptY)}px)`
            }
            const curX = u.over.querySelector(".u-cursor-x") as HTMLElement | null
            if (curX) {
              curX.style.left = "0px"
              curX.style.transform = `translateX(${Math.round(ptX)}px)`
            }

            // Snap dot directly at data point
            dot.style.display = "block"
            dot.style.left = `${Math.round(ptX)}px`
            dot.style.top = `${Math.round(ptY)}px`

            // Precision Tooltip Content
            const d = new Date(xVal * 1000)
            const dateStr = d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
            const timeStr = d.toTimeString().split(" ")[0]
            const xLabel = `${dateStr} ${timeStr}`

            let yLabel = ""
            if (metricModeRef.current === "velocity") {
              yLabel = `${yVal.toFixed(2)} mm/s`
            } else if (metricModeRef.current === "accel") {
              const p2pVal = u.data[2]?.[idx]
              yLabel = `RMS: ${yVal.toFixed(3)}g${p2pVal != null ? ` · Pk-Pk: ${p2pVal.toFixed(3)}g` : ""}`
            } else {
              const kuVal = u.data[2]?.[idx]
              yLabel = `CF: ${yVal.toFixed(2)}${kuVal != null ? ` · Ku: ${kuVal.toFixed(2)}` : ""}`
            }

            const trigger = (pt.trigger_type || "INT").toUpperCase()
            const triggerBadge =
              trigger === "IDLE"
                ? "text-emerald-500 bg-emerald-500/15"
                : trigger === "MANUAL"
                ? "text-purple-400 bg-purple-500/15"
                : "text-sky-400 bg-sky-500/15"

            const zoneBadge = pt.iso_zone ? (
              pt.iso_zone === "A" ? "text-emerald-500 bg-emerald-500/10" :
              pt.iso_zone === "B" ? "text-sky-400 bg-sky-500/10" :
              pt.iso_zone === "C" ? "text-amber-400 bg-amber-500/10" : "text-rose-400 bg-rose-500/10"
            ) : ""

            const html = `
              <div class="flex items-center gap-2 leading-none">
                <span class="${isDark ? "text-neutral-400" : "text-slate-500"}">${xLabel}</span>
                <span class="${isDark ? "text-neutral-600" : "text-slate-300"}">|</span>
                <span class="font-bold ${isDark ? "text-sky-400" : "text-sky-600"}">${yLabel}</span>
                ${pt.iso_zone ? `<span class="px-1 py-0.5 rounded text-[9.5px] font-bold ${zoneBadge}">Zone ${pt.iso_zone}</span>` : ""}
                <span class="px-1 py-0.5 rounded text-[9.5px] font-semibold ${triggerBadge}">#${pt.checkpoint_id} ${trigger}</span>
              </div>
            `

            tt.innerHTML = html
            tt.style.display = "block"

            const plotW = u.over.clientWidth || 800
            const plotH = u.over.clientHeight || 280
            const ttW = tt.offsetWidth || 180
            const ttH = tt.offsetHeight || 24

            let ttLeft = Math.round(ptX + 10)
            if (ttLeft + ttW > plotW - 6) {
              ttLeft = Math.round(ptX - ttW - 10)
            }
            let ttTop = Math.round(ptY - ttH / 2)
            if (ttTop < 4) ttTop = 4
            if (ttTop + ttH > plotH - 4) ttTop = plotH - ttH - 4

            tt.style.left = `${ttLeft}px`
            tt.style.top = `${ttTop}px`
          },
        },
      }
    }

    // Custom Canvas Hooks for Subtle ISO Zones, Crisp Thresholds & Active Markers
    const canvasDrawPlugin = {
      hooks: {
        draw: (u: uPlot) => {
          const ctx = u.ctx
          const plotLeft = u.bbox.left
          const plotWidth = u.bbox.width
          const plotTop = u.bbox.top
          const plotBottom = plotTop + u.bbox.height

          const clampY = (pos: number) => Math.max(plotTop, Math.min(plotBottom, pos))

          // -------------------------------------------------------------
          // 1. Subtle Ambient ISO Severity Zone Tinting (Velocity Mode)
          // -------------------------------------------------------------
          if (metricModeRef.current === "velocity" && showThresholdsRef.current) {
            ctx.save()

            const y0 = clampY(u.valToPos(0, "y", true))
            const yB = clampY(u.valToPos(ISO_ZONE_B_LIMIT, "y", true))
            const yC = clampY(u.valToPos(ISO_ZONE_C_ALERT, "y", true))
            const yD = clampY(u.valToPos(ISO_ZONE_D_DANGER, "y", true))

            // Zone B band (2.3 - 4.5): Subtle amber/yellow tint
            if (yB > yC) {
              ctx.fillStyle = isDark ? "rgba(245, 158, 11, 0.02)" : "rgba(245, 158, 11, 0.015)"
              ctx.fillRect(plotLeft, yC, plotWidth, yB - yC)
            }
            // Zone C band (4.5 - 7.1): Subtle orange tint
            if (yC > yD) {
              ctx.fillStyle = isDark ? "rgba(249, 115, 22, 0.03)" : "rgba(249, 115, 22, 0.025)"
              ctx.fillRect(plotLeft, yD, plotWidth, yC - yD)
            }
            // Zone D band (> 7.1): Subtle rose tint
            if (yD > plotTop) {
              ctx.fillStyle = isDark ? "rgba(239, 68, 68, 0.04)" : "rgba(239, 68, 68, 0.035)"
              ctx.fillRect(plotLeft, plotTop, plotWidth, yD - plotTop)
            }

            ctx.restore()
          }

          // -------------------------------------------------------------
          // 2. Precision Minimalist Threshold Lines with Centered Badges
          // -------------------------------------------------------------
          if (showThresholdsRef.current) {
            ctx.save()

            interface ThresholdItem {
              yVal: number
              label: string
              hexColor: string
              align: "right" | "left"
              scaleKey?: string
            }

            const thresholdsToDraw: ThresholdItem[] = []

            if (metricModeRef.current === "velocity") {
              // Standard ISO Limits (Pinned on the right side)
              thresholdsToDraw.push({
                yVal: ISO_ZONE_B_LIMIT,
                label: "LIMIT 2.3",
                hexColor: isDark ? "#10b981" : "#059669",
                align: "right",
              })
              thresholdsToDraw.push({
                yVal: ISO_ZONE_C_ALERT,
                label: "ALERT 4.5",
                hexColor: isDark ? "#f59e0b" : "#d97706",
                align: "right",
              })
              thresholdsToDraw.push({
                yVal: ISO_ZONE_D_DANGER,
                label: "DANGER 7.1",
                hexColor: isDark ? "#ef4444" : "#dc2626",
                align: "right",
              })

              // Machine-specific Baseline Guides (Pinned on the left side to avoid collision)
              if (baselineVelocityRef.current != null && baselineVelocityRef.current > 0.05) {
                thresholdsToDraw.push({
                  yVal: baselineVelocityRef.current,
                  label: `BASE ${baselineVelocityRef.current.toFixed(2)}`,
                  hexColor: isDark ? "#c084fc" : "#9333ea",
                  align: "left",
                })
              }

              if (statLimitBaseline50PctRef.current != null) {
                // Only show if visibly distinct from baseline (> 0.25 mm/s diff)
                const baseVal = baselineVelocityRef.current || 0
                if (Math.abs(statLimitBaseline50PctRef.current - baseVal) > 0.25) {
                  thresholdsToDraw.push({
                    yVal: statLimitBaseline50PctRef.current,
                    label: `+50% (${statLimitBaseline50PctRef.current.toFixed(2)})`,
                    hexColor: isDark ? "#e879f9" : "#c026d3",
                    align: "left",
                  })
                }
              }
            } else if (metricModeRef.current === "impulsiveness") {
              thresholdsToDraw.push({
                yVal: 3.0,
                label: "GAUSSIAN Ku = 3.0",
                hexColor: isDark ? "#fb7185" : "#e11d48",
                align: "right",
                scaleKey: "y2",
              })
            }

            // Draw full-width crisp dashed lines first
            for (const item of thresholdsToDraw) {
              const scaleKey = item.scaleKey || "y"
              const yPos = clampY(u.valToPos(item.yVal, scaleKey, true))
              if (yPos < plotTop || yPos > plotBottom) continue

              ctx.save()
              ctx.strokeStyle = item.hexColor
              ctx.globalAlpha = isDark ? 0.35 : 0.40
              ctx.lineWidth = 1
              ctx.setLineDash([4, 4])
              ctx.beginPath()
              ctx.moveTo(plotLeft, yPos)
              ctx.lineTo(plotLeft + plotWidth, yPos)
              ctx.stroke()
              ctx.restore()
            }

            // Draw clean, perfectly centered text pill badges on top of lines
            ctx.font = "bold 9px 'JetBrains Mono', 'SF Mono', Consolas, monospace"
            ctx.textBaseline = "middle"
            ctx.textAlign = "center"

            const badgeH = 15
            const solidBg = isDark ? "#121316" : "#ffffff"

            for (const item of thresholdsToDraw) {
              const scaleKey = item.scaleKey || "y"
              const yPos = clampY(u.valToPos(item.yVal, scaleKey, true))
              if (yPos < plotTop || yPos > plotBottom) continue

              const txtMetrics = ctx.measureText(item.label)
              const badgeW = Math.round(txtMetrics.width + 10)
              const badgeX =
                item.align === "right"
                  ? Math.round(plotLeft + plotWidth - badgeW - 6)
                  : Math.round(plotLeft + 6)
              const badgeY = Math.round(yPos - badgeH / 2)

              ctx.save()
              // Solid clean background so dashed line doesn't cut through text
              ctx.fillStyle = solidBg
              ctx.beginPath()
              ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 3)
              ctx.fill()

              // Crisp subtle border
              ctx.strokeStyle = item.hexColor
              ctx.globalAlpha = 0.50
              ctx.lineWidth = 1
              ctx.stroke()
              ctx.restore()

              // Text exactly vertically and horizontally centered
              ctx.save()
              ctx.fillStyle = item.hexColor
              ctx.fillText(item.label, badgeX + badgeW / 2, Math.round(yPos))
              ctx.restore()
            }

            ctx.restore()
          }

          // -------------------------------------------------------------
          // 3. Degradation Forecast Trajectory Vector (Linear Extrapolation)
          // -------------------------------------------------------------
          if (
            showForecastRef.current &&
            metricModeRef.current === "velocity" &&
            timestamps.length >= 3 &&
            velocitySlopePerDayRef.current != null
          ) {
            const slope = velocitySlopePerDayRef.current
            const lastIdx = timestamps.length - 1
            const lastT = timestamps[lastIdx]
            const lastV = velRms[lastIdx]

            // Only project if wear is actually climbing noticeably and below alert limit
            if (lastT != null && lastV != null && slope > 0.005 && lastV < ISO_ZONE_C_ALERT) {
              const lastX = u.valToPos(lastT, "x", true)
              const lastY = clampY(u.valToPos(lastV, "y", true))
              const daysToAlert =
                projectedDaysToAlertRef.current != null
                  ? projectedDaysToAlertRef.current
                  : (ISO_ZONE_C_ALERT - lastV) / slope

              if (daysToAlert > 0 && daysToAlert <= 180) {
                const alertSec = daysToAlert * 86400
                const targetT = lastT + alertSec
                const rawTargetX = u.valToPos(targetT, "x", true)
                const targetY = clampY(u.valToPos(ISO_ZONE_C_ALERT, "y", true))

                let endX = rawTargetX
                let endY = targetY

                if (rawTargetX > plotLeft + plotWidth) {
                  const rightT = u.posToVal(plotLeft + plotWidth, "x")
                  const vAtRight = lastV + (slope * (rightT - lastT)) / 86400
                  endX = plotLeft + plotWidth
                  endY = clampY(u.valToPos(vAtRight, "y", true))
                }

                if (endX > lastX + 15) {
                  ctx.save()

                  // Refined dashed forecast vector
                  ctx.strokeStyle = isDark ? "#f59e0b" : "#d97706"
                  ctx.globalAlpha = 0.65
                  ctx.lineWidth = 1.2
                  ctx.setLineDash([3, 3])
                  ctx.beginPath()
                  ctx.moveTo(lastX, lastY)
                  ctx.lineTo(endX, endY)
                  ctx.stroke()

                  // Tip marker
                  ctx.setLineDash([])
                  ctx.globalAlpha = 1.0
                  ctx.beginPath()
                  ctx.arc(endX, endY, 2.5, 0, 2 * Math.PI)
                  ctx.fillStyle = isDark ? "#f59e0b" : "#d97706"
                  ctx.fill()

                  // Clean Forecast Badge
                  const badgeText = `Forecast ~${Math.round(daysToAlert)}d to Zone C`
                  ctx.font = "bold 9px 'JetBrains Mono', 'SF Mono', Consolas, monospace"
                  ctx.textBaseline = "middle"
                  ctx.textAlign = "center"
                  const bWidth = Math.round(ctx.measureText(badgeText).width + 10)
                  const bHeight = 15

                  let bX = Math.round(endX - bWidth / 2)
                  let bY = Math.round(endY - bHeight - 5)
                  if (bX + bWidth > plotLeft + plotWidth - 4) bX = plotLeft + plotWidth - bWidth - 4
                  if (bX < plotLeft + 4) bX = plotLeft + 4
                  if (bY < plotTop + 2) bY = Math.round(endY + 6)

                  ctx.fillStyle = isDark ? "#121316" : "#ffffff"
                  ctx.beginPath()
                  ctx.roundRect(bX, bY, bWidth, bHeight, 3)
                  ctx.fill()

                  ctx.strokeStyle = isDark ? "#f59e0b" : "#d97706"
                  ctx.globalAlpha = 0.50
                  ctx.lineWidth = 1
                  ctx.stroke()

                  ctx.globalAlpha = 1.0
                  ctx.fillStyle = isDark ? "#f59e0b" : "#d97706"
                  ctx.fillText(badgeText, bX + bWidth / 2, bY + bHeight / 2)

                  ctx.restore()
                }
              }
            }
          }

          // -------------------------------------------------------------
          // 4. Subtle Highlight Ring on Selected Checkpoint
          // -------------------------------------------------------------
          if (selectedCheckpointId != null) {
            const idx = pointsRef.current.findIndex((p) => p.checkpoint_id === selectedCheckpointId)
            if (idx >= 0 && timestamps[idx] != null) {
              const xPos = u.valToPos(timestamps[idx], "x", true)
              const yVal =
                metricModeRef.current === "velocity"
                  ? velRms[idx]
                  : metricModeRef.current === "accel"
                  ? accelRms[idx]
                  : crestFactors[idx]
              if (yVal != null) {
                const yPos = clampY(u.valToPos(yVal, "y", true))
                ctx.save()
                ctx.beginPath()
                ctx.arc(xPos, yPos, 3.5, 0, 2 * Math.PI)
                ctx.fillStyle = isDark ? "#38bdf8" : "#0284c7"
                ctx.fill()

                ctx.beginPath()
                ctx.arc(xPos, yPos, 7.5, 0, 2 * Math.PI)
                ctx.strokeStyle = isDark ? "rgba(56, 189, 248, 0.8)" : "rgba(2, 132, 199, 0.8)"
                ctx.lineWidth = 1.5
                ctx.stroke()
                ctx.restore()
              }
            }
          }
        },
      },
    }

    const opts: uPlot.Options = {
      width,
      height,
      padding: metricMode === "impulsiveness" ? [6, 44, 4, 6] : [6, 12, 4, 6],
      legend: { show: false },
      cursor: {
        drag: { x: false, y: false },
        points: { show: false },
      },
      scales,
      series,
      axes,
      plugins: [workstationTooltipPlugin(), canvasDrawPlugin],
    }

    const plot = new uPlot(opts, data, container)
    plotRef.current = plot

    // -------------------------------------------------------------------------
    // Precision Mouse Wheel & Drag Pan (Fast, Smooth, No Lag)
    // -------------------------------------------------------------------------
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const u = plotRef.current
      if (!u || !u.over) return

      const overRect = u.over.getBoundingClientRect()
      const mouseX = e.clientX - overRect.left
      const plotW = u.over.clientWidth || 800

      const isOverYAxis = mouseX < 0 || (e.shiftKey && !e.ctrlKey)
      const zoomFactor = e.deltaY < 0 ? 0.85 : 1.18

      if (isOverYAxis) {
        // Zoom Y-Axis (Amplitude)
        const curY = u.scales.y
        let curMin = curY?.min ?? 0
        let curMax = curY?.max ?? 10
        if (!isFinite(curMin) || !isFinite(curMax) || curMax <= curMin) {
          curMin = 0
          curMax = 10
        }
        const span = Math.max(0.001, (curMax - curMin) * zoomFactor)
        const newMin = Math.max(0, curMin)
        const newMax = newMin + span
        u.setScale("y", { min: newMin, max: newMax })
        u.redraw()
      } else {
        // Zoom X-Axis centered at cursor
        const curX = u.scales.x
        const curMin = curX?.min ?? minTimestamp
        const curMax = curX?.max ?? maxTimestamp
        if (!isFinite(curMin) || !isFinite(curMax) || curMax <= curMin) return

        const curSpan = curMax - curMin
        const cursorRatio = Math.max(0, Math.min(1, mouseX / (plotW || 1)))
        const cursorVal = curMin + cursorRatio * curSpan
        const newSpan = Math.max(10, curSpan * zoomFactor)

        const targetMin = cursorVal - cursorRatio * newSpan
        const targetMax = targetMin + newSpan

        u.setScale("x", { min: targetMin, max: targetMax })
        u.redraw()
      }
    }

    const handleDblClick = () => {
      const u = plotRef.current
      if (!u) return
      if (initialXRangeRef.current) {
        u.setScale("x", { min: initialXRangeRef.current[0], max: initialXRangeRef.current[1] })
      }
      if (initialYRangeRef.current) {
        u.setScale("y", { min: initialYRangeRef.current[0], max: initialYRangeRef.current[1] })
      } else {
        u.setScale("y", { auto: true } as any)
      }
      u.redraw()
    }

    container.addEventListener("wheel", handleWheel, { passive: false })
    container.addEventListener("dblclick", handleDblClick)

    // Smooth Mouse Drag Pan
    let isDragging = false
    let hasMoved = false
    let startX = 0
    let startY = 0
    let initXMin = 0
    let initXMax = 0
    let initYMin = 0
    let initYMax = 0
    let currentXMin = 0
    let currentXMax = 0
    let currentYMin = 0
    let currentYMax = 0
    let rafId: number | null = null

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const u = plotRef.current
      if (!u) return
      const target = e.target as HTMLElement
      if (target && (target.closest("button") || target.closest("input"))) return

      isDragging = true
      hasMoved = false
      startX = e.clientX
      startY = e.clientY

      initXMin = u.scales.x?.min ?? minTimestamp
      initXMax = u.scales.x?.max ?? maxTimestamp
      initYMin = u.scales.y?.min ?? 0
      initYMax = u.scales.y?.max ?? 10

      currentXMin = initXMin
      currentXMax = initXMax
      currentYMin = initYMin
      currentYMax = initYMax

      container.style.cursor = "grabbing"
      document.body.style.cursor = "grabbing"
      document.body.style.userSelect = "none"
    }

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return
      const u = plotRef.current
      if (!u) return

      const dx = e.clientX - startX
      const dy = e.clientY - startY
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        hasMoved = true
      }
      if (!hasMoved) return

      const plotW = u.bbox?.width || u.width || container.clientWidth || 800
      const plotH = u.bbox?.height || u.height || container.clientHeight || 300

      const xSpan = initXMax - initXMin
      const deltaXVal = (dx / (plotW || 1)) * xSpan
      currentXMin = initXMin - deltaXVal
      currentXMax = initXMax - deltaXVal

      const ySpan = initYMax - initYMin
      const deltaYVal = (dy / (plotH || 1)) * ySpan
      currentYMin = Math.max(0, initYMin + deltaYVal)
      currentYMax = Math.max(0.01, initYMax + deltaYVal)

      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = null
          if (isDragging && plotRef.current) {
            plotRef.current.setScale("x", { min: currentXMin, max: currentXMax })
            plotRef.current.setScale("y", { min: currentYMin, max: currentYMax })
            plotRef.current.redraw()
          }
        })
      }
    }

    const handleMouseUp = () => {
      if (!isDragging) return
      isDragging = false
      container.style.cursor = ""
      document.body.style.cursor = ""
      document.body.style.userSelect = ""

      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = null
      }

      // If clicked without dragging, select the point
      if (!hasMoved && onSelectPointRef.current && plotRef.current) {
        const u = plotRef.current
        const idx = u.cursor.idx
        if (idx != null && pointsRef.current[idx]) {
          onSelectPointRef.current(pointsRef.current[idx])
        }
      }
    }

    container.addEventListener("mousedown", handleMouseDown)
    window.addEventListener("mousemove", handleMouseMove)
    window.addEventListener("mouseup", handleMouseUp)

    // ResizeObserver for zero-lag responsive resize
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: w, height: h } = entry.contentRect
        if (w > 0 && h > 0 && plotRef.current) {
          plotRef.current.setSize({ width: Math.floor(w), height: Math.floor(h) })
        }
      }
    })
    ro.observe(container)

    return () => {
      ro.disconnect()
      container.removeEventListener("wheel", handleWheel)
      container.removeEventListener("dblclick", handleDblClick)
      container.removeEventListener("mousedown", handleMouseDown)
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseup", handleMouseUp)
      if (rafId) cancelAnimationFrame(rafId)
      if (plotRef.current) {
        plotRef.current.destroy()
        plotRef.current = null
      }
    }
  }, [
    points,
    metricMode,
    scaleMode,
    showThresholds,
    showForecast,
    selectedCheckpointId,
    isDark,
    velocitySlopePerDay,
    projectedDaysToAlert,
    statLimit2Sigma,
    statLimitBaseline50Pct,
  ])

  return (
    <div className="relative w-full h-full flex flex-col min-h-0 select-none">
      <div ref={containerRef} className="w-full flex-1 min-h-[260px] overflow-hidden" />
    </div>
  )
}
