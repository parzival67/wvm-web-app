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
    if (window.confirm("Delete this machine asset and its mapped sensors?")) {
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

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground font-sans">
      {/* Collapsible Left Sidebar */}
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={toggleSidebar}
        activeNav={activeNav}
        onSelectNav={setActiveNav}
      />

      {/* Main Workspace Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Top Action Header */}
        <Header
          onAddMachine={handleOpenAddMachine}
          onMapSensor={() => handleOpenAddSensor()}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        {/* Scrollable Main Content */}
        <main className="flex-1 overflow-y-auto px-4 py-4">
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
            />
          )}

          {activeNav === "fleet" && (
            <RoadmapPlaceholder
              title="Fleet Overview (Card View)"
              subtitle="Card grid layout for all machines with integrated sensor telemetry feeds."
              details={[
                "Individual machine cards displaying status badges, model, and controllers.",
                "Live sensor readings embedded directly inside each machine card (Velocity RMS, Peak Accel, Crest Factor).",
                "ISO 10816 severity indicator ribbons on card borders.",
                "Quick action to expand into deep vibration diagnostics.",
              ]}
              onBackToConfig={() => setActiveNav("config")}
            />
          )}

          {activeNav === "vibration" && (
            <RoadmapPlaceholder
              title="Scientific Vibration Diagnostics"
              subtitle="Time-waveform and FFT spectrum workstation with harmonic cursors."
              details={[
                "Raw 26.6 kHz accelerometer waveform plotting.",
                "Real-time FFT spectra with Hanning, Hamming, and Flattop windowing.",
                "Automated defect markers (BPFO, BPFI, BSF, FTF) derived from bearing configuration.",
                "ISO 10816 velocity severity band integration.",
              ]}
              onBackToConfig={() => setActiveNav("config")}
            />
          )}

          {activeNav === "devices" && (
            <RoadmapPlaceholder
              title="Sensor Hardware Fleet"
              subtitle="Edge sensor node provisioning and wireless telemetry diagnostics."
              details={[
                "MAC address and wireless node binding.",
                "Battery percentage, RSSI signal strength, and transmission health.",
                "Sampling rate adjustments (1 kHz to 26.6 kHz).",
                "Baseline calibration management.",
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
