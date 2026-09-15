import React, { useMemo } from "react"
import { Edit2, Trash2, Plus, Server } from "lucide-react"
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

interface MachineListProps {
  machines: Machine[]
  masterTables: MasterTable[]
  searchQuery: string
  onEdit: (machine: Machine) => void
  onDelete: (id: number) => void
  onAddSensorForMachine: (machineId: number) => void
}

export const MachineList: React.FC<MachineListProps> = ({
  machines,
  masterTables,
  searchQuery,
  onEdit,
  onDelete,
  onAddSensorForMachine,
}) => {
  const filteredMachines = useMemo(() => {
    if (!searchQuery) return machines
    const q = searchQuery.toLowerCase()
    return machines.filter((m) => {
      return (
        (m.type && m.type.toLowerCase().includes(q)) ||
        (m.make && m.make.toLowerCase().includes(q)) ||
        (m.model && m.model.toLowerCase().includes(q)) ||
        (m.cnc_controller && m.cnc_controller.toLowerCase().includes(q)) ||
        (m.remarks && m.remarks.toLowerCase().includes(q))
      )
    })
  }, [machines, searchQuery])

  const getSensorCount = (machineId: number) => {
    return masterTables.filter((t) => t.machine_id === machineId).length
  }

  return (
    <div className="rounded-md border bg-card overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50 hover:bg-muted/50 border-b">
            <TableHead className="w-[60px] text-[11px] font-semibold text-muted-foreground py-1.5 px-3">ID</TableHead>
            <TableHead className="text-[11px] font-semibold text-muted-foreground py-1.5 px-3">Machine Type</TableHead>
            <TableHead className="text-[11px] font-semibold text-muted-foreground py-1.5 px-3">Make &amp; Model</TableHead>
            <TableHead className="text-[11px] font-semibold text-muted-foreground py-1.5 px-3">CNC Controller</TableHead>
            <TableHead className="text-[11px] font-semibold text-muted-foreground py-1.5 px-3">Sensors</TableHead>
            <TableHead className="text-[11px] font-semibold text-muted-foreground py-1.5 px-3">Remarks</TableHead>
            <TableHead className="text-right text-[11px] font-semibold text-muted-foreground w-[90px] py-1.5 px-3">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filteredMachines.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="h-24 text-center text-xs text-muted-foreground">
                <Server className="h-5 w-5 mx-auto mb-1 opacity-30 text-muted-foreground" />
                No machine assets registered yet.
              </TableCell>
            </TableRow>
          ) : (
            filteredMachines.map((machine) => {
              const sensorCount = getSensorCount(machine.id)
              return (
                <TableRow key={machine.id} className="text-xs group hover:bg-muted/40 transition-colors border-b">
                  <TableCell className="font-mono text-muted-foreground font-semibold py-1.5 px-3 whitespace-nowrap">
                    #{machine.id}
                  </TableCell>

                  <TableCell className="py-1.5 px-3 whitespace-nowrap">
                    <span className="font-semibold text-foreground">{machine.type || "CNC Unit"}</span>
                  </TableCell>

                  <TableCell className="py-1.5 px-3 whitespace-nowrap">
                    <span className="font-medium text-foreground">
                      {machine.make || "—"} {machine.model || ""}
                    </span>
                    {machine.year_of_installation && (
                      <span className="text-[10px] text-muted-foreground font-mono ml-2">
                        ({machine.year_of_installation})
                      </span>
                    )}
                  </TableCell>

                  <TableCell className="py-1.5 px-3 whitespace-nowrap">
                    <span className="font-mono text-foreground text-[11px]">
                      {machine.cnc_controller || "—"}
                    </span>
                  </TableCell>

                  <TableCell className="py-1.5 px-3 whitespace-nowrap">
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {sensorCount}
                    </span>{" "}
                    <span className="text-[11px] text-muted-foreground">
                      {sensorCount === 1 ? "sensor" : "sensors"}
                    </span>
                  </TableCell>

                  <TableCell className="py-1.5 px-3 text-muted-foreground text-[11px] truncate max-w-[220px] whitespace-nowrap">
                    {machine.remarks || "—"}
                  </TableCell>

                  <TableCell className="text-right py-1.5 px-3 whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-[2px]"
                        onClick={() => onAddSensorForMachine(machine.id)}
                        title="Map sensor"
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-[2px]"
                        onClick={() => onEdit(machine)}
                        title="Edit"
                      >
                        <Edit2 className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-[2px]"
                        onClick={() => onDelete(machine.id)}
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
  )
}
