import React, { useRef, useEffect, useCallback, useMemo } from "react"
import uPlot from "uplot"
import "uplot/dist/uPlot.min.css"

export interface SpectrumSeriesItem {
  id: string
  label: string
  stroke: string
  fill?: string
  width?: number
  show?: boolean
  values: (number | null)[]
}

export interface BearingDefectFreqs {
  bpfo?: number
  bpfi?: number
  bsf?: number
  ftf?: number
}

export interface FftSpectrumChartProps {
  frequencies: number[]
  series: SpectrumSeriesItem[]
  xScaleType?: "linear" | "log"
  yScaleType?: "linear" | "log"
  freqMin?: number
  freqMax?: number
  yMin?: number | null
  yMax?: number | null
  autoscaleY?: boolean
  unitSuffix?: string
  isDark?: boolean
  dominantFreq?: number
  topPeaks?: Array<{ freq: number; amp: number }>
  defectFrequencies?: BearingDefectFreqs | null
  showDefects?: boolean
  faultBPFO?: boolean
  faultBPFI?: boolean
  faultBSF?: boolean
  faultFTF?: boolean
  harmonicOrdersCount?: number
  crossSectionFreq?: number
  onHoverPoint?: (pt: { freq: number; amp: number } | null) => void
  onRangeChange?: (min: number, max: number) => void
  className?: string
}

