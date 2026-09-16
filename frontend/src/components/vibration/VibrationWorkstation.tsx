import React, { useState, useEffect, useRef, useMemo, useCallback } from "react"
import uPlot from "uplot"
import "uplot/dist/uPlot.min.css"
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Download,
  Layers,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  api,
  Machine,
  MasterTable,
  CheckpointBrief,
  FftPlotResponse,
  TimeDomainPlotResponse,
  BearingDefectResults,
} from "@/services/api"

interface VibrationWorkstationProps {
  machines: Machine[]
  masterTables: MasterTable[]
  initialMachineId?: number
  initialCheckpointId?: number
  onNavigateToFleet?: () => void
}

type AnalysisMode = "fft" | "timedomain" | "defects"
type VibrationUnit = "accel" | "vel" | "disp"
type AxisType = "x" | "y" | "z"

interface KpiCardItem {
  label: string
  value: string
  unit: string
  color?: string
  badge?: string
  badgeClass?: string
  baseValue?: string | null
  subtext?: string
}

// Color Palette for Industrial Diagnostics
const THEME = {
  accent: "#06b6d4", // Industrial Cyan (Current Spectrum)
  baseline: "#f43f5e", // Rose Red (Baseline Spectrum)
  bpfo: "#ef4444", // Outer Race
  bpfi: "#f97316", // Inner Race
  bsf: "#3b82f6", // Ball Spin
  ftf: "#10b981", // Cage
  dominant: "#8b5cf6", // Purple
}

