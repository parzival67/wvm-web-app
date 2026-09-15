import React, { useState, useMemo } from "react"
import { Server, Radio, Calculator, CheckCircle2, AlertCircle } from "lucide-react"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { MachineList } from "@/components/config/MachineList"
import { SensorList } from "@/components/config/SensorList"
import { DefectCalculatorView } from "@/components/config/DefectCalculatorView"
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
}) => {
  const [activeTab, setActiveTab] = useState("machines")

  // Re-imagined summary calculations
  const machineStats = useMemo(() => {
    const total = machines.length
    const machineIdsWithSensors = new Set(masterTables.map((t) => t.machine_id))
    const monitored = machines.filter((m) => machineIdsWithSensors.has(m.id)).length
    const unmonitored = total - monitored
    const withCnc = machines.filter((m) => m.cnc_controller).length

    return { total, monitored, unmonitored, withCnc }
  }, [machines, masterTables])

  const sensorStats = useMemo(() => {
    const total = masterTables.length
    const withKinematics = masterTables.filter(
      (t) => t.no_of_balls && t.pitch_circle_diameter && t.ball_circle_diameter && t.angle !== null
    ).length
    const avgRpm =
      total > 0
        ? Math.round(masterTables.reduce((acc, t) => acc + (t.rpm || 1500), 0) / total)
        : 1500

    return { total, withKinematics, avgRpm }
  }, [masterTables])

  return (
    <div className="space-y-3 pb-8">
      {/* Reimagined Dual Summary Cards for Machines & Sensors */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Card 1: Machines Fleet */}
        <Card className="shadow-xs rounded-md border bg-card/70">
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-[3px] bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Server className="h-3.5 w-3.5" />
                </div>
                <div>
                  <span className="text-xs font-bold text-foreground block leading-tight">
                    Machine Assets
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Physical equipment registered in system
                  </span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-xl font-extrabold font-mono text-foreground leading-none">
                  {machineStats.total}
                </span>
                <span className="text-[10px] text-muted-foreground block font-mono">Units</span>
              </div>
            </div>

            <div className="mt-2.5 pt-2 border-t flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                <span>
                  <strong className="text-foreground">{machineStats.monitored}</strong> Monitored with Sensors
                </span>
              </div>
              {machineStats.unmonitored > 0 ? (
                <Badge variant="outline" className="text-[10px] font-mono rounded-[2px] px-1.5 py-0 text-amber-500 border-amber-500/30">
                  {machineStats.unmonitored} Standby
                </Badge>
              ) : (
                <Badge variant="outline" className="text-[10px] font-mono rounded-[2px] px-1.5 py-0 text-emerald-500 border-emerald-500/30">
                  100% Monitored
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Sensors & Kinematics */}
        <Card className="shadow-xs rounded-md border bg-card/70">
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-[3px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Radio className="h-3.5 w-3.5" />
                </div>
                <div>
                  <span className="text-xs font-bold text-foreground block leading-tight">
                    Sensor Nodes &amp; Checkpoints
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Telemetry checkpoints with bearing parameters
                  </span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-xl font-extrabold font-mono text-foreground leading-none">
                  {sensorStats.total}
                </span>
                <span className="text-[10px] text-muted-foreground block font-mono">Nodes</span>
              </div>
            </div>

            <div className="mt-2.5 pt-2 border-t flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                <span>
                  <strong className="text-foreground">{sensorStats.withKinematics}</strong> Bearing Kinematic Models Ready
                </span>
              </div>
              <span className="font-mono text-[10px] text-muted-foreground">
                Avg {sensorStats.avgRpm} RPM
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Studio Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-3">
        <TabsList className="h-8 p-0.5 rounded-[3px] bg-muted inline-flex">
          <TabsTrigger value="machines" className="h-7 px-3 text-xs gap-1.5 rounded-[2px]">
            <Server className="h-3 w-3" />
            <span>Machines ({machines.length})</span>
          </TabsTrigger>
          <TabsTrigger value="sensors" className="h-7 px-3 text-xs gap-1.5 rounded-[2px]">
            <Radio className="h-3 w-3" />
            <span>Sensors ({masterTables.length})</span>
          </TabsTrigger>
          <TabsTrigger value="defects" className="h-7 px-3 text-xs gap-1.5 rounded-[2px]">
            <Calculator className="h-3 w-3" />
            <span>Defect Orders</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Machine Catalog */}
        <TabsContent value="machines" className="space-y-3 pt-0">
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
        <TabsContent value="sensors" className="space-y-3 pt-0">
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
        <TabsContent value="defects" className="space-y-3 pt-0">
          <DefectCalculatorView machines={machines} masterTables={masterTables} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
