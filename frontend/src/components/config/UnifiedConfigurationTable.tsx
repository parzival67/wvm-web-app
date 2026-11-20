import React, { useMemo, useState, useEffect, useCallback } from "react"
import {
  Plus,
  Edit2,
  Trash2,
  RefreshCw,
  MapPin,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Machine, MasterTable, api, SensorDeviceStatus } from "@/services/api"

interface UnifiedConfigurationTableProps {
  machines: Machine[]
  masterTables: MasterTable[]
  searchQuery: string
  onEditMachine: (m: Machine) => void
  onDeleteMachine: (id: number) => void
  onAddSensorForMachine: (machineId: number) => void
  onEditSensor: (s: MasterTable) => void
  onDeleteSensor: (id: number) => void
  onOpenAddMachine: () => void
  onOpenCalculatorForSensor?: (s: MasterTable) => void
}

export const UnifiedConfigurationTable: React.FC<UnifiedConfigurationTableProps> = ({
  machines,
  masterTables,
  searchQuery,
  onEditMachine,
  onDeleteMachine,
  onAddSensorForMachine,
  onEditSensor,
  onDeleteSensor,
  onOpenAddMachine,
}) => {
  const [statuses, setStatuses] = useState<Record<string, SensorDeviceStatus>>({})
  const [mqttConnected, setMqttConnected] = useState<boolean>(true)
  const [fetchingStatus, setFetchingStatus] = useState<boolean>(false)

  const fetchStatuses = useCallback(async () => {
    try {
      setFetchingStatus(true)
      const res = await api.getSensorStatuses(3600)
      if (res && res.statuses) {
        setStatuses(res.statuses)
        if (res.mqtt_connected !== undefined) {
          setMqttConnected(res.mqtt_connected)
        }
      }
    } catch (err) {
      console.error("Failed to fetch sensor statuses", err)
    } finally {
      setFetchingStatus(false)
    }
  }, [])

  useEffect(() => {
    fetchStatuses()
    // Poll every 30 seconds for effective, lightweight background updates
    const timer = setInterval(fetchStatuses, 30000)
    return () => clearInterval(timer)
  }, [fetchStatuses])

  const formatTimeAgo = (seconds: number | null): string => {
    if (seconds == null || isNaN(seconds)) return "Never seen"
    if (seconds < 10) return "just now"
    if (seconds < 60) return `${seconds}s ago`
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
    if (seconds < 86400) return `${(seconds / 3600).toFixed(1)}h ago`
    return `${Math.floor(seconds / 86400)}d ago`
  }

  // Map machine ID to list of its sensors
  const machineSensorsMap = useMemo(() => {
    const map = new Map<number, MasterTable[]>()
    machines.forEach((m) => map.set(m.id, []))
    masterTables.forEach((t) => {
      const list = map.get(t.machine_id)
      if (list) {
        list.push(t)
      } else {
        map.set(t.machine_id, [t])
      }
    })
    return map
  }, [machines, masterTables])

  // Filtered Machines based on search query
  const filteredMachines = useMemo(() => {
    if (!searchQuery) return machines

    const q = searchQuery.toLowerCase()
    return machines.filter((m) => {
      const machineMatches =
        (m.type && m.type.toLowerCase().includes(q)) ||
        (m.make && m.make.toLowerCase().includes(q)) ||
        (m.model && m.model.toLowerCase().includes(q)) ||
        (m.cnc_controller && m.cnc_controller.toLowerCase().includes(q)) ||
        (m.remarks && m.remarks.toLowerCase().includes(q)) ||
        String(m.id).includes(q)

      const sensors = machineSensorsMap.get(m.id) || []
      const sensorMatches = sensors.some(
        (s) =>
          (s.device_id && s.device_id.toLowerCase().includes(q)) ||
          (s.measurement_point && s.measurement_point.toLowerCase().includes(q))
      )

      return machineMatches || sensorMatches
    })
  }, [machines, searchQuery, machineSensorsMap])

  // Total mapped sensors count across currently filtered machines
  const totalSensorsCount = useMemo(() => {
    let count = 0
    filteredMachines.forEach((m) => {
      count += (machineSensorsMap.get(m.id) || []).length
    })
    return count
  }, [filteredMachines, machineSensorsMap])

  // Count online sensors among filtered machines
  const onlineSensorsCount = useMemo(() => {
    let count = 0
    filteredMachines.forEach((m) => {
      const sensors = machineSensorsMap.get(m.id) || []
      sensors.forEach((s) => {
        if (s.device_id && statuses[s.device_id]?.online) {
          count++
        }
      })
    })
    return count
  }, [filteredMachines, machineSensorsMap, statuses])

  return (
    <div className="rounded-lg border border-slate-200 dark:border-zinc-700 shadow-xs bg-card overflow-hidden w-full flex flex-col h-[calc(100vh-140px)] min-h-[460px]">
      {/* Scrollable Table Area: Dedicated flex-1 container */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden relative">
        <Table className="w-full table-fixed h-auto">
          <colgroup>
            <col className="w-[3.5%]" />
            <col className="w-[23.5%]" />
            <col className="w-[13%]" />
            <col className="w-[16%]" />
            <col className="w-[11%]" />
            <col className="w-[6.5%]" />
            <col className="w-[7.5%]" />
            <col className="w-[7.5%]" />
            <col className="w-[5.5%]" />
            <col className="w-[6%]" />
          </colgroup>
          <TableHeader className="bg-slate-100 dark:bg-zinc-800 border-b-2 border-slate-300 dark:border-zinc-700 sticky top-0 z-10">
            {/* Header Row 1 */}
            <TableRow className="hover:bg-transparent border-0">
              <TableHead
                rowSpan={2}
                className="text-center h-auto py-1 px-1 text-[11px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700 align-middle whitespace-nowrap leading-tight"
              >
                SN#
              </TableHead>
              <TableHead
                rowSpan={2}
                className="h-auto py-1 px-3 text-[11px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700 align-middle whitespace-nowrap leading-tight"
              >
                Model &amp; Machine Asset
              </TableHead>
              <TableHead
                rowSpan={2}
                className="h-auto py-1 px-3 text-[11px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700 align-middle whitespace-nowrap leading-tight"
              >
                Sensor Node
              </TableHead>
              <TableHead
                rowSpan={2}
                className="h-auto py-1 px-3 text-[11px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700 align-middle whitespace-nowrap leading-tight"
              >
                Measure Point
              </TableHead>
              <TableHead
                rowSpan={2}
                className="h-auto py-1 px-2.5 text-[11px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700 align-middle whitespace-nowrap leading-tight"
              >
                RPM / Hz
              </TableHead>
              <TableHead
                colSpan={4}
                className="h-auto py-1 px-2 text-[11px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-center border-b border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap leading-none"
              >
                Bearing Details
              </TableHead>
              <TableHead
                rowSpan={2}
                className="text-center h-auto py-1 px-1 text-[11px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider align-middle whitespace-nowrap leading-tight"
              >
                Actions
              </TableHead>
            </TableRow>

            {/* Header Row 2 (Bearing Details Sub-headers) */}
            <TableRow className="hover:bg-transparent border-0">
              <TableHead className="h-auto py-1 px-1.5 text-[10px] font-bold text-slate-600 dark:text-zinc-300 uppercase tracking-wider text-center border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap leading-none font-sans">
                Balls (N)
              </TableHead>
              <TableHead className="h-auto py-1 px-1.5 text-[10px] font-bold text-slate-600 dark:text-zinc-300 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap leading-none font-sans">
                Ball d (mm)
              </TableHead>
              <TableHead className="h-auto py-1 px-1.5 text-[10px] font-bold text-slate-600 dark:text-zinc-300 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap leading-none font-sans">
                Pitch D (mm)
              </TableHead>
              <TableHead className="h-auto py-1 px-1.5 text-[10px] font-bold text-slate-600 dark:text-zinc-300 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap leading-none font-sans">
                Angle θ (°)
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody className="[&_tr:last-child]:border-b [&_tr:last-child]:border-slate-200 dark:[&_tr:last-child]:border-zinc-700/70">
            {filteredMachines.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="h-28 text-center text-xs text-muted-foreground py-6 border-b border-slate-200 dark:border-zinc-700">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <span className="text-sm font-medium text-foreground">No machine or sensor configurations found</span>
                    <span className="text-xs text-muted-foreground">Get started by creating a machinery asset in the fleet.</span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onOpenAddMachine}
                      className="h-7 text-xs px-3 mt-1 rounded-md border-slate-200 dark:border-zinc-700 hover:bg-muted font-medium"
                    >
                      <Plus className="h-3 w-3 mr-1.5" /> Add Machine
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredMachines.map((machine, machineIdx) => {
                const sensors = machineSensorsMap.get(machine.id) || []
                const rowSpan = Math.max(sensors.length, 1)
                const modelInfo = [machine.make, machine.model].filter(Boolean).join(" ")

                if (sensors.length === 0) {
                  return (
                    <TableRow
                      key={machine.id}
                      className="group hover:bg-muted/30 text-xs transition-colors border-b border-slate-200 dark:border-zinc-700/70"
                    >
                      {/* 1. SN# */}
                      <TableCell className="py-1.5 px-2 text-center font-sans tabular-nums text-xs font-semibold text-muted-foreground border-r border-b border-slate-200 dark:border-zinc-700/70 align-middle bg-card whitespace-nowrap">
                        {machineIdx + 1}
                      </TableCell>

                      {/* 2. Model & Machine Asset */}
                      <TableCell className="py-1.5 px-3 border-r border-b border-slate-200 dark:border-zinc-700/70 align-top text-left bg-card whitespace-nowrap">
                        <div
                          className="flex flex-col gap-0.5 cursor-pointer group/mach"
                          onClick={() => onEditMachine(machine)}
                          title="Click to edit machine asset"
                        >
                          <div className="flex items-center justify-start gap-1.5 whitespace-nowrap">
                            <span className="font-bold text-foreground text-xs group-hover/mach:underline whitespace-nowrap">
                              {modelInfo || machine.type || "Machine"}
                            </span>
                            {modelInfo && machine.type ? (
                              <span className="text-[11px] text-muted-foreground font-sans whitespace-nowrap">
                                ({machine.type})
                              </span>
                            ) : null}
                          </div>
                          {machine.location && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground font-medium whitespace-nowrap">
                              <MapPin className="h-2.5 w-2.5 text-blue-500 shrink-0" />
                              {machine.location}
                            </span>
                          )}
                        </div>
                      </TableCell>

                      {/* 3 to 9. Placed immediately after Machine Asset Model: Map Sensor prompt spanning sensor & kinematics columns */}
                      <TableCell colSpan={7} className="py-1.5 px-3 align-middle bg-card border-r border-b border-slate-200 dark:border-zinc-700/70">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => onAddSensorForMachine(machine.id)}
                            title="Map Sensor to this Machine"
                            className="px-2.5 py-0.5 text-xs font-medium rounded-md text-primary hover:bg-primary/10 border border-primary/30 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                          >
                            <Plus className="h-3 w-3" /> Map Sensor
                          </button>
                          <span className="text-[11px] text-muted-foreground italic font-sans">
                            No sensors mapped yet
                          </span>
                        </div>
                      </TableCell>

                      {/* 10. Actions */}
                      <TableCell className="py-1.5 px-2 text-center align-middle whitespace-nowrap bg-card border-b border-slate-200 dark:border-zinc-700/70">
                        <div className="flex items-center justify-center gap-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onEditMachine(machine)}
                            title="Edit Machine Asset"
                            className="h-6 w-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                          >
                            <Edit2 className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteMachine(machine.id)}
                            title="Delete Machine Asset"
                            className="h-6 w-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                }

                return (
                  <React.Fragment key={machine.id}>
                    {sensors.map((sensor, sIdx) => {
                      return (
                        <TableRow
                          key={sensor.id}
                          className="group hover:bg-muted/30 text-xs transition-colors border-b border-slate-200 dark:border-zinc-700/70"
                        >
                          {/* Render SN# and Machine Name ONCE on the first sensor row with rowSpan */}
                          {sIdx === 0 && (
                            <>
                              <TableCell
                                rowSpan={rowSpan}
                                className="py-1.5 px-2 text-center font-sans tabular-nums text-xs font-semibold text-muted-foreground border-r border-b border-slate-200 dark:border-zinc-700/70 align-top bg-card whitespace-nowrap"
                              >
                                {machineIdx + 1}
                              </TableCell>
                              <TableCell
                                rowSpan={rowSpan}
                                className="py-1.5 px-3 border-r border-b border-slate-200 dark:border-zinc-700/70 align-top text-left bg-card whitespace-nowrap"
                              >
                                <div className="flex items-start justify-between gap-2 whitespace-nowrap">
                                  <div
                                    className="flex flex-col gap-0.5 cursor-pointer group/mach"
                                    onClick={() => onEditMachine(machine)}
                                    title="Click to edit machine asset"
                                  >
                                    <div className="flex items-center justify-start gap-1.5 whitespace-nowrap">
                                      <span className="font-bold text-foreground text-xs group-hover/mach:underline whitespace-nowrap">
                                        {modelInfo || machine.type || "Machine"}
                                      </span>
                                      {modelInfo && machine.type ? (
                                        <span className="text-[11px] text-muted-foreground font-sans whitespace-nowrap">
                                          ({machine.type})
                                        </span>
                                      ) : null}
                                    </div>
                                    {machine.location && (
                                      <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground font-medium whitespace-nowrap">
                                        <MapPin className="h-2.5 w-2.5 text-blue-500 shrink-0" />
                                        {machine.location}
                                      </span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onAddSensorForMachine(machine.id)}
                                    title="Map another sensor to this machine"
                                    className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors opacity-0 group-hover:opacity-100 cursor-pointer shrink-0 mt-0.5"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                              </TableCell>
                            </>
                          )}

                          {/* Starts directly from sensor details */}
                          {/* 3. Sensor Node - Live MQTT status dot */}
                          <TableCell className="py-1.5 px-3 whitespace-nowrap text-xs border-r border-b border-slate-200 dark:border-zinc-700/70">
                            {(() => {
                              const devId = sensor.device_id
                              const status = devId ? statuses[devId] : null
                              const isOnline = status ? Boolean(status.online) : false
                              const hasDevice = Boolean(devId)

                              return (
                                <span
                                  className="inline-flex items-center gap-1.5 font-semibold text-foreground cursor-pointer group/sensor whitespace-nowrap select-none"
                                  onClick={() => onEditSensor(sensor)}
                                  title="Click to edit sensor mapping"
                                >
                                  {/* Live MQTT Status Dot */}
                                  {!hasDevice ? (
                                    <span
                                      className="h-2 w-2 rounded-full border border-dashed border-slate-300 dark:border-zinc-600 shrink-0"
                                      title="No hardware sensor node mapped"
                                    />
                                  ) : isOnline ? (
                                    <span
                                      className="relative flex h-2 w-2 shrink-0 cursor-help"
                                      title={`Online · Reachable via MQTT${status?.last_seen_sec_ago != null ? ` · Last seen ${formatTimeAgo(status.last_seen_sec_ago)}` : ""}${status?.ip ? ` (${status.ip})` : ""}`}
                                    >
                                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                                    </span>
                                  ) : (
                                    <span
                                      className="relative flex h-2 w-2 shrink-0 cursor-help"
                                      title={
                                        status?.last_seen_sec_ago != null
                                          ? `Offline · Last seen ${formatTimeAgo(status.last_seen_sec_ago)} (Update window: ${Math.round((status.effective_interval_sec || 3600) / 60)}m)`
                                          : "Offline · Unreachable via MQTT"
                                      }
                                    >
                                      <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-zinc-600 border border-slate-400 dark:border-zinc-500"></span>
                                    </span>
                                  )}

                                  <span className="group-hover/sensor:underline font-mono font-semibold text-xs text-foreground tracking-tight whitespace-nowrap">
                                    {sensor.device_id || `Node #${sensor.id}`}
                                  </span>
                                </span>
                              )
                            })()}
                          </TableCell>

                          {/* 4. Measure Point */}
                          <TableCell className="py-1.5 px-3 text-foreground text-xs font-medium whitespace-nowrap border-r border-b border-slate-200 dark:border-zinc-700/70 font-sans">
                            <div>
                              {sensor.measurement_point || (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </div>
                            {sensor.location && (
                              <div className="text-[10px] text-muted-foreground font-normal truncate max-w-[170px]" title={sensor.location}>
                                📍 {sensor.location}
                              </div>
                            )}
                          </TableCell>

                          {/* 5. RPM / Hz */}
                          <TableCell className="py-1.5 px-3 whitespace-nowrap font-sans tabular-nums text-xs text-foreground border-r border-b border-slate-200 dark:border-zinc-700/70">
                            {sensor.rpm ? (
                              <span className="whitespace-nowrap inline-flex items-baseline gap-1">
                                <span className="font-semibold">{sensor.rpm}</span>
                                <span className="text-muted-foreground text-[10px]">RPM</span>
                                <span className="text-slate-300 dark:text-zinc-600 mx-1">/</span>
                                <span className="font-semibold">{((sensor.rpm) / 60).toFixed(1)}</span>
                                <span className="text-muted-foreground text-[10px]">Hz</span>
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>

                          {/* 6. Balls (N) - Noto Sans */}
                          <TableCell className="py-1.5 px-2.5 text-center font-sans tabular-nums text-xs font-semibold text-foreground whitespace-nowrap border-r border-b border-slate-200 dark:border-zinc-700/70">
                            {sensor.no_of_balls != null ? (
                              sensor.no_of_balls
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>

                          {/* 7. Ball d (mm) - Noto Sans */}
                          <TableCell className="py-1.5 px-2.5 text-right font-sans tabular-nums text-xs text-foreground whitespace-nowrap border-r border-b border-slate-200 dark:border-zinc-700/70">
                            {sensor.ball_circle_diameter != null ? (
                              <span>
                                <span className="font-medium">{sensor.ball_circle_diameter}</span>
                                <span className="text-muted-foreground text-[10.5px] ml-1 font-normal font-sans">mm</span>
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>

                          {/* 8. Pitch D (mm) - Noto Sans */}
                          <TableCell className="py-1.5 px-2.5 text-right font-sans tabular-nums text-xs text-foreground whitespace-nowrap border-r border-b border-slate-200 dark:border-zinc-700/70">
                            {sensor.pitch_circle_diameter != null ? (
                              <span>
                                <span className="font-medium">{sensor.pitch_circle_diameter}</span>
                                <span className="text-muted-foreground text-[10.5px] ml-1 font-normal font-sans">mm</span>
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>

                          {/* 9. Angle θ (°) - Noto Sans */}
                          <TableCell className="py-1.5 px-2.5 text-right whitespace-nowrap font-sans tabular-nums text-xs text-foreground border-r border-b border-slate-200 dark:border-zinc-700/70">
                            {sensor.angle != null ? (
                              <span>
                                <span className="font-medium">{sensor.angle}</span>
                                <span className="text-muted-foreground text-[10.5px] ml-0.5 font-normal font-sans">°</span>
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>

                          {/* 10. Actions */}
                          <TableCell className="py-1.5 px-2 text-center whitespace-nowrap border-b border-slate-200 dark:border-zinc-700/70">
                            <div className="flex items-center justify-center gap-1 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onEditSensor(sensor)}
                                title="Edit Sensor"
                                className="h-6 w-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                              >
                                <Edit2 className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteSensor(sensor.id)}
                                title="Delete Sensor"
                                className="h-6 w-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </React.Fragment>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Table Footer Summary Bar - Pinned cleanly at the bottom */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-slate-50 dark:bg-zinc-800/60 border-t border-slate-200 dark:border-zinc-700 text-xs text-muted-foreground">
        <div className="flex items-center gap-2.5">
          <span>
            <strong className="text-foreground font-semibold tabular-nums font-sans">{filteredMachines.length}</strong> {filteredMachines.length === 1 ? "machine asset" : "machine assets"}
          </span>
          <span className="text-slate-300 dark:text-zinc-600">·</span>
          <span>
            <strong className="text-foreground font-semibold tabular-nums font-sans">{totalSensorsCount}</strong> {totalSensorsCount === 1 ? "sensor checkpoint" : "sensor checkpoints"} mapped
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-sans">
          <div
            className="flex items-center gap-1.5 cursor-help"
            title={mqttConnected ? "MQTT broker is online and reachable" : "MQTT broker is offline"}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${mqttConnected ? "bg-emerald-500" : "bg-rose-500"}`} />
            <span className="text-muted-foreground">MQTT {mqttConnected ? "Connected" : "Disconnected"}</span>
          </div>

          <span className="text-slate-300 dark:text-zinc-600">·</span>

          <div className="flex items-center gap-2.5 font-medium">
            <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400" title="Reachable via MQTT in active reporting window">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span className="tabular-nums font-mono">{onlineSensorsCount}</span> Online
            </span>
            <span className="flex items-center gap-1 text-muted-foreground" title="Not seen in active reporting window">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-400 dark:bg-zinc-500" />
              <span className="tabular-nums font-mono">{Math.max(0, totalSensorsCount - onlineSensorsCount)}</span> Offline
            </span>
          </div>

          <button
            type="button"
            onClick={fetchStatuses}
            disabled={fetchingStatus}
            title="Refresh sensor MQTT statuses"
            className="ml-1 p-1 hover:bg-slate-200 dark:hover:bg-zinc-700 rounded transition-colors text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${fetchingStatus ? "animate-spin text-sky-500" : ""}`} />
          </button>
        </div>
      </div>
    </div>
  )
}
