import axios from "axios"

export interface Machine {
  id: number
  work_center_id?: string | null
  type?: string | null
  make?: string | null
  model?: string | null
  year_of_installation?: number | null
  cnc_controller?: string | null
  cnc_controller_service?: string | null
  remarks?: string | null
  calibration_date?: string | null
  calibration_due_date?: string | null
  grid_u?: number | null
  grid_v?: number | null
}

export interface MachineCreate {
  work_center_id?: string
  type?: string
  make?: string
  model?: string
  year_of_installation?: number
  cnc_controller?: string
  cnc_controller_service?: string
  remarks?: string
  grid_u?: number
  grid_v?: number
}

export interface MasterTable {
  id: number
  machine_id: number
  device_id?: string | null
  measurement_point?: string | null
  ball_circle_diameter?: number | null
  pitch_circle_diameter?: number | null
  no_of_balls?: number | null
  angle?: number | null
  rpm?: number | null
}

export interface MasterTableCreate {
  machine_id: number
  device_id?: string
  measurement_point?: string
  ball_circle_diameter?: number
  pitch_circle_diameter?: number
  no_of_balls?: number
  angle?: number
  rpm?: number
}

export interface BearingDefectResults {
  machine_id: number
  total_measurement_points: number
  results: Array<{
    master_table_id: number
    device_id?: string
    measurement_point?: string
    parameters?: {
      no_of_balls: number
      ball_circle_diameter_mm: number
      pitch_circle_diameter_mm: number
      contact_angle_deg: number
      rpm: number
    }
    defect_frequencies?: {
      shaft_speed_hz: number
      bpfo_orders: number
      bpfo_hz: number
      bpfi_orders: number
      bpfi_hz: number
      bsf_orders: number
      bsf_hz: number
      ftf_orders: number
      ftf_hz: number
    }
    error?: string
  }>
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 5000,
})

// Initial Seed / Fallback state for seamless preview & offline testing
let mockMachines: Machine[] = [
  {
    id: 1,
    work_center_id: "BLOCK",
    type: "CNC Milling 5-Axis",
    make: "Makino",
    model: "D500",
    year_of_installation: 2021,
    cnc_controller: "Fanuc 31i-B5",
    grid_u: 0,
    grid_v: 0,
    remarks: "Cylinder Block Machining Cell 1",
  },
  {
    id: 2,
    work_center_id: "BLOCK",
    type: "CNC Milling 5-Axis",
    make: "Makino",
    model: "D500",
    year_of_installation: 2021,
    cnc_controller: "Fanuc 31i-B5",
    grid_u: 1,
    grid_v: 0,
    remarks: "Cylinder Block Machining Cell 2",
  },
  {
    id: 3,
    work_center_id: "CRANK",
    type: "Crankshaft Grinder",
    make: "Junker",
    model: "Jucrank 6S",
    year_of_installation: 2022,
    cnc_controller: "Siemens Sinumerik 840D",
    grid_u: 0,
    grid_v: 1,
    remarks: "Rough & Finish Pin Grinder",
  },
  {
    id: 4,
    work_center_id: "CRANK",
    type: "Deep Hole Drilling",
    make: "TBT",
    model: "BW200-2",
    year_of_installation: 2020,
    cnc_controller: "Fanuc 0i-MF",
    grid_u: 1,
    grid_v: 1,
    remarks: "Oil Duct Precision Gun Drill",
  },
  {
    id: 5,
    work_center_id: "HEAD",
    type: "High-Speed Machining Center",
    make: "DMG MORI",
    model: "NHX 4000",
    year_of_installation: 2023,
    cnc_controller: "CELOS with MAPPS V",
    grid_u: 0,
    grid_v: 2,
    remarks: "Cylinder Head Valve Guide Line",
  },
]

