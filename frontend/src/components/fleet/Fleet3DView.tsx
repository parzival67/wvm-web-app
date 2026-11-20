import React, { useState, useEffect, useMemo, useRef, useCallback } from "react"
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Layers,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  X,
  Zap,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  OverviewMachineItem,
  OverviewSensorItem,
  OverviewParameter,
} from "@/services/api"
import { FLEET_3D_CONFIG as CONFIG } from "./Fleet3DConfig"

interface Fleet3DViewProps {
  machines: OverviewMachineItem[]
  onNavigateToDiagnostics?: (machineId: number, checkpointId?: number) => void
  onNavigateToConfig?: (machineId?: number) => void
}

interface PlacedMachine extends OverviewMachineItem {
  gridU: number
  gridV: number
  lineName: string
}

// Criticality ranking: Critical first, then Warning, then OK, then Disconnected
const CRITICALITY_ORDER: Record<string, number> = {
  CRITICAL: 1,
  WARNING: 2,
  OK: 3,
  DISCONNECTED: 4,
}

export const Fleet3DView: React.FC<Fleet3DViewProps> = ({
  machines,
  onNavigateToDiagnostics,
  onNavigateToConfig,
}) => {
  // Theme observer for dark / light platform colors
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === "undefined") return true
    return document.documentElement.classList.contains("dark")
  })

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains("dark"))
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    })
    return () => observer.disconnect()
  }, [])

  // Interaction, Selection & Filter State
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [statusFilter, setStatusFilter] = useState<string | null>(null)
  const [hoveredMachine, setHoveredMachine] = useState<string | null>(null)
  const [selectedMachine, setSelectedMachine] = useState<OverviewMachineItem | null>(null)
  const [collapsedSensors, setCollapsedSensors] = useState<Record<string | number, boolean>>({})

  const toggleSensorCollapse = (key: string | number) => {
    setCollapsedSensors((prev) => ({
      ...prev,
      [key]: !prev[key],
    }))
  }

  const isSensorCollapsed = (sensor: OverviewSensorItem, idx: number) => {
    const key = sensor.master_id ?? idx
    if (key in collapsedSensors) return collapsedSensors[key]
    // Default: sensors with parameters start open (false), sensors with NO parameters start collapsed (true)
    const hasParams = sensor.parameters && sensor.parameters.length > 0
    return !hasParams
  }

  // Zoom & Pan ViewBox State
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [zoomScale, setZoomScale] = useState<number>(1.0)
  const [viewBox, setViewBox] = useState({ x: 0, y: 0, w: 1200, h: 800 })
  const [isPanning, setIsPanning] = useState<boolean>(false)
  const panStartRef = useRef<{ clientX: number; clientY: number }>({ clientX: 0, clientY: 0 })
  const hasMovedRef = useRef<boolean>(false)

  // 3D Isometric Platform Geometry constants
  const rx = 70
  const ry = 35
  const h = 3.5
  const anchorY = CONFIG.machineHeight * (1 - CONFIG.machineAnchorYPercent)

  // Isometric projection math: (u, v) -> screen { x, y }
  const isoToScreen = useCallback((u: number, v: number) => {
    const x = CONFIG.originX + (u - v) * (CONFIG.tileWidth / 2)
    const y = CONFIG.originY + (u + v) * (CONFIG.tileHeight / 2)
    return { x, y }
  }, [])

  // Organize machines into lines / bays
  const linesData = useMemo(() => {
    if (!machines || machines.length === 0) return []

    const groups: Record<string, OverviewMachineItem[]> = {}
    machines.forEach((m) => {
      const lineKey = (m.type || m.make || "MAIN BAY").toUpperCase()
      if (!groups[lineKey]) groups[lineKey] = []
      groups[lineKey].push(m)
    })

    return Object.entries(groups).map(([name, groupMachines]) => {
      const counts = { OK: 0, WARNING: 0, CRITICAL: 0, DISCONNECTED: 0 }
      groupMachines.forEach((m) => {
        const s = m.machine_state || "DISCONNECTED"
        if (s in counts) {
          counts[s as keyof typeof counts]++
        }
      })
      return {
        name,
        machines: groupMachines,
        counts,
      }
    })
  }, [machines])

  // Placement in isometric grid with exact integer alignment
  const placedMachines = useMemo(() => {
    const list: PlacedMachine[] = []
    const spacing = Math.round(CONFIG.machineSpacing || 1)
    const lineGap = Math.round(CONFIG.lineGap || 2)
    const perRow = CONFIG.machinesPerRow || 8
    let currentU = 0

    linesData.forEach((line) => {
      const lineMachines = line.machines || []
      const rows = Math.ceil(lineMachines.length / perRow) || 1
      lineMachines.forEach((m, idx) => {
        const row = Math.floor(idx / perRow)
        const col = idx % perRow
        list.push({
          ...m,
          lineName: line.name,
          gridU: currentU + row * spacing,
          gridV: col * spacing,
        })
      })
      currentU += (rows - 1) * spacing + 1 + lineGap
    })
    return list
  }, [linesData])

  // Depth-sorted placed machines (Painter's algorithm: smaller U+V first, larger in front)
  const sortedPlacedMachines = useMemo(() => {
    return [...placedMachines].sort((a, b) => a.gridU + a.gridV - (b.gridU + b.gridV))
  }, [placedMachines])

  // Dynamic grid boundaries stretched outwards across the shopfloor
  const gridBounds = useMemo(() => {
    if (placedMachines.length === 0) {
      return { minU: -16, maxU: 16, minV: -16, maxV: 16 }
    }
    let minU = Infinity,
      maxU = -Infinity,
      minV = Infinity,
      maxV = -Infinity
    placedMachines.forEach((m) => {
      minU = Math.min(minU, m.gridU)
      maxU = Math.max(maxU, m.gridU)
      minV = Math.min(minV, m.gridV)
      maxV = Math.max(maxV, m.gridV)
    })
    const midU = (minU + maxU) / 2
    const midV = (minV + maxV) / 2
    // Stretch outward substantially so the shopfloor grid covers the screen at 100% zoom
    const spanU = Math.max(maxU - minU + 28, 32)
    const spanV = Math.max(maxV - minV + 28, 32)
    return {
      minU: Math.floor(midU - spanU / 2),
      maxU: Math.ceil(midU + spanU / 2),
      minV: Math.floor(midV - spanV / 2),
      maxV: Math.ceil(midV + spanV / 2),
    }
  }, [placedMachines])

  const gridUValues = useMemo(() => {
    const arr: number[] = []
    for (let u = gridBounds.minU; u <= gridBounds.maxU; u++) arr.push(u)
    return arr
  }, [gridBounds])

  const gridVValues = useMemo(() => {
    const arr: number[] = []
    for (let v = gridBounds.minV; v <= gridBounds.maxV; v++) arr.push(v)
    return arr
  }, [gridBounds])

  // Precise Machine and Platform Center Coordinates
  const getCellCenter = useCallback(
    (m: PlacedMachine) => {
      return isoToScreen(m.gridU + 0.5, m.gridV + 0.5)
    },
    [isoToScreen]
  )

  const getMachineX = useCallback(
    (m: PlacedMachine) => {
      const center = getCellCenter(m)
      return center.x - CONFIG.machineWidth / 2
    },
    [getCellCenter]
  )

  const getMachineY = useCallback(
    (m: PlacedMachine) => {
      const center = getCellCenter(m)
      return center.y - anchorY
    },
    [getCellCenter, anchorY]
  )

  // Helper for human-readable relative elapsed time (e.g. "2min ago", "just now")
  const getRelativeTime = (ts?: string | null) => {
    if (!ts) return ""
    try {
      const d = new Date(ts)
      if (isNaN(d.getTime())) return ""
      const diffSec = Math.floor((Date.now() - d.getTime()) / 1000)
      if (diffSec < 0 || diffSec < 45) return "just now"
      const diffMin = Math.floor(diffSec / 60)
      if (diffMin < 60) return `${diffMin}min ago`
      const diffHour = Math.floor(diffMin / 60)
      if (diffHour < 24) return `${diffHour}h ago`
      const diffDay = Math.floor(diffHour / 24)
      return `${diffDay}d ago`
    } catch {
      return ""
    }
  }

  // Helper to format ISO datetime: row 1 full datetime, row 2 relative elapsed
  const formatDateTime = (ts?: string | null) => {
    if (!ts) return { datetime: "—", relative: "" }
    try {
      const d = new Date(ts)
      if (isNaN(d.getTime())) return { datetime: "—", relative: "" }
      const pad = (n: number) => n.toString().padStart(2, "0")
      const yyyy = d.getFullYear()
      const mm = pad(d.getMonth() + 1)
      const dd = pad(d.getDate())
      const hh = pad(d.getHours())
      const min = pad(d.getMinutes())
      const ss = pad(d.getSeconds())
      const rel = getRelativeTime(ts)
      return {
        datetime: `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`,
        relative: rel ? `(${rel})` : "",
      }
    } catch {
      return { datetime: "—", relative: "" }
    }
  }

  // Tooltip geometry helpers
  const getTooltipWidth = (text: string) => {
    const charWidth = 7.4
    return Math.max(56, (text || "").length * charWidth + 20)
  }

  const shouldShowTooltip = (m: PlacedMachine) => {
    if (m.machine_state === "WARNING" || m.machine_state === "CRITICAL") return true
    return hoveredMachine === m.machine_name
  }

  // Soft, mild pastel stroke colors for tooltips and pins
  const getTooltipStroke = (state?: string) => {
    if (state === "CRITICAL") return "#fca5a5"    // Mild pastel rose
    if (state === "WARNING") return "#fde68a"     // Mild pastel amber
    if (state === "DISCONNECTED") return "#94a3b8" // Mild slate
    return isDark ? "rgba(148, 163, 184, 0.45)" : "rgba(15, 23, 42, 0.35)"
  }

  // 3D Platform Colors
  const getPlatformColors = (state?: string) => {
    const colors = isDark ? CONFIG.platformColorsDark : CONFIG.platformColorsLight
    const s = state || "OK"
    return colors[s] || colors["OK"]
  }

  // Camera Fitting - Defaulting to 100% zoom and centered on machines
  const fitView = useCallback(() => {
    if (placedMachines.length === 0) {
      setZoomScale(1.0)
      setViewBox({ x: 0, y: 0, w: 1200, h: 800 })
      return
    }

    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity
    placedMachines.forEach((m) => {
      const center = getCellCenter(m)
      minX = Math.min(minX, center.x - rx)
      minY = Math.min(minY, center.y - ry - 40)
      maxX = Math.max(maxX, center.x + rx)
      maxY = Math.max(maxY, center.y + ry + 20)
    })

    const pad = CONFIG.viewPadding || 75
    minX -= pad
    minY -= pad
    maxX += pad
    maxY += pad

    const bw = maxX - minX
    const bh = maxY - minY
    const ar = 1200 / 800
    let fitW: number
    if (bw / bh > ar) {
      fitW = bw
    } else {
      fitW = bh * ar
    }

    // Keep zoom at 100% (scale = 1.0, w = 1200, h = 800) by default,
    // only zooming out (scale < 1.0) if the fleet bounds exceed 1200x800
    const finalW = Math.max(1200, fitW)
    const finalH = finalW / ar
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2

    setViewBox({
      x: cx - finalW / 2,
      y: cy - finalH / 2,
      w: finalW,
      h: finalH,
    })
    setZoomScale(1200 / finalW)
  }, [placedMachines, getCellCenter, rx, ry])

  // Center view on a specific machine
  const centerOnMachine = useCallback(
    (m: PlacedMachine) => {
      const center = getCellCenter(m)
      setViewBox((prev) => ({
        ...prev,
        x: center.x - prev.w / 2,
        y: center.y - prev.h / 2,
      }))
    },
    [getCellCenter]
  )

  // Initial fit on mount
  useEffect(() => {
    const t = setTimeout(() => {
      fitView()
    }, 40)
    return () => clearTimeout(t)
  }, [fitView])

  // Interactive Zooming
  const zoomToScale = useCallback(
    (targetScale: number) => {
      const newScale = Math.max(0.3, Math.min(5.0, targetScale))
      const cx = viewBox.x + viewBox.w / 2
      const cy = viewBox.y + viewBox.h / 2
      const newW = 1200 / newScale
      const newH = 800 / newScale
      setViewBox({
        x: cx - newW / 2,
        y: cy - newH / 2,
        w: newW,
        h: newH,
      })
      setZoomScale(newScale)
    },
    [viewBox]
  )

  const handleWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    event.preventDefault()
    const svg = svgRef.current
    if (!svg) return

    const rect = svg.getBoundingClientRect()
    const mouseX = event.clientX - rect.left
    const mouseY = event.clientY - rect.top
    const svgMouseX = viewBox.x + (mouseX / rect.width) * viewBox.w
    const svgMouseY = viewBox.y + (mouseY / rect.height) * viewBox.h

    const zoomFactor = event.deltaY < 0 ? 1.15 : 1 / 1.15
    const newScale = Math.max(0.3, Math.min(5.0, zoomScale * zoomFactor))
    if (newScale === zoomScale) return

    const newW = 1200 / newScale
    const newH = 800 / newScale

    setViewBox({
      x: svgMouseX - (mouseX / rect.width) * newW,
      y: svgMouseY - (mouseY / rect.height) * newH,
      w: newW,
      h: newH,
    })
    setZoomScale(newScale)
  }

  // Interactive Panning
  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button === 0 || e.button === 1) {
      setIsPanning(true)
      hasMovedRef.current = false
      panStartRef.current = { clientX: e.clientX, clientY: e.clientY }
    }
  }

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isPanning) return
    const dx = e.clientX - panStartRef.current.clientX
    const dy = e.clientY - panStartRef.current.clientY
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      hasMovedRef.current = true
    }

    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()

    setViewBox((prev) => ({
      ...prev,
      x: prev.x - dx * (prev.w / rect.width),
      y: prev.y - dy * (prev.h / rect.height),
    }))

    panStartRef.current = { clientX: e.clientX, clientY: e.clientY }
  }

  const handleMouseUp = () => {
    setIsPanning(false)
  }

  // Status counts across all machines
  const totalStats = useMemo(() => {
    const stats = { total: machines.length, ok: 0, warning: 0, critical: 0, disconnected: 0 }
    machines.forEach((m) => {
      const s = m.machine_state || "DISCONNECTED"
      if (s === "OK") stats.ok++
      else if (s === "WARNING") stats.warning++
      else if (s === "CRITICAL") stats.critical++
      else stats.disconnected++
    })
    return stats
  }, [machines])

  // Filtered & Criticality-Ordered machines for the left panel table
  const sortedTableMachines = useMemo(() => {
    let list = [...machines]

    // 1. Filter by search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      list = list.filter(
        (m) =>
          m.machine_name.toLowerCase().includes(q) ||
          (m.make && m.make.toLowerCase().includes(q)) ||
          (m.sensors &&
            m.sensors.some(
              (s) =>
                s.measurement_point && s.measurement_point.toLowerCase().includes(q)
            ))
      )
    }

    // 2. Filter by KPI card click (statusFilter)
    if (statusFilter) {
      list = list.filter((m) => m.machine_state === statusFilter)
    }

    // 3. Strict ordering by criticality: CRITICAL (1) -> WARNING (2) -> OK (3) -> DISCONNECTED (4)
    list.sort((a, b) => {
      const rankA = CRITICALITY_ORDER[a.machine_state || "DISCONNECTED"] || 99
      const rankB = CRITICALITY_ORDER[b.machine_state || "DISCONNECTED"] || 99
      if (rankA !== rankB) return rankA - rankB
      return a.machine_name.localeCompare(b.machine_name)
    })

    return list
  }, [machines, searchQuery, statusFilter])

  return (
    <div className="flex flex-col lg:flex-row gap-2 w-full h-[calc(100vh-100px)] min-h-[560px] select-none font-sans">
      {/* CSS Floating Animation for Warning/Critical Chips */}
      <style>{`
        @keyframes floatSlow {
          0%, 100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-4px);
          }
        }
        .floating-chip {
          animation: floatSlow 2.4s ease-in-out infinite;
        }
      `}</style>

      {/* ======================================================== */}
      {/* 1. LEFT PANEL: COMPACT MINIMAL TELEMETRY TABLE (28%)     */}
      {/* ======================================================== */}
      <div className="w-full lg:w-[32%] xl:w-[28%] h-full bg-white dark:bg-card rounded-lg border border-slate-200 dark:border-border shadow-xs flex flex-col overflow-hidden shrink-0">
        {/* Header: Title & Refined Sleek KPI Filter Cards */}
        <div className="p-2 border-b border-slate-200 dark:border-border/70 flex flex-col gap-2 bg-slate-50/80 dark:bg-muted/15 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-primary shrink-0" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-foreground">
                Shopfloor Telemetry
              </h2>
            </div>
            <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-muted border border-slate-200 dark:border-border text-slate-600 dark:text-muted-foreground">
              {machines.length} assets
            </span>
          </div>

          {/* Cleaner, Minimal Flat Segmented KPI Bar */}
          <div className="grid grid-cols-4 gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-muted/40 border border-slate-200 dark:border-border/60">
            {/* 1. Total */}
            <button
              type="button"
              onClick={() => setStatusFilter(null)}
              className={`py-1 px-1.5 rounded transition-all flex items-center justify-between cursor-pointer ${
                statusFilter === null
                  ? "bg-white dark:bg-card text-slate-900 dark:text-foreground shadow-xs font-bold border border-slate-200 dark:border-border"
                  : "text-slate-500 dark:text-muted-foreground hover:text-slate-900 dark:hover:text-foreground hover:bg-white/60 dark:hover:bg-card/50"
              }`}
              title="Show all assets"
            >
              <span className="text-[10px] font-medium uppercase">All</span>
              <span className="font-mono text-xs font-black text-slate-900 dark:text-foreground">{totalStats.total}</span>
            </button>

            {/* 2. Normal */}
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "OK" ? null : "OK")}
              className={`py-1 px-1.5 rounded transition-all flex items-center justify-between cursor-pointer ${
                statusFilter === "OK"
                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-bold border border-emerald-300 dark:border-emerald-500/40 shadow-xs"
                  : "text-slate-500 dark:text-muted-foreground hover:text-emerald-700 hover:bg-emerald-50/60 dark:hover:bg-emerald-500/10"
              }`}
              title="Filter Normal assets"
            >
              <span className="text-[10px] font-medium uppercase flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                OK
              </span>
              <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                {totalStats.ok}
              </span>
            </button>

            {/* 3. Warn */}
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "WARNING" ? null : "WARNING")}
              className={`py-1 px-1.5 rounded transition-all flex items-center justify-between cursor-pointer ${
                statusFilter === "WARNING"
                  ? "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 font-bold border border-amber-300 dark:border-amber-500/40 shadow-xs"
                  : "text-slate-500 dark:text-muted-foreground hover:text-amber-700 hover:bg-amber-50/60 dark:hover:bg-amber-500/10"
              }`}
              title="Filter Warning assets"
            >
              <span className="text-[10px] font-medium uppercase flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
                Warn
              </span>
              <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400">
                {totalStats.warning}
              </span>
            </button>

            {/* 4. Crit */}
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "CRITICAL" ? null : "CRITICAL")}
              className={`py-1 px-1.5 rounded transition-all flex items-center justify-between cursor-pointer ${
                statusFilter === "CRITICAL"
                  ? "bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 font-bold border border-rose-300 dark:border-rose-500/40 shadow-xs ring-1 ring-rose-300 dark:ring-rose-500/40"
                  : "text-slate-500 dark:text-muted-foreground hover:text-rose-700 hover:bg-rose-50/60 dark:hover:bg-rose-500/10"
              }`}
              title="Filter Critical assets"
            >
              <span className="text-[10px] font-medium uppercase flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500 shrink-0 animate-pulse" />
                Crit
              </span>
              <span className="font-mono text-xs font-bold text-rose-700 dark:text-rose-400">
                {totalStats.critical}
              </span>
            </button>
          </div>

          {/* Quick Search */}
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 dark:text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search machine or sensor..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-7 pl-8 pr-7 text-xs bg-white dark:bg-card border-slate-200 dark:border-border text-slate-900 dark:text-foreground placeholder:text-slate-400 dark:placeholder:text-muted-foreground rounded"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:text-muted-foreground dark:hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Minimal High-Density Telemetry Table with Sensor-Merged Rows */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden border-t border-slate-200 dark:border-zinc-700/70 bg-white dark:bg-card">
          <table className="w-full border-collapse text-left text-xs font-sans bg-white dark:bg-card">
            <thead className="sticky top-0 bg-slate-100 dark:bg-muted/95 backdrop-blur-xs border-b border-slate-200 dark:border-zinc-700/80 z-10 text-[9px] uppercase font-bold text-slate-600 dark:text-muted-foreground whitespace-nowrap">
              <tr className="whitespace-nowrap leading-normal">
                <th className="py-1.5 px-2 w-[23%] text-left whitespace-nowrap border-r border-slate-200 dark:border-zinc-700/70">Asset</th>
                <th className="py-1.5 px-1.5 w-[25%] text-left whitespace-nowrap border-r border-slate-200 dark:border-zinc-700/70">Checkpoint</th>
                <th className="py-1.5 px-1.5 w-[16%] text-right whitespace-nowrap border-r border-slate-200 dark:border-zinc-700/70" title="Velocity RMS (ISO 10816)">RMS (mm/s)</th>
                <th className="py-1.5 px-1.5 w-[14%] text-right whitespace-nowrap border-r border-slate-200 dark:border-zinc-700/70" title="Acceleration Peak">Peak (g)</th>
                <th className="py-1.5 px-2 w-[22%] text-right whitespace-nowrap">Updated</th>
              </tr>
            </thead>
            <tbody className="font-mono bg-white dark:bg-card">
              {sortedTableMachines.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-muted-foreground font-sans">
                    No matching machines found
                  </td>
                </tr>
              ) : (
                sortedTableMachines.map((m, mIdx) => {
                  const state = m.machine_state || "DISCONNECTED"
                  const isSelected = selectedMachine?.machine_id === m.machine_id
                  const isHovered = hoveredMachine === m.machine_name
                  const sensors = m.sensors && m.sensors.length > 0 ? m.sensors : []
                  const rowSpan = Math.max(sensors.length, 1)

                  const dotColor =
                    state === "CRITICAL"
                      ? "bg-rose-500 animate-pulse shadow-[0_0_6px_rgba(244,63,94,0.8)]"
                      : state === "WARNING"
                      ? "bg-amber-500 shadow-[0_0_5px_rgba(245,158,11,0.6)]"
                      : state === "OK"
                      ? "bg-emerald-500"
                      : "bg-slate-400 dark:bg-muted-foreground/35"

                  const borderIndicator =
                    state === "CRITICAL"
                      ? "border-l-rose-500"
                      : state === "WARNING"
                      ? "border-l-amber-500"
                      : state === "OK"
                      ? "border-l-emerald-500"
                      : "border-l-slate-400 dark:border-l-muted-foreground/30"

                  const machineSpacer = mIdx > 0 ? (
                    <tr key={`spacer-${m.machine_id}`} className="h-1.5 bg-white dark:bg-card border-none select-none pointer-events-none">
                      <td colSpan={5} className="p-0 h-1.5 bg-white dark:bg-card border-none" />
                    </tr>
                  ) : null

                  if (sensors.length === 0) {
                    const dt = formatDateTime(m.latest_timestamp)
                    return (
                      <React.Fragment key={m.machine_id}>
                        {machineSpacer}
                        <tr
                          key={m.machine_id}
                          onMouseEnter={() => setHoveredMachine(m.machine_name)}
                          onMouseLeave={() => setHoveredMachine(null)}
                          onClick={() => {
                            setSelectedMachine(m)
                            const placed = placedMachines.find((p) => p.machine_id === m.machine_id)
                            if (placed) centerOnMachine(placed)
                          }}
                          className={`cursor-pointer transition-colors border-y border-slate-200 dark:border-zinc-700/80 ${
                            isSelected
                              ? "bg-primary/10 ring-1 ring-inset ring-primary/40"
                              : isHovered
                              ? "bg-slate-50 dark:bg-muted/40"
                              : "hover:bg-slate-50/70 dark:hover:bg-muted/20"
                          }`}
                        >
                          {/* Top-Left aligned asset info */}
                          <td
                            className={`py-2 px-2 align-top text-left border-l-[3px] ${borderIndicator} border-r border-slate-200 dark:border-zinc-700/70`}
                          >
                            <div className="flex items-start gap-1.5 min-w-0 text-left">
                              <span className={`h-2 w-2 rounded-full shrink-0 mt-0.5 ${dotColor}`} />
                              <div className="min-w-0 text-left">
                                <div className="text-[9px] uppercase font-bold text-slate-500 dark:text-muted-foreground tracking-wider leading-none mb-1 truncate text-left">
                                  {m.make || "ASSET"}
                                </div>
                                <div className="font-bold font-sans text-xs text-slate-900 dark:text-foreground truncate leading-tight text-left">
                                  {m.machine_name}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2 px-1.5 align-top text-slate-500 dark:text-muted-foreground italic text-xs text-left border-r border-slate-200 dark:border-zinc-700/70">
                            No sensors mapped
                          </td>
                          <td className="py-2 px-1.5 align-top text-right text-slate-400 dark:text-muted-foreground border-r border-slate-200 dark:border-zinc-700/70">—</td>
                          <td className="py-2 px-1.5 align-top text-right text-slate-400 dark:text-muted-foreground border-r border-slate-200 dark:border-zinc-700/70">—</td>
                          <td className="py-2 px-2 align-top text-right">
                            <div className="font-mono text-[9.5px] text-slate-600 dark:text-slate-300 leading-snug whitespace-nowrap">
                              {dt.datetime}
                            </div>
                            {dt.relative && (
                              <div className="font-mono text-[9px] text-teal-700 dark:text-cyan-400 font-bold leading-tight whitespace-nowrap">
                                {dt.relative}
                              </div>
                            )}
                          </td>
                        </tr>
                      </React.Fragment>
                    )
                  }

                  return (
                    <React.Fragment key={m.machine_id}>
                      {machineSpacer}
                      {sensors.map((sensor, sIdx) => {
                        const isFirst = sIdx === 0
                        const isLast = sIdx === sensors.length - 1
                        const velRms = sensor.parameters?.find(
                          (p) => p.internal_parameter_name === "velocity_rms"
                        )
                        const accelPeak = sensor.parameters?.find(
                          (p) => p.internal_parameter_name === "accel_peak"
                        )
                        const timestampStr =
                          sensor.latest_timestamp || m.latest_timestamp || velRms?.latest_update_time
                        const dt = formatDateTime(timestampStr)

                        return (
                          <tr
                            key={`${m.machine_id}-${sensor.master_id || sIdx}`}
                            onMouseEnter={() => setHoveredMachine(m.machine_name)}
                            onMouseLeave={() => setHoveredMachine(null)}
                            onClick={() => {
                              setSelectedMachine(m)
                              const placed = placedMachines.find((p) => p.machine_id === m.machine_id)
                              if (placed) centerOnMachine(placed)
                            }}
                            className={`cursor-pointer transition-colors ${
                              isFirst ? "border-t border-slate-200 dark:border-zinc-700/80" : ""
                            } ${
                              isLast ? "border-b border-slate-200 dark:border-zinc-700/80" : "border-b border-slate-200/60 dark:border-zinc-700/50"
                            } ${
                              isSelected
                                ? "bg-primary/10"
                                : isHovered
                                ? "bg-slate-50 dark:bg-muted/40"
                                : "hover:bg-slate-50/70 dark:hover:bg-muted/20"
                            }`}
                          >
                            {/* Merged Asset Cell with Machine Make & Name - ALIGNED TOP LEFT */}
                            {isFirst && (
                              <td
                                rowSpan={rowSpan}
                                className={`py-2 px-2 align-top text-left border-l-[3px] ${borderIndicator} border-r border-slate-200 dark:border-zinc-700/70 ${
                                  isSelected ? "bg-primary/10" : "bg-white dark:bg-card"
                                }`}
                              >
                                <div className="flex items-start gap-1.5 min-w-0 text-left">
                                  <span className={`h-2 w-2 rounded-full shrink-0 mt-0.5 ${dotColor}`} />
                                  <div className="min-w-0 text-left">
                                    <div className="text-[9px] uppercase font-bold text-slate-500 dark:text-muted-foreground tracking-wider leading-none mb-1 truncate text-left">
                                      {m.make || "ASSET"}
                                    </div>
                                    <div className="font-bold font-sans text-xs text-slate-900 dark:text-foreground truncate leading-tight text-left">
                                      {m.machine_name}
                                    </div>
                                  </div>
                                </div>
                              </td>
                            )}

                            {/* Sensor Checkpoint Name - Proportional compact font */}
                            <td className="py-2 px-1.5 align-top text-left border-r border-slate-200 dark:border-zinc-700/70">
                              <div
                                className="truncate text-[10px] font-sans font-medium text-slate-700 dark:text-muted-foreground leading-tight text-left"
                                title={sensor.measurement_point || ""}
                              >
                                {sensor.measurement_point || `Checkpoint #${sensor.master_id}`}
                              </div>
                            </td>

                            {/* Velocity RMS */}
                            <td className="py-2 px-1.5 align-top text-right border-r border-slate-200 dark:border-zinc-700/70">
                              <span
                                className={`font-bold font-mono text-xs ${
                                  velRms?.parameter_state === "CRITICAL"
                                    ? "text-rose-700 dark:text-rose-400"
                                    : velRms?.parameter_state === "WARNING"
                                    ? "text-amber-700 dark:text-amber-400"
                                    : velRms?.parameter_state === "OK"
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-slate-400 dark:text-muted-foreground"
                                }`}
                              >
                                {velRms && velRms.parameter_value != null
                                  ? velRms.parameter_value.toFixed(2)
                                  : "—"}
                              </span>
                            </td>

                            {/* Acceleration Peak */}
                            <td className="py-2 px-1.5 align-top text-right border-r border-slate-200 dark:border-zinc-700/70">
                              <span
                                className={`font-mono text-xs ${
                                  accelPeak?.parameter_state === "CRITICAL"
                                    ? "text-rose-700 dark:text-rose-400 font-bold"
                                    : accelPeak?.parameter_state === "WARNING"
                                    ? "text-amber-700 dark:text-amber-400 font-bold"
                                    : accelPeak?.parameter_state === "OK"
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-slate-400 dark:text-muted-foreground"
                                }`}
                              >
                                {accelPeak && accelPeak.parameter_value != null
                                  ? accelPeak.parameter_value.toFixed(2)
                                  : "—"}
                              </span>
                            </td>

                            {/* Full Datetime String - Row 1 datetime, Row 2 relative elapsed in vivid teal/cyan accent */}
                            <td className="py-2 px-2 align-top text-right">
                              <div className="font-mono text-[9.5px] text-slate-600 dark:text-slate-300 leading-snug whitespace-nowrap">
                                {dt.datetime}
                              </div>
                              {dt.relative && (
                                <div className="font-mono text-[9px] text-teal-700 dark:text-cyan-400 font-bold leading-tight whitespace-nowrap">
                                  {dt.relative}
                                </div>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </React.Fragment>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. RIGHT VIEWPORT: 3D ISOMETRIC SHOPFLOOR STAGE (68%)     */}
      {/* ======================================================== */}
      <div className="flex-1 h-full bg-white dark:bg-card rounded-lg border border-slate-200 dark:border-border shadow-xs flex flex-col overflow-hidden relative">
        <div className="w-full h-full relative overflow-hidden bg-slate-50 dark:bg-zinc-950/70">
          <svg
            ref={svgRef}
            viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full select-none cursor-grab active:cursor-grabbing outline-none"
          >
            <defs>
              {/* Blur filter for platform warning/critical glow */}
              <filter id="base-glow-filter" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feColorMatrix
                  type="matrix"
                  values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0"
                />
              </filter>
            </defs>

            {/* 1. FLOOR ISOMETRIC GRID LINES (Exact integer tile cells) */}
            <g
              stroke={isDark ? CONFIG.gridLineColorDark : CONFIG.gridLineColor}
              strokeWidth={CONFIG.gridLineWidth}
              fill="none"
            >
              {gridUValues.map((u) => {
                const p1 = isoToScreen(u, gridBounds.minV)
                const p2 = isoToScreen(u, gridBounds.maxV)
                return (
                  <line
                    key={`grid-u-${u}`}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                  />
                )
              })}
              {gridVValues.map((v) => {
                const p1 = isoToScreen(gridBounds.minU, v)
                const p2 = isoToScreen(gridBounds.maxU, v)
                return (
                  <line
                    key={`grid-v-${v}`}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                  />
                )
              })}
            </g>

            {/* 2. DEPTH-SORTED MACHINES & ISOMETRIC PLATFORMS */}
            {sortedPlacedMachines.map((machine) => {
              const isSelected = selectedMachine?.machine_id === machine.machine_id
              const isHovered = hoveredMachine === machine.machine_name
              const isAbnormal = machine.machine_state === "CRITICAL" || machine.machine_state === "WARNING"
              const pColors = getPlatformColors(machine.machine_state)

              const center = getCellCenter(machine)
              const centerX = center.x
              const centerY = center.y

              const mX = getMachineX(machine)
              const mY = getMachineY(machine)

              const scale = isHovered || isSelected ? CONFIG.hoverScale || 1.15 : 1.0

              return (
                <g
                  key={machine.machine_id}
                  onMouseEnter={() => setHoveredMachine(machine.machine_name)}
                  onMouseLeave={() => setHoveredMachine(null)}
                  onClick={(e) => {
                    if (!hasMovedRef.current) {
                      e.stopPropagation()
                      setSelectedMachine(machine)
                    }
                  }}
                  className="cursor-pointer"
                >
                  {/* Base 3D Left Side Wall - Seamless shaded facet (no cartoon outline) */}
                  <path
                    d={`M ${centerX - rx} ${centerY}
                        L ${centerX} ${centerY + ry}
                        L ${centerX} ${centerY + ry + h}
                        L ${centerX - rx} ${centerY + h}
                        Z`}
                    fill={pColors.sideLeft}
                  />

                  {/* Base 3D Right Side Wall - Seamless shaded facet (no cartoon outline) */}
                  <path
                    d={`M ${centerX} ${centerY + ry}
                        L ${centerX + rx} ${centerY}
                        L ${centerX + rx} ${centerY + h}
                        L ${centerX} ${centerY + ry + h}
                        Z`}
                    fill={pColors.sideRight}
                  />

                  {/* Base Top Face - Clean hairline perimeter */}
                  <polygon
                    points={`
                      ${centerX - rx},${centerY}
                      ${centerX},${centerY - ry}
                      ${centerX + rx},${centerY}
                      ${centerX},${centerY + ry}
                    `}
                    fill={pColors.top}
                    stroke={pColors.stroke}
                    strokeWidth={isHovered || isSelected ? 0.75 : 0.5}
                    strokeLinejoin="round"
                  />

                  {/* Machine SVG + Floating Tooltip Group */}
                  <g
                    style={{
                      transformOrigin: `${centerX}px ${centerY}px`,
                      transform: `scale(${scale})`,
                      transition: "transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1)",
                    }}
                  >
                    {/* Machine Isometric SVG sitting cleanly grounded on platform */}
                    <image
                      href="/mch.svg"
                      x={mX}
                      y={mY}
                      width={CONFIG.machineWidth}
                      height={CONFIG.machineHeight}
                      style={{
                        filter: (isDark ? CONFIG.stateFiltersDark : CONFIG.stateFiltersLight)?.[machine.machine_state] || CONFIG.stateFilters[machine.machine_state] || "none",
                      }}
                    />

                    {/* Minimal Floating Machine Badge - Clean, Modern, Downward Pointer */}
                    {shouldShowTooltip(machine) && (() => {
                      const th = 20
                      const r = 2.5 // Crisp lesser rounding
                      const caretW = 3.5 // Caret half-width
                      const caretH = 3.5 // Caret height pointing down
                      const text = machine.machine_name || ""
                      const top = mY - CONFIG.tooltipOffsetY - 8
                      const bottom = top + th

                      // Symmetric padding with char-width calculation
                      const w = Math.max(46, Math.round(text.length * 7.0) + 18)

                      const borderColor =
                        machine.machine_state === "CRITICAL"
                          ? isDark ? "rgba(244, 63, 94, 0.7)" : "rgba(244, 63, 94, 0.65)"
                          : machine.machine_state === "WARNING"
                          ? isDark ? "rgba(245, 158, 11, 0.7)" : "rgba(245, 158, 11, 0.65)"
                          : machine.machine_state === "OK"
                          ? isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(15, 23, 42, 0.15)"
                          : isDark ? "rgba(148, 163, 184, 0.3)" : "rgba(148, 163, 184, 0.4)"

                      const textColor =
                        machine.machine_state === "CRITICAL"
                          ? isDark ? "#fca5a5" : "#e11d48"
                          : machine.machine_state === "WARNING"
                          ? isDark ? "#fde68a" : "#b45309"
                          : machine.machine_state === "OK"
                          ? isDark ? "#f8fafc" : "#0f172a"
                          : isDark ? "#94a3b8" : "#64748b"

                      const cardBg = isDark ? "rgba(15, 23, 42, 0.94)" : "rgba(255, 255, 255, 0.98)"

                      return (
                        <g
                          className={isAbnormal ? "floating-chip" : undefined}
                          style={{ pointerEvents: "none" }}
                        >
                          {/* Seamless single path: crisp card with downward pointer */}
                          <path
                            d={`
                              M ${centerX - w / 2 + r} ${top}
                              H ${centerX + w / 2 - r}
                              A ${r} ${r} 0 0 1 ${centerX + w / 2} ${top + r}
                              V ${bottom - r}
                              A ${r} ${r} 0 0 1 ${centerX + w / 2 - r} ${bottom}
                              H ${centerX + caretW}
                              L ${centerX} ${bottom + caretH}
                              L ${centerX - caretW} ${bottom}
                              H ${centerX - w / 2 + r}
                              A ${r} ${r} 0 0 1 ${centerX - w / 2} ${bottom - r}
                              V ${top + r}
                              A ${r} ${r} 0 0 1 ${centerX - w / 2 + r} ${top}
                              Z
                            `}
                            fill={cardBg}
                            stroke={borderColor}
                            strokeWidth={1}
                            strokeLinejoin="round"
                            style={{
                              filter: isDark
                                ? "drop-shadow(0 2px 5px rgba(0, 0, 0, 0.45))"
                                : "drop-shadow(0 2px 4px rgba(15, 23, 42, 0.08))",
                            }}
                          />

                          {/* Machine Name - Exact Optical & Mathematical Centering */}
                          <text
                            x={centerX}
                            y={top + th / 2 - 0.75}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill={textColor}
                            fontSize={11}
                            fontWeight="600"
                            fontFamily="'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
                            letterSpacing="0.2px"
                          >
                            {text}
                          </text>
                        </g>
                      )
                    })()}
                  </g>
                </g>
              )
            })}
          </svg>

          {/* Floating Zoom & Fit HUD Controls */}
          <div className="absolute bottom-2 left-2 flex items-center gap-1 px-2 py-1 rounded-md bg-white/95 dark:bg-card/85 backdrop-blur-md border border-slate-200 dark:border-border shadow-sm z-10 select-none">
            <button
              type="button"
              onClick={() => zoomToScale(zoomScale / 1.25)}
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-muted text-slate-500 dark:text-muted-foreground hover:text-slate-900 dark:hover:text-foreground transition-colors"
              title="Zoom Out"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="text-xs font-mono font-bold text-slate-800 dark:text-foreground min-w-[42px] text-center">
              {Math.round(zoomScale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => zoomToScale(zoomScale * 1.25)}
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-muted text-slate-500 dark:text-muted-foreground hover:text-slate-900 dark:hover:text-foreground transition-colors"
              title="Zoom In"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <div className="w-px h-3.5 bg-slate-200 dark:bg-border mx-1" />
            <button
              type="button"
              onClick={fitView}
              className="px-2.5 py-1 rounded text-xs font-bold bg-primary/10 hover:bg-primary/20 text-primary transition-colors flex items-center gap-1.5"
              title="Fit All Machines"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Fit</span>
            </button>
          </div>

          {/* Floor Info / Legend Pill */}
          <div className="absolute top-2 right-2 flex items-center gap-3.5 px-3 py-1.5 rounded-md bg-white/95 dark:bg-card/85 backdrop-blur-md border border-slate-200 dark:border-border shadow-sm text-[11.5px] font-mono text-slate-700 dark:text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="font-semibold text-slate-700 dark:text-muted-foreground">Normal</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              <span className="font-semibold text-slate-700 dark:text-muted-foreground">Warning</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
              <span className="font-semibold text-slate-700 dark:text-muted-foreground">Critical</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-slate-400 dark:bg-slate-500" />
              <span className="font-semibold text-slate-700 dark:text-muted-foreground">Disconnected</span>
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 3. MACHINE DETAILS MODAL (Clean minimal table + analytics) */}
      {/* ======================================================== */}
      {selectedMachine && (
        <div
          className="fixed inset-0 bg-black/65 backdrop-blur-[2px] flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedMachine(null)}
        >
          <div
            className="bg-card text-card-foreground rounded-lg p-4 max-w-2xl w-full max-h-[85vh] overflow-hidden border border-border shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex justify-between items-start border-b border-border pb-2.5 mb-3">
              <div>
                <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider mb-0.5">
                  {selectedMachine.make || "INDUSTRIAL ASSET"}
                </div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-foreground">
                    {selectedMachine.machine_name}
                  </h2>
                  <span
                    className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border ${
                      selectedMachine.machine_state === "CRITICAL"
                        ? "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30"
                        : selectedMachine.machine_state === "WARNING"
                        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
                        : selectedMachine.machine_state === "OK"
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                        : "bg-muted text-muted-foreground border-border"
                    }`}
                  >
                    {selectedMachine.machine_state}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMachine(null)}
                className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body: Clean Minimal Table Listing All Sensor Values */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {(!selectedMachine.sensors || selectedMachine.sensors.length === 0) ? (
                <div className="text-center py-8 text-xs text-muted-foreground font-sans">
                  No telemetry checkpoints mapped to this machine.
                </div>
              ) : (
                selectedMachine.sensors.map((sensor, sIdx) => {
                  const sKey = sensor.master_id ?? sIdx
                  const isCollapsed = isSensorCollapsed(sensor, sIdx)
                  const sState = sensor.sensor_state || "DISCONNECTED"
                  const params = sensor.parameters || []
                  const totalParams = params.length
                  const okParams = params.filter(
                    (p) => !p.parameter_state || p.parameter_state === "OK"
                  ).length
                  const warnParams = params.filter(
                    (p) => p.parameter_state === "WARNING"
                  ).length
                  const critParams = params.filter(
                    (p) => p.parameter_state === "CRITICAL"
                  ).length

                  return (
                    <div
                      key={sKey}
                      className="rounded border border-border bg-muted/15 overflow-hidden transition-all"
                    >
                      {/* Checkpoint Header (Clickable & Collapsible) */}
                      <button
                        type="button"
                        onClick={() => toggleSensorCollapse(sKey)}
                        className="w-full px-3 py-2 bg-muted/30 hover:bg-muted/50 border-b border-border/60 flex items-center justify-between text-xs transition-colors cursor-pointer select-none text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <ChevronDown
                            className={`h-3.5 w-3.5 text-muted-foreground shrink-0 transition-transform duration-200 ${
                              isCollapsed ? "-rotate-90" : "rotate-0"
                            }`}
                          />
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${
                              sState === "CRITICAL"
                                ? "bg-rose-500 animate-pulse"
                                : sState === "WARNING"
                                ? "bg-amber-500"
                                : sState === "OK"
                                ? "bg-emerald-500"
                                : "bg-muted-foreground/30"
                            }`}
                          />
                          <span className="font-bold text-foreground truncate">
                            {sensor.measurement_point || `Point #${sensor.master_id}`}
                          </span>
                          {sensor.device_id && (
                            <span className="text-[10px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded shrink-0 hidden sm:inline-block">
                              {sensor.device_id}
                            </span>
                          )}
                        </div>

                        {/* Summary Pill & Timestamp */}
                        <div className="flex items-center gap-2 shrink-0 ml-2">
                          {totalParams > 0 ? (
                            <div className="flex items-center gap-1.5 text-[10px] font-medium font-sans">
                              {critParams > 0 ? (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 font-semibold">
                                  {okParams}/{totalParams} Good • {critParams} Crit
                                </span>
                              ) : warnParams > 0 ? (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold">
                                  {okParams}/{totalParams} Good • {warnParams} Warn
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold">
                                  {okParams}/{totalParams} Good
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[10px] font-sans text-muted-foreground/80 italic">
                              No data
                            </span>
                          )}

                          {sensor.latest_timestamp && (
                            <span className="text-[10px] font-mono text-muted-foreground hidden md:inline-block">
                              {new Date(sensor.latest_timestamp).toLocaleTimeString()}
                            </span>
                          )}
                        </div>
                      </button>

                      {/* Expandable Parameters Table */}
                      {!isCollapsed && (
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-left text-xs font-sans">
                            <thead className="bg-muted/40 text-[9px] uppercase font-bold text-muted-foreground border-b border-border/50">
                              <tr>
                                <th className="py-1 px-3">Parameter</th>
                                <th className="py-1 px-2 text-right">Value</th>
                                <th className="py-1 px-2 text-right">Warn</th>
                                <th className="py-1 px-2 text-right">Crit</th>
                                <th className="py-1 px-3 text-center">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/30 font-mono text-xs">
                              {params.length > 0 ? (
                                params.map((param) => {
                                  const pState = param.parameter_state || "OK"
                                  return (
                                    <tr key={param.internal_parameter_name} className="hover:bg-muted/30">
                                      <td className="py-1.5 px-3 font-sans font-medium text-foreground">
                                        {param.actual_parameter_name || param.internal_parameter_name}
                                      </td>
                                      <td className="py-1.5 px-2 text-right font-bold">
                                        <span
                                          className={
                                            pState === "CRITICAL"
                                              ? "text-rose-600 dark:text-rose-400"
                                              : pState === "WARNING"
                                              ? "text-amber-600 dark:text-amber-400"
                                              : pState === "OK"
                                              ? "text-emerald-600 dark:text-emerald-400"
                                              : "text-foreground"
                                          }
                                        >
                                          {param.parameter_value != null
                                            ? Number(param.parameter_value).toFixed(2)
                                            : "—"}
                                        </span>
                                        <span className="text-[9px] text-muted-foreground ml-1">
                                          {param.unit || ""}
                                        </span>
                                      </td>
                                      <td className="py-1.5 px-2 text-right text-muted-foreground text-[11px]">
                                        {param.warning_limit ?? "—"}
                                      </td>
                                      <td className="py-1.5 px-2 text-right text-muted-foreground text-[11px]">
                                        {param.critical_limit ?? "—"}
                                      </td>
                                      <td className="py-1.5 px-3 text-center font-sans">
                                        <span
                                          className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                            pState === "CRITICAL"
                                              ? "bg-rose-500/20 text-rose-500"
                                              : pState === "WARNING"
                                              ? "bg-amber-500/20 text-amber-500"
                                              : "bg-emerald-500/20 text-emerald-500"
                                          }`}
                                        >
                                          {pState}
                                        </span>
                                      </td>
                                    </tr>
                                  )
                                })
                              ) : (
                                <tr>
                                  <td colSpan={5} className="py-2.5 px-3 text-center text-xs text-muted-foreground italic font-sans">
                                    No parameter values recorded.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            {/* Modal Footer with Action Buttons */}
            <div className="border-t border-border pt-2.5 mt-2.5 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedMachine(null)}
                className="h-7 text-xs"
              >
                Close
              </Button>

              {/* Direct Button to move to the Analytics / Diagnostics Page */}
              {onNavigateToDiagnostics && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const firstCp = selectedMachine.sensors?.[0]?.latest_checkpoint_id
                    setSelectedMachine(null)
                    onNavigateToDiagnostics(selectedMachine.machine_id, firstCp || undefined)
                  }}
                  className="h-7 text-xs gap-1.5 font-semibold bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  <span>Open in Analytics</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
