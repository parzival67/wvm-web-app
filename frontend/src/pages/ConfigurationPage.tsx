import React, { useState } from "react"
import { Sliders, Calculator, Plus, Search, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { UnifiedConfigurationTable } from "@/components/config/UnifiedConfigurationTable"
import { DefectCalculatorView } from "@/components/config/DefectCalculatorView"
import { StateNodesTab } from "@/components/config/StateNodesTab"
import { Machine, MasterTable } from "@/services/api"

interface ConfigurationPageProps {
  machines: Machine[]
  masterTables: MasterTable[]
  searchQuery: string
  onSearchChange: (q: string) => void
  onEditMachine: (m: Machine) => void
  onDeleteMachine: (id: number) => void
  onAddSensorForMachine: (machineId: number) => void
  onAddSensor: () => void
  onEditSensor: (s: MasterTable) => void
  onDeleteSensor: (id: number) => void
  onOpenAddMachine: () => void
}

export const ConfigurationPage: React.FC<ConfigurationPageProps> = ({
  machines,
  masterTables,
  searchQuery,
  onSearchChange,
  onEditMachine,
  onDeleteMachine,
  onAddSensorForMachine,
  onAddSensor,
  onEditSensor,
  onDeleteSensor,
  onOpenAddMachine,
}) => {
  const [activeTab, setActiveTab] = useState<string>("mapping")
  const [calculatorSensorId, setCalculatorSensorId] = useState<number | undefined>(undefined)

  const handleOpenCalculatorForSensor = (sensor: MasterTable) => {
    setCalculatorSensorId(sensor.id)
    setActiveTab("defects")
  }

  return (
    <div className="space-y-3 max-w-[1600px] mx-auto pt-3 px-1 pb-6">
      {/* Title Heading */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-foreground tracking-tight">
            Configuration Studio
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Machinery fleet asset registry, telemetry sensor checkpoints, and bearing kinematics
          </p>
        </div>
      </div>

      {/* Studio Navigation Tabs & Actions in a strictly SINGLE ROW */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left: Studio Navigation Tabs */}
          <TabsList className="h-8 p-1 rounded bg-muted/80 border border-border inline-flex shrink-0">
            <TabsTrigger
              value="mapping"
              className="h-7 px-3 text-xs gap-1.5 rounded-[2px] data-[state=active]:text-primary data-[state=active]:bg-white dark:data-[state=active]:bg-card data-[state=active]:font-semibold data-[state=active]:shadow-xs transition-colors"
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>Asset Configuration</span>
            </TabsTrigger>
            <TabsTrigger
              value="state_nodes"
              className="h-7 px-3 text-xs gap-1.5 rounded-[2px] data-[state=active]:text-primary data-[state=active]:bg-white dark:data-[state=active]:bg-card data-[state=active]:font-semibold data-[state=active]:shadow-xs transition-colors"
            >
              <Zap className="h-3.5 w-3.5 text-amber-500" />
              <span>Current State Nodes</span>
            </TabsTrigger>
            <TabsTrigger
              value="defects"
              className="h-7 px-3 text-xs gap-1.5 rounded-[2px] data-[state=active]:text-primary data-[state=active]:bg-white dark:data-[state=active]:bg-card data-[state=active]:font-semibold data-[state=active]:shadow-xs transition-colors"
            >
              <Calculator className="h-3.5 w-3.5" />
              <span>Bearing Defect Calculator</span>
            </TabsTrigger>
          </TabsList>

          {/* Right: Search & Action Buttons on the exact same row */}
          <div className="flex items-center gap-2 shrink-0">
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

            <Button
              variant="outline"
              size="sm"
              onClick={onAddSensor}
              className="h-7 px-2.5 gap-1 text-xs font-medium rounded-[3px] border-border hover:border-primary/50 hover:bg-primary/5 hover:text-primary transition-colors whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              <span>Add Sensor</span>
            </Button>

            <Button
              variant="default"
              size="sm"
              onClick={onOpenAddMachine}
              className="h-7 px-2.5 gap-1 text-xs font-semibold rounded-[3px] shadow-xs bg-primary hover:bg-primary/90 text-primary-foreground transition-colors whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              <span>Add Machine</span>
            </Button>
          </div>
        </div>

        {/* Tab 1: Unified Configuration Table (Machine & Sensor Mapped Together) */}
        <TabsContent value="mapping" className="space-y-2 pt-0.5">
          <UnifiedConfigurationTable
            machines={machines}
            masterTables={masterTables}
            searchQuery={searchQuery}
            onEditMachine={onEditMachine}
            onDeleteMachine={onDeleteMachine}
            onAddSensorForMachine={onAddSensorForMachine}
            onEditSensor={onEditSensor}
            onDeleteSensor={onDeleteSensor}
            onOpenAddMachine={onOpenAddMachine}
            onOpenCalculatorForSensor={handleOpenCalculatorForSensor}
          />
        </TabsContent>

        {/* Tab 2: ESP32-S3 Current State Nodes & Spindle Monitoring */}
        <TabsContent value="state_nodes" className="space-y-3 pt-1">
          <StateNodesTab searchQuery={searchQuery} />
        </TabsContent>

        {/* Tab 3: Bearing Defect Diagnostic Calculator */}
        <TabsContent value="defects" className="space-y-3 pt-1">
          <DefectCalculatorView
            machines={machines}
            masterTables={masterTables}
            initialSensorId={calculatorSensorId}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