export const VibrationWorkstation: React.FC<VibrationWorkstationProps> = ({
  machines,
  masterTables,
  initialMachineId,
  initialCheckpointId,
  onNavigateToFleet,
}) => {
  // Cascading Selection State
  const [selectedMachineId, setSelectedMachineId] = useState<number | null>(
    initialMachineId ?? (machines.length > 0 ? machines[0].id : null)
  )
  const [selectedMasterId, setSelectedMasterId] = useState<number | null>(null)
  const [briefCheckpoints, setBriefCheckpoints] = useState<CheckpointBrief[]>([])
  const [activeCheckpointId, setActiveCheckpointId] = useState<number | null>(initialCheckpointId ?? null)

  // Diagnostics Controls
  const [mode, setMode] = useState<AnalysisMode>("fft")
  const [selectedAxis, setSelectedAxis] = useState<AxisType>("z")
  const [selectedUnit, setSelectedUnit] = useState<VibrationUnit>("vel")
  const [showBaseline, setShowBaseline] = useState<boolean>(false)
  const [showDefects, setShowDefects] = useState<boolean>(true)
  const [showDominant, setShowDominant] = useState<boolean>(true)
  const [isSettingBase, setIsSettingBase] = useState<boolean>(false)

  // Plot Data
  const [fftData, setFftData] = useState<FftPlotResponse | null>(null)
  const [baseFftData, setBaseFftData] = useState<FftPlotResponse | null>(null)
  const [timeData, setTimeData] = useState<TimeDomainPlotResponse | null>(null)
  const [baseTimeData, setBaseTimeData] = useState<TimeDomainPlotResponse | null>(null)
  const [defectResults, setDefectResults] = useState<BearingDefectResults | null>(null)

  // Loading / Error
  const [loading, setLoading] = useState<boolean>(false)
  const [baseLoading, setBaseLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  // Interactive Range Slider (Client-Side Instant Zoom)
  const [sliderMin, setSliderMin] = useState<number>(0)
  const [sliderMax, setSliderMax] = useState<number>(0)
  const sliderTrackRef = useRef<HTMLDivElement>(null)

  // uPlot DOM References
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const uplotInstanceRef = useRef<uPlot | null>(null)
  const tooltipElementRef = useRef<HTMLDivElement | null>(null)

  // Sensors for selected machine
  const availableSensors = useMemo(() => {
    if (!selectedMachineId) return []
    return masterTables.filter((m) => m.machine_id === selectedMachineId)
  }, [masterTables, selectedMachineId])

  // Automatically select first sensor when machine changes
  useEffect(() => {
    if (availableSensors.length > 0) {
      const exists = availableSensors.some((s) => s.id === selectedMasterId)
      if (!exists) {
        setSelectedMasterId(availableSensors[0].id)
      }
    } else {
      setSelectedMasterId(null)
    }
  }, [availableSensors, selectedMasterId])

  // Fetch Checkpoints Brief when sensor changes
  useEffect(() => {
    if (!selectedMasterId) {
      setBriefCheckpoints([])
      setActiveCheckpointId(null)
      return
    }

    let isMounted = true
    api.getCheckpointsBrief(selectedMasterId).then((briefs) => {
      if (!isMounted) return
      setBriefCheckpoints(briefs)
      if (briefs.length > 0) {
        setActiveCheckpointId((curr) => {
          if (initialCheckpointId && briefs.some((b) => b.id === initialCheckpointId)) {
            return initialCheckpointId
          }
          if (!curr || !briefs.some((b) => b.id === curr)) {
            return briefs[0].id
          }
          return curr
        })
      } else {
        setActiveCheckpointId(null)
      }
    })

    return () => {
      isMounted = false
    }
  }, [selectedMasterId, initialCheckpointId])

  // Fetch bearing defect metadata for machine
  useEffect(() => {
    if (!selectedMachineId) return
    api.getMachineDefects(selectedMachineId).then((defects) => {
      setDefectResults(defects)
    }).catch(() => {
      setDefectResults(null)
    })
  }, [selectedMachineId])

  // Active checkpoint object
  const currentBrief = useMemo(() => {
    return briefCheckpoints.find((b) => b.id === activeCheckpointId) || null
  }, [briefCheckpoints, activeCheckpointId])

  // Selected sensor metadata
  const currentSensor = useMemo(() => {
    return masterTables.find((s) => s.id === selectedMasterId) || null
  }, [masterTables, selectedMasterId])

  // Defect frequencies for the current sensor (normalized to handle both API naming styles)
  const currentDefectFreqs = useMemo(() => {
    const raw =
      fftData?.defect_frequencies ||
      defectResults?.results?.find((r) => r.master_table_id === selectedMasterId)?.defect_frequencies ||
      null

    if (!raw) return null

    const rpm =
      raw.shaft_speed_rpm ??
      currentSensor?.rpm ??
      (fftData?.rpm ?? null)

    const shaft_speed_hz =
      raw.shaft_freq_1x_hz ??
      raw.shaft_speed_hz ??
      (rpm ? rpm / 60 : undefined)

    const bpfo_orders = raw.outer_race_order ?? raw.bpfo_orders ?? undefined
    const bpfo_hz =
      raw.outer_race_hz ??
      raw.bpfo_hz ??
      (bpfo_orders != null && shaft_speed_hz != null ? bpfo_orders * shaft_speed_hz : undefined)

    const bpfi_orders = raw.inner_race_order ?? raw.bpfi_orders ?? undefined
    const bpfi_hz =
      raw.inner_race_hz ??
      raw.bpfi_hz ??
      (bpfi_orders != null && shaft_speed_hz != null ? bpfi_orders * shaft_speed_hz : undefined)

    const bsf_orders = raw.ball_spin_order ?? raw.bsf_orders ?? undefined
    const bsf_hz =
      raw.ball_spin_hz ??
      raw.bsf_hz ??
      (bsf_orders != null && shaft_speed_hz != null ? bsf_orders * shaft_speed_hz : undefined)

    const ftf_orders = raw.cage_defect_order ?? raw.ftf_orders ?? undefined
    const ftf_hz =
      raw.cage_defect_hz ??
      raw.ftf_hz ??
      (ftf_orders != null && shaft_speed_hz != null ? ftf_orders * shaft_speed_hz : undefined)

    return {
      shaft_speed_hz,
      shaft_speed_rpm: rpm,
      bpfo_hz,
      bpfo_orders,
      bpfi_hz,
      bpfi_orders,
      bsf_hz,
      bsf_orders,
      ftf_hz,
      ftf_orders,
    }
  }, [fftData, defectResults, selectedMasterId, currentSensor])

  // Primary Data Fetching Effect
  const fetchData = useCallback(async () => {
    if (!activeCheckpointId) return
    setLoading(true)
    setError(null)

    try {
      if (mode === "fft" || mode === "defects") {
        const res = await api.getFftPlot(activeCheckpointId, selectedAxis, 2500, 0, undefined, selectedUnit)
        setFftData(res)

        // Initialize slider range
        if (res.frequencies.length > 0) {
          setSliderMin(res.frequencies[0])
          setSliderMax(res.frequencies[res.frequencies.length - 1])
        }

        // Fetch Baseline if enabled
        if (showBaseline && selectedMasterId) {
          setBaseLoading(true)
          try {
            const baseRes = await api.getRecentBaseFftPlot(
              selectedMasterId,
              selectedAxis,
              2500,
              0,
              undefined,
              selectedUnit
            )
            setBaseFftData(baseRes)
          } catch {
            setBaseFftData(null)
          } finally {
            setBaseLoading(false)
          }
        } else {
          setBaseFftData(null)
        }
      } else if (mode === "timedomain") {
        const res = await api.getTimeDomainPlot(activeCheckpointId, selectedAxis, 2500)
        setTimeData(res)

        if (res.values.length > 0) {
          setSliderMin(0)
          setSliderMax(res.values.length / (res.sample_rate || 26666.666))
        }

        if (showBaseline && selectedMasterId) {
          setBaseLoading(true)
          try {
            const baseRes = await api.getRecentBaseTimeDomainPlot(selectedMasterId, selectedAxis, 2500)
            setBaseTimeData(baseRes)
          } catch {
            setBaseTimeData(null)
          } finally {
            setBaseLoading(false)
          }
        } else {
          setBaseTimeData(null)
        }
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || "Failed to load vibration telemetry")
    } finally {
      setLoading(false)
    }
  }, [activeCheckpointId, selectedAxis, selectedUnit, mode, showBaseline, selectedMasterId])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // Filtered Display Data based on Range Slider
  const chartSeriesData = useMemo(() => {
    if (mode === "fft" || mode === "defects") {
      if (!fftData || fftData.frequencies.length === 0) return null

      // Filter within range slider
      const indices: number[] = []
      fftData.frequencies.forEach((f, idx) => {
        if (f >= sliderMin && f <= sliderMax) {
          indices.push(idx)
        }
      })

      const xVals = indices.map((i) => fftData.frequencies[i])
      const yVals = indices.map((i) => fftData.magnitudes[i])

      const seriesArrays: number[][] = [xVals, yVals]

      // If baseline available, interpolate or match closest frequency
      if (showBaseline && baseFftData && baseFftData.frequencies.length > 0) {
        let bIdx = 0
        const yBaseVals = xVals.map((f) => {
          while (
            bIdx < baseFftData.frequencies.length - 1 &&
            Math.abs(baseFftData.frequencies[bIdx + 1] - f) < Math.abs(baseFftData.frequencies[bIdx] - f)
          ) {
            bIdx++
          }
          return baseFftData.magnitudes[bIdx] || 0
        })
        seriesArrays.push(yBaseVals)
      }

      return {
        x: xVals,
        y: yVals,
        series: seriesArrays,
        unitSuffix: selectedUnit === "vel" ? "mm/s" : selectedUnit === "disp" ? "µm" : "g",
      }
    } else {
      if (!timeData || timeData.values.length === 0) return null

      const sr = timeData.sample_rate || 26666.666
      const timeSecs = timeData.values.map((_, i) => i / sr)

      const indices: number[] = []
      timeSecs.forEach((t, idx) => {
        if (t >= sliderMin && t <= sliderMax) {
          indices.push(idx)
        }
      })

      const xVals = indices.map((i) => timeSecs[i])
      const yVals = indices.map((i) => timeData.values[i])
      const seriesArrays: number[][] = [xVals, yVals]

      if (showBaseline && baseTimeData && baseTimeData.values.length > 0) {
        const yBaseVals = indices.map((i) => baseTimeData.values[i] ?? 0)
        seriesArrays.push(yBaseVals)
      }

      return {
        x: xVals,
        y: yVals,
        series: seriesArrays,
        unitSuffix: "g",
      }
    }
  }, [mode, fftData, baseFftData, timeData, baseTimeData, sliderMin, sliderMax, showBaseline, selectedUnit])

  // Toggle Baseline Designation
  const handleToggleBaseline = async () => {
    if (!activeCheckpointId) return
    setIsSettingBase(true)
    try {
      const newStatus = !currentBrief?.is_base
      await api.setCheckpointBase(activeCheckpointId, newStatus)
      // Update local briefs
      setBriefCheckpoints((prev) =>
        prev.map((b) => ({
          ...b,
          is_base: b.id === activeCheckpointId ? newStatus : newStatus ? false : b.is_base,
        }))
      )
    } catch (err) {
      console.error("Failed to update baseline status:", err)
    } finally {
      setIsSettingBase(false)
    }
  }

  // Export CSV
  const handleExportCSV = () => {
    if (!chartSeriesData) return
    const headers =
      mode === "fft"
        ? ["frequency_hz", "magnitude", ...(showBaseline ? ["baseline_magnitude"] : [])]
        : ["time_seconds", "acceleration_g", ...(showBaseline ? ["baseline_g"] : [])]

    const rows: string[] = [headers.join(",")]
    const xVals = chartSeriesData.series[0]
    const yVals = chartSeriesData.series[1]
    const yBase = showBaseline ? chartSeriesData.series[2] : null

    for (let i = 0; i < xVals.length; i++) {
      const row = [xVals[i].toFixed(4), yVals[i].toFixed(6)]
      if (yBase) row.push(yBase[i].toFixed(6))
      rows.push(row.join(","))
    }

    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.setAttribute("download", `wvm_${mode}_cp${activeCheckpointId}_axis_${selectedAxis}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Range Slider Pointer Drag Handler
  const handleSliderDrag = (handle: "min" | "max") => (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault()
    if (!sliderTrackRef.current) return

    const trackRect = sliderTrackRef.current.getBoundingClientRect()
    const fullMin = mode === "fft" ? (fftData?.frequencies[0] ?? 0) : 0
    const fullMax =
      mode === "fft"
        ? (fftData?.frequencies[fftData.frequencies.length - 1] ?? 1)
        : (timeData?.values.length ?? 1) / (timeData?.sample_rate || 26666.666)
    const span = fullMax - fullMin || 1

    const onMove = (ev: MouseEvent | TouchEvent) => {
      const clientX = "touches" in ev ? ev.touches[0].clientX : ev.clientX
      const ratio = Math.max(0, Math.min(1, (clientX - trackRect.left) / trackRect.width))
      const val = fullMin + ratio * span

      if (handle === "min") {
        setSliderMin(Math.max(fullMin, Math.min(val, sliderMax - span * 0.02)))
      } else {
        setSliderMax(Math.min(fullMax, Math.max(val, sliderMin + span * 0.02)))
      }
    }

    const onUp = () => {
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
      window.removeEventListener("touchmove", onMove)
      window.removeEventListener("touchend", onUp)
    }

    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
    window.addEventListener("touchmove", onMove)
    window.addEventListener("touchend", onUp)
  }

  const handleResetSlider = () => {
    if (mode === "fft" && fftData && fftData.frequencies.length > 0) {
      setSliderMin(fftData.frequencies[0])
      setSliderMax(fftData.frequencies[fftData.frequencies.length - 1])
    } else if (mode === "timedomain" && timeData && timeData.values.length > 0) {
      setSliderMin(0)
      setSliderMax(timeData.values.length / (timeData.sample_rate || 26666.666))
    }
  }

  // uPlot Render & Lifecycle Effect
  useEffect(() => {
    if (!chartContainerRef.current || !chartSeriesData) return

    if (uplotInstanceRef.current) {
      uplotInstanceRef.current.destroy()
      uplotInstanceRef.current = null
    }

    // Floating Tooltip Plugin
    const tooltipPlugin = () => {
      return {
        hooks: {
          init: (u: uPlot) => {
            const tt = document.createElement("div")
            tt.className =
              "absolute hidden z-50 p-2.5 rounded-md border text-xs font-mono shadow-xl pointer-events-none transition-opacity duration-150 backdrop-blur-md bg-card/95 border-border text-foreground"
            u.root.appendChild(tt)
            tooltipElementRef.current = tt
          },
          setCursor: (u: uPlot) => {
            const { idx, left, top } = u.cursor
            const tt = tooltipElementRef.current
            if (!tt) return

            if (idx == null || idx < 0 || left == null || top == null || left < 0 || top < 0) {
              tt.style.display = "none"
              return
            }

            const xVal = u.data[0][idx]
            const yVal = u.data[1][idx]
            const yBase = showBaseline && u.data[2] ? u.data[2][idx] : null

            if (xVal == null || yVal == null) {
              tt.style.display = "none"
              return
            }

            const xLabel = mode === "fft" ? `${xVal.toFixed(2)} Hz` : `${xVal.toFixed(4)} s`
            const unit = chartSeriesData.unitSuffix

            let html = `
              <div class="font-bold text-foreground text-[11px] pb-1 border-b border-border/50 mb-1 flex items-center justify-between gap-3">
                <span>X: ${xLabel}</span>
                <span class="text-muted-foreground text-[10px]">Index: #${idx}</span>
              </div>
              <div class="flex items-center gap-2 text-cyan-500 font-semibold">
                <span class="h-2 w-2 rounded-full bg-cyan-500 inline-block"></span>
                <span>Current: ${yVal.toFixed(4)} ${unit}</span>
              </div>
            `

            if (yBase != null) {
              const diffPct = yBase !== 0 ? (((yVal - yBase) / yBase) * 100).toFixed(1) : "—"
              const diffColor = Number(diffPct) > 20 ? "text-rose-400" : "text-emerald-400"
              html += `
                <div class="flex items-center gap-2 text-rose-400 font-semibold mt-0.5">
                  <span class="h-2 w-2 rounded-full bg-rose-400 inline-block"></span>
                  <span>Baseline: ${yBase.toFixed(4)} ${unit}</span>
                </div>
                <div class="text-[10px] ${diffColor} mt-1 font-bold">
                  Δ vs Baseline: ${Number(diffPct) > 0 ? `+${diffPct}` : diffPct}%
                </div>
              `
            }

            tt.innerHTML = html
            tt.style.display = "block"
            tt.style.left = `${left + 16}px`
            tt.style.top = `${top + 12}px`
          },
        },
      }
    }

    // Annotation Lines Plugin (Dominant Frequency + Bearing Defects)
    const annotationsPlugin = () => {
      return {
        hooks: {
          draw: (u: uPlot) => {
            const { ctx } = u
            if (!ctx) return

            // 1. Dominant Frequency Line
            if (showDominant && fftData?.dominant_frequency_hz && mode === "fft") {
              const domFreq = fftData.dominant_frequency_hz
              const xPos = u.valToPos(domFreq, "x", true)
              if (xPos >= u.bbox.left && xPos <= u.bbox.left + u.bbox.width) {
                ctx.save()
                ctx.beginPath()
                ctx.setLineDash([5, 4])
                ctx.strokeStyle = THEME.dominant
                ctx.lineWidth = 1.5
                ctx.moveTo(xPos, u.bbox.top)
                ctx.lineTo(xPos, u.bbox.top + u.bbox.height)
                ctx.stroke()

                // Badge text
                ctx.fillStyle = THEME.dominant
                ctx.font = "bold 10px monospace"
                ctx.textAlign = "left"
                ctx.fillText(`1X Dominant (${domFreq} Hz)`, xPos + 4, u.bbox.top + 16)
                ctx.restore()
              }
            }

            // 2. Bearing Defect Lines (BPFO, BPFI, BSF, FTF)
            if (showDefects && currentDefectFreqs && mode === "fft") {
              const defectsList = [
                { key: "BPFO", freq: currentDefectFreqs.bpfo_hz, color: THEME.bpfo, label: "BPFO (Outer)" },
                { key: "BPFI", freq: currentDefectFreqs.bpfi_hz, color: THEME.bpfi, label: "BPFI (Inner)" },
                { key: "BSF", freq: currentDefectFreqs.bsf_hz, color: THEME.bsf, label: "BSF (Ball)" },
                { key: "FTF", freq: currentDefectFreqs.ftf_hz, color: THEME.ftf, label: "FTF (Cage)" },
              ]

              defectsList.forEach((item, idx) => {
                if (item.freq == null || isNaN(item.freq)) return
                const xPos = u.valToPos(item.freq, "x", true)
                if (xPos >= u.bbox.left && xPos <= u.bbox.left + u.bbox.width) {
                  ctx.save()
                  ctx.beginPath()
                  ctx.setLineDash([2, 3])
                  ctx.strokeStyle = item.color
                  ctx.lineWidth = 1.4
                  ctx.moveTo(xPos, u.bbox.top)
                  ctx.lineTo(xPos, u.bbox.top + u.bbox.height)
                  ctx.stroke()

                  ctx.fillStyle = item.color
                  ctx.font = "bold 9px monospace"
                  ctx.textAlign = "left"
                  ctx.fillText(`${item.key} (${item.freq.toFixed(1)} Hz)`, xPos + 4, u.bbox.top + 32 + idx * 13)
                  ctx.restore()
                }
              })
            }
          },
        },
      }
    }

    const opts: uPlot.Options = {
      width: chartContainerRef.current.offsetWidth || 800,
      height: 380,
      cursor: {
        drag: { x: false, y: false },
        sync: { key: "vibration_sync" },
      },
      scales: {
        x: { time: false },
        y: { auto: true },
      },
      plugins: [tooltipPlugin(), annotationsPlugin()],
      series: [
        {}, // X axis series
        {
          label: mode === "fft" ? "Current Spectrum" : "Waveform",
          stroke: THEME.accent,
          width: 1.6,
          fill: "rgba(6, 182, 212, 0.08)",
        },
        ...(showBaseline
          ? [
              {
                label: "Baseline Reference",
                stroke: THEME.baseline,
                width: 1.5,
                dash: [4, 3],
                fill: "rgba(244, 63, 94, 0.04)",
              },
            ]
          : []),
      ],
      axes: [
        {
          stroke: "#94a3b8",
          grid: { stroke: "rgba(148, 163, 184, 0.12)", width: 1 },
          ticks: { stroke: "rgba(148, 163, 184, 0.2)", width: 1 },
          values:
            mode === "fft"
              ? (_u, ticks) => ticks.map((t) => (t >= 1000 ? `${(t / 1000).toFixed(1)}k` : `${t.toFixed(0)} Hz`))
              : (_u, ticks) => ticks.map((t) => `${t.toFixed(3)}s`),
        },
        {
          stroke: "#94a3b8",
          grid: { stroke: "rgba(148, 163, 184, 0.12)", width: 1 },
          ticks: { stroke: "rgba(148, 163, 184, 0.2)", width: 1 },
          values: (_u, ticks) => ticks.map((t) => (t < 0.01 && t > 0 ? t.toExponential(1) : t.toFixed(3))),
        },
      ],
      legend: { show: false },
    }

    const plot = new uPlot(opts, chartSeriesData.series as any, chartContainerRef.current)
    uplotInstanceRef.current = plot

    // Resize Observer for fluid responsiveness
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0 && uplotInstanceRef.current) {
          uplotInstanceRef.current.setSize({
            width: entry.contentRect.width,
            height: 380,
          })
        }
      }
    })

    resizeObserver.observe(chartContainerRef.current)

    return () => {
      resizeObserver.disconnect()
      if (uplotInstanceRef.current) {
        uplotInstanceRef.current.destroy()
        uplotInstanceRef.current = null
      }
    }
  }, [chartSeriesData, showBaseline, showDefects, showDominant, currentDefectFreqs, mode, fftData])

  // Key KPI Cards Metrics
  const kpiMetrics: KpiCardItem[] = useMemo(() => {
    if (mode === "fft" && fftData) {
      const isoZone =
        fftData.rms > 4.5 ? "D" : fftData.rms > 2.8 ? "C" : fftData.rms > 1.4 ? "B" : "A"
      const zoneBadge =
        isoZone === "D"
          ? "bg-rose-500/10 text-rose-500 border-rose-500/20"
          : isoZone === "C"
          ? "bg-amber-500/10 text-amber-500 border-amber-500/20"
          : "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"

      return [
        {
          label: "RMS Vibration",
          value: fftData.rms.toFixed(3),
          unit: chartSeriesData?.unitSuffix || "mm/s",
          badge: `ISO Zone ${isoZone}`,
          badgeClass: zoneBadge,
          baseValue: baseFftData?.rms ? baseFftData.rms.toFixed(3) : null,
        },
        {
          label: "Dominant Frequency",
          value: fftData.dominant_frequency_hz ? `${fftData.dominant_frequency_hz.toFixed(1)}` : "—",
          unit: "Hz",
          color: "text-cyan-500",
          baseValue: baseFftData?.dominant_frequency_hz
            ? `${baseFftData.dominant_frequency_hz.toFixed(1)}`
            : null,
        },
        {
          label: "Dominant Peak Amp",
          value: fftData.dominant_amplitude ? fftData.dominant_amplitude.toFixed(4) : "—",
          unit: chartSeriesData?.unitSuffix || "mm/s",
          color: "text-purple-400",
          baseValue: baseFftData?.dominant_amplitude
            ? baseFftData.dominant_amplitude.toFixed(4)
            : null,
        },
        {
          label: "Machine Speed",
          value: fftData.rpm ? `${fftData.rpm.toFixed(0)}` : currentSensor?.rpm ? `${currentSensor.rpm.toFixed(0)}` : "—",
          unit: "RPM",
          subtext: fftData.rpm ? `1X = ${(fftData.rpm / 60).toFixed(1)} Hz` : undefined,
        },
      ]
    } else if (mode === "timedomain" && timeData) {
      return [
        {
          label: "Time-Domain RMS",
          value: timeData.rms != null ? timeData.rms.toFixed(4) : "—",
          unit: "g",
          baseValue: baseTimeData?.rms != null ? baseTimeData.rms.toFixed(4) : null,
        },
        {
          label: "Peak Acceleration",
          value: timeData.peak != null ? timeData.peak.toFixed(4) : "—",
          unit: "g",
          baseValue: baseTimeData?.peak != null ? baseTimeData.peak.toFixed(4) : null,
        },
        {
          label: "Peak-to-Peak",
          value: timeData.p2p != null ? timeData.p2p.toFixed(4) : "—",
          unit: "g",
          color: "text-amber-400",
        },
        {
          label: "Crest Factor / Kurtosis",
          value: `${timeData.crest_factor?.toFixed(2) ?? "—"} / ${timeData.kurtosis?.toFixed(2) ?? "—"}`,
          unit: "ratio",
          subtext:
            (timeData.kurtosis ?? 0) > 4.5
              ? "Impulsive impact detected"
              : "Normal gaussian distribution",
        },
      ]
    }
    return []
  }, [mode, fftData, baseFftData, timeData, baseTimeData, chartSeriesData, currentSensor])

  // Compute slider percentage
  const sliderPercentage = useMemo(() => {
    const fullMin = mode === "fft" ? (fftData?.frequencies[0] ?? 0) : 0
    const fullMax =
      mode === "fft"
        ? (fftData?.frequencies[fftData.frequencies.length - 1] ?? 1)
        : (timeData?.values.length ?? 1) / (timeData?.sample_rate || 26666.666)
    const span = fullMax - fullMin || 1

    const left = Math.max(0, Math.min(100, ((sliderMin - fullMin) / span) * 100))
    const right = Math.max(0, Math.min(100, 100 - ((sliderMax - fullMin) / span) * 100))
    return { left, right }
  }, [mode, fftData, timeData, sliderMin, sliderMax])

  return (
    <div className="flex flex-col gap-3 min-h-[calc(100vh-5rem)] pb-8 animate-in fade-in duration-300">
      {/* Top Workstation Bar */}
      <div className="bg-card border rounded-lg p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Machine Selector */}
          <div className="flex flex-col">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-mono">
              Asset Machine
            </span>
            <select
              value={selectedMachineId || ""}
              onChange={(e) => setSelectedMachineId(Number(e.target.value) || null)}
              className="mt-0.5 h-8 px-2.5 py-1 text-xs font-semibold rounded bg-muted/40 border text-foreground focus:outline-none focus:ring-1 focus:ring-cyan-500 cursor-pointer"
            >
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.model || m.type || `Machine #${m.id}`} {m.make ? `(${m.make})` : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Sensor / Point Selector */}
          <div className="flex flex-col">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-mono">
              Measurement Point
            </span>
            <select
              value={selectedMasterId || ""}
              onChange={(e) => setSelectedMasterId(Number(e.target.value) || null)}
              disabled={availableSensors.length === 0}
              className="mt-0.5 h-8 px-2.5 py-1 text-xs font-semibold rounded bg-muted/40 border text-foreground focus:outline-none focus:ring-1 focus:ring-cyan-500 cursor-pointer disabled:opacity-50"
            >
              {availableSensors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.measurement_point || `Point #${s.id}`} {s.device_id ? `[${s.device_id}]` : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Checkpoint Selector */}
          <div className="flex flex-col">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-mono">
              Telemetry Capture
            </span>
            <select
              value={activeCheckpointId || ""}
              onChange={(e) => setActiveCheckpointId(Number(e.target.value) || null)}
              disabled={briefCheckpoints.length === 0}
              className="mt-0.5 h-8 px-2.5 py-1 text-xs font-mono rounded bg-muted/40 border text-foreground focus:outline-none focus:ring-1 focus:ring-cyan-500 cursor-pointer disabled:opacity-50"
            >
              {briefCheckpoints.map((cp) => (
                <option key={cp.id} value={cp.id}>
                  #{cp.id} — {cp.start ? new Date(cp.start).toLocaleString() : "Live Buffer"}
                  {cp.is_base ? " [BASELINE]" : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Baseline Badge & Toggle */}
          {activeCheckpointId ? (
            <div className="flex items-center gap-1.5 self-end">
              <Button
                variant={currentBrief?.is_base ? "default" : "outline"}
                size="sm"
                onClick={handleToggleBaseline}
                disabled={isSettingBase}
                className={`h-8 text-xs font-semibold gap-1.5 rounded ${
                  currentBrief?.is_base
                    ? "bg-rose-600 hover:bg-rose-700 text-white shadow-xs shadow-rose-600/30"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Target className="h-3.5 w-3.5" />
                {currentBrief?.is_base ? "Baseline Active" : "Set as Baseline"}
              </Button>
            </div>
          ) : null}
        </div>

        {/* Action Controls Right */}
        <div className="flex items-center gap-2">
          {/* Refresh Button */}
          <Button
            variant="ghost"
            size="icon"
            onClick={fetchData}
            disabled={loading}
            className="h-8 w-8 rounded text-muted-foreground hover:text-foreground"
            title="Reload Spectrum Telemetry"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-cyan-500" : ""}`} />
          </Button>

          {/* Export CSV */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCSV}
            disabled={!chartSeriesData}
            className="h-8 text-xs gap-1.5 rounded"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>

          {onNavigateToFleet ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={onNavigateToFleet}
              className="h-8 text-xs gap-1 rounded"
            >
              Fleet Overview
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      </div>

      {/* KPI Metric Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {kpiMetrics.map((kpi, idx) => (
          <div
            key={idx}
            className="bg-card border rounded-lg p-3 shadow-xs relative overflow-hidden flex flex-col justify-between"
          >
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
              <span>{kpi.label}</span>
              {kpi.badge ? (
                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${kpi.badgeClass}`}>
                  {kpi.badge}
                </span>
              ) : null}
            </div>

            <div className="mt-1.5 flex items-baseline gap-1.5 font-mono">
              <span className={`text-xl font-black tracking-tight ${kpi.color || "text-foreground"}`}>
                {kpi.value}
              </span>
              <span className="text-xs font-medium text-muted-foreground">{kpi.unit}</span>
            </div>

            {kpi.baseValue ? (
              <div className="mt-1 flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground">
                <span className="text-rose-400 font-bold">Base: {kpi.baseValue}</span>
                {kpi.value !== "—" && (
                  <span className="text-muted-foreground">
                    (Δ:{" "}
                    {(
                      ((Number(kpi.value) - Number(kpi.baseValue)) / Number(kpi.baseValue)) *
                      100
                    ).toFixed(1)}
                    %)
                  </span>
                )}
              </div>
            ) : kpi.subtext ? (
              <div className="mt-1 text-[10px] text-muted-foreground truncate">{kpi.subtext}</div>
            ) : (
              <div className="mt-1 text-[10px] text-muted-foreground/60">Live measurement</div>
            )}
          </div>
        ))}
      </div>

      {/* Main Analysis Chart Card */}
      <div className="bg-card border rounded-lg p-4 shadow-xs flex flex-col gap-3">
        {/* Workstation Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b">
          {/* Mode Switcher */}
          <div className="flex items-center gap-1 bg-muted/40 p-0.5 rounded-md border">
            <button
              type="button"
              onClick={() => setMode("fft")}
              className={`px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                mode === "fft"
                  ? "bg-cyan-500 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              FFT Spectrum
            </button>
            <button
              type="button"
              onClick={() => setMode("timedomain")}
              className={`px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                mode === "timedomain"
                  ? "bg-cyan-500 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Waveform (Time)
            </button>
            <button
              type="button"
              onClick={() => setMode("defects")}
              className={`px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                mode === "defects"
                  ? "bg-cyan-500 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Defect Harmonics
            </button>
          </div>

          {/* Tri-Axial Selector */}
          <div className="flex items-center gap-1">
            <span className="text-[10px] font-mono font-bold uppercase text-muted-foreground mr-1">
              Axis:
            </span>
            {(["x", "y", "z"] as AxisType[]).map((ax) => (
              <button
                key={ax}
                type="button"
                onClick={() => setSelectedAxis(ax)}
                className={`w-7 h-7 rounded text-xs font-mono font-bold uppercase transition-colors cursor-pointer border ${
                  selectedAxis === ax
                    ? "bg-foreground text-background border-foreground font-black"
                    : "bg-muted/30 text-muted-foreground hover:text-foreground border-transparent"
                }`}
              >
                {ax}
              </button>
            ))}
          </div>

          {/* Engineering Units Selector (FFT Mode) */}
          {mode === "fft" || mode === "defects" ? (
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-mono font-bold uppercase text-muted-foreground mr-1">
                Unit:
              </span>
              <div className="flex items-center bg-muted/40 p-0.5 rounded border text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedUnit("vel")}
                  className={`px-2 py-0.5 rounded font-mono font-semibold transition-colors cursor-pointer ${
                    selectedUnit === "vel"
                      ? "bg-background text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  title="Velocity mm/s RMS (ISO 10816 Severity)"
                >
                  Velocity (mm/s)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedUnit("accel")}
                  className={`px-2 py-0.5 rounded font-mono font-semibold transition-colors cursor-pointer ${
                    selectedUnit === "accel"
                      ? "bg-background text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  title="Acceleration g Peak"
                >
                  Accel (g)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedUnit("disp")}
                  className={`px-2 py-0.5 rounded font-mono font-semibold transition-colors cursor-pointer ${
                    selectedUnit === "disp"
                      ? "bg-background text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  title="Displacement microns Peak-to-Peak"
                >
                  Disp (µm)
                </button>
              </div>
            </div>
          ) : null}

          {/* Overlays Toggle Buttons */}
          <div className="flex items-center gap-1.5">
            {/* Baseline Overlay Toggle */}
            <button
              type="button"
              onClick={() => setShowBaseline((prev) => !prev)}
              className={`px-2.5 py-1 rounded text-xs font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer ${
                showBaseline
                  ? "bg-rose-500/15 border-rose-500/40 text-rose-500"
                  : "bg-muted/20 border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  showBaseline ? "bg-rose-500 animate-pulse" : "bg-muted-foreground"
                }`}
              />
              Baseline Overlay
              {baseLoading && <RefreshCw className="h-3 w-3 animate-spin" />}
            </button>

            {/* Bearing Defect Harmonics Toggle */}
            {(mode === "fft" || mode === "defects") && (
              <button
                type="button"
                onClick={() => setShowDefects((prev) => !prev)}
                className={`px-2.5 py-1 rounded text-xs font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer ${
                  showDefects
                    ? "bg-purple-500/15 border-purple-500/40 text-purple-400"
                    : "bg-muted/20 border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                <Layers className="h-3 w-3" />
                Defect Lines
              </button>
            )}

            {/* Dominant Peak Marker Toggle */}
            {(mode === "fft" || mode === "defects") && (
              <button
                type="button"
                onClick={() => setShowDominant((prev) => !prev)}
                className={`px-2.5 py-1 rounded text-xs font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer ${
                  showDominant
                    ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-400"
                    : "bg-muted/20 border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                <Sparkles className="h-3 w-3" />
                Dominant Peak
              </button>
            )}
          </div>
        </div>

        {/* Canvas Plot Container */}
        <div className="relative min-h-[380px] w-full flex items-center justify-center">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-24 text-muted-foreground">
              <RefreshCw className="h-7 w-7 animate-spin text-cyan-500 opacity-80" />
              <span className="text-xs font-mono font-medium">Computing Fourier transform & waveforms...</span>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-center max-w-md">
              <AlertTriangle className="h-8 w-8 text-rose-500" />
              <span className="text-sm font-bold text-foreground">Spectrum Data Unavailable</span>
              <p className="text-xs text-muted-foreground">{error}</p>
              <Button variant="outline" size="sm" onClick={fetchData} className="mt-2 text-xs rounded">
                Retry Query
              </Button>
            </div>
          ) : !chartSeriesData || chartSeriesData.x.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-24 text-muted-foreground text-center">
              <Activity className="h-8 w-8 opacity-30 text-cyan-500" />
              <span className="text-sm font-bold text-foreground">No Telemetry Buffers</span>
              <p className="text-xs text-muted-foreground">
                No waveform chunk recorded for Checkpoint #{activeCheckpointId} on {selectedAxis.toUpperCase()} axis.
              </p>
            </div>
          ) : (
            <div ref={chartContainerRef} className="w-full h-[380px]" />
          )}
        </div>

        {/* Dual-Handle Client-Side Range Zoom Scrub Bar */}
        {chartSeriesData && (
          <div className="pt-2 border-t flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
              <div className="flex items-center gap-2">
                <span className="font-bold text-foreground">Band Zoom:</span>
                <span>
                  {sliderMin.toFixed(1)} — {sliderMax.toFixed(1)}{" "}
                  {mode === "fft" ? "Hz" : "s"}
                </span>
              </div>
              <button
                type="button"
                onClick={handleResetSlider}
                className="text-[10px] font-semibold text-cyan-500 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Full Range
              </button>
            </div>

            {/* Range Slider Track */}
            <div
              ref={sliderTrackRef}
              className="relative h-4 bg-muted/50 rounded cursor-ew-resize overflow-hidden"
            >
              {/* Active Selection Fill */}
              <div
                className="absolute top-0 bottom-0 bg-cyan-500/25 border-x border-cyan-500"
                style={{
                  left: `${sliderPercentage.left}%`,
                  right: `${sliderPercentage.right}%`,
                }}
              />

              {/* Left Handle */}
              <div
                onMouseDown={handleSliderDrag("min")}
                onTouchStart={handleSliderDrag("min")}
                className="absolute top-0 bottom-0 w-3 bg-cyan-500 rounded-l cursor-ew-resize flex items-center justify-center hover:bg-cyan-400 transition-colors shadow-sm"
                style={{ left: `calc(${sliderPercentage.left}% - 6px)` }}
              >
                <span className="h-2 w-0.5 bg-white/80 rounded" />
              </div>

              {/* Right Handle */}
              <div
                onMouseDown={handleSliderDrag("max")}
                onTouchStart={handleSliderDrag("max")}
                className="absolute top-0 bottom-0 w-3 bg-cyan-500 rounded-r cursor-ew-resize flex items-center justify-center hover:bg-cyan-400 transition-colors shadow-sm"
                style={{ right: `calc(${sliderPercentage.right}% - 6px)` }}
              >
                <span className="h-2 w-0.5 bg-white/80 rounded" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bearing Defect Harmonics Matrix (When Mode === 'defects' or Defect Frequencies are loaded) */}
      {currentDefectFreqs && (
        <div className="bg-card border rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b mb-3">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-cyan-500" />
              <h3 className="font-bold text-xs uppercase tracking-wider text-foreground">
                Bearing Defect Frequencies (ISO 15243 Kinematics)
              </h3>
            </div>
            <span className="text-xs font-mono text-muted-foreground">
              Shaft Speed:{" "}
              {currentDefectFreqs.shaft_speed_hz != null && !isNaN(currentDefectFreqs.shaft_speed_hz)
                ? `${currentDefectFreqs.shaft_speed_hz.toFixed(1)} Hz`
                : "—"}{" "}
              {currentDefectFreqs.shaft_speed_rpm != null && !isNaN(currentDefectFreqs.shaft_speed_rpm)
                ? `(${currentDefectFreqs.shaft_speed_rpm.toFixed(0)} RPM)`
                : ""}
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {/* BPFO */}
            <div className="border rounded-md p-2.5 bg-muted/20 border-rose-500/20">
              <div className="flex items-center justify-between text-xs font-bold text-rose-500 font-mono">
                <span>BPFO</span>
                <span className="text-[10px] font-medium text-muted-foreground">Outer Race</span>
              </div>
              <div className="mt-1 flex items-baseline gap-1 font-mono">
                <span className="text-lg font-black text-foreground">
                  {currentDefectFreqs.bpfo_hz != null && !isNaN(currentDefectFreqs.bpfo_hz)
                    ? currentDefectFreqs.bpfo_hz.toFixed(1)
                    : "—"}
                </span>
                <span className="text-xs text-muted-foreground">Hz</span>
              </div>
              <div className="text-[10px] font-mono text-muted-foreground mt-0.5">
                {currentDefectFreqs.bpfo_orders != null && !isNaN(currentDefectFreqs.bpfo_orders)
                  ? `${currentDefectFreqs.bpfo_orders.toFixed(2)}X Shaft Order`
                  : "Order: —"}
              </div>
            </div>

            {/* BPFI */}
            <div className="border rounded-md p-2.5 bg-muted/20 border-orange-500/20">
              <div className="flex items-center justify-between text-xs font-bold text-orange-500 font-mono">
                <span>BPFI</span>
                <span className="text-[10px] font-medium text-muted-foreground">Inner Race</span>
              </div>
              <div className="mt-1 flex items-baseline gap-1 font-mono">
                <span className="text-lg font-black text-foreground">
                  {currentDefectFreqs.bpfi_hz != null && !isNaN(currentDefectFreqs.bpfi_hz)
                    ? currentDefectFreqs.bpfi_hz.toFixed(1)
                    : "—"}
                </span>
                <span className="text-xs text-muted-foreground">Hz</span>
              </div>
              <div className="text-[10px] font-mono text-muted-foreground mt-0.5">
                {currentDefectFreqs.bpfi_orders != null && !isNaN(currentDefectFreqs.bpfi_orders)
                  ? `${currentDefectFreqs.bpfi_orders.toFixed(2)}X Shaft Order`
                  : "Order: —"}
              </div>
            </div>

            {/* BSF */}
            <div className="border rounded-md p-2.5 bg-muted/20 border-blue-500/20">
              <div className="flex items-center justify-between text-xs font-bold text-blue-500 font-mono">
                <span>BSF</span>
                <span className="text-[10px] font-medium text-muted-foreground">Ball Spin</span>
              </div>
              <div className="mt-1 flex items-baseline gap-1 font-mono">
                <span className="text-lg font-black text-foreground">
                  {currentDefectFreqs.bsf_hz != null && !isNaN(currentDefectFreqs.bsf_hz)
                    ? currentDefectFreqs.bsf_hz.toFixed(1)
                    : "—"}
                </span>
                <span className="text-xs text-muted-foreground">Hz</span>
              </div>
              <div className="text-[10px] font-mono text-muted-foreground mt-0.5">
                {currentDefectFreqs.bsf_orders != null && !isNaN(currentDefectFreqs.bsf_orders)
                  ? `${currentDefectFreqs.bsf_orders.toFixed(2)}X Shaft Order`
                  : "Order: —"}
              </div>
            </div>

            {/* FTF */}
            <div className="border rounded-md p-2.5 bg-muted/20 border-emerald-500/20">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-500 font-mono">
                <span>FTF</span>
                <span className="text-[10px] font-medium text-muted-foreground">Cage / Train</span>
              </div>
              <div className="mt-1 flex items-baseline gap-1 font-mono">
                <span className="text-lg font-black text-foreground">
                  {currentDefectFreqs.ftf_hz != null && !isNaN(currentDefectFreqs.ftf_hz)
                    ? currentDefectFreqs.ftf_hz.toFixed(1)
                    : "—"}
                </span>
                <span className="text-xs text-muted-foreground">Hz</span>
              </div>
              <div className="text-[10px] font-mono text-muted-foreground mt-0.5">
                {currentDefectFreqs.ftf_orders != null && !isNaN(currentDefectFreqs.ftf_orders)
                  ? `${currentDefectFreqs.ftf_orders.toFixed(2)}X Shaft Order`
                  : "Order: —"}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
