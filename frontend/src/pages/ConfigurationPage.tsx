import React, { useState } from "react"
import {
  Server,
  Radio,
  Calculator,
  Grid,
  Layers,
  Activity,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { MachineList } from "@/components/config/MachineList"
import { SensorList } from "@/components/config/SensorList"
import { DefectCalculatorView } from "@/components/config/DefectCalculatorView"
import { IsometricPlacementView } from "@/components/config/IsometricPlacementView"
import { Machine, MasterTable } from "@/services/api"

interface ConfigurationPageProps {
  machines: Machine[]
  masterTables: MasterTable[]
  searchQuery: string
  onEditMachine: (m: Machine) => void
  onDeleteMachine: (id: number) => void
  onAddSensorForMachine: (machineId: number) => void
  onAddNewMachine: () => void
  onEditSensor: (s: MasterTable) => void
  onDeleteSensor: (id: number) => void
  onAddNewSensor: () => void
  onUpdateLayout: (id: number, u: number, v: number, line?: string) => Promise<void>
}

export const ConfigurationPage: React.FC<ConfigurationPageProps> = ({
  machines,
  masterTables,
  searchQuery,
  onEditMachine,
  onDeleteMachine,
  onAddSensorForMachine,
  onAddNewMachine,
  onEditSensor,
  onDeleteSensor,
  onAddNewSensor,
  onUpdateLayout,
}) => {
  const [activeTab, setActiveTab] = useState("machines")

  // Calculate unique lines
  const linesCount = new Set(machines.map((m) => m.work_center_id).filter(Boolean)).size

  return (
    <div className="space-y-6 pb-12">
      {/* Page Title & Mission */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Configuration Studio
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Provision machinery assets, bind high-frequency edge sensors, and configure bearing kinematics.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono text-xs px-2.5 py-1">
            ISO 10816 / 20816 Standard
          </Badge>
          <Badge variant="secondary" className="font-mono text-xs px-2.5 py-1">
            26.6 kHz Sampling
          </Badge>
        </div>
      </div>

      {/* Summary KPI Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="shadow-xs">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-9 w-9 rounded-md bg-muted flex items-center justify-center shrink-0">
              <Server className="h-4 w-4 text-foreground" />
            </div>
            <div>
              <span className="text-[11px] font-medium text-muted-foreground block leading-none">
                Total Machines
              </span>
              <span className="text-xl font-bold font-mono text-foreground leading-tight">
                {machines.length}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-9 w-9 rounded-md bg-muted flex items-center justify-center shrink-0">
              <Radio className="h-4 w-4 text-emerald-500" />
            </div>
            <div>
              <span className="text-[11px] font-medium text-muted-foreground block leading-none">
                Mapped Sensors
              </span>
              <span className="text-xl font-bold font-mono text-foreground leading-tight">
                {masterTables.length}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-9 w-9 rounded-md bg-muted flex items-center justify-center shrink-0">
              <Layers className="h-4 w-4 text-foreground" />
            </div>
            <div>
              <span className="text-[11px] font-medium text-muted-foreground block leading-none">
                Production Lines
              </span>
              <span className="text-xl font-bold font-mono text-foreground leading-tight">
                {linesCount || 1}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-9 w-9 rounded-md bg-muted flex items-center justify-center shrink-0">
              <Activity className="h-4 w-4 text-foreground" />
            </div>
            <div>
              <span className="text-[11px] font-medium text-muted-foreground block leading-none">
                Bearing Checkpoints
              </span>
              <span className="text-xl font-bold font-mono text-foreground leading-tight">
                {masterTables.filter((t) => t.no_of_balls && t.pitch_circle_diameter).length}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Studio Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full max-w-xl">
          <TabsTrigger value="machines" className="text-xs gap-1.5">
            <Server className="h-3.5 w-3.5" />
            <span>Machines ({machines.length})</span>
          </TabsTrigger>
          <TabsTrigger value="sensors" className="text-xs gap-1.5">
            <Radio className="h-3.5 w-3.5" />
            <span>Sensors ({masterTables.length})</span>
          </TabsTrigger>
          <TabsTrigger value="defects" className="text-xs gap-1.5">
            <Calculator className="h-3.5 w-3.5" />
            <span>Defect Orders</span>
          </TabsTrigger>
          <TabsTrigger value="grid" className="text-xs gap-1.5">
            <Grid className="h-3.5 w-3.5" />
            <span>3D Placement</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Machine Catalog */}
        <TabsContent value="machines" className="space-y-4 pt-2">
          <MachineList
            machines={machines}
            masterTables={masterTables}
            searchQuery={searchQuery}
            onEdit={onEditMachine}
            onDelete={onDeleteMachine}
            onAddSensorForMachine={onAddSensorForMachine}
            onAddNewMachine={onAddNewMachine}
          />
        </TabsContent>

        {/* Tab 2: Sensor Checkpoint Mapping */}
        <TabsContent value="sensors" className="space-y-4 pt-2">
          <SensorList
            masterTables={masterTables}
            machines={machines}
            searchQuery={searchQuery}
            onEdit={onEditSensor}
            onDelete={onDeleteSensor}
            onAddNewSensor={onAddNewSensor}
          />
        </TabsContent>

        {/* Tab 3: Bearing Defect Diagnostic Calculator */}
        <TabsContent value="defects" className="space-y-4 pt-2">
          <DefectCalculatorView machines={machines} masterTables={masterTables} />
        </TabsContent>

        {/* Tab 4: Isometric Layout Coordinator */}
        <TabsContent value="grid" className="space-y-4 pt-2">
          <IsometricPlacementView machines={machines} onUpdateLayout={onUpdateLayout} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
