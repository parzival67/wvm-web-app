import React, { useMemo } from "react"
import { Edit2, Trash2, Radio, Activity, Cpu } from "lucide-react"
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
    return masterTables.filter((t) => {
      const machine = machineMap.get(t.machine_id)
      const q = searchQuery.toLowerCase()
      if (!searchQuery) return true

      const matchesPoint = t.measurement_point && t.measurement_point.toLowerCase().includes(q)
      const matchesDevice = t.device_id && t.device_id.toLowerCase().includes(q)
      const matchesMachine =
        machine &&
        ((machine.type && machine.type.toLowerCase().includes(q)) ||
          (machine.work_center_id && machine.work_center_id.toLowerCase().includes(q)))

      return matchesPoint || matchesDevice || matchesMachine
    })
  }, [masterTables, machineMap, searchQuery])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between bg-card p-3 rounded-lg border">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs font-medium text-muted-foreground">
            Total Checkpoint Sessions: <strong className="text-foreground">{masterTables.length}</strong>
          </span>
        </div>

        <Button size="sm" onClick={onAddNewSensor} className="h-8 gap-1.5 text-xs shadow-xs">
          <Activity className="h-3.5 w-3.5" />
          <span>Map New Sensor Node</span>
        </Button>
      </div>

      <div className="rounded-lg border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="w-[80px] text-xs font-semibold">Sensor ID</TableHead>
              <TableHead className="text-xs font-semibold">Assigned Machine</TableHead>
              <TableHead className="text-xs font-semibold">Measurement Point</TableHead>
              <TableHead className="text-xs font-semibold">Bearing Geometry (N, d, D, θ)</TableHead>
              <TableHead className="text-xs font-semibold">RPM / 1X</TableHead>
              <TableHead className="text-xs font-semibold">Fault Frequency Orders</TableHead>
              <TableHead className="text-right text-xs font-semibold w-[100px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredSensors.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-32 text-center text-xs text-muted-foreground">
                  <Radio className="h-8 w-8 mx-auto mb-2 opacity-30" />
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
                  <TableRow key={sensor.id} className="text-xs group">
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <Radio className="h-3.5 w-3.5 text-emerald-500" />
                        <span className="font-mono font-semibold text-foreground">
                          {sensor.device_id || `NODE_${sensor.id}`}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell>
                      {machine ? (
                        <div className="space-y-0.5">
                          <div className="font-medium text-foreground">
                            [{machine.work_center_id || "LINE"}] {machine.type}
                          </div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {machine.make} {machine.model} (ID: #{machine.id})
                          </div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground font-mono">
                          Machine #{sensor.machine_id}
                        </span>
                      )}
                    </TableCell>

                    <TableCell>
                      <div className="font-medium text-foreground">
                        {sensor.measurement_point || "Drive End"}
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="font-mono text-muted-foreground text-[11px] space-y-0.5">
                        <div>
                          N: <span className="text-foreground">{sensor.no_of_balls ?? "—"}</span> balls, d:{" "}
                          <span className="text-foreground">{sensor.ball_circle_diameter ?? "—"}</span>mm
                        </div>
                        <div>
                          D: <span className="text-foreground">{sensor.pitch_circle_diameter ?? "—"}</span>mm, θ:{" "}
                          <span className="text-foreground">{sensor.angle ?? "—"}</span>°
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="font-mono">
                        <span className="font-semibold text-foreground">{sensor.rpm || 1500}</span>{" "}
                        <span className="text-[10px] text-muted-foreground">RPM</span>
                      </div>
                      {defects && (
                        <div className="text-[10px] text-muted-foreground font-mono">
                          {(defects.shaft_speed_hz).toFixed(1)} Hz
                        </div>
                      )}
                    </TableCell>

                    <TableCell>
                      {defects ? (
                        <div className="flex items-center gap-1 font-mono text-[10px] flex-wrap">
                          <Badge variant="outline" className="px-1 py-0 text-[10px]">
                            BPFO: {defects.bpfo_orders.toFixed(2)}X
                          </Badge>
                          <Badge variant="outline" className="px-1 py-0 text-[10px]">
                            BPFI: {defects.bpfi_orders.toFixed(2)}X
                          </Badge>
                          <Badge variant="outline" className="px-1 py-0 text-[10px]">
                            BSF: {defects.bsf_orders.toFixed(2)}X
                          </Badge>
                          <Badge variant="outline" className="px-1 py-0 text-[10px]">
                            FTF: {defects.ftf_orders.toFixed(2)}X
                          </Badge>
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-[10px]">Incomplete geometry</span>
                      )}
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          onClick={() => onEdit(sensor)}
                          title="Edit Mapping"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() => onDelete(sensor.id)}
                          title="Remove Sensor"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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
