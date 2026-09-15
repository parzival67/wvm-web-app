import React, { useMemo } from "react"
import {
  Plus,
  Edit2,
  Trash2,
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
import { Machine, MasterTable } from "@/services/api"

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

  return (
    <div className="rounded border border-border shadow-xs bg-card overflow-hidden w-full [&>div]:overflow-x-hidden">
      <Table className="w-full table-fixed">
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
        <TableHeader className="bg-slate-100/95 dark:bg-zinc-800/95 border-b-2 border-slate-300 dark:border-zinc-700">
          {/* Header Row 1 */}
          <TableRow className="hover:bg-transparent border-0">
            <TableHead
              rowSpan={2}
              className="text-center h-auto py-0.5 px-1 text-[11px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700/60 align-middle whitespace-nowrap leading-tight"
            >
              SN#
            </TableHead>
            <TableHead
              rowSpan={2}
              className="h-auto py-0.5 px-2.5 text-[11px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700/60 align-middle whitespace-nowrap leading-tight"
            >
              Model &amp; Machine Asset
            </TableHead>
            <TableHead
              rowSpan={2}
              className="h-auto py-0.5 px-2.5 text-[11px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700/60 align-middle whitespace-nowrap leading-tight"
            >
              Sensor Node
            </TableHead>
            <TableHead
              rowSpan={2}
              className="h-auto py-0.5 px-2.5 text-[11px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700/60 align-middle whitespace-nowrap leading-tight"
            >
              Measure Point
            </TableHead>
            <TableHead
              rowSpan={2}
              className="h-auto py-0.5 px-2 text-[11px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider border-r border-slate-200 dark:border-zinc-700/60 align-middle whitespace-nowrap leading-tight"
            >
              RPM / Hz
            </TableHead>
            <TableHead
              colSpan={4}
              className="h-auto py-1.5 px-2 text-[10px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider text-center border-b border-r border-slate-300 dark:border-zinc-700 whitespace-nowrap leading-none"
            >
              Bearing Details
            </TableHead>
            <TableHead
              rowSpan={2}
              className="text-center h-auto py-1.5 px-1 text-[11px] font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-wider align-middle whitespace-nowrap leading-tight"
            >
              Actions
            </TableHead>
          </TableRow>

          {/* Header Row 2 (Bearing Details Sub-headers) */}
          <TableRow className="hover:bg-transparent border-0">
            <TableHead className="h-auto py-1.5 px-1 text-[10px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-center border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap leading-none">
              Balls (N)
            </TableHead>
            <TableHead className="h-auto py-1.5 px-1 text-[10px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap leading-none">
              Ball d (mm)
            </TableHead>
            <TableHead className="h-auto py-1.5 px-1 text-[10px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap leading-none">
              Pitch D (mm)
            </TableHead>
            <TableHead className="h-auto py-1.5 px-1 text-[10px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider text-right border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap leading-none">
              Angle θ (°)
            </TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          {filteredMachines.length === 0 ? (
            <TableRow>
              <TableCell colSpan={10} className="h-20 text-center text-xs text-muted-foreground py-4">
                <div className="flex flex-col items-center justify-center gap-1.5">
                  <span>No machine or sensor configurations found.</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onOpenAddMachine}
                    className="h-6 text-xs px-2.5"
                  >
                    <Plus className="h-3 w-3 mr-1" /> Add Machine
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ) : (
            filteredMachines.map((machine, machineIdx) => {
              const sensors = machineSensorsMap.get(machine.id) || []
              const rowSpan = Math.max(sensors.length, 1)
              const modelInfo = [machine.make, machine.model].filter(Boolean).join(" ")
              const isLastMachine = machineIdx === filteredMachines.length - 1

              if (sensors.length === 0) {
                return (
                  <TableRow
                    key={machine.id}
                    className={`group hover:bg-muted/20 text-xs transition-colors ${!isLastMachine ? "border-b border-border" : ""
                      }`}
                  >
                    {/* 1. SN# */}
                    <TableCell className="py-1.5 px-2 text-center font-mono text-xs font-semibold text-muted-foreground border-r border-border/50 align-middle bg-card whitespace-nowrap">
                      {machineIdx + 1}
                    </TableCell>

                    {/* 2. Model & Machine Asset (Strictly Single Line) */}
                    <TableCell className="py-1.5 px-3 border-r border-border/50 align-top text-left bg-card whitespace-nowrap">
                      <div
                        className="flex items-center justify-start gap-1.5 cursor-pointer group/mach whitespace-nowrap"
                        onClick={() => onEditMachine(machine)}
                        title="Click to edit machine asset"
                      >
                        <span className="font-bold text-foreground text-xs group-hover/mach:underline whitespace-nowrap">
                          {modelInfo || machine.type || "Machine"}
                        </span>
                        {modelInfo && machine.type ? (
                          <span className="text-[11px] text-muted-foreground font-mono whitespace-nowrap">
                            ({machine.type})
                          </span>
                        ) : null}
                      </div>
                    </TableCell>

                    {/* 3 to 9. Placed immediately after Machine Asset Model: Map Sensor prompt spanning sensor & kinematics columns */}
                    <TableCell colSpan={7} className="py-1 px-3 align-middle bg-card border-r border-border/50">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onAddSensorForMachine(machine.id)}
                          title="Map Sensor to this Machine"
                          className="px-2 py-0.5 text-xs font-semibold rounded text-primary hover:bg-primary/10 border border-primary/30 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                        >
                          <Plus className="h-3 w-3" /> Map Sensor
                        </button>
                        <span className="text-[11px] text-muted-foreground italic">
                          No sensors mapped yet
                        </span>
                      </div>
                    </TableCell>

                    {/* 10. Actions */}
                    <TableCell className="py-1.5 px-2 text-center align-middle whitespace-nowrap bg-card">
                      <div className="flex items-center justify-center gap-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onEditMachine(machine)}
                          title="Edit Machine Asset"
                          className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                        >
                          <Edit2 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMachine(machine.id)}
                          title="Delete Machine Asset"
                          className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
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
                    const isLastSensorInMachine = sIdx === sensors.length - 1

                    return (
                      <TableRow
                        key={sensor.id}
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
                              className="py-1.5 px-2 text-center font-mono text-xs font-semibold text-muted-foreground border-r border-border/50 align-top bg-card whitespace-nowrap"
                            >
                              {machineIdx + 1}
                            </TableCell>
                            <TableCell
                              rowSpan={rowSpan}
                              className="py-1.5 px-3 border-r border-border/50 align-top text-left bg-card whitespace-nowrap"
                            >
                              <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                                <div
                                  className="flex items-center justify-start gap-1.5 cursor-pointer group/mach whitespace-nowrap"
                                  onClick={() => onEditMachine(machine)}
                                  title="Click to edit machine asset"
                                >
                                  <span className="font-bold text-foreground text-xs group-hover/mach:underline whitespace-nowrap">
                                    {modelInfo || machine.type || "Machine"}
                                  </span>
                                  {modelInfo && machine.type ? (
                                    <span className="text-[11px] text-muted-foreground font-mono whitespace-nowrap">
                                      ({machine.type})
                                    </span>
                                  ) : null}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onAddSensorForMachine(machine.id)}
                                  title="Map another sensor to this machine"
                                  className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors opacity-0 group-hover:opacity-100 cursor-pointer shrink-0"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </TableCell>
                          </>
                        )}

                        {/* Starts directly from sensor details */}
                        {/* 3. Sensor Node */}
                        <TableCell className="py-1.5 px-3 whitespace-nowrap font-mono text-xs">
                          <span
                            className="inline-flex items-center gap-1.5 font-semibold text-foreground cursor-pointer group/sensor whitespace-nowrap"
                            onClick={() => onEditSensor(sensor)}
                            title="Click to edit sensor"
                          >
                            <span className="relative flex h-1.5 w-1.5 shrink-0">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-blue-500"></span>
                            </span>
                            <span className="group-hover/sensor:underline text-xs whitespace-nowrap">
                              {sensor.device_id || `Node #${sensor.id}`}
                            </span>
                          </span>
                        </TableCell>

                        {/* 4. Measure Point */}
                        <TableCell className="py-1.5 px-3 text-foreground text-xs font-medium whitespace-nowrap">
                          {sensor.measurement_point || (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* 5. RPM / Hz */}
                        <TableCell className="py-1.5 px-3 whitespace-nowrap font-mono text-xs text-foreground">
                          {sensor.rpm ? (
                            <span className="whitespace-nowrap">
                              <span className="font-semibold">{sensor.rpm}</span>{" "}
                              <span className="text-muted-foreground text-[10px]">RPM</span>{" "}
                              <span className="text-muted-foreground">/</span>{" "}
                              <span className="font-semibold">{((sensor.rpm) / 60).toFixed(1)}</span>{" "}
                              <span className="text-muted-foreground text-[10px]">Hz</span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* 6. Balls (N) */}
                        <TableCell className="py-1.5 px-2.5 text-center font-mono text-xs font-semibold text-foreground whitespace-nowrap">
                          {sensor.no_of_balls != null ? (
                            sensor.no_of_balls
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* 7. Ball d (mm) */}
                        <TableCell className="py-1.5 px-2.5 text-right font-mono text-xs text-foreground whitespace-nowrap">
                          {sensor.ball_circle_diameter != null ? (
                            `${sensor.ball_circle_diameter} mm`
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* 8. Pitch D (mm) */}
                        <TableCell className="py-1.5 px-2.5 text-right font-mono text-xs text-foreground whitespace-nowrap">
                          {sensor.pitch_circle_diameter != null ? (
                            `${sensor.pitch_circle_diameter} mm`
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* 9. Angle θ (°) */}
                        <TableCell className="py-1.5 px-2.5 text-right whitespace-nowrap font-mono text-xs text-foreground">
                          {sensor.angle != null ? (
                            `${sensor.angle}°`
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* 10. Actions */}
                        <TableCell className="py-1.5 px-2 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onEditSensor(sensor)}
                              title="Edit Sensor"
                              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            >
                              <Edit2 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSensor(sensor.id)}
                              title="Delete Sensor"
                              className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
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
  )
}
