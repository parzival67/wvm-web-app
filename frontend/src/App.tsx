import React, { useState, useEffect, useCallback, useMemo } from "react"
import { ThemeProvider } from "@/context/ThemeContext"
import { Sidebar } from "@/components/layout/Sidebar"
import { ConfigurationPage } from "@/pages/ConfigurationPage"
import { FleetOverviewPage } from "@/pages/FleetOverviewPage"
import { VibrationWorkstation } from "@/components/vibration/VibrationWorkstation"
import { MachineModal } from "@/components/config/MachineModal"
import { SensorModal } from "@/components/config/SensorModal"
import { EngineeringHelpModal } from "@/components/vibration/EngineeringHelpModal"
import { InfrastructureStatusModal } from "@/components/infrastructure/InfrastructureStatusModal"
import {
  api,
  Machine,
  MachineCreate,
  MasterTable,
  MasterTableCreate,
} from "@/services/api"

export type NavSection = "config" | "fleet" | "vibration" | "analytics"

interface NavState {
  section: NavSection
  machineId?: number
  checkpointId?: number
  mode?: "diagnostic" | "trending" | "waterfall"
}

function parseUrlRoute(): NavState {
  // 1. Path segment (e.g. /vibration, /fleet, /config, /analytics)
  const pathPart = window.location.pathname.replace(/^\/+/, "").split("/")[0].toLowerCase()
  // 2. Hash segment fallback (e.g. #vibration, #/vibration)
  const hashPart = window.location.hash.replace(/^[#/]+/, "").split("?")[0].toLowerCase()

  // 3. Query string (from search or hash)
  const searchStr =
    window.location.search ||
    (window.location.hash.includes("?") ? window.location.hash.slice(window.location.hash.indexOf("?")) : "")
  const searchParams = new URLSearchParams(searchStr)
  const machineIdParam = searchParams.get("machineId")
  const checkpointIdParam = searchParams.get("checkpointId")
  const modeParam = searchParams.get("mode") as "diagnostic" | "trending" | "waterfall" | null
  const validMode = modeParam === "diagnostic" || modeParam === "trending" || modeParam === "waterfall" ? modeParam : undefined
  const machineId = machineIdParam && !isNaN(Number(machineIdParam)) ? Number(machineIdParam) : undefined
  const checkpointId = checkpointIdParam && !isNaN(Number(checkpointIdParam)) ? Number(checkpointIdParam) : undefined

  if (pathPart === "analytics" || hashPart === "analytics") {
    return { section: "vibration" as NavSection, mode: "diagnostic" as const, machineId, checkpointId }
  }
  if (pathPart === "vibration" || hashPart === "vibration") {
    return { section: "vibration" as NavSection, mode: validMode || "diagnostic", machineId, checkpointId }
  }
  if (pathPart === "fleet" || hashPart === "fleet") {
    return { section: "fleet", machineId, checkpointId }
  }
  if (pathPart === "config" || hashPart === "config") {
    return { section: "config", machineId, checkpointId }
  }

  // 4. LocalStorage memory fallback
  const saved = localStorage.getItem("wvm-active-nav") as NavSection
  if (saved === "analytics") {
    return { section: "vibration" as NavSection, mode: "diagnostic" as const, machineId, checkpointId }
  }
  if (saved === "vibration" || saved === "fleet" || saved === "config") {
    return { section: saved, mode: validMode || "diagnostic", machineId, checkpointId }
  }

  return { section: "config", machineId, checkpointId }
}

export const AppContent: React.FC = () => {
  // URL-driven persistent route state
  const initialNav = useMemo(() => parseUrlRoute(), [])
  const [activeNav, setActiveNav] = useState<NavSection>(initialNav.section)
  const [diagMachineId, setDiagMachineId] = useState<number | undefined>(initialNav.machineId)
  const [diagCheckpointId, setDiagCheckpointId] = useState<number | undefined>(initialNav.checkpointId)
  const [diagMode, setDiagMode] = useState<"diagnostic" | "trending" | "waterfall" | undefined>(initialNav.mode)
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [, setBackendOnline] = useState<boolean>(false)

  // Data states
  const [machines, setMachines] = useState<Machine[]>([])
  const [masterTables, setMasterTables] = useState<MasterTable[]>([])

  // Modal states
  const [machineModalOpen, setMachineModalOpen] = useState<boolean>(false)
  const [editingMachine, setEditingMachine] = useState<Machine | null>(null)
  const [sensorModalOpen, setSensorModalOpen] = useState<boolean>(false)
  const [editingSensor, setEditingSensor] = useState<MasterTable | null>(null)
  const [preselectedMachineId, setPreselectedMachineId] = useState<number | undefined>(undefined)
  const [helpModalOpen, setHelpModalOpen] = useState<boolean>(false)
  const [infraModalOpen, setInfraModalOpen] = useState<boolean>(false)

  // Synchronized route navigation handler
  const navigate = useCallback(
    (
      section: NavSection,
      params?: {
        machineId?: number
        checkpointId?: number
        mode?: "diagnostic" | "trending" | "waterfall"
      }
    ) => {
      const targetSection: NavSection = section === "analytics" ? "vibration" : section
      const targetMode = params?.mode || "diagnostic"
      setActiveNav(targetSection)
      localStorage.setItem("wvm-active-nav", targetSection)
      setDiagMode(targetMode)

      const searchParams = new URLSearchParams()
      if (params?.machineId != null) {
        searchParams.set("machineId", String(params.machineId))
        setDiagMachineId(params.machineId)
      } else if (targetSection !== "vibration") {
        setDiagMachineId(undefined)
      }

      if (params?.checkpointId != null) {
        searchParams.set("checkpointId", String(params.checkpointId))
        setDiagCheckpointId(params.checkpointId)
      } else if (targetSection !== "vibration") {
        setDiagCheckpointId(undefined)
      }

      if (targetMode) {
        searchParams.set("mode", targetMode)
      }

      const queryStr = searchParams.toString() ? `?${searchParams.toString()}` : ""
      const targetUrl = `/${targetSection}${queryStr}`

      if (window.location.pathname + window.location.search !== targetUrl) {
        window.history.pushState({ section: targetSection, ...params }, "", targetUrl)
      }
    },
    []
  )

  // Sync initial URL on mount if at root
  useEffect(() => {
    const searchParams = new URLSearchParams()
    if (diagMachineId != null) searchParams.set("machineId", String(diagMachineId))
    if (diagCheckpointId != null) searchParams.set("checkpointId", String(diagCheckpointId))
    if (diagMode != null && activeNav === "vibration") searchParams.set("mode", diagMode)
    const queryStr = searchParams.toString() ? `?${searchParams.toString()}` : ""
    const targetUrl = `/${activeNav}${queryStr}`
    if (window.location.pathname + window.location.search !== targetUrl) {
      window.history.replaceState({ section: activeNav }, "", targetUrl)
    }
  }, [activeNav, diagMachineId, diagCheckpointId, diagMode])

  // Listen to browser Back and Forward button events
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseUrlRoute()
      setActiveNav(parsed.section)
      setDiagMachineId(parsed.machineId)
      setDiagCheckpointId(parsed.checkpointId)
      if (parsed.mode) setDiagMode(parsed.mode)
    }

    window.addEventListener("popstate", handlePopState)
    return () => window.removeEventListener("popstate", handlePopState)
  }, [])

  // Fetch initial data & check health (auto-retry if sidecar is still warming up)
  const refreshData = useCallback(async () => {
    try {
      const isHealthy = await api.checkHealth()
      setBackendOnline(isHealthy)
      if (!isHealthy) {
        return false
      }

      const [machinesData, tablesData] = await Promise.all([
        api.getMachines(),
        api.getMasterTables(),
      ])
      setMachines(machinesData)
      setMasterTables(tablesData)
      return true
    } catch (err) {
      console.warn("Using local state / fallback:", err)
      return false
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    let retryTimer: number | null = null
    let attempts = 0

    const run = async () => {
      const ok = await refreshData()
      if (!ok && !cancelled && attempts < 12) {
        attempts += 1
        retryTimer = window.setTimeout(run, 2000)
      }
    }

    run()
    return () => {
      cancelled = true
      if (retryTimer !== null) window.clearTimeout(retryTimer)
    }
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
      {/* Minimal Icon Rail Sidebar */}
      <Sidebar
        activeNav={activeNav}
        onSelectNav={(id) => navigate(id as NavSection)}
        onOpenHelp={() => setHelpModalOpen(true)}
        onOpenInfrastructure={() => setInfraModalOpen(true)}
      />

      {/* Main Workspace Area (Each section hosts its own top toolbar) */}
      <div className={`flex-1 flex flex-col h-full overflow-hidden ${activeNav === "vibration" ? "bg-background" : "bg-white dark:bg-background"
        }`}>
        {/* Main Content */}
        <main className={`flex-1 ${activeNav === "vibration"
          ? "overflow-hidden p-2"
          : "overflow-y-auto px-4 py-3 bg-white dark:bg-background"
          }`}>
          {activeNav === "config" && (
            <ConfigurationPage
              machines={machines}
              masterTables={masterTables}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onEditMachine={handleOpenEditMachine}
              onDeleteMachine={handleDeleteMachine}
              onAddSensorForMachine={(mId) => handleOpenAddSensor(mId)}
              onAddSensor={() => handleOpenAddSensor()}
              onEditSensor={handleOpenEditSensor}
              onDeleteSensor={handleDeleteSensor}
              onOpenAddMachine={handleOpenAddMachine}
              onRefreshData={refreshData}
            />
          )}

          {activeNav === "fleet" && (
            <FleetOverviewPage
              machines={machines}
              masterTables={masterTables}
              onOpenInfrastructure={() => setInfraModalOpen(true)}
              onNavigateToConfig={(machineId) => {
                if (machineId) {
                  const m = machines.find((x) => x.id === machineId)
                  if (m) setSearchQuery(m.model || m.type || "")
                }
                navigate("config")
              }}
              onNavigateToDiagnostics={(machineId, checkpointId) => {
                navigate("vibration", { machineId, checkpointId })
              }}
            />
          )}

          {activeNav === "vibration" && (
            <VibrationWorkstation
              machines={machines}
              masterTables={masterTables}
              initialMachineId={diagMachineId}
              initialCheckpointId={diagCheckpointId}
              initialMode={diagMode || "diagnostic"}
              onNavigateToFleet={() => navigate("fleet")}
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

      {/* Vibration Engineering Documentation & Help Modal */}
      <EngineeringHelpModal
        open={helpModalOpen}
        onOpenChange={setHelpModalOpen}
      />

      {/* Industrial Edge Infrastructure & Multi-Aggregator Modal */}
      <InfrastructureStatusModal
        open={infraModalOpen}
        onOpenChange={setInfraModalOpen}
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
