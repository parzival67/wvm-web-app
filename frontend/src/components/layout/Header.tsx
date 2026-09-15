import React from "react"
import { Plus, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

interface HeaderProps {
  onAddMachine: () => void
  onMapSensor: () => void
  searchQuery: string
  onSearchChange: (q: string) => void
}

export const Header: React.FC<HeaderProps> = ({
  onAddMachine,
  onMapSensor,
  searchQuery,
  onSearchChange,
}) => {
  return (
    <header className="sticky top-0 z-20 flex h-12 w-full items-center justify-between border-b bg-background/95 backdrop-blur px-4 gap-3">
      {/* Breadcrumb & Section Name */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-xs font-medium">
          <span className="text-muted-foreground">WVM Studio</span>
          <span className="text-muted-foreground">/</span>
          <span className="text-foreground font-semibold">Configuration</span>
        </div>
      </div>

      {/* Center Search & Action Buttons */}
      <div className="flex items-center gap-2">
        <div className="relative w-44 sm:w-56">
          <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search machines, sensors..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-7 h-7 text-xs rounded-[3px]"
          />
        </div>

        {/* Top Action Buttons */}
        <Button
          variant="outline"
          size="sm"
          onClick={onMapSensor}
          className="h-7 px-2.5 gap-1 text-xs font-medium rounded-[3px] border-border hover:border-primary/50 hover:bg-primary/5 hover:text-primary transition-colors"
        >
          <Plus className="h-3 w-3" />
          <span>Map Sensor</span>
        </Button>

        <Button
          variant="default"
          size="sm"
          onClick={onAddMachine}
          className="h-7 px-2.5 gap-1 text-xs font-semibold rounded-[3px] shadow-xs bg-primary hover:bg-primary/90 text-primary-foreground transition-colors"
        >
          <Plus className="h-3 w-3" />
          <span>Add Machine</span>
        </Button>
      </div>
    </header>
  )
}
