import React, { useMemo } from "react"
import { Edit2, Trash2, Radio, Activity } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Machine, MasterTable, computeBearingDefectsLocally } from "@/services/api"

interface SensorListProps {
  masterTables: MasterTable[]
  machines: Machine[]
  searchQuery: string
  onEdit: (sensor: MasterTable) => void
  onDelete: (id: number) => void
  onAddNewSensor: () => void
}

export const SensorList: React.FC<SensorListProps> = ({
  masterTables,
  machines,
  searchQuery,
  onEdit,
  onDelete,
  onAddNewSensor,
}) => {
  const machineMap = useMemo(() => {
    const map = new Map<number, Machine>()
    machines.forEach((m) => map.set(m.id, m))
    return map
  }, [machines])

  const filteredSensors = useMemo(() => {
    if (!searchQuery) return masterTables
    const q = searchQuery.toLowerCase()
    return masterTables.filter((t) => {
      const machine = machineMap.get(t.machine_id)
      const matchesPoint = t.measurement_point && t.measurement_point.toLowerCase().includes(q)
      const matchesDevice = t.device_id && t.device_id.toLowerCase().includes(q)
      const matchesMachine =
        machine &&
        ((machine.type && machine.type.toLowerCase().includes(q)) ||
          (machine.make && machine.make.toLowerCase().includes(q)) ||
          (machine.model && machine.model.toLowerCase().includes(q)))

      return matchesPoint || matchesDevice || matchesMachine
    })
  }, [masterTables, machineMap, searchQuery])

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between bg-card p-2.5 rounded-md border">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs font-semibold text-foreground">
            Sensor-to-Checkpoint Mappings ({masterTables.length})
          </span>
        </div>

        <Button
          size="sm"
          onClick={onAddNewSensor}
          className="h-7 px-3 text-xs gap-1.5 rounded-[3px] shadow-xs"
        >
          <Activity className="h-3.5 w-3.5" />
          <span>Map Sensor Node</span>
        </Button>
      </div>

      <div className="rounded-md border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40 border-b">
              <TableHead className="w-[120px] text-xs font-semibold py-2 px-3">Device Node</TableHead>
              <TableHead className="text-xs font-semibold py-2 px-3">Target Machine</TableHead>
              <TableHead className="text-xs font-semibold py-2 px-3">Measurement Point</TableHead>
              <TableHead className="text-xs font-semibold py-2 px-3">Kinematics ($N, d, D, \theta$)</TableHead>
              <TableHead className="text-xs font-semibold py-2 px-3">RPM / 1X</TableHead>
              <TableHead className="text-xs font-semibold py-2 px-3">Defect Orders</TableHead>
              <TableHead className="text-right text-xs font-semibold w-[80px] py-2 px-3">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredSensors.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-28 text-center text-xs text-muted-foreground">
                  <Radio className="h-6 w-6 mx-auto mb-1.5 opacity-30" />
                  No sensor node mappings found.
                </TableCell>
              </TableRow>
            ) : (
              filteredSensors.map((sensor) => {
                const machine = machineMap.get(sensor.machine_id)
                const defects =
                  sensor.no_of_balls &&
                  sensor.ball_circle_diameter &&
                  sensor.pitch_circle_diameter &&
                  sensor.angle !== null &&
                  sensor.angle !== undefined
                    ? computeBearingDefectsLocally({
                        no_of_balls: sensor.no_of_balls,
                        ball_circle_diameter: sensor.ball_circle_diameter,
                        pitch_circle_diameter: sensor.pitch_circle_diameter,
                        angle: sensor.angle,
                        rpm: sensor.rpm || 1500,
                      })
                    : null

                return (
                  <TableRow key={sensor.id} className="text-xs group hover:bg-muted/30">
                    <TableCell className="py-2 px-3">
                      <div className="flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        <span className="font-mono font-bold text-foreground">
                          {sensor.device_id || `NODE_${sensor.id}`}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell className="py-2 px-3">
                      {machine ? (
                        <div>
                          <span className="font-semibold text-foreground">{machine.type}</span>
                          <span className="text-[10px] text-muted-foreground block font-mono">
                            {machine.make} {machine.model} (ID: #{machine.id})
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground font-mono">
                          Machine #{sensor.machine_id}
                        </span>
                      )}
                    </TableCell>

                    <TableCell className="py-2 px-3 font-medium text-foreground">
                      {sensor.measurement_point || "Drive End"}
                    </TableCell>

                    <TableCell className="py-2 px-3 font-mono text-[11px] text-muted-foreground">
                      <span>N:{sensor.no_of_balls ?? "—"}</span>,{" "}
                      <span>d:{sensor.ball_circle_diameter ?? "—"}mm</span>,{" "}
                      <span>D:{sensor.pitch_circle_diameter ?? "—"}mm</span>,{" "}
                      <span>θ:{sensor.angle ?? "—"}°</span>
                    </TableCell>

                    <TableCell className="py-2 px-3 font-mono">
                      <span className="font-bold text-foreground">{sensor.rpm || 1500}</span>{" "}
                      <span className="text-[10px] text-muted-foreground">
                        ({((sensor.rpm || 1500) / 60).toFixed(1)} Hz)
                      </span>
                    </TableCell>

                    <TableCell className="py-2 px-3">
                      {defects ? (
                        <div className="flex items-center gap-1 font-mono text-[10px] flex-wrap">
                          <Badge variant="outline" className="px-1 py-0 text-[9px] rounded-[2px]">
                            BPFO: {defects.bpfo_orders.toFixed(2)}X
                          </Badge>
                          <Badge variant="outline" className="px-1 py-0 text-[9px] rounded-[2px]">
                            BPFI: {defects.bpfi_orders.toFixed(2)}X
                          </Badge>
                          <Badge variant="outline" className="px-1 py-0 text-[9px] rounded-[2px]">
                            BSF: {defects.bsf_orders.toFixed(2)}X
                          </Badge>
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-[10px]">Pending params</span>
                      )}
                    </TableCell>

                    <TableCell className="text-right py-2 px-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-foreground rounded-[2px]"
                          onClick={() => onEdit(sensor)}
                          title="Edit"
                        >
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-destructive rounded-[2px]"
                          onClick={() => onDelete(sensor.id)}
                          title="Delete"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
