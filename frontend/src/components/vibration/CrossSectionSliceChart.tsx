import React, { useRef, useEffect, useCallback, useMemo } from "react"
import uPlot from "uplot"
import "uplot/dist/uPlot.min.css"
import { THEME } from "./workstation/types"

export interface CrossSectionSlicePoint {
  index: number
  checkpointId: number | string
  label?: string
  amplitude: number
}

export interface CrossSectionSliceChartProps {
  data: CrossSectionSlicePoint[]
  activeSliceIdx: number
  hoveredSliceIdx?: number | null
  crossSectionFreq: number
  unitSuffix?: string
  isDark?: boolean
  onSelectIndex?: (idx: number) => void
  onHoverPoint?: (pt: CrossSectionSlicePoint | null) => void
  className?: string
}

export const CrossSectionSliceChart: React.FC<CrossSectionSliceChartProps> = ({
  data,
  activeSliceIdx,
  hoveredSliceIdx = null,
  crossSectionFreq,
  unitSuffix = "mm/s",
  isDark = true,
  onSelectIndex,
  onHoverPoint,
  className = "",
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const uplotInstanceRef = useRef<uPlot | null>(null)

  const activeIdxRef = useRef<number>(activeSliceIdx)
  activeIdxRef.current = activeSliceIdx

  const hoveredIdxRef = useRef<number | null>(hoveredSliceIdx)
  hoveredIdxRef.current = hoveredSliceIdx

  const onSelectIndexRef = useRef<((idx: number) => void) | undefined>(onSelectIndex)
  onSelectIndexRef.current = onSelectIndex

  const onHoverPointRef = useRef<((pt: CrossSectionSlicePoint | null) => void) | undefined>(onHoverPoint)
  onHoverPointRef.current = onHoverPoint

  const isDarkRef = useRef<boolean>(isDark)
  isDarkRef.current = isDark

  const dataRef = useRef<CrossSectionSlicePoint[]>(data)
  dataRef.current = data

  // Extract arrays for uPlot: [xValues, yValues]
  const { xValues, yValues, maxAmp } = useMemo(() => {
    if (!data || data.length === 0) {
      return { xValues: [0], yValues: [0], maxAmp: 1 }
    }
    const xs = data.map((d) => d.index)
    const ys = data.map((d) => Math.max(0, d.amplitude))
    let mx = 1e-4
    for (const v of ys) {
      if (v > mx) mx = v
    }
    return { xValues: xs, yValues: ys, maxAmp: mx }
  }, [data])

  // Custom Canvas Overlay Plugin for drawing the active slice marker and hovered marker
  const crossSectionMarkerPlugin = useCallback(() => {
    return {
      hooks: {
        draw: (u: uPlot) => {
          const { ctx } = u
          ctx.save()
          ctx.setLineDash([])

          const dark = isDarkRef.current
          const activeIdx = activeIdxRef.current
          const hoveredIdx = hoveredIdxRef.current
          const pts = dataRef.current

          const xValToPos = (val: number) => u.valToPos(val, "x", true)
          const yValToPos = (val: number) => u.valToPos(val, "y", true)

          // 1. Draw Hovered Slice Marker (Solid Light Blue Guide + Dot)
          if (hoveredIdx != null && hoveredIdx >= 0 && hoveredIdx < pts.length && hoveredIdx !== activeIdx) {
            const hPt = pts[hoveredIdx]
            const hx = xValToPos(hPt.index)
            const hy = yValToPos(hPt.amplitude)

            ctx.save()
            ctx.setLineDash([])
            ctx.strokeStyle = dark ? "rgba(56, 189, 248, 0.45)" : "rgba(14, 165, 233, 0.45)"
            ctx.lineWidth = 1.0
            ctx.beginPath()
            ctx.moveTo(hx, u.bbox.top)
            ctx.lineTo(hx, u.bbox.top + u.bbox.height)
            ctx.stroke()

            // Marker dot
            ctx.fillStyle = dark ? "#38bdf8" : "#0ea5e9"
            ctx.beginPath()
            ctx.arc(hx, hy, 3.5, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()
          }

          // 2. Draw Active Slice Marker (Solid Rose / Red Guide + Pill)
          if (activeIdx >= 0 && activeIdx < pts.length) {
            const aPt = pts[activeIdx]
            const ax = xValToPos(aPt.index)
            const ay = yValToPos(aPt.amplitude)

            ctx.save()
            ctx.setLineDash([])
            // Vertical solid subtle guide line
            ctx.strokeStyle = dark ? "rgba(244, 63, 94, 0.45)" : "rgba(225, 29, 72, 0.4)"
            ctx.lineWidth = 1.0
            ctx.beginPath()
            ctx.moveTo(ax, u.bbox.top)
            ctx.lineTo(ax, u.bbox.top + u.bbox.height)
            ctx.stroke()

            // Outer pulse glow
            ctx.fillStyle = dark ? "rgba(244, 63, 94, 0.3)" : "rgba(225, 29, 72, 0.22)"
            ctx.beginPath()
            ctx.arc(ax, ay, 7, 0, Math.PI * 2)
            ctx.fill()

            // Center solid dot
            ctx.fillStyle = dark ? "#fb7185" : "#f43f5e"
            ctx.beginPath()
            ctx.arc(ax, ay, 4, 0, Math.PI * 2)
            ctx.fill()
            ctx.strokeStyle = dark ? "#000000" : "#ffffff"
            ctx.lineWidth = 1
            ctx.stroke()

            // Text pill above marker
            const pillText = `#${aPt.checkpointId}`
            ctx.font = "bold 9.5px 'Noto Sans Mono', monospace"
            const textWidth = ctx.measureText(pillText).width
            const px = Math.max(u.bbox.left + textWidth / 2 + 6, Math.min(u.bbox.left + u.bbox.width - textWidth / 2 - 6, ax))
            const py = ay - 16 < u.bbox.top + 12 ? Math.min(u.bbox.top + u.bbox.height - 14, ay + 16) : ay - 16

            ctx.fillStyle = dark ? "rgba(15, 23, 42, 0.92)" : "rgba(255, 255, 255, 0.92)"
            ctx.strokeStyle = dark ? "rgba(244, 63, 94, 0.65)" : "rgba(225, 29, 72, 0.6)"
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.roundRect(px - textWidth / 2 - 4, py - 9, textWidth + 8, 13, 3)
            ctx.fill()
            ctx.stroke()

            ctx.fillStyle = dark ? "#fb7185" : "#e11d48"
            ctx.textAlign = "center"
            ctx.textBaseline = "middle"
            ctx.fillText(pillText, px, py - 2.5)

            ctx.restore()
          }

          ctx.setLineDash([])
          ctx.restore()
        },
      },
    }
  }, [])

  // Create uPlot instance
  useEffect(() => {
    const container = chartContainerRef.current
    if (!container || xValues.length === 0) return

    const width = container.clientWidth || 300
    const height = container.clientHeight || 200

    const gridColor = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.08)"
    const tickColor = isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(15, 23, 42, 0.18)"
    const textColor = isDark ? "#94a3b8" : "#475569"

    const strokeColor = isDark ? "#fb7185" : "#f43f5e"
    const fillColor = isDark
      ? "rgba(244, 63, 94, 0.18)"
      : "rgba(225, 29, 72, 0.12)"

    const options: uPlot.Options = {
      width,
      height,
      cursor: {
        drag: { x: true, y: false, setScale: false },
        sync: { key: "cross_section_sync" },
        points: {
          show: false,
        },
      },
      plugins: [crossSectionMarkerPlugin()],
      scales: {
        x: {
          time: false,
          auto: false,
          range: (u, min, max) => {
            const count = dataRef.current.length
            return [0, Math.max(1, count - 1)]
          },
        },
        y: {
          auto: false,
          range: (u, min, max) => {
            const topVal = Math.max(0.01, maxAmp * 1.18)
            return [0, topVal]
          },
        },
      },
      axes: [
        {
          label: "Slice Index (Timeline →)",
          labelSize: 14,
          labelFont: "500 10px 'Noto Sans', system-ui, sans-serif",
          font: "9.5px 'Noto Sans Mono', monospace",
          stroke: textColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: tickColor, width: 1, size: 4 },
          gap: 4,
          size: 26,
          values: (u, splits) => {
            return splits.map((v) => {
              const idx = Math.round(v)
              const pt = dataRef.current[idx]
              return pt ? `#${pt.checkpointId}` : `${idx}`
            })
          },
        },
        {
          label: `Amplitude (${unitSuffix})`,
          labelSize: 14,
          labelFont: "500 10px 'Noto Sans', system-ui, sans-serif",
          font: "9.5px 'Noto Sans Mono', monospace",
          stroke: textColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: tickColor, width: 1, size: 4 },
          gap: 4,
          size: 38,
          values: (u, splits) => {
            return splits.map((v) => {
              if (v >= 10) return v.toFixed(1)
              if (v >= 1) return v.toFixed(2)
              return v.toFixed(3)
            })
          },
        },
      ],
      series: [
        {}, // X axis (indices)
        {
          label: `f = ${crossSectionFreq.toFixed(1)} Hz`,
          stroke: strokeColor,
          width: 1.6,
          fill: fillColor,
          points: {
            show: false,
          },
        },
      ],
      hooks: {
        setCursor: [
          (u) => {
            if (!onHoverPointRef.current) return
            const idx = u.cursor.idx
            if (idx != null && idx >= 0 && idx < dataRef.current.length) {
              const pt = dataRef.current[idx]
              if (pt) {
                onHoverPointRef.current(pt)
                return
              }
            }
            onHoverPointRef.current(null)
          },
        ],
      },
    }

    const plotData: uPlot.AlignedData = [xValues, yValues]
    const uplot = new uPlot(options, plotData, container)
    uplotInstanceRef.current = uplot

    // Click handler to select slice index
    const handleCanvasClick = (e: MouseEvent) => {
      if (!uplotInstanceRef.current || !onSelectIndexRef.current) return
      const rect = container.getBoundingClientRect()
      const clickX = e.clientX - rect.left
      const sliceIdx = Math.round(uplotInstanceRef.current.posToVal(clickX, "x"))
      const clampedIdx = Math.max(0, Math.min(dataRef.current.length - 1, sliceIdx))
      onSelectIndexRef.current(clampedIdx)
    }

    const handleMouseLeave = () => {
      onHoverPointRef.current?.(null)
    }

    container.addEventListener("click", handleCanvasClick)
    container.addEventListener("mouseleave", handleMouseLeave)

    // Resize observer
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: w, height: h } = entry.contentRect
        if (w > 0 && h > 0 && uplotInstanceRef.current) {
          uplotInstanceRef.current.setSize({ width: w, height: h })
        }
      }
    })
    ro.observe(container)

    return () => {
      container.removeEventListener("click", handleCanvasClick)
      container.removeEventListener("mouseleave", handleMouseLeave)
      ro.disconnect()
      uplot.destroy()
      uplotInstanceRef.current = null
    }
  }, [
    xValues,
    yValues,
    maxAmp,
    crossSectionFreq,
    unitSuffix,
    isDark,
    crossSectionMarkerPlugin,
  ])

  // Update plot data smoothly when values change without full re-creation
  useEffect(() => {
    if (uplotInstanceRef.current && xValues.length > 0) {
      uplotInstanceRef.current.setData([xValues, yValues])
      uplotInstanceRef.current.redraw()
    }
  }, [xValues, yValues])

  // Force redraw on active or hovered index changes
  useEffect(() => {
    if (uplotInstanceRef.current) {
      uplotInstanceRef.current.redraw()
    }
  }, [activeSliceIdx, hoveredSliceIdx])

  return (
    <div
      ref={chartContainerRef}
      className={`relative w-full h-full cursor-crosshair ${className}`}
    />
  )
}

export default CrossSectionSliceChart
