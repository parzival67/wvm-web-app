import React, { useState, useEffect, useMemo, useCallback } from "react"
import {
  Activity,
  ChevronRight,
  Clock,
  Cpu,
  LayoutGrid,
  RefreshCw,
  Table as TableIcon,
  AlertTriangle,
  AlertCircle,
  Boxes,
} from "lucide-react"
import { Fleet3DView } from "@/components/fleet/Fleet3DView"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  api,
  FactoryOverviewResponse,
  InfrastructureStatusResponse,
  OverviewMachineItem,
  OverviewSensorItem,
  Machine,
  MasterTable,
} from "@/services/api"

interface FleetOverviewPageProps {
  machines: Machine[]
  masterTables: MasterTable[]
  onNavigateToConfig?: (machineId?: number) => void
  onNavigateToDiagnostics?: (machineId: number, checkpointId?: number) => void
  onOpenInfrastructure?: () => void
}

type ViewMode = "grid" | "table" | "3d"

export const FleetOverviewPage: React.FC<FleetOverviewPageProps> = ({
  machines: propMachines,
  masterTables: propMasterTables,
  onNavigateToConfig,
  onNavigateToDiagnostics,
  onOpenInfrastructure,
}) => {
  const [overview, setOverview] = useState<FactoryOverviewResponse | null>(null)
  const [infraStatus, setInfraStatus] = useState<InfrastructureStatusResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [viewMode, setViewMode] = useState<ViewMode>("3d")
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date())

  // Fetch live overview & edge infrastructure status
  const fetchFleetData = useCallback(async (isBackground = false) => {
    if (!isBackground) setRefreshing(true)
    try {
      const [overviewData, infraData] = await Promise.all([
        api.getOverview(),
        api.getInfrastructureStatus().catch(() => null),
      ])
      setOverview(overviewData)
      if (infraData) setInfraStatus(infraData)
      setLastUpdated(new Date())
    } catch (err) {
      console.error("Failed to fetch fleet overview:", err)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    fetchFleetData(false)
  }, [fetchFleetData])

  // Background auto-refresh (every 5 seconds)
  useEffect(() => {
    const timer = setInterval(() => {
      fetchFleetData(true)
    }, 5000)
    return () => clearInterval(timer)
  }, [fetchFleetData])

  // Combined machine list: prioritize overview.machines, fallback to propMachines
  const displayMachines: OverviewMachineItem[] = useMemo(() => {
    if (overview && overview.machines && overview.machines.length > 0) {
      return overview.machines
    }
    // Fallback if backend returned empty overview
    return propMachines.map((m) => {
      const machineSensors: OverviewSensorItem[] = propMasterTables
        .filter((s) => s.machine_id === m.id)
        .map((s) => ({
          master_id: s.id,
          device_id: s.device_id || null,
          measurement_point: s.measurement_point || `Point #${s.id}`,
          rpm: s.rpm || null,
          sensor_state: "DISCONNECTED",
          latest_checkpoint_id: null,
          latest_timestamp: null,
          parameters: [],
        }))
      const firstSensor = machineSensors[0]
      return {
        machine_id: m.id,
        machine_name: m.model || m.type || `Machine ${m.id}`,
        machine_state: "DISCONNECTED",
        make: m.make,
        model: m.model,
        type: m.type,
        latest_timestamp: null,
        parameters: [],
        latest_checkpoint_id: null,
        device_id: firstSensor?.device_id || null,
        measurement_point: firstSensor?.measurement_point || null,
        rpm: firstSensor?.rpm || null,
        sensors: machineSensors,
      }
    })
  }, [overview, propMachines, propMasterTables])

  // Helper for ISO state visual styling (optimized for crisp light and dark contrast)
  const getStateConfig = (state: string) => {
    switch (state) {
      case "OK":
        return {
          label: "Normal",
          border: "border-l-emerald-500",
          badgeBg:
            "bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50",
          dot: "bg-emerald-500",
        }
      case "WARNING":
        return {
          label: "Warning",
          border: "border-l-amber-500",
          badgeBg:
            "bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50",
          dot: "bg-amber-500",
        }
      case "CRITICAL":
        return {
          label: "Critical",
          border: "border-l-rose-500",
          badgeBg:
            "bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/50",
          dot: "bg-rose-500",
        }
      case "DISCONNECTED":
      default:
        return {
          label: "",
          border: "border-l-border",
          badgeBg: "",
          dot: "bg-muted-foreground/30",
        }
    }
  }

  // Format telemetry update datetime as dd.mm.yy then hh:mm:ss
  const formatDateTime = (ts?: string | null, fallback = "—") => {
    if (!ts) return fallback
    try {
      const d = new Date(ts)
      if (isNaN(d.getTime())) return ts
      const dd = String(d.getDate()).padStart(2, "0")
      const mm = String(d.getMonth() + 1).padStart(2, "0")
      const yy = String(d.getFullYear()).slice(-2)
      const hh = String(d.getHours()).padStart(2, "0")
      const min = String(d.getMinutes()).padStart(2, "0")
      const ss = String(d.getSeconds()).padStart(2, "0")
      return `${dd}.${mm}.${yy} ${hh}:${min}:${ss}`
    } catch {
      return ts
    }
  }

  return (
    <div
      className={`select-none font-sans ${
        viewMode === "3d" ? "w-full space-y-1.5 pt-1 px-1.5 pb-1" : "max-w-[1700px] mx-auto space-y-3 pt-2 px-1 pb-6"
      }`}
    >
      {/* Top Header Toolbar — Clean & Minimal */}
      <div
        className={`flex items-center justify-between gap-3 bg-card border border-border px-3 rounded-lg shadow-xs ${
          viewMode === "3d" ? "py-1.5" : "py-2.5"
        }`}
      >
        {/* Big Header Title */}
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground leading-none">
            Fleet Overview
          </h1>
        </div>

        {/* Right Section: Last Sync, MQTT Online, View Toggle & Refresh */}
        <div className="flex items-center gap-2">
          {/* Last Sync & Gateways Status in Header */}
          {(() => {
            const aggregators = infraStatus?.aggregators || []
            const onlineGws = aggregators.filter((g) => g.overall_status === "online" || g.http_online).length
            const totalGws = aggregators.length > 0 ? aggregators.length : 2
            const isBrokerDown = infraStatus?.broker?.status && infraStatus.broker.status !== "connected"
            const isDbDown = infraStatus?.database?.status && infraStatus.database.status !== "healthy"
            const hasError = isBrokerDown || isDbDown || (totalGws > 0 && onlineGws === 0)
            const hasWarning = !hasError && onlineGws < totalGws

            return (
              <button
                type="button"
                onClick={onOpenInfrastructure}
                className={`flex items-center gap-2 text-xs font-mono px-2.5 py-1 rounded border transition-colors cursor-pointer text-left ${
                  hasError
                    ? "bg-rose-500/10 border-rose-500/30 text-rose-400 hover:bg-rose-500/20"
                    : hasWarning
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20"
                    : "bg-muted/40 border-border text-muted-foreground hover:bg-muted/70"
                }`}
                title="View Edge Gateways & Infrastructure Status"
              >
                <span className="flex items-center gap-1.5 font-sans">
                  {hasError ? (
                    <AlertCircle className="h-3.5 w-3.5 text-rose-500 shrink-0 animate-pulse" />
                  ) : hasWarning ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 animate-pulse" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)] animate-pulse" />
                  )}
                  <span className="text-foreground font-medium text-[11px]">
                    Gateways {onlineGws}/{totalGws}
                  </span>
                </span>
                <span className="text-border">|</span>
                <span className="text-[11px]">Sync: {lastUpdated.toLocaleTimeString()}</span>
              </button>
            )
          })()}

          {/* View Mode Toggle */}
          <div className="flex items-center p-0.5 rounded bg-muted/60 border border-border">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setViewMode("grid")}
              className={`h-7 w-7 rounded-[3px] ${viewMode === "grid"
                ? "bg-background text-foreground shadow-2xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
                }`}
              title="Card Grid"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setViewMode("table")}
              className={`h-7 w-7 rounded-[3px] ${viewMode === "table"
                ? "bg-background text-foreground shadow-2xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
                }`}
              title="Table View"
            >
              <TableIcon className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setViewMode("3d")}
              className={`h-7 w-7 rounded-[3px] ${viewMode === "3d"
                ? "bg-background text-foreground shadow-2xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
                }`}
              title="3D Shopfloor View"
            >
              <Boxes className="h-3.5 w-3.5" />
            </Button>
          </div>

          {/* Manual Refresh */}
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => fetchFleetData(false)}
            disabled={refreshing}
            className="h-8 w-8 rounded-[3px] border-border"
            title="Refresh now"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-primary" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="py-20 text-center text-xs text-muted-foreground border rounded-lg bg-card shadow-xs">
          <RefreshCw className="h-5 w-5 mx-auto mb-2 animate-spin opacity-50" />
          Loading fleet telemetry...
        </div>
      ) : displayMachines.length === 0 ? (
        <div className="py-16 text-center text-xs text-muted-foreground border rounded-lg bg-card shadow-xs">
          <Cpu className="h-7 w-7 mx-auto mb-2 opacity-40 text-muted-foreground" />
          <p className="font-semibold text-foreground text-sm">No machines registered</p>
          <p className="text-xs text-muted-foreground mt-1">
            Register machine assets in Configuration Studio to view telemetry here.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onNavigateToConfig?.()}
            className="mt-3 h-7 text-xs px-3 rounded"
          >
            Open Configuration
          </Button>
        </div>
      ) : viewMode === "3d" ? (
        /* ================= 3D ISOMETRIC SHOPFLOOR VIEW ================= */
        <Fleet3DView
          machines={displayMachines}
          onNavigateToDiagnostics={onNavigateToDiagnostics}
          onNavigateToConfig={onNavigateToConfig}
        />
      ) : viewMode === "grid" ? (
        /* ================= MASONRY FLOW LAYOUT (Adaptive Natural Height for Variable Sensor Counts) ================= */
        <div className="columns-1 md:columns-2 xl:columns-3 2xl:columns-4 gap-3">
          {displayMachines.map((m) => {
            const machineStateCfg = getStateConfig(m.machine_state)
            const isOnline = m.machine_state !== "DISCONNECTED"
            const machineSensors = (m.sensors && m.sensors.length > 0)
              ? m.sensors
              : (m.device_id || m.measurement_point)
                ? [{
                  master_id: m.machine_id,
                  device_id: m.device_id,
                  measurement_point: m.measurement_point,
                  rpm: m.rpm,
                  sensor_state: m.machine_state,
                  latest_checkpoint_id: m.latest_checkpoint_id,
                  latest_timestamp: m.latest_timestamp,
                  parameters: m.parameters,
                }]
                : []

            return (
              <div
                key={m.machine_id}
                className={`break-inside-avoid w-full mb-3 flex flex-col justify-between rounded-lg border border-border bg-card shadow-xs hover:shadow-sm hover:border-border/80 transition-all overflow-hidden border-l-4 ${machineStateCfg.border}`}
              >
                {/* Compact Card Header */}
                <div className="p-2.5 px-3 border-b border-border/60 bg-muted/20 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-sm text-foreground truncate tracking-tight">
                        {m.machine_name}
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate font-medium mt-0.5">
                      {m.make ? `${m.make} ` : ""}
                      {m.type ? `• ${m.type}` : "Industrial Asset"}
                    </div>
                  </div>
                </div>

                {/* Inline Measurement Points & Primary KPI (Velocity RMS) */}
                <div className="flex-1 flex flex-col justify-center divide-y divide-border/50 py-0.5">
                  {machineSensors.length > 0 ? (
                    machineSensors.map((sensor) => {
                      const sStateCfg = getStateConfig(sensor.sensor_state)
                      const velRms = sensor.parameters.find(
                        (p) => p.internal_parameter_name === "velocity_rms"
                      )

                      return (
                        <div
                          key={sensor.master_id}
                          className="py-2 px-3 flex items-center justify-between gap-2 hover:bg-muted/20 transition-colors text-xs"
                        >
                          {/* Measurement point name with status indicator */}
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className={`h-2 w-2 rounded-full ${sStateCfg.dot} shrink-0`} />
                            <span
                              className="font-medium text-foreground truncate text-xs"
                              title={sensor.measurement_point || ""}
                            >
                              {sensor.measurement_point || `Point #${sensor.master_id}`}
                            </span>
                          </div>

                          {/* Inline Primary KPI: Velocity RMS + Diag Action */}
                          <div className="flex items-center gap-2 shrink-0">
                            {/* Primary KPI: Velocity RMS */}
                            <div className="flex items-baseline gap-1 font-mono text-xs">
                              <span className="text-[10px] text-muted-foreground font-sans">RMS:</span>
                              <span
                                className={`font-bold ${velRms?.parameter_state === "CRITICAL"
                                  ? "text-rose-600 dark:text-rose-400"
                                  : velRms?.parameter_state === "WARNING"
                                    ? "text-amber-600 dark:text-amber-400"
                                    : velRms?.parameter_state === "OK"
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-muted-foreground"
                                  }`}
                              >
                                {velRms ? `${velRms.parameter_value.toFixed(2)}` : "—"}
                              </span>
                              <span className="text-[9px] text-muted-foreground">mm/s</span>
                            </div>

                            {/* Direct diagnostics shortcut */}
                            {onNavigateToDiagnostics && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() =>
                                  onNavigateToDiagnostics(
                                    m.machine_id,
                                    sensor.latest_checkpoint_id || undefined
                                  )
                                }
                                className="h-5 w-5 rounded text-muted-foreground hover:text-primary"
                                title={`Inspect ${sensor.measurement_point || "sensor"}`}
                              >
                                <Activity className="h-3 w-3" />
                              </Button>
                            )}
                          </div>
                        </div>
                      )
                    })
                  ) : (
                    <div className="py-2.5 px-3 text-center text-xs text-muted-foreground">
                      No sensor checkpoints mapped
                    </div>
                  )}
                </div>

                {/* Compact Card Footer: Update Datetime */}
                <div className="px-3 py-1 bg-muted/20 border-t border-border/50 flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                  <div
                    className="flex items-center gap-1.5 truncate"
                    title={m.latest_timestamp ? `Last updated: ${m.latest_timestamp}` : "No telemetry recorded"}
                  >
                    <Clock className="h-2.5 w-2.5 text-muted-foreground/70 shrink-0" />
                    <span className="truncate">{formatDateTime(m.latest_timestamp, "No telemetry recorded")}</span>
                  </div>
                  <span className="opacity-70 text-[9px] shrink-0">
                    {machineSensors.length} {machineSensors.length === 1 ? "point" : "points"}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        /* ================= UNIFIED FLEET TELEMETRY TABLE VIEW ================= */
        <div className="rounded border border-border shadow-xs bg-card overflow-hidden w-full [&>div]:overflow-x-auto">
          <Table className="w-full table-fixed min-w-[1150px]">
            <colgroup>
              <col className="w-[2%]" />   {/* SN# */}
              <col className="w-[17%]" />  {/* Model & Machine Asset */}
              <col className="w-[14%]" />  {/* Sensor Node */}
              <col className="w-[14%]" />  {/* Measure Point */}
              <col className="w-[5%]" />   {/* Vel RMS */}
              <col className="w-[3%]" />   {/* Zone */}
              <col className="w-[4%]" /> {/* Peak */}
              <col className="w-[4%]" /> {/* P-P */}
              <col className="w-[4%]" /> {/* RMS */}
              <col className="w-[4%]" /> {/* Crest */}
              <col className="w-[4%]" />   {/* Kurtosis */}
              <col className="w-[11%]" />  {/* Updated */}
              <col className="w-[3%]" />   {/* Action Arrow */}
            </colgroup>
            <TableHeader className="bg-slate-100/95 dark:bg-zinc-800/95 border-b-2 border-slate-300 dark:border-zinc-700">
              {/* Header Row 1 */}
              <TableRow className="hover:bg-transparent border-0">
                <TableHead
                  rowSpan={2}
                  className="text-center h-auto py-1 px-1 text-[11px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700/60 align-middle whitespace-nowrap leading-tight"
                >
                  SN#
                </TableHead>
                <TableHead
                  rowSpan={2}
                  className="h-auto py-1 px-2.5 text-[11px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700/60 align-middle whitespace-nowrap leading-tight"
                >
                  Model &amp; Machine Asset
                </TableHead>
                <TableHead
                  rowSpan={2}
                  className="h-auto py-1 px-2.5 text-[11px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700/60 align-middle whitespace-nowrap leading-tight"
                >
                  Sensor Node
                </TableHead>
                <TableHead
                  rowSpan={2}
                  className="h-auto py-1 px-2.5 text-[11px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700/60 align-middle whitespace-nowrap leading-tight"
                >
                  Measure Point
                </TableHead>
                <TableHead
                  colSpan={2}
                  className="h-auto py-1 px-2 text-[10px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider text-center border-b border-r border-slate-300 dark:border-zinc-700 whitespace-nowrap leading-none"
                >
                  ISO 10816 Severity
                </TableHead>
                <TableHead
                  colSpan={5}
                  className="h-auto py-1 px-2 text-[10px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider text-center border-b border-r border-slate-300 dark:border-zinc-700 whitespace-nowrap leading-none"
                >
                  Acceleration Dynamics (g)
                </TableHead>
                <TableHead
                  rowSpan={2}
                  className="text-right h-auto py-1 px-2.5 text-[11px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700/60 align-middle whitespace-nowrap leading-tight"
                >
                  Updated
                </TableHead>
                <TableHead
                  rowSpan={2}
                  className="text-center h-auto py-1 px-1 align-middle whitespace-nowrap"
                >
                  <span className="sr-only">Inspect</span>
                </TableHead>
              </TableRow>

              {/* Header Row 2: Sub-headers */}
              <TableRow className="hover:bg-transparent border-0">
                <TableHead className="h-auto py-1 px-1.5 text-[10px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap leading-none">
                  RMS (mm/s)
                </TableHead>
                <TableHead className="h-auto py-1 px-1 text-[10px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-center border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap leading-none">
                  Zone
                </TableHead>
                <TableHead className="h-auto py-1 px-1 text-[10px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap leading-none">
                  Peak (g)
                </TableHead>
                <TableHead className="h-auto py-1 px-1 text-[10px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap leading-none">
                  P-P (g)
                </TableHead>
                <TableHead className="h-auto py-1 px-1 text-[10px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap leading-none">
                  RMS (g)
                </TableHead>
                <TableHead className="h-auto py-1 px-1 text-[10px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap leading-none">
                  Crest
                </TableHead>
                <TableHead className="h-auto py-1 px-1 text-[10px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap leading-none">
                  Kurtosis
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {displayMachines.map((m, machineIdx) => {
                const sensors =
                  m.sensors && m.sensors.length > 0
                    ? m.sensors
                    : m.device_id || m.measurement_point
                      ? [
                        {
                          master_id: m.machine_id,
                          device_id: m.device_id,
                          measurement_point: m.measurement_point,
                          rpm: m.rpm,
                          sensor_state: m.machine_state,
                          latest_checkpoint_id: m.latest_checkpoint_id,
                          latest_timestamp: m.latest_timestamp,
                          parameters: m.parameters,
                        },
                      ]
                      : []

                const rowSpan = Math.max(sensors.length, 1)
                const modelInfo = [m.make, m.model].filter(Boolean).join(" ")
                const isLastMachine = machineIdx === displayMachines.length - 1

                if (sensors.length === 0) {
                  return (
                    <TableRow
                      key={m.machine_id}
                      className={`group hover:bg-muted/20 text-xs transition-colors ${!isLastMachine ? "border-b border-border" : ""
                        }`}
                    >
                      <TableCell className="py-1.5 px-2 text-center font-mono text-xs font-semibold text-muted-foreground border-r border-border/50 align-middle bg-card whitespace-nowrap">
                        {machineIdx + 1}
                      </TableCell>
                      <TableCell className="py-1.5 px-3 border-r border-border/50 align-middle text-left bg-card whitespace-nowrap">
                        <div className="flex items-center justify-start gap-1.5 whitespace-nowrap">
                          <span className="font-bold text-foreground text-xs whitespace-nowrap">
                            {modelInfo || m.machine_name}
                          </span>
                          {m.type ? (
                            <span className="text-[11px] text-muted-foreground font-mono whitespace-nowrap">
                              ({m.type})
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell
                        colSpan={10}
                        className="py-1.5 px-3 align-middle bg-card border-r border-border/50 text-muted-foreground italic text-[11px]"
                      >
                        No sensors mapped yet
                      </TableCell>
                      <TableCell className="py-1.5 px-1 text-center align-middle whitespace-nowrap bg-card">
                        <span className="text-muted-foreground/40 text-xs">—</span>
                      </TableCell>
                    </TableRow>
                  )
                }

                return (
                  <React.Fragment key={m.machine_id}>
                    {sensors.map((sensor, sIdx) => {
                      const isLastSensorInMachine = sIdx === sensors.length - 1
                      const velRms = sensor.parameters?.find(
                        (p) => p.internal_parameter_name === "velocity_rms"
                      )
                      const accelPeak = sensor.parameters?.find(
                        (p) => p.internal_parameter_name === "accel_peak"
                      )
                      const accelP2p = sensor.parameters?.find(
                        (p) => p.internal_parameter_name === "accel_p2p"
                      )
                      const accelRms = sensor.parameters?.find(
                        (p) => p.internal_parameter_name === "accel_rms"
                      )
                      const crest = sensor.parameters?.find(
                        (p) => p.internal_parameter_name === "crest_factor"
                      )
                      const kurt = sensor.parameters?.find(
                        (p) => p.internal_parameter_name === "kurtosis"
                      )
                      const zone =
                        sensor.iso_zone ||
                        (velRms?.parameter_state === "CRITICAL"
                          ? "D"
                          : velRms?.parameter_state === "WARNING"
                            ? "C"
                            : velRms
                              ? "A/B"
                              : null)

                      return (
                        <TableRow
                          key={`${m.machine_id}-${sensor.master_id}-${sIdx}`}
                          className={`group hover:bg-muted/20 text-xs transition-colors ${isLastSensorInMachine
                            ? !isLastMachine
                              ? "border-b border-border"
                              : ""
                            : "border-b border-border/40"
                            }`}
                        >
                          {/* Render SN# and Machine Name ONCE on the first sensor row with rowSpan */}
                          {sIdx === 0 && (
                            <>
                              <TableCell
                                rowSpan={rowSpan}
                                className={`py-1.5 px-2 text-center font-mono text-xs font-semibold text-muted-foreground border-r border-border/50 bg-card whitespace-nowrap ${
                                  sensors.length > 1 ? "align-top" : "align-middle"
                                }`}
                              >
                                {machineIdx + 1}
                              </TableCell>
                              <TableCell
                                rowSpan={rowSpan}
                                className={`py-1.5 px-3 border-r border-border/50 text-left bg-card whitespace-nowrap ${
                                  sensors.length > 1 ? "align-top" : "align-middle"
                                }`}
                              >
                                <div className="flex items-center justify-start gap-1.5 whitespace-nowrap">
                                  <span className="font-bold text-foreground text-xs whitespace-nowrap">
                                    {modelInfo || m.machine_name}
                                  </span>
                                  {m.type ? (
                                    <span className="text-[11px] text-muted-foreground font-mono whitespace-nowrap">
                                      ({m.type})
                                    </span>
                                  ) : null}
                                </div>
                              </TableCell>
                            </>
                          )}

                          {/* Sensor Node */}
                          <TableCell className="py-1.5 px-3 whitespace-nowrap font-mono text-xs border-r border-border/50">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground whitespace-nowrap">
                              <span className="h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />
                              <span className="text-xs whitespace-nowrap truncate">
                                {sensor.device_id || `Node #${sensor.master_id}`}
                              </span>
                            </span>
                          </TableCell>

                          {/* Measure Point */}
                          <TableCell className="py-1.5 px-3 text-foreground text-xs font-medium whitespace-nowrap border-r border-border/50 truncate">
                            {sensor.measurement_point || "—"}
                          </TableCell>

                          {/* Vel RMS */}
                          <TableCell className="py-1.5 px-2.5 text-right font-mono text-xs border-r border-border/50 whitespace-nowrap">
                            {velRms?.parameter_value != null ? (
                              <span
                                className={`font-semibold ${velRms.parameter_state === "CRITICAL"
                                  ? "text-rose-600 dark:text-rose-400"
                                  : velRms.parameter_state === "WARNING"
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-emerald-600 dark:text-emerald-400"
                                  }`}
                              >
                                {velRms.parameter_value.toFixed(2)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground/40">—</span>
                            )}
                          </TableCell>

                          {/* ISO Zone */}
                          <TableCell className="py-1.5 px-1.5 text-center font-mono text-xs border-r border-border/50 whitespace-nowrap">
                            {zone ? (
                              <span
                                className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${zone === "D"
                                  ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                                  : zone === "C"
                                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                    : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  }`}
                              >
                                {zone}
                              </span>
                            ) : (
                              <span className="text-muted-foreground/40">—</span>
                            )}
                          </TableCell>

                          {/* Peak (g) */}
                          <TableCell className="py-1.5 px-2.5 text-right font-mono text-xs text-foreground border-r border-border/50 whitespace-nowrap">
                            {accelPeak?.parameter_value != null ? (
                              accelPeak.parameter_value.toFixed(2)
                            ) : (
                              <span className="text-muted-foreground/40">—</span>
                            )}
                          </TableCell>

                          {/* P-P (g) */}
                          <TableCell className="py-1.5 px-2.5 text-right font-mono text-xs text-foreground border-r border-border/50 whitespace-nowrap">
                            {accelP2p?.parameter_value != null ? (
                              accelP2p.parameter_value.toFixed(2)
                            ) : (
                              <span className="text-muted-foreground/40">—</span>
                            )}
                          </TableCell>

                          {/* Accel RMS (g) */}
                          <TableCell className="py-1.5 px-2.5 text-right font-mono text-xs text-foreground border-r border-border/50 whitespace-nowrap">
                            {accelRms?.parameter_value != null ? (
                              accelRms.parameter_value.toFixed(3)
                            ) : (
                              <span className="text-muted-foreground/40">—</span>
                            )}
                          </TableCell>

                          {/* Crest Factor */}
                          <TableCell className="py-1.5 px-2 text-right font-mono text-xs text-foreground border-r border-border/50 whitespace-nowrap">
                            {crest?.parameter_value != null ? (
                              crest.parameter_value.toFixed(2)
                            ) : (
                              <span className="text-muted-foreground/40">—</span>
                            )}
                          </TableCell>

                          {/* Kurtosis */}
                          <TableCell className="py-1.5 px-2 text-right font-mono text-xs border-r border-border/50 whitespace-nowrap">
                            {kurt?.parameter_value != null ? (
                              <span
                                className={
                                  kurt.parameter_state === "CRITICAL"
                                    ? "text-rose-600 dark:text-rose-400 font-semibold"
                                    : kurt.parameter_state === "WARNING"
                                      ? "text-amber-600 dark:text-amber-400 font-medium"
                                      : "text-foreground"
                                }
                              >
                                {kurt.parameter_value.toFixed(2)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground/40">—</span>
                            )}
                          </TableCell>

                          {/* Updated */}
                          <TableCell className="py-1.5 px-2.5 text-right font-mono text-[11px] text-muted-foreground border-r border-border/50 whitespace-nowrap">
                            {formatDateTime(
                              sensor.latest_timestamp || m.latest_timestamp,
                              "—"
                            )}
                          </TableCell>

                          {/* Action: Right Arrow */}
                          <TableCell className="py-1.5 px-1 text-center whitespace-nowrap">
                            {onNavigateToDiagnostics ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onNavigateToDiagnostics(
                                    m.machine_id,
                                    sensor.latest_checkpoint_id || undefined
                                  )
                                }
                                className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground/60 hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                                title={`Inspect ${sensor.measurement_point || "sensor"}`}
                              >
                                <ChevronRight className="h-4 w-4" />
                              </button>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </React.Fragment>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