let mockMasterTables: MasterTable[] = [
  {
    id: 1,
    machine_id: 1,
    device_id: "WVM_NODE_01",
    measurement_point: "Spindle DE (Drive End)",
    ball_circle_diameter: 8.5,
    pitch_circle_diameter: 55.0,
    no_of_balls: 12,
    angle: 15.0,
    rpm: 1500,
  },
  {
    id: 2,
    machine_id: 1,
    device_id: "WVM_NODE_02",
    measurement_point: "Spindle NDE (Non-Drive End)",
    ball_circle_diameter: 7.0,
    pitch_circle_diameter: 42.0,
    no_of_balls: 10,
    angle: 0.0,
    rpm: 1500,
  },
  {
    id: 3,
    machine_id: 3,
    device_id: "WVM_NODE_03",
    measurement_point: "Wheelhead Spindle Drive",
    ball_circle_diameter: 12.0,
    pitch_circle_diameter: 75.0,
    no_of_balls: 14,
    angle: 25.0,
    rpm: 3000,
  },
  {
    id: 4,
    machine_id: 5,
    device_id: "WVM_NODE_04",
    measurement_point: "Direct Drive Spindle Main",
    ball_circle_diameter: 10.0,
    pitch_circle_diameter: 65.0,
    no_of_balls: 13,
    angle: 18.0,
    rpm: 4200,
  },
]

export function computeBearingDefectsLocally(params: {
  no_of_balls: number
  ball_circle_diameter: number
  pitch_circle_diameter: number
  angle: number
  rpm: number
}) {
  const { no_of_balls, ball_circle_diameter, pitch_circle_diameter, angle, rpm } = params
  const fr = rpm / 60.0
  const angleRad = (angle * Math.PI) / 180.0
  const gamma = (ball_circle_diameter / pitch_circle_diameter) * Math.cos(angleRad)

  const bpfo_orders = (no_of_balls / 2.0) * (1.0 - gamma)
  const bpfi_orders = (no_of_balls / 2.0) * (1.0 + gamma)
  const bsf_orders =
    (pitch_circle_diameter / (2.0 * ball_circle_diameter)) * (1.0 - gamma * gamma)
  const ftf_orders = 0.5 * (1.0 - gamma)

  return {
    shaft_speed_hz: fr,
    bpfo_orders,
    bpfo_hz: bpfo_orders * fr,
    bpfi_orders,
    bpfi_hz: bpfi_orders * fr,
    bsf_orders,
    bsf_hz: bsf_orders * fr,
    ftf_orders,
    ftf_hz: ftf_orders * fr,
  }
}

