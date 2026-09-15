import React, { useMemo } from "react"
import { Edit2, Trash2, Plus, Server, Activity } from "lucide-react"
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
import { Machine, MasterTable } from "@/services/api"

interface MachineListProps {
  machines: Machine[]
  masterTables: MasterTable[]
  searchQuery: string
  onEdit: (machine: Machine) => void
  onDelete: (id: number) => void
  onAddSensorForMachine: (machineId: number) => void
  onAddNewMachine: () => void
}

export const MachineList: React.FC<MachineListProps> = ({
  machines,
  masterTables,
  searchQuery,
  onEdit,
  onDelete,
  onAddSensorForMachine,
  onAddNewMachine,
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
    <div className="space-y-3">
      {/* Top action toolbar */}
      <div className="flex items-center justify-between bg-card p-2.5 rounded-md border">
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs font-semibold text-foreground">
            Registered Assets ({machines.length})
          </span>
        </div>

        <Button
          size="sm"
          onClick={onAddNewMachine}
          className="h-7 px-3 text-xs gap-1.5 rounded-[3px] shadow-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Machine</span>
        </Button>
      </div>

      {/* Compact Machines Table */}
      <div className="rounded-md border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40 border-b">
              <TableHead className="w-[60px] text-xs font-semibold py-2 px-3">ID</TableHead>
              <TableHead className="text-xs font-semibold py-2 px-3">Machine Type</TableHead>
              <TableHead className="text-xs font-semibold py-2 px-3">Make & Model</TableHead>
              <TableHead className="text-xs font-semibold py-2 px-3">CNC Controller</TableHead>
              <TableHead className="text-xs font-semibold py-2 px-3">Sensors</TableHead>
              <TableHead className="text-xs font-semibold py-2 px-3">Remarks</TableHead>
              <TableHead className="text-right text-xs font-semibold w-[90px] py-2 px-3">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredMachines.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-28 text-center text-xs text-muted-foreground">
                  <Server className="h-6 w-6 mx-auto mb-1.5 opacity-30" />
                  No machine assets registered yet.
                </TableCell>
              </TableRow>
            ) : (
              filteredMachines.map((machine) => {
                const sensorCount = getSensorCount(machine.id)
                return (
                  <TableRow key={machine.id} className="text-xs group hover:bg-muted/30">
                    <TableCell className="font-mono text-muted-foreground font-semibold py-2 px-3">
                      #{machine.id}
                    </TableCell>

                    <TableCell className="py-2 px-3">
                      <div className="font-semibold text-foreground">{machine.type || "CNC Unit"}</div>
                    </TableCell>

                    <TableCell className="py-2 px-3">
                      <div className="font-medium text-foreground">
                        {machine.make || "—"} {machine.model || ""}
                      </div>
                      {machine.year_of_installation && (
                        <span className="text-[10px] text-muted-foreground font-mono">
                          Year: {machine.year_of_installation}
                        </span>
                      )}
                    </TableCell>

                    <TableCell className="py-2 px-3">
                      <div className="font-mono text-foreground text-[11px]">
                        {machine.cnc_controller || "—"}
                      </div>
                      {machine.cnc_controller_service && (
                        <div className="text-[10px] text-muted-foreground">
                          {machine.cnc_controller_service}
                        </div>
                      )}
                    </TableCell>

                    <TableCell className="py-2 px-3">
                      <Badge
                        variant={sensorCount > 0 ? "secondary" : "outline"}
                        className="text-[10px] font-mono cursor-pointer hover:border-primary px-1.5 py-0 rounded-[3px]"
                        onClick={() => onAddSensorForMachine(machine.id)}
                        title="Click to map sensor"
                      >
                        <Activity className="h-3 w-3 mr-1 text-emerald-500" />
                        {sensorCount} {sensorCount === 1 ? "Node" : "Nodes"}
                      </Badge>
                    </TableCell>

                    <TableCell className="py-2 px-3 text-muted-foreground text-[11px] truncate max-w-[200px]">
                      {machine.remarks || "—"}
                    </TableCell>

                    <TableCell className="text-right py-2 px-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-foreground rounded-[2px]"
                          onClick={() => onAddSensorForMachine(machine.id)}
                          title="Map sensor"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-foreground rounded-[2px]"
                          onClick={() => onEdit(machine)}
                          title="Edit"
                        >
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-destructive rounded-[2px]"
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
    </div>
  )
}
