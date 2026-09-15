import React from "react"
import { Plus, Search, Layers, Server, Activity } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

interface HeaderProps {
  onAddMachine: () => void
  onMapSensor: () => void
  searchQuery: string
  onSearchChange: (q: string) => void
  totalMachines: number
  totalSensors: number
  totalLines: number
}

export const Header: React.FC<HeaderProps> = ({
  onAddMachine,
  onMapSensor,
  searchQuery,
  onSearchChange,
  totalMachines,
  totalSensors,
  totalLines,
}) => {
  return (
    <header className="sticky top-0 z-20 flex h-14 w-full items-center justify-between border-b bg-background/95 backdrop-blur px-6 gap-4">
      {/* Breadcrumb & Section Name */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span className="text-muted-foreground">Studio</span>
          <span className="text-muted-foreground">/</span>
          <span className="text-foreground font-semibold">Configuration</span>
        </div>

        {/* Quick summary badges */}
        <div className="hidden lg:flex items-center gap-2 pl-3 border-l">
          <Badge variant="outline" className="text-xs font-normal gap-1.5 py-0.5">
            <Server className="h-3 w-3 text-muted-foreground" />
            <span>{totalMachines} Machines</span>
          </Badge>
          <Badge variant="outline" className="text-xs font-normal gap-1.5 py-0.5">
            <Activity className="h-3 w-3 text-muted-foreground" />
            <span>{totalSensors} Checkpoints</span>
          </Badge>
          <Badge variant="outline" className="text-xs font-normal gap-1.5 py-0.5">
            <Layers className="h-3 w-3 text-muted-foreground" />
            <span>{totalLines} Lines</span>
          </Badge>
        </div>
      </div>

      {/* Center Search & Action Buttons */}
      <div className="flex items-center gap-3">
        <div className="relative w-48 sm:w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search machines, sensors..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-8 h-9 text-xs"
          />
        </div>

        {/* Top Action Buttons */}
        <Button
          variant="outline"
          size="sm"
          onClick={onMapSensor}
          className="h-9 gap-1.5 text-xs font-medium"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Map Sensor</span>
        </Button>

        <Button
          variant="default"
          size="sm"
          onClick={onAddMachine}
          className="h-9 gap-1.5 text-xs font-medium shadow-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Machine</span>
        </Button>
      </div>
    </header>
  )
}