export const api = {
  checkHealth: async (): Promise<boolean> => {
    try {
      const res = await apiClient.get("/health")
      return res.data?.status === "healthy"
    } catch {
      return false
    }
  },

  getMachines: async (): Promise<Machine[]> => {
    try {
      const res = await apiClient.get("/machine/")
      if (Array.isArray(res.data) && res.data.length > 0) {
        mockMachines = res.data
        return res.data
      }
      return mockMachines
    } catch {
      return [...mockMachines]
    }
  },

  createMachine: async (machine: MachineCreate): Promise<Machine> => {
    try {
      const res = await apiClient.post("/machine/", machine)
      return res.data
    } catch {
      const newMachine: Machine = {
        id: Math.max(0, ...mockMachines.map((m) => m.id)) + 1,
        ...machine,
      }
      mockMachines.push(newMachine)
      return newMachine
    }
  },

  updateMachine: async (id: number, machine: Partial<MachineCreate>): Promise<Machine> => {
    try {
      const res = await apiClient.put(`/machine/${id}`, machine)
      return res.data
    } catch {
      const idx = mockMachines.findIndex((m) => m.id === id)
      if (idx !== -1) {
        mockMachines[idx] = { ...mockMachines[idx], ...machine }
        return mockMachines[idx]
      }
      throw new Error("Machine not found")
    }
  },

  deleteMachine: async (id: number): Promise<void> => {
    try {
      await apiClient.delete(`/machine/${id}`)
    } catch {
      mockMachines = mockMachines.filter((m) => m.id !== id)
      mockMasterTables = mockMasterTables.filter((m) => m.machine_id !== id)
    }
  },

  updateMachineLayout: async (
    id: number,
    layout: { grid_u?: number; grid_v?: number; line_name?: string }
  ) => {
    try {
      const res = await apiClient.patch(`/machine/${id}/layout`, null, { params: layout })
      return res.data
    } catch {
      const m = mockMachines.find((x) => x.id === id)
      if (m) {
        if (layout.grid_u !== undefined) m.grid_u = layout.grid_u
        if (layout.grid_v !== undefined) m.grid_v = layout.grid_v
        if (layout.line_name !== undefined) m.work_center_id = layout.line_name
      }
      return { status: "success", machine_id: id }
    }
  },

  getMasterTables: async (machineId?: number): Promise<MasterTable[]> => {
    try {
      const params = machineId ? { machine_id: machineId } : {}
      const res = await apiClient.get("/master-table/", { params })
      if (Array.isArray(res.data) && res.data.length > 0) {
        return res.data
      }
      return machineId
        ? mockMasterTables.filter((m) => m.machine_id === machineId)
        : mockMasterTables
    } catch {
      return machineId
        ? mockMasterTables.filter((m) => m.machine_id === machineId)
        : [...mockMasterTables]
    }
  },

  createMasterTable: async (data: MasterTableCreate): Promise<MasterTable> => {
    try {
      const res = await apiClient.post("/master-table/", data)
      return res.data
    } catch {
      const newEntry: MasterTable = {
        id: Math.max(0, ...mockMasterTables.map((m) => m.id)) + 1,
        ...data,
      }
      mockMasterTables.push(newEntry)
      return newEntry
    }
  },

  updateMasterTable: async (
    id: number,
    data: Partial<MasterTableCreate>
  ): Promise<MasterTable> => {
    try {
      const res = await apiClient.put(`/master-table/${id}`, data)
      return res.data
    } catch {
      const idx = mockMasterTables.findIndex((m) => m.id === id)
      if (idx !== -1) {
        mockMasterTables[idx] = { ...mockMasterTables[idx], ...data }
        return mockMasterTables[idx]
      }
      throw new Error("Master table record not found")
    }
  },

  deleteMasterTable: async (id: number): Promise<void> => {
    try {
      await apiClient.delete(`/master-table/${id}`)
    } catch {
      mockMasterTables = mockMasterTables.filter((m) => m.id !== id)
    }
  },

  getMachineDefects: async (
    machineId: number,
    overrideRpm?: number
  ): Promise<BearingDefectResults> => {
    try {
      const params = overrideRpm ? { override_rpm: overrideRpm } : {}
      const res = await apiClient.get(`/defects/machine/${machineId}`, { params })
      return res.data
    } catch {
      const tables = mockMasterTables.filter((m) => m.machine_id === machineId)
      return {
        machine_id: machineId,
        total_measurement_points: tables.length,
        results: tables.map((t) => {
          if (
            !t.no_of_balls ||
            !t.ball_circle_diameter ||
            !t.pitch_circle_diameter ||
            t.angle === null ||
            t.angle === undefined
          ) {
            return {
              master_table_id: t.id,
              device_id: t.device_id || "",
              measurement_point: t.measurement_point || "",
              error: "Missing bearing geometry parameters",
            }
          }
          const rpm = overrideRpm || t.rpm || 1500
          const defects = computeBearingDefectsLocally({
            no_of_balls: t.no_of_balls,
            ball_circle_diameter: t.ball_circle_diameter,
            pitch_circle_diameter: t.pitch_circle_diameter,
            angle: t.angle,
            rpm,
          })
          return {
            master_table_id: t.id,
            device_id: t.device_id || "",
            measurement_point: t.measurement_point || "",
            parameters: {
              no_of_balls: t.no_of_balls,
              ball_circle_diameter_mm: t.ball_circle_diameter,
              pitch_circle_diameter_mm: t.pitch_circle_diameter,
              contact_angle_deg: t.angle,
              rpm,
            },
            defect_frequencies: defects,
          }
        }),
      }
    }
  },
}