export const FftSpectrumChart: React.FC<FftSpectrumChartProps> = ({
  frequencies,
  series,
  xScaleType = "linear",
  yScaleType = "linear",
  freqMin,
  freqMax,
  yMin,
  yMax,
  autoscaleY = true,
  unitSuffix = "g",
  isDark = true,
  dominantFreq = 0,
  topPeaks = [],
  defectFrequencies,
  showDefects = false,
  faultBPFO = true,
  faultBPFI = true,
  faultBSF = true,
  faultFTF = true,
  harmonicOrdersCount = 0,
  crossSectionFreq,
  onHoverPoint,
  onRangeChange,
  className = "",
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const uplotInstanceRef = useRef<uPlot | null>(null)

  // Tracking refs to avoid stale callbacks and retain active bounds
  const sliderMinRef = useRef<number>(freqMin ?? 0)
  const sliderMaxRef = useRef<number>(freqMax ?? 1000)
  sliderMinRef.current = freqMin ?? 0
  sliderMaxRef.current = freqMax ?? 1000

  const autoscaleYRef = useRef<boolean>(autoscaleY)
  autoscaleYRef.current = autoscaleY

  const manualYMinRef = useRef<number | null>(yMin ?? null)
  manualYMinRef.current = yMin ?? null
  const manualYMaxRef = useRef<number | null>(yMax ?? null)
  manualYMaxRef.current = yMax ?? null

  const annotationsRef = useRef({
    dominantFreq,
    topPeaks,
    defectFrequencies,
    showDefects,
    faultBPFO,
    faultBPFI,
    faultBSF,
    faultFTF,
    harmonicOrdersCount,
    crossSectionFreq,
    isDark,
  })
  annotationsRef.current = {
    dominantFreq,
    topPeaks,
    defectFrequencies,
    showDefects,
    faultBPFO,
    faultBPFI,
    faultBSF,
    faultFTF,
    harmonicOrdersCount,
    crossSectionFreq,
    isDark,
  }

  // Synchronize plot bounding rect for smooth coordinate mapping
  const syncPlotBounds = useCallback((u: uPlot) => {
    if (!u || !chartContainerRef.current) return
    const rect = chartContainerRef.current.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      if (u.width !== Math.floor(rect.width) || u.height !== Math.floor(rect.height)) {
        u.setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) })
      }
    }
  }, [])

  // Tooltip & Crosshair Plugin
  const tooltipPlugin = useCallback((): uPlot.Plugin => {
    return {
      hooks: {
        setCursor: (u) => {
          const idx = u.cursor.idx
          if (idx != null && u.data[0] && idx < (u.data[0] as number[]).length) {
            const f = (u.data[0] as number[])[idx]
            // Search highest value across visible series at hovered frequency
            let maxA: number | null = null
            for (let s = 1; s < u.data.length; s++) {
              if (u.series[s]?.show) {
                const a = (u.data[s] as (number | null)[])[idx]
                if (a != null && (maxA == null || a > maxA)) {
                  maxA = a
                }
              }
            }
            if (f != null && maxA != null) {
              onHoverPoint?.({ freq: f, amp: maxA })
              return
            }
          }
          onHoverPoint?.(null)
        },
      },
    }
  }, [onHoverPoint])

  // Annotations Overlay Plugin (Defects, Harmonics, Dominant Peaks)
  const annotationsPlugin = useCallback((): uPlot.Plugin => {
    return {
      hooks: {
        draw: (u) => {
          const ctx = u.ctx
          if (!ctx || !u.bbox) return
          const { top: pTop, height: pHeight, left: pLeft, width: pWidth } = u.bbox
          if (!Number.isFinite(pTop) || !Number.isFinite(pHeight) || !Number.isFinite(pLeft) || !Number.isFinite(pWidth)) {
            return
          }

          const st = annotationsRef.current
          ctx.save()

          // 1. Dominant 1X Peak Indicator (Solid Hairline & Top Tag)
          if (st.dominantFreq > 0) {
            const xPos = u.valToPos(st.dominantFreq, "x", true)
            if (Number.isFinite(xPos) && xPos >= pLeft && xPos <= pLeft + pWidth) {
              const crispX = Math.round(xPos) + 0.5
              ctx.beginPath()
              ctx.setLineDash([])
              ctx.strokeStyle = st.isDark ? "rgba(245, 158, 11, 0.65)" : "rgba(217, 119, 6, 0.70)"
              ctx.lineWidth = 0.85
              ctx.moveTo(crispX, pTop)
              ctx.lineTo(crispX, pTop + pHeight)
              ctx.stroke()

              // Top Micro Tag
              const tagLabel = `1X ${st.dominantFreq >= 100 ? st.dominantFreq.toFixed(1) : st.dominantFreq.toFixed(2)}Hz`
              ctx.font = "bold 8.5px 'Noto Sans Mono', monospace"
              const tw = ctx.measureText(tagLabel).width
              const bw = tw + 8
              const bh = 13
              const bx = Math.max(pLeft + 2, Math.min(pLeft + pWidth - bw - 2, xPos - bw / 2))
              const by = pTop + 2

              ctx.fillStyle = st.isDark ? "rgba(10, 11, 14, 0.94)" : "rgba(255, 255, 255, 0.96)"
              ctx.strokeStyle = st.isDark ? "rgba(245, 158, 11, 0.5)" : "rgba(217, 119, 6, 0.6)"
              ctx.lineWidth = 0.75
              ctx.beginPath()
              if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, 2)
              else ctx.rect(bx, by, bw, bh)
              ctx.fill()
              ctx.stroke()

              ctx.fillStyle = st.isDark ? "#fbbf24" : "#d97706"
              ctx.textAlign = "center"
              ctx.textBaseline = "middle"
              ctx.fillText(tagLabel, bx + bw / 2, by + bh / 2 + 0.5)
            }
          }

          // 2. Harmonic Orders (2X, 3X, ...)
          if (st.dominantFreq > 0 && st.harmonicOrdersCount > 1) {
            ctx.setLineDash([])
            ctx.strokeStyle = st.isDark ? "rgba(245, 158, 11, 0.22)" : "rgba(217, 119, 6, 0.25)"
            ctx.lineWidth = 0.6
            ctx.fillStyle = st.isDark ? "rgba(251, 191, 36, 0.8)" : "rgba(180, 83, 9, 0.85)"
            ctx.font = "bold 8px 'Noto Sans Mono', monospace"
            ctx.textAlign = "center"

            for (let order = 2; order <= st.harmonicOrdersCount; order++) {
              const hFreq = st.dominantFreq * order
              const xPos = u.valToPos(hFreq, "x", true)
              if (Number.isFinite(xPos) && xPos >= pLeft && xPos <= pLeft + pWidth) {
                const crispX = Math.round(xPos) + 0.5
                ctx.beginPath()
                ctx.moveTo(crispX, pTop)
                ctx.lineTo(crispX, pTop + pHeight)
                ctx.stroke()
                ctx.fillText(`${order}X`, xPos, pTop + 10)
              }
            }
          }

          // 3. Bearing Defect Overlays (BPFO, BPFI, BSF, FTF - Vertical Bars matching modern light reference)
          if (st.showDefects && st.defectFrequencies) {
            const defects: Array<{ label: string; freq?: number; active: boolean }> = [
              { label: "BPFO", freq: st.defectFrequencies.bpfo, active: st.faultBPFO },
              { label: "BPFI", freq: st.defectFrequencies.bpfi, active: st.faultBPFI },
              { label: "BSF", freq: st.defectFrequencies.bsf, active: st.faultBSF },
              { label: "FTF", freq: st.defectFrequencies.ftf, active: st.faultFTF },
            ]

            for (const d of defects) {
              if (d.active && d.freq && d.freq > 0) {
                const xPos = u.valToPos(d.freq, "x", true)
                if (Number.isFinite(xPos) && xPos >= pLeft && xPos <= pLeft + pWidth) {
                  ctx.save()
                  const barW = 4
                  const barLeft = Math.round(xPos - barW / 2)
                  const barRight = barLeft + barW

                  // 1. Defect Column / Band Fill (pure pastel yellow, light, no outline)
                  ctx.fillStyle = st.isDark ? "rgba(253, 224, 71, 0.28)" : "rgba(250, 204, 21, 0.32)"
                  ctx.fillRect(barLeft, pTop, barW, pHeight)

                  // 2. Vertical Label Pin placed to the right of the band
                  const freqFormatted = d.freq >= 1000 ? `${(d.freq / 1000).toFixed(1)}k` : d.freq.toFixed(2)
                  const labelText = `${d.label} (${freqFormatted})`

                  const isNearRight = barRight + 12 > pLeft + pWidth
                  const textX = isNearRight ? barLeft - 2.5 : barRight + 2.5

                  ctx.translate(textX, pTop + 6)
                  ctx.rotate(Math.PI / 2)
                  ctx.textAlign = "left"
                  ctx.textBaseline = isNearRight ? "top" : "bottom"
                  ctx.font = "bold 8.5px 'Noto Sans Mono', monospace"

                  ctx.shadowColor = st.isDark ? "rgba(0, 0, 0, 0.85)" : "rgba(255, 255, 255, 0.90)"
                  ctx.shadowBlur = 2

                  ctx.fillStyle = st.isDark ? "#fef08a" : "#b45309"
                  ctx.fillText(labelText, 0, 0)

                  ctx.restore()
                }
              }
            }
          }

          // 4. Cross-Section Frequency Indicator (Minimal Rose Guide)
          if (st.crossSectionFreq != null && st.crossSectionFreq >= 0) {
            const xPos = u.valToPos(st.crossSectionFreq, "x", true)
            if (Number.isFinite(xPos) && xPos >= pLeft && xPos <= pLeft + pWidth) {
              ctx.beginPath()
              ctx.setLineDash([3, 3])
              ctx.strokeStyle = st.isDark ? "rgba(244, 63, 94, 0.55)" : "rgba(225, 29, 72, 0.5)"
              ctx.lineWidth = 1.0
              ctx.moveTo(xPos, pTop)
              ctx.lineTo(xPos, pTop + pHeight)
              ctx.stroke()

              // Subtle Top Dot
              ctx.setLineDash([])
              ctx.fillStyle = st.isDark ? "#fb7185" : "#f43f5e"
              ctx.beginPath()
              ctx.arc(xPos, pTop + 2.5, 2.5, 0, Math.PI * 2)
              ctx.fill()
            }
          }

          ctx.restore()
        },
      },
    }
  }, [])

  // Prepare full data series matrix for uPlot: [frequencies, series1, series2, ...]
  const fullPlotData = useMemo(() => {
    if (!frequencies || frequencies.length === 0) return [[], []]
    const matrix: (number | null)[][] = [frequencies]
    for (const s of series) {
      matrix.push(s.values)
    }
    return matrix
  }, [frequencies, series])

  // Initialize or Rebuild uPlot instance upon major scale/mode shifts
  useEffect(() => {
    if (!chartContainerRef.current) return
    const container = chartContainerRef.current
    const rect = container.getBoundingClientRect()
    const containerW = Math.floor(rect.width) || container.clientWidth || 800
    const containerH = Math.floor(rect.height) || container.clientHeight || 350

    const opts: uPlot.Options = {
      width: containerW,
      height: containerH,
      mode: 1,
      focus: { alpha: 0.3 },
      cursor: {
        drag: { setScale: false, x: false, y: false },
        points: { show: false },
      },
      legend: { show: false },
      scales: {
        x: {
          time: false,
          auto: false,
          distr: xScaleType === "log" ? 3 : 1,
          log: 10,
          range: (_u, _min, _max) => {
            const min = sliderMinRef.current
            const max = sliderMaxRef.current
            if (xScaleType === "log") {
              const safeMin = min > 0 ? min : 1.0
              const safeMax = max > safeMin ? max : safeMin * 10
              return [safeMin, safeMax]
            }
            return [min, max > min ? max : min + 10]
          },
        },
        y: {
          auto: autoscaleYRef.current,
          distr: yScaleType === "log" ? 3 : 1,
          log: 10,
          range: (u, min, max) => {
            if (!autoscaleYRef.current && manualYMaxRef.current != null) {
              const yMax = manualYMaxRef.current
              const yMin = manualYMinRef.current ?? 0
              if (yScaleType === "log") {
                const safeMin = yMin > 0 ? yMin : yMax * 1e-4
                return [safeMin, yMax]
              }
              return [yMin, yMax]
            }

            // Dynamically scan visible data in u.data for exact current maximum
            let curYMax = -Infinity
            let curYMin = Infinity

            for (let sIdx = 1; sIdx < u.data.length; sIdx++) {
              if (u.series[sIdx]?.show !== false) {
                const sData = u.data[sIdx] as (number | null)[] | undefined
                if (sData && sData.length > 0) {
                  for (let i = 0; i < sData.length; i++) {
                    const val = sData[i]
                    if (val != null && Number.isFinite(val) && val > 0) {
                      if (val > curYMax) curYMax = val
                      if (val < curYMin) curYMin = val
                    }
                  }
                }
              }
            }

            if (!Number.isFinite(curYMax) || curYMax <= 0) {
              curYMax = max > 0 && Number.isFinite(max) ? max : 1.0
            }
            if (!Number.isFinite(curYMin) || curYMin <= 0) {
              curYMin = min > 0 && Number.isFinite(min) ? min : 0
            }

            if (yScaleType === "log") {
              const floorDecade = Math.pow(10, Math.floor(Math.log10(Math.max(1e-8, curYMin))))
              const ceilDecade = Math.pow(10, Math.ceil(Math.log10(curYMax * 1.15)))
              const dynamicFloor = ceilDecade * 1e-4
              const minDecade = Math.max(floorDecade, dynamicFloor)
              return [minDecade, Math.max(minDecade * 10, ceilDecade)]
            }

            const minUpper = unitSuffix.includes("g") ? 0.005 : 0.05
            return [0, Math.max(minUpper, curYMax * 1.15)]
          },
        },
      },
      plugins: [tooltipPlugin(), annotationsPlugin()],
      series: [
        {}, // X axis (frequencies)
        ...series.map((s) => ({
          label: s.label,
          stroke: s.stroke,
          fill: s.fill,
          width: s.width ?? 0.75,
          show: s.show !== false,
        })),
      ],
      axes: [
        {
          label: xScaleType === "log" ? "Frequency (Hz — Log)" : "Frequency (Hz)",
          labelSize: 15,
          labelFont: "500 11px system-ui, sans-serif",
          font: "10px system-ui, sans-serif",
          stroke: isDark ? "#a1a1aa" : "#94a3b8",
          grid: { stroke: isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.05)", width: 1 },
          ticks: { stroke: isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(148, 163, 184, 0.45)", width: 1, size: 4 },
          gap: 6,
          size: 38,
          values: (_u: uPlot, ticks: number[]) =>
            ticks.map((t) => {
              if (t == null || !Number.isFinite(t)) return ""
              return t >= 1000 ? `${(t / 1000).toFixed(t % 1000 === 0 ? 0 : 1)}k` : `${t.toFixed(t < 10 && t % 1 !== 0 ? 1 : 0)}`
            }),
        },
        {
          label: `Amplitude (${unitSuffix})`,
          labelSize: 18,
          labelFont: "500 11px system-ui, sans-serif",
          font: "10px system-ui, sans-serif",
          stroke: isDark ? "#a1a1aa" : "#94a3b8",
          grid: { stroke: isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.05)", width: 1 },
          ticks: { stroke: isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(148, 163, 184, 0.45)", width: 1, size: 4 },
          gap: 6,
          size: 64,
        },
      ],
      hooks: {
        setSize: [(u) => syncPlotBounds(u)],
      },
    }

    container.innerHTML = ""
    const plot = new uPlot(opts, fullPlotData as any, container)
    uplotInstanceRef.current = plot
    syncPlotBounds(plot)

    if (sliderMaxRef.current > sliderMinRef.current) {
      plot.setScale("x", { min: sliderMinRef.current, max: sliderMaxRef.current })
    }

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width)
        const h = Math.floor(entry.contentRect.height)
        if (w > 0 && h > 0 && uplotInstanceRef.current) {
          uplotInstanceRef.current.setSize({ width: w, height: h })
          uplotInstanceRef.current.redraw()
          syncPlotBounds(uplotInstanceRef.current)
        }
      }
    })

    resizeObserver.observe(container)

    return () => {
      resizeObserver.disconnect()
      if (uplotInstanceRef.current) {
        uplotInstanceRef.current.destroy()
        uplotInstanceRef.current = null
      }
    }
  }, [xScaleType, yScaleType, unitSuffix, isDark, series.length])

  // In-Place Data Update Effect (Rapid, Zero Canvas Rebuild)
  useEffect(() => {
    const u = uplotInstanceRef.current
    if (!u || !fullPlotData || fullPlotData.length === 0) return

    const resetScales = autoscaleYRef.current || manualYMaxRef.current == null
    u.setData(fullPlotData as any, resetScales)

    if (sliderMaxRef.current > sliderMinRef.current) {
      u.setScale("x", { min: sliderMinRef.current, max: sliderMaxRef.current })
    }
    if (!autoscaleYRef.current && manualYMaxRef.current != null) {
      u.setScale("y", { min: manualYMinRef.current ?? 0, max: manualYMaxRef.current })
    }
    u.redraw()
  }, [fullPlotData])

  // In-Place X Scale Zoom Pan Sync
  useEffect(() => {
    const u = uplotInstanceRef.current
    if (!u) return
    const min = freqMin ?? 0
    const max = freqMax ?? 1000
    if (max > min) {
      u.setScale("x", { min, max })
      u.redraw()
    }
  }, [freqMin, freqMax])

  // In-Place Redraw for Live Annotations
  useEffect(() => {
    const u = uplotInstanceRef.current
    if (u) {
      u.redraw()
    }
  }, [dominantFreq, topPeaks, showDefects, faultBPFO, faultBPFI, faultBSF, faultFTF, harmonicOrdersCount])

  return (
    <div className={`relative w-full h-full min-h-[160px] overflow-hidden ${className}`}>
      <div ref={chartContainerRef} className="w-full h-full absolute inset-0" />
    </div>
  )
}

export default FftSpectrumChart
