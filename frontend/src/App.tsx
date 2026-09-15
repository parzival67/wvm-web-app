import React, { useState, useEffect, useCallback } from "react"
import { ThemeProvider } from "@/context/ThemeContext"
import { Sidebar } from "@/components/layout/Sidebar"
import { Header } from "@/components/layout/Header"
import { ConfigurationPage } from "@/pages/ConfigurationPage"
import { RoadmapPlaceholder } from "@/pages/RoadmapPlaceholder"
import { MachineModal } from "@/components/config/MachineModal"
import { SensorModal } from "@/components/config/SensorModal"
import {
  api,
  Machine,
  MachineCreate,
  MasterTable,
  MasterTableCreate,
} from "@/services/api"

export const AppContent: React.FC = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem("wvm-sidebar-collapsed") === "true"
  })
  const [activeNav, setActiveNav] = useState<string>("config")
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [backendOnline, setBackendOnline] = useState<boolean>(false)

  // Data states
  const [machines, setMachines] = useState<Machine[]>([])
  const [masterTables, setMasterTables] = useState<MasterTable[]>([])
  const [loading, setLoading] = useState<boolean>(true)

  // Modal states
  const [machineModalOpen, setMachineModalOpen] = useState<boolean>(false)
  const [editingMachine, setEditingMachine] = useState<Machine | null>(null)
  const [sensorModalOpen, setSensorModalOpen] = useState<boolean>(false)
  const [editingSensor, setEditingSensor] = useState<MasterTable | null>(null)
  const [preselectedMachineId, setPreselectedMachineId] = useState<number | undefined>(undefined)

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      localStorage.setItem("wvm-sidebar-collapsed", String(next))
      return next
    })
  }

  // Fetch initial data & check health
  const refreshData = useCallback(async () => {
    setLoading(true)
    try {
      const isHealthy = await api.checkHealth()
      setBackendOnline(isHealthy)

      const [machinesData, tablesData] = await Promise.all([
        api.getMachines(),
        api.getMasterTables(),
      ])
      setMachines(machinesData)
      setMasterTables(tablesData)
    } catch (err) {
      console.warn("Using local state / fallback:", err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshData()
  }, [refreshData])

  // Machine Actions
  const handleOpenAddMachine = () => {
    setEditingMachine(null)
    setMachineModalOpen(true)
  }

  const handleOpenEditMachine = (machine: Machine) => {
    setEditingMachine(machine)
    setMachineModalOpen(true)
  }

  const handleSaveMachine = async (data: MachineCreate, id?: number) => {
    if (id) {
      const updated = await api.updateMachine(id, data)
      setMachines((prev) => prev.map((m) => (m.id === id ? updated : m)))
    } else {
      const created = await api.createMachine(data)
      setMachines((prev) => [...prev, created])
    }
  }

  const handleDeleteMachine = async (id: number) => {
    if (window.confirm("Are you sure you want to delete this machine asset and its mapped sensors?")) {
      await api.deleteMachine(id)
      setMachines((prev) => prev.filter((m) => m.id !== id))
      setMasterTables((prev) => prev.filter((t) => t.machine_id !== id))
    }
  }

  // Sensor Actions
  const handleOpenAddSensor = (machineId?: number) => {
    setEditingSensor(null)
    setPreselectedMachineId(machineId)
    setSensorModalOpen(true)
  }

  const handleOpenEditSensor = (sensor: MasterTable) => {
    setEditingSensor(sensor)
    setPreselectedMachineId(sensor.machine_id)
    setSensorModalOpen(true)
  }

  const handleSaveSensor = async (data: MasterTableCreate, id?: number) => {
    if (id) {
      const updated = await api.updateMasterTable(id, data)
      setMasterTables((prev) => prev.map((t) => (t.id === id ? updated : t)))
    } else {
      const created = await api.createMasterTable(data)
      setMasterTables((prev) => [...prev, created])
    }
  }

  const handleDeleteSensor = async (id: number) => {
    if (window.confirm("Unbind this sensor node from the checkpoint?")) {
      await api.deleteMasterTable(id)
      setMasterTables((prev) => prev.filter((t) => t.id !== id))
    }
  }

  // Layout updates
  const handleUpdateLayout = async (
    id: number,
    grid_u: number,
    grid_v: number,
    line_name?: string
  ) => {
    await api.updateMachineLayout(id, { grid_u, grid_v, line_name })
    setMachines((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
              ...m,
              grid_u,
              grid_v,
              work_center_id: line_name || m.work_center_id,
            }
          : m
      )
    )
  }

  const uniqueLinesCount = new Set(machines.map((m) => m.work_center_id).filter(Boolean)).size

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground font-sans">
      {/* Collapsible Left Sidebar */}
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={toggleSidebar}
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        backendOnline={backendOnline}
        onRefreshData={refreshData}
      />

      {/* Main Workspace Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Top Action Header */}
        <Header
          onAddMachine={handleOpenAddMachine}
          onMapSensor={() => handleOpenAddSensor()}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          totalMachines={machines.length}
          totalSensors={masterTables.length}
          totalLines={uniqueLinesCount}
        />

        {/* Scrollable Main Content */}
        <main className="flex-1 overflow-y-auto px-6 py-6">
          {activeNav === "config" && (
            <ConfigurationPage
              machines={machines}
              masterTables={masterTables}
              searchQuery={searchQuery}
              onEditMachine={handleOpenEditMachine}
              onDeleteMachine={handleDeleteMachine}
              onAddSensorForMachine={(mId) => handleOpenAddSensor(mId)}
              onAddNewMachine={handleOpenAddMachine}
              onEditSensor={handleOpenEditSensor}
              onDeleteSensor={handleDeleteSensor}
              onAddNewSensor={() => handleOpenAddSensor()}
              onUpdateLayout={handleUpdateLayout}
            />
          )}

          {activeNav === "fleet" && (
            <RoadmapPlaceholder
              title="3D Isometric Live Fleet Overview"
              subtitle="Real-time 3D isometric shopfloor view with animated halos and ISO 10816 severity."
              details={[
                "SVG isometric projection engine driven by grid coordinates (U, V) configured in the Studio.",
                "Live alert halos (Green = OK, Amber = Warning, Red = Critical, Gray = Offline).",
                "Continuous telemetry feeds (Velocity RMS, Accel Peak, Crest Factor, Kurtosis).",
                "Zoom, pan, auto-fit and detailed machine inspection HUD.",
              ]}
              onBackToConfig={() => setActiveNav("config")}
            />
          )}

          {activeNav === "vibration" && (
            <RoadmapPlaceholder
              title="Scientific Vibration & FFT Workstation"
              subtitle="Raw waveform diagnostics, spectral integration, harmonic cursors and defect markers."
              details={[
                "High-speed Canvas plotting for raw 26.6 kHz time waveforms.",
                "Real-time FFT spectrum with Hanning, Hamming, Blackman-Harris windowing.",
                "Automatic defect frequency overlays (BPFO, BPFI, BSF, FTF) calculated from bearing parameters.",
                "Sideband cursors (Δf) and ISO 10816 velocity severity integration.",
              ]}
              onBackToConfig={() => setActiveNav("config")}
            />
          )}

          {activeNav === "devices" && (
            <RoadmapPlaceholder
              title="Edge Sensor Hardware Fleet"
              subtitle="Wireless vibration nodes, battery telemetry, sampling schedules and calibration."
              details={[
                "Provisioning and MAC address management for edge WVM hardware nodes.",
                "Over-the-air (OTA) firmware and sampling rate configuration (1 kHz to 26.6 kHz).",
                "Battery health, wireless RSSI signal strength, and transmission diagnostics.",
                "Measurement calibration signatures and baseline archiving.",
              ]}
              onBackToConfig={() => setActiveNav("config")}
            />
          )}
        </main>
      </div>

      {/* Machine Modal Dialog */}
      <MachineModal
        isOpen={machineModalOpen}
        onClose={() => setMachineModalOpen(false)}
        onSave={handleSaveMachine}
        initialData={editingMachine}
      />

      {/* Sensor Modal Dialog */}
      <SensorModal
        isOpen={sensorModalOpen}
        onClose={() => setSensorModalOpen(false)}
        onSave={handleSaveSensor}
        machines={machines}
        initialData={editingSensor}
        preselectedMachineId={preselectedMachineId}
      />
    </div>
  )
}

export function App() {
  return (
    <ThemeProvider defaultTheme="dark" storageKey="wvm-ui-theme">
      <AppContent />
    </ThemeProvider>
  )
}

export default App
