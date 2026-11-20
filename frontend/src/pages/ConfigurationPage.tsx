import React, { useState } from "react"
import { Layers, Cpu, Calculator, Plus, Search, X, RadioTower, MapPin } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { UnifiedConfigurationTable } from "@/components/config/UnifiedConfigurationTable"
import { DefectCalculatorView } from "@/components/config/DefectCalculatorView"
import { StateNodesTab } from "@/components/config/StateNodesTab"
import { FleetOtaTab } from "@/components/config/FleetOtaTab"
import { UserConfigTab } from "@/components/config/UserConfigTab"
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
  onRefreshData?: () => void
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
  onRefreshData,
}) => {
  const [activeTab, setActiveTab] = useState<string>("mapping")
  const [calculatorSensorId, setCalculatorSensorId] = useState<number | undefined>(undefined)

  const handleOpenCalculatorForSensor = (sensor: MasterTable) => {
    setCalculatorSensorId(sensor.id)
    setActiveTab("defects")
  }

  return (
    <div className="space-y-2.5 max-w-[1600px] mx-auto pt-1 px-2 sm:px-3 pb-1">
      {/* Title Heading */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-0.5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-foreground tracking-tight">
              Configuration Studio
            </h1>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Machinery fleet asset registry, sensor checkpoint mapping, firmware OTA lifecycle, and bearing kinematics
          </p>
        </div>
      </div>

      {/* Studio Navigation Tabs & Actions in a strictly SINGLE ROW */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Studio Navigation Tabs */}
          <TabsList className="h-9 p-1 rounded-lg bg-muted/60 dark:bg-muted/30 border border-border/80 inline-flex items-center gap-1 shadow-2xs shrink-0">
            <TabsTrigger
              value="mapping"
              className="group relative h-7.5 px-3.5 text-xs font-medium rounded-md gap-2 transition-all duration-150 ease-out text-muted-foreground hover:text-foreground hover:bg-background/40 data-[state=active]:bg-background data-[state=active]:text-primary dark:data-[state=active]:text-sky-400 data-[state=active]:font-semibold data-[state=active]:shadow-xs"
            >
              <Layers className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-foreground group-data-[state=active]:text-primary dark:group-data-[state=active]:text-sky-400 transition-colors" />
              <span>Asset Configuration</span>
            </TabsTrigger>
            <TabsTrigger
              value="state_nodes"
              className="group relative h-7.5 px-3.5 text-xs font-medium rounded-md gap-2 transition-all duration-150 ease-out text-muted-foreground hover:text-foreground hover:bg-background/40 data-[state=active]:bg-background data-[state=active]:text-primary dark:data-[state=active]:text-sky-400 data-[state=active]:font-semibold data-[state=active]:shadow-xs"
            >
              <Cpu className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-foreground group-data-[state=active]:text-primary dark:group-data-[state=active]:text-sky-400 transition-colors" />
              <span>Current State Nodes</span>
            </TabsTrigger>
            <TabsTrigger
              value="fleet_ota"
              className="group relative h-7.5 px-3.5 text-xs font-medium rounded-md gap-2 transition-all duration-150 ease-out text-muted-foreground hover:text-foreground hover:bg-background/40 data-[state=active]:bg-background data-[state=active]:text-primary dark:data-[state=active]:text-sky-400 data-[state=active]:font-semibold data-[state=active]:shadow-xs"
            >
              <RadioTower className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-foreground group-data-[state=active]:text-primary dark:group-data-[state=active]:text-sky-400 transition-colors" />
              <span>Fleet OTA</span>
            </TabsTrigger>
            <TabsTrigger
              value="defects"
              className="group relative h-7.5 px-3.5 text-xs font-medium rounded-md gap-2 transition-all duration-150 ease-out text-muted-foreground hover:text-foreground hover:bg-background/40 data-[state=active]:bg-background data-[state=active]:text-primary dark:data-[state=active]:text-sky-400 data-[state=active]:font-semibold data-[state=active]:shadow-xs"
            >
              <Calculator className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-foreground group-data-[state=active]:text-primary dark:group-data-[state=active]:text-sky-400 transition-colors" />
              <span>Bearing Defect Calculator</span>
            </TabsTrigger>
            <TabsTrigger
              value="user_config"
              className="group relative h-7.5 px-3.5 text-xs font-medium rounded-md gap-2 transition-all duration-150 ease-out text-muted-foreground hover:text-foreground hover:bg-background/40 data-[state=active]:bg-background data-[state=active]:text-primary dark:data-[state=active]:text-sky-400 data-[state=active]:font-semibold data-[state=active]:shadow-xs"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-foreground group-data-[state=active]:text-primary dark:group-data-[state=active]:text-sky-400 transition-colors" />
              <span>User Configuration</span>
            </TabsTrigger>
          </TabsList>

          {/* Right: Search & Action Buttons on the exact same row */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative w-48 sm:w-60">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                className="pl-8 pr-7 h-8 text-xs rounded-md border-border/80 bg-background/80 focus:bg-background focus:ring-1 focus:ring-primary/40 shadow-2xs transition-all placeholder:text-muted-foreground/70"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 rounded transition-colors cursor-pointer"
                  title="Clear search"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {activeTab === "mapping" && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onAddSensor}
                  className="h-8 px-3 gap-1.5 text-xs font-medium rounded-md border-border/80 bg-background/80 hover:bg-muted hover:border-border text-foreground transition-all shadow-2xs whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>Add Sensor</span>
                </Button>

                <Button
                  variant="default"
                  size="sm"
                  onClick={onOpenAddMachine}
                  className="h-8 px-3.5 gap-1.5 text-xs font-semibold rounded-md shadow-xs bg-primary hover:bg-primary/90 text-primary-foreground transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Machine</span>
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Tab 1: Unified Configuration Table (Machine & Sensor Mapped Together) */}
        <TabsContent value="mapping" className="space-y-0 pt-0 mt-0">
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
          <StateNodesTab searchQuery={searchQuery} onRefreshData={onRefreshData} />
        </TabsContent>

        {/* Tab 3: Fleet Nodes & Firmware Over-The-Air Management */}
        <TabsContent value="fleet_ota" className="space-y-3 pt-1">
          <FleetOtaTab searchQuery={searchQuery} onRefreshData={onRefreshData} />
        </TabsContent>

        {/* Tab 4: Bearing Defect Diagnostic Calculator */}
        <TabsContent value="defects" className="space-y-3 pt-1">
          <DefectCalculatorView
            machines={machines}
            masterTables={masterTables}
            initialSensorId={calculatorSensorId}
          />
        </TabsContent>

        {/* Tab 5: User Configuration (Physical Locations & Data Aggregators) */}
        <TabsContent value="user_config" className="space-y-3 pt-1">
          <UserConfigTab searchQuery={searchQuery} onRefreshData={onRefreshData} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

