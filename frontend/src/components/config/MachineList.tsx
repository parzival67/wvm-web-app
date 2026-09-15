import React, { useState, useMemo } from "react"
import {
  Edit2,
  Trash2,
  Plus,
  Server,
  MapPin,
  Filter,
} from "lucide-react"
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
  const [selectedLine, setSelectedLine] = useState<string>("ALL")

  // Extract unique lines
  const uniqueLines = useMemo(() => {
    const lines = new Set<string>()
    machines.forEach((m) => {
      if (m.work_center_id) lines.add(m.work_center_id)
    })
    return Array.from(lines).sort()
  }, [machines])

  // Filter machines
  const filteredMachines = useMemo(() => {
    return machines.filter((m) => {
      const matchesLine =
        selectedLine === "ALL" ||
        (m.work_center_id && m.work_center_id.toUpperCase() === selectedLine.toUpperCase())

      const q = searchQuery.toLowerCase()
      const matchesSearch =
        !searchQuery ||
        (m.type && m.type.toLowerCase().includes(q)) ||
        (m.make && m.make.toLowerCase().includes(q)) ||
        (m.model && m.model.toLowerCase().includes(q)) ||
        (m.work_center_id && m.work_center_id.toLowerCase().includes(q)) ||
        (m.cnc_controller && m.cnc_controller.toLowerCase().includes(q))

      return matchesLine && matchesSearch
    })
  }, [machines, selectedLine, searchQuery])

  // Count sensors per machine
  const getSensorCount = (machineId: number) => {
    return masterTables.filter((t) => t.machine_id === machineId).length
  }

  return (
    <div className="space-y-4">
      {/* Top filter toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-3 rounded-lg border">
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs font-medium text-muted-foreground">Line Filter:</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <Button
              variant={selectedLine === "ALL" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedLine("ALL")}
              className="h-7 px-2.5 text-xs"
            >
              All Lines ({machines.length})
            </Button>
            {uniqueLines.map((line) => {
              const count = machines.filter((m) => m.work_center_id === line).length
              return (
                <Button
                  key={line}
                  variant={selectedLine === line ? "default" : "outline"}
                  size="sm"
                  onClick={() => setSelectedLine(line)}
                  className="h-7 px-2.5 text-xs font-mono"
                >
                  {line} ({count})
                </Button>
              )
            })}
          </div>
        </div>

        <Button
          size="sm"
          onClick={onAddNewMachine}
          className="h-8 gap-1.5 text-xs shadow-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Machine Asset</span>
        </Button>
      </div>

      {/* Machines Table */}
      <div className="rounded-lg border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="w-[80px] text-xs font-semibold">ID</TableHead>
              <TableHead className="text-xs font-semibold">Work Center</TableHead>
              <TableHead className="text-xs font-semibold">Machine Specification</TableHead>
              <TableHead className="text-xs font-semibold">Make & Model</TableHead>
              <TableHead className="text-xs font-semibold">Controller</TableHead>
              <TableHead className="text-xs font-semibold">3D Grid (U, V)</TableHead>
              <TableHead className="text-xs font-semibold">Sensors</TableHead>
              <TableHead className="text-right text-xs font-semibold w-[140px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredMachines.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center text-xs text-muted-foreground">
                  <Server className="h-8 w-8 mx-auto mb-2 opacity-30" />
                  No machines found matching filter criteria.
                </TableCell>
              </TableRow>
            ) : (
              filteredMachines.map((machine) => {
                const sensorCount = getSensorCount(machine.id)
                return (
                  <TableRow key={machine.id} className="text-xs group">
                    <TableCell className="font-mono text-muted-foreground font-medium">
                      #{machine.id}
                    </TableCell>

                    <TableCell>
                      <Badge variant="outline" className="font-mono text-[11px] font-semibold">
                        {machine.work_center_id || "UNASSIGNED"}
                      </Badge>
                    </TableCell>

                    <TableCell>
                      <div className="font-medium text-foreground">{machine.type || "CNC Unit"}</div>
                      {machine.remarks && (
                        <div className="text-[10px] text-muted-foreground truncate max-w-[200px]">
                          {machine.remarks}
                        </div>
                      )}
                    </TableCell>

                    <TableCell>
                      <div className="text-foreground font-medium">
                        {machine.make || "—"} {machine.model || ""}
                      </div>
                      {machine.year_of_installation && (
                        <div className="text-[10px] text-muted-foreground font-mono">
                          Year: {machine.year_of_installation}
                        </div>
                      )}
                    </TableCell>

                    <TableCell>
                      <div className="font-mono text-muted-foreground">
                        {machine.cnc_controller || "—"}
                      </div>
                      {machine.cnc_controller_service && (
                        <div className="text-[10px] text-muted-foreground">
                          Prot: {machine.cnc_controller_service}
                        </div>
                      )}
                    </TableCell>

                    <TableCell>
                      <div className="flex items-center gap-1 font-mono text-[11px]">
                        <MapPin className="h-3 w-3 text-muted-foreground" />
                        <span>
                          [{machine.grid_u ?? 0}, {machine.grid_v ?? 0}]
                        </span>
                      </div>
                    </TableCell>

                    <TableCell>
                      <Badge
                        variant={sensorCount > 0 ? "secondary" : "outline"}
                        className="text-[10px] font-mono cursor-pointer hover:border-primary"
                        onClick={() => onAddSensorForMachine(machine.id)}
                        title="Click to map another sensor"
                      >
                        {sensorCount} {sensorCount === 1 ? "Checkpoint" : "Checkpoints"}
                      </Badge>
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          onClick={() => onAddSensorForMachine(machine.id)}
                          title="Map sensor to this machine"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          onClick={() => onEdit(machine)}
                          title="Edit Machine"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() => onDelete(machine.id)}
                          title="Delete Machine"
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
