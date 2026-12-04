import axios from "axios"
import { getApiBase, getWsBase } from "@/config/runtimeConfig"

export interface Machine {
  id: number
  type?: string | null
  make?: string | null
  model?: string | null
  location?: string | null
  year_of_installation?: number | null
  cnc_controller?: string | null
  cnc_controller_service?: string | null
  remarks?: string | null
  calibration_date?: string | null
  calibration_due_date?: string | null
}

export interface MachineCreate {
  type?: string
  make?: string
  model?: string
  location?: string
  year_of_installation?: number
  cnc_controller?: string
  cnc_controller_service?: string
  remarks?: string
}

export interface PhysicalLocation {
  id: number
  name: string
  description?: string | null
  aggregator_id?: string | null
  aggregator_name?: string | null
  machine_count?: number
  created_at?: string | null
  updated_at?: string | null
}

export interface PhysicalLocationCreate {
  name: string
  description?: string
  aggregator_id?: string
  aggregator_name?: string
}

export interface MasterTable {
  id: number
  machine_id: number
  device_id?: string | null
  measurement_point?: string | null
  location?: string | null
  ball_circle_diameter?: number | null
  pitch_circle_diameter?: number | null
  no_of_balls?: number | null
  angle?: number | null
  rpm?: number | null
  sample_interval_sec?: number | null
  sample_duration_sec?: number | null
  measurement_axis?: string | null
  accel_range_g?: number | null

  // Triggering Configuration
  trigger_mode?: "interval" | "threshold" | "machining" | "manual" | string | null
  state_node_id?: string | null
  state_node_channel?: string | null
  idle_current?: number | null
  idle_tolerance_pct?: number | null
  idle_dwell_sec?: number | null
  idle_duration_sec?: number | null
  idle_current_min?: number | null
  idle_current_max?: number | null
  cooldown_sec?: number | null
}

export interface MasterTableCreate {
  machine_id: number
  device_id?: string
  measurement_point?: string
  location?: string
  ball_circle_diameter?: number
  pitch_circle_diameter?: number
  no_of_balls?: number
  angle?: number
  rpm?: number
  sample_interval_sec?: number
  sample_duration_sec?: number
  measurement_axis?: string
  accel_range_g?: number

  // Triggering Configuration
  trigger_mode?: "interval" | "threshold" | "machining" | "manual" | string
  state_node_id?: string
  state_node_channel?: string
  idle_current?: number
  idle_tolerance_pct?: number
  idle_dwell_sec?: number
  idle_duration_sec?: number
  idle_current_min?: number
  idle_current_max?: number
  cooldown_sec?: number
}

export interface Checkpoint {
  id: number
  master_id: number
  start?: string | null
  end?: string | null
  duration?: number | null
  is_base?: boolean
  axis?: string | null
  accel_rms?: number | null
  accel_peak?: number | null
  accel_p2p?: number | null
  crest_factor?: number | null
  kurtosis?: number | null
  velocity_rms?: number | null
  iso_zone?: string | null

  // Trigger origin & metadata
  trigger_type?: "interval" | "threshold" | "machining" | "manual" | string | null
  trigger_details?: any
  name?: string | null
  has_waveform?: boolean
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

export interface FftPlotResponse {
  checkpoint_id: number
  axis: string
  sample_count: number
  rms: number
  dominant_frequency_hz: number
  dominant_amplitude: number
  sampling_rate_hz: number
  freq_min: number
  freq_max: number
  max_points: number
  point_count: number
  frequencies: number[]
  magnitudes: number[]
  magnitudes_x?: number[]
  magnitudes_y?: number[]
  magnitudes_z?: number[]
  unit?: string
  rpm?: number | null
  defect_frequencies?: any
}

export interface TimeDomainPlotResponse {
  checkpoint_id: number
  axis: string
  point_count: number
  timestamps: string[]
  values: number[]
  times?: number[]
  sample_rate?: number
  rms?: number | null
  peak?: number | null
  p2p?: number | null
  crest_factor?: number | null
  kurtosis?: number | null
  total_session_duration?: number
  zoom_start_sec?: number
  zoom_end_sec?: number
  is_zoomed?: boolean
  is_raw_resolution?: boolean
}

export interface CheckpointBrief {
  id: number
  start: string | null
  is_base: boolean
  velocity_rms?: number | null
  trigger_type?: "interval" | "threshold" | "machining" | "manual" | string | null
  name?: string | null
  has_waveform?: boolean
}

export interface StateNodeChannelConfig {
  enabled?: boolean
  scale_factor?: number
  bias_mv?: number
  noise_cutoff?: number
  idle_threshold?: number
  production_threshold?: number
}

export interface StateNodeRemoteConfig {
  device_id?: string
  publish_interval_ms?: number
  wifi?: {
    ssid?: string
    password?: string
  }
  mqtt?: {
    uri?: string
    client_id?: string
    username?: string
    password?: string
  }
  channels?: Record<string, StateNodeChannelConfig>
}

export interface StateNode {
  device_id: string
  name?: string | null
  ip?: string | null
  publish_interval_ms?: number
  channels_config?: Record<string, StateNodeChannelConfig>
  last_readings?: Record<string, number>
  last_seen?: string | null
  last_seen_sec_ago?: number
  is_online: boolean
}

export interface DeviceNode {
  device_id: string
  ip: string
  mac?: string
  state: "ONLINE" | "STANDBY" | "STREAMING" | "OFFLINE" | string
  rssi?: number
  battery_v?: number
  firmware?: string
  sampling_rate_hz?: number
  accel_range_g?: number
  measurement_axis?: string
  sample_duration_s?: number
  last_seen?: string
  online?: boolean
}

export interface SensorDeviceStatus {
  device_id: string
  sensor_id: number
  online: boolean
  reachable: boolean
  last_seen_sec_ago: number | null
  last_seen: string | null
  ip?: string
  rssi?: number
  effective_interval_sec: number
  state: "ONLINE" | "OFFLINE"
}

export interface TrendPoint {
  checkpoint_id: number
  master_id: number
  sensor_name?: string
  timestamp: string
  axis: string
  accel_rms: number | null
  accel_peak: number | null
  accel_p2p: number | null
  crest_factor: number | null
  kurtosis: number | null
  velocity_rms: number | null
  iso_zone: string
  is_base: boolean
  trigger_type?: string | null
  name?: string | null
}

export interface TrendAnalyticsSummary {
  total_points: number
  trigger_counts?: Record<string, number>
  latest_timestamp?: string | null
  current_velocity_rms: number | null
  current_accel_rms: number | null
  current_iso_zone: string
  baseline_velocity_rms: number | null
  baseline_accel_rms: number | null
  velocity_slope_per_day: number | null
  projected_days_to_alert: number | null
  degradation_mode?: "stable" | "linear" | "accelerated"
  r_squared?: number
  stat_limit_2sigma?: number | null
  stat_limit_baseline_50pct?: number | null
  mean_velocity_rms?: number
  std_velocity_rms?: number
  regression_t0?: number | null
  regression_intercept?: number | null
  mean_kurtosis: number | null
  peak_crest_factor: number | null
}

export interface SensorStatusesResponse {
  mqtt_connected: boolean
  timestamp: string
  statuses: Record<string, SensorDeviceStatus>
}

export interface FirmwareBinary {
  id: number
  version: string
  filename: string
  file_size_bytes: number
  file_size_kb: number
  file_size_mb: number
  sha256_checksum: string
  description?: string | null
  is_active: boolean
  uploaded_at: string
  download_url: string
}

export interface DeviceOtaHistoryItem {
  id: number
  device_id: string
  firmware_id?: number | null
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "CANCELLED" | string
  progress_pct: number
  source_ip?: string | null
  previous_firmware?: string | null
  target_firmware?: string | null
  error_message?: string | null
  started_at: string
  completed_at?: string | null
  duration_sec?: number | null
}

export interface FleetOtaDevice {
  device_id: string
  ip: string
  port?: number
  online: boolean
  state: string
  rssi: number
  battery_v: number
  current_firmware: string
  ota_progress: number
  accel_range_g?: number
  measurement_axis?: string
  sensitivity_g_lsb?: number
  calibration_status?: string
  calibration_offset_g?: number
  cal_offset_x?: number | null
  cal_offset_y?: number | null
  cal_offset_z?: number | null
  cal_active?: boolean
  pkts?: number | null
  samples?: number | null
  q_len?: number | null
  fifo_lvl?: number | null
  last_err?: number | null
  s_ret?: number | null
  reset_reason?: number | null
  reg_dump?: {
    ctrl1?: number
    fifo_ctrl3?: number
    fifo_ctrl4?: number
    status?: number
    fifo_status?: number
  } | null
  machine_name?: string | null
  last_calibrated_at?: string | null
  last_self_test_at?: string | null
  last_self_test_result?: string | null
  db_persisted?: boolean
  last_seen?: string | null
  last_seen_sec_ago?: number | null
  last_update?: {
    history_id: number
    status: string
    progress_pct: number
    previous_firmware?: string | null
    target_firmware?: string | null
    error_message?: string | null
    started_at?: string | null
    completed_at?: string | null
  } | null
}

export interface FleetOtaStatusResponse {
  mqtt_connected: boolean
  broker?: string
  broker_port?: number
  broker_user?: string
  server_lan_ip: string
  server_port: number
  active_firmware?: {
    id: number
    version: string
    filename: string
    file_size_bytes: number
    sha256: string
    download_url: string
  } | null
  total_nodes: number
  online_nodes: number
  fleet: FleetOtaDevice[]
  timestamp: string
}

export interface PushOtaRequest {
  device_ids: string[]
  firmware_id?: number
  custom_url?: string
}

export interface BrokerSettings {
  broker: string
  port: number
  user?: string
  passkey?: string
  connected: boolean
  socket_open?: boolean
}

export interface UpdateBrokerRequest {
  broker: string
  port: number
  user?: string
  passkey?: string
}



export interface ConnectionTestResult {
  status: string
  device_id: string
  mqtt_connected?: boolean
  ip?: string
  latency_ms: number
  battery_v: number
  battery_percent: number
  rssi: number
  signal_quality: string
  firmware?: string
  state?: string
  message: string
}

export interface DeviceConfigPayload {
  sampling_rate_hz?: number
  accel_range_g?: number
  measurement_axis?: string
  sample_duration_s?: number
  sample_interval_s?: number
}

export interface DeviceConfigResponse {
  status: string
  device_id: string
  online: boolean
  state: string
  ip: string
  port?: number
  rssi?: number
  battery_v?: number
  last_seen?: string
  last_seen_sec_ago?: number
  settings: {
    accel_range_g: number
    measurement_axis: string
    sampling_rate_hz: number
    sensitivity_g_lsb: number
    sample_duration_s?: number
    sample_interval_s?: number
  }
  mapped_sensor_id?: number
  measurement_point?: string
  mqtt_connected: boolean
  config_synced_at?: string
  timestamp?: string
  updated?: boolean
  dispatched_commands?: string[]
  db_synced?: boolean
  message?: string
}

export interface OverviewParameter {
  actual_parameter_name: string
  internal_parameter_name: string
  parameter_value: number
  parameter_state: "OK" | "WARNING" | "CRITICAL" | string
  unit: string
  warning_limit: number
  critical_limit: number
  latest_update_time: string | null
}

export interface OverviewSensorItem {
  master_id: number
  device_id?: string | null
  measurement_point?: string | null
  rpm?: number | null
  sensor_state: "OK" | "WARNING" | "CRITICAL" | "DISCONNECTED" | string
  latest_checkpoint_id?: number | null
  latest_timestamp?: string | null
  iso_zone?: string | null
  parameters: OverviewParameter[]
}

export interface OverviewMachineItem {
  machine_id: number
  machine_name: string
  machine_state: "OK" | "WARNING" | "CRITICAL" | "DISCONNECTED" | string
  make?: string | null
  model?: string | null
  type?: string | null
  latest_timestamp?: string | null
  parameters: OverviewParameter[]
  latest_checkpoint_id?: number | null
  device_id?: string | null
  measurement_point?: string | null
  rpm?: number | null
  sensors?: OverviewSensorItem[]
}

export interface FactoryOverviewResponse {
  total_machines: number
  total_ok: number
  total_warning: number
  total_critical: number
  total_disconnected: number
  machines: OverviewMachineItem[]
  timestamp?: string
}

const apiClient = axios.create({
  baseURL: getApiBase(),
  timeout: 10000,
})

// Ensure dynamic Tauri sidecar port is applied on every request
apiClient.interceptors.request.use((config) => {
  config.baseURL = getApiBase()
  return config
})

// Fallback state for offline testing
let mockMachines: Machine[] = []

let mockMasterTables: MasterTable[] = []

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
      if (Array.isArray(res.data)) {
        mockMachines = res.data
        return res.data
      }
      return []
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

  getMasterTables: async (machineId?: number): Promise<MasterTable[]> => {
    try {
      const params = machineId ? { machine_id: machineId } : {}
      const res = await apiClient.get("/master-table/", { params })
      if (Array.isArray(res.data)) {
        return res.data
      }
      return []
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

  getDevices: async (): Promise<DeviceNode[]> => {
    try {
      const res = await apiClient.get("/devices/")
      if (Array.isArray(res.data)) {
        return res.data
      }
      return []
    } catch {
      return []
    }
  },

  getSensorStatuses: async (maxStaleSec: number = 3600): Promise<SensorStatusesResponse> => {
    try {
      const res = await apiClient.get<SensorStatusesResponse>("/devices/statuses", {
        params: { max_stale_sec: maxStaleSec },
      })
      return res.data
    } catch {
      return { mqtt_connected: false, timestamp: new Date().toISOString(), statuses: {} }
    }
  },

  getAvailableDevices: async (excludeSensorId?: number): Promise<DeviceNode[]> => {
    try {
      const params: Record<string, number> = {}
      if (excludeSensorId != null) {
        params.exclude_sensor_id = excludeSensorId
      }
      const res = await apiClient.get("/devices/available", { params })
      if (Array.isArray(res.data)) {
        return res.data
      }
      return []
    } catch {
      // Fallback: try getDevices if /available not supported
      try {
        const all = await api.getDevices()
        return all
      } catch {
        return []
      }
    }
  },

  discoverDevices: async (scanDuration?: number): Promise<{ status: string; mqtt_connected?: boolean; discovered_count: number; devices: DeviceNode[] }> => {
    try {
      const params: Record<string, number> = {}
      if (scanDuration != null) {
        params.scan_duration = scanDuration
      }
      const res = await apiClient.post("/devices/discover", null, { params, timeout: 15000 })
      return res.data
    } catch {
      return {
        status: "discovery_failed",
        mqtt_connected: false,
        discovered_count: 0,
        devices: [],
      }
    }
  },

  testDeviceConnection: async (deviceId: string): Promise<ConnectionTestResult> => {
    try {
      const res = await apiClient.post(`/devices/${deviceId}/test-connection`)
      return res.data
    } catch {
      return {
        status: "error",
        device_id: deviceId,
        ip: "",
        latency_ms: 0,
        battery_v: 0,
        battery_percent: 0,
        rssi: 0,
        signal_quality: "Unreachable",
        message: `Unable to reach node '${deviceId}'. MQTT broker may be offline.`,
      }
    }
  },

  getDeviceConfig: async (
    deviceId: string,
    refresh = false
  ): Promise<DeviceConfigResponse> => {
    try {
      const res = await apiClient.get<DeviceConfigResponse>(
        `/devices/${deviceId}/config${refresh ? "?refresh=true" : ""}`
      )
      return res.data
    } catch {
      return {
        status: "error",
        device_id: deviceId,
        online: false,
        state: "OFFLINE",
        ip: "",
        mqtt_connected: false,
        settings: {
          accel_range_g: 4,
          measurement_axis: "Z",
          sampling_rate_hz: 26666.67,
          sensitivity_g_lsb: 0.000122,
        },
        message: `Unable to reach node '${deviceId}'. MQTT broker may be offline.`,
      }
    }
  },

  refreshDeviceConfig: async (deviceId: string): Promise<DeviceConfigResponse> => {
    try {
      const res = await apiClient.post<DeviceConfigResponse>(
        `/devices/${deviceId}/refresh-config`
      )
      return res.data
    } catch {
      return {
        status: "error",
        device_id: deviceId,
        online: false,
        state: "OFFLINE",
        ip: "",
        mqtt_connected: false,
        settings: {
          accel_range_g: 4,
          measurement_axis: "Z",
          sampling_rate_hz: 26666.67,
          sensitivity_g_lsb: 0.000122,
        },
        message: `Failed to refresh node '${deviceId}'. Edge gateway unreachable.`,
      }
    }
  },

  configureDevice: async (
    deviceId: string,
    config: DeviceConfigPayload
  ): Promise<DeviceConfigResponse> => {
    try {
      const res = await apiClient.post<DeviceConfigResponse>(`/devices/${deviceId}/config`, config)
      return res.data
    } catch {
      return {
        status: "error",
        device_id: deviceId,
        online: false,
        state: "OFFLINE",
        ip: "",
        mqtt_connected: false,
        settings: {
          accel_range_g: config.accel_range_g || 4,
          measurement_axis: config.measurement_axis || "Z",
          sampling_rate_hz: 26666.67,
          sensitivity_g_lsb: 0.000122,
        },
        message: "Failed to dispatch configuration commands to MQTT broker.",
      }
    }
  },

  sendDeviceCommand: async (
    deviceId: string,
    command: string
  ): Promise<{ status: string; device_id: string; command: string; message: string }> => {
    try {
      const res = await apiClient.post(`/devices/${deviceId}/command`, { command })
      return res.data
    } catch {
      return {
        status: "error",
        device_id: deviceId,
        command,
        message: `Failed to dispatch command '${command}' to ${deviceId}.`,
      }
    }
  },

  getOverview: async (): Promise<FactoryOverviewResponse> => {
    try {
      const res = await apiClient.get<FactoryOverviewResponse>("/overview/")
      return res.data
    } catch {
      return {
        total_machines: 0,
        total_ok: 0,
        total_warning: 0,
        total_critical: 0,
        total_disconnected: 0,
        machines: [],
      }
    }
  },

  getFftPlot: async (
    checkpointId: number,
    axis = "z",
    maxPoints = 2000,
    freqMin = 0,
    freqMax = 10000,
    unit = "accel",
    window = "hann",
    hpCutoff = 2.0,
    ampScale = "linear",
    spectrumType = "fft"
  ): Promise<FftPlotResponse> => {
    const params: Record<string, any> = {
      axis,
      max_points: maxPoints,
      freq_min: freqMin,
      unit,
      window,
      hp_cutoff: hpCutoff,
      amp_scale: ampScale,
      spectrum_type: spectrumType,
    }
    if (freqMax != null && freqMax > 0) params.freq_max = freqMax
    const res = await apiClient.get<FftPlotResponse>(`/vibration/fft-plot/${checkpointId}`, { params })
    return res.data
  },

  getTriaxialFftPlot: async (
    checkpointId: number,
    maxPoints = 2000,
    freqMin = 0,
    freqMax = 10000,
    unit = "accel",
    window = "hann",
    hpCutoff = 2.0,
    ampScale = "linear",
    spectrumType = "fft"
  ): Promise<{ x: FftPlotResponse | null; y: FftPlotResponse | null; z: FftPlotResponse | null }> => {
    const [x, y, z] = await Promise.all([
      api.getFftPlot(checkpointId, "x", maxPoints, freqMin, freqMax, unit, window, hpCutoff, ampScale, spectrumType).catch(() => null),
      api.getFftPlot(checkpointId, "y", maxPoints, freqMin, freqMax, unit, window, hpCutoff, ampScale, spectrumType).catch(() => null),
      api.getFftPlot(checkpointId, "z", maxPoints, freqMin, freqMax, unit, window, hpCutoff, ampScale, spectrumType).catch(() => null),
    ])
    return { x, y, z }
  },

  getRecentBaseFftPlot: async (
    masterId: number,
    axis = "z",
    maxPoints = 2000,
    freqMin = 0,
    freqMax = 10000,
    unit = "accel",
    window = "hann",
    hpCutoff = 2.0,
    ampScale = "linear",
    spectrumType = "fft"
  ): Promise<FftPlotResponse> => {
    const params: Record<string, any> = {
      axis,
      max_points: maxPoints,
      freq_min: freqMin,
      unit,
      window,
      hp_cutoff: hpCutoff,
      amp_scale: ampScale,
      spectrum_type: spectrumType,
    }
    if (freqMax != null && freqMax > 0) params.freq_max = freqMax
    const res = await apiClient.get<FftPlotResponse>(`/vibration/fft-plot/recent-base/${masterId}`, { params })
    return res.data
  },

  getTimeDomainPlot: async (
    checkpointId: number,
    axis = "z",
    maxPoints = 3000,
    startSec?: number,
    endSec?: number
  ): Promise<TimeDomainPlotResponse> => {
    const params: Record<string, any> = { axis, max_points: maxPoints }
    if (startSec != null) params.start_sec = startSec
    if (endSec != null) params.end_sec = endSec
    const res = await apiClient.get<TimeDomainPlotResponse>(`/timedomain/plot/${checkpointId}`, {
      params,
    })
    return res.data
  },

  getRecentBaseTimeDomainPlot: async (
    masterId: number,
    axis = "z",
    maxPoints = 3000,
    startSec?: number,
    endSec?: number
  ): Promise<TimeDomainPlotResponse> => {
    const params: Record<string, any> = { axis, max_points: maxPoints }
    if (startSec != null) params.start_sec = startSec
    if (endSec != null) params.end_sec = endSec
    const res = await apiClient.get<TimeDomainPlotResponse>(`/timedomain/plot/recent-base/${masterId}`, {
      params,
    })
    return res.data
  },

  getCheckpointsBrief: async (masterId?: number, triggerType?: string): Promise<CheckpointBrief[]> => {
    const params: Record<string, any> = {}
    if (masterId != null) params.master_id = masterId
    if (triggerType && triggerType !== "all") params.trigger_type = triggerType
    const res = await apiClient.get<CheckpointBrief[]>("/checkpoint/brief", { params })
    return res.data
  },

  getCheckpoint: async (checkpointId: number): Promise<Checkpoint> => {
    const res = await apiClient.get<Checkpoint>(`/checkpoint/${checkpointId}`)
    return res.data
  },

  getRecentBaseCheckpoint: async (masterId?: number): Promise<Checkpoint | null> => {
    try {
      const params: Record<string, any> = {}
      if (masterId != null) params.master_id = masterId
      const res = await apiClient.get<Checkpoint>("/checkpoint/base/recent", { params })
      return res.data
    } catch {
      return null
    }
  },

  setCheckpointBase: async (checkpointId: number, isBase = true): Promise<{ message: string; is_base: boolean }> => {
    const res = await apiClient.post(`/checkpoint/${checkpointId}/set-base`, null, {
      params: { is_base: isBase },
    })
    return res.data
  },

  setCheckpointName: async (checkpointId: number, name: string): Promise<{ message: string; id: number; name: string }> => {
    const res = await apiClient.patch(`/checkpoint/${checkpointId}/name`, { name })
    return res.data
  },

  getCheckpoints: async (
    masterId?: number,
    machineId?: number,
    limit?: number,
    skip?: number,
    startTime?: string,
    endTime?: string,
    triggerType?: string
  ): Promise<Checkpoint[]> => {
    const params: Record<string, any> = {}
    if (masterId != null) params.master_id = masterId
    if (machineId != null) params.machine_id = machineId
    if (limit != null) params.limit = limit
    if (skip != null) params.skip = skip
    if (startTime) params.start_time = startTime
    if (endTime) params.end_time = endTime
    if (triggerType && triggerType !== "all") params.trigger_type = triggerType
    const res = await apiClient.get<Checkpoint[]>("/checkpoint/", { params })
    return res.data
  },

  deleteCheckpoint: async (checkpointId: number): Promise<{ message: string }> => {
    const res = await apiClient.delete(`/checkpoint/${checkpointId}`)
    return res.data
  },

  deleteCheckpointsBatch: async (
    checkpointIds: number[]
  ): Promise<{ message: string; deleted_count: number }> => {
    if (!checkpointIds || checkpointIds.length === 0) {
      return { message: "No checkpoints to delete", deleted_count: 0 }
    }
    try {
      const res = await apiClient.post<{ message: string; deleted_count: number }>(
        "/checkpoint/batch-delete",
        { ids: checkpointIds }
      )
      return res.data
    } catch {
      // Fallback: delete in parallel / sequence via individual DELETE endpoint
      let count = 0
      for (const id of checkpointIds) {
        try {
          await apiClient.delete(`/checkpoint/${id}`)
          count++
        } catch (e) {
          console.error(`Failed to delete checkpoint ${id}:`, e)
        }
      }
      return { message: `${count} checkpoint(s) deleted`, deleted_count: count }
    }
  },

  // ESP32-S3 State Node (AC Current Monitoring) APIs
  getStateNodes: async (): Promise<StateNode[]> => {
    try {
      const res = await apiClient.get<StateNode[]>("/state-nodes/")
      return res.data
    } catch {
      return []
    }
  },

  getStateNode: async (deviceId: string): Promise<StateNode | null> => {
    try {
      const res = await apiClient.get<StateNode>(`/state-nodes/${deviceId}`)
      return res.data
    } catch {
      return null
    }
  },

  retrieveStateNodeConfig: async (deviceId: string): Promise<StateNode | null> => {
    try {
      const res = await apiClient.post<StateNode>(`/state-nodes/${deviceId}/retrieve-config`, {})
      return res.data
    } catch {
      return null
    }
  },

  updateStateNodeConfig: async (
    deviceId: string,
    config: StateNodeRemoteConfig
  ): Promise<{ success: boolean; message: string; dispatched_payload?: any }> => {
    const res = await apiClient.put(`/state-nodes/${deviceId}/config`, config)
    return res.data
  },

  broadcastStateNodeConfig: async (
    config: StateNodeRemoteConfig
  ): Promise<{ success: boolean; message: string }> => {
    const res = await apiClient.post("/state-nodes/broadcast/config", config)
    return res.data
  },

  simulateStateNodeReading: async (
    deviceId: string,
    readings: Record<string, number>
  ): Promise<{ status: string; device_id: string; injected: Record<string, number> }> => {
    const res = await apiClient.post(`/state-nodes/${deviceId}/simulate-reading`, readings)
    return res.data
  },

  getLiveWebSocketUrl: (
    masterId: number,
    axis: string = "z",
    fftLines?: number,
    windowFunc?: string,
    hpCutoff?: number
  ): string => {
    const params = new URLSearchParams({ axis })
    if (fftLines) params.set("fft_lines", String(fftLines))
    if (windowFunc) params.set("window", windowFunc)
    if (hpCutoff !== undefined) params.set("hp_cutoff", String(hpCutoff))
    return `${getWsBase()}/ws/live/${masterId}?${params.toString()}`
  },

  getStateNodeWebSocketUrl: (deviceId: string): string => {
    return `${getWsBase()}/ws/state-node/${encodeURIComponent(deviceId)}`
  },

  getLiveStreamStatus: async (masterId: number): Promise<any> => {
    try {
      const res = await apiClient.get(`/ws/live-status/${masterId}`)
      return res.data
    } catch {
      return { is_active: false }
    }
  },

  getMachineTrends: async (
    machineId: number,
    options?: {
      masterId?: number
      axis?: string
      triggerType?: string
      days?: number
      limit?: number
    }
  ): Promise<TrendPoint[]> => {
    const params = new URLSearchParams()
    if (options?.masterId) params.set("master_id", String(options.masterId))
    if (options?.axis) params.set("axis", options.axis)
    if (options?.triggerType) params.set("trigger_type", options.triggerType)
    if (options?.days) params.set("days", String(options.days))
    if (options?.limit) params.set("limit", String(options.limit))
    const res = await apiClient.get(`/trends/machine/${machineId}?${params.toString()}`)
    return res.data
  },

  getMasterTrends: async (
    masterId: number,
    options?: {
      axis?: string
      triggerType?: string
      days?: number
      limit?: number
    }
  ): Promise<TrendPoint[]> => {
    const params = new URLSearchParams()
    if (options?.axis) params.set("axis", options.axis)
    if (options?.triggerType) params.set("trigger_type", options.triggerType)
    if (options?.days) params.set("days", String(options.days))
    if (options?.limit) params.set("limit", String(options.limit))
    const res = await apiClient.get(`/trends/master/${masterId}?${params.toString()}`)
    return res.data
  },

  getMachineTrendsSummary: async (
    machineId: number,
    options?: {
      masterId?: number
      axis?: string
      triggerType?: string
      days?: number
    }
  ): Promise<TrendAnalyticsSummary> => {
    const params = new URLSearchParams()
    if (options?.masterId) params.set("master_id", String(options.masterId))
    if (options?.axis) params.set("axis", options.axis)
    if (options?.triggerType) params.set("trigger_type", options.triggerType)
    if (options?.days) params.set("days", String(options.days))
    const res = await apiClient.get(`/trends/machine/${machineId}/summary?${params.toString()}`)
    return res.data
  },

  // Fleet OTA Firmware Management
  getFleetOtaStatus: async (): Promise<FleetOtaStatusResponse> => {
    const res = await apiClient.get<FleetOtaStatusResponse>("/devices/ota/status")
    return res.data
  },

  getFirmwareBinaries: async (): Promise<FirmwareBinary[]> => {
    const res = await apiClient.get<FirmwareBinary[]>("/devices/ota/firmware")
    return res.data
  },

  uploadFirmwareBinary: async (formData: FormData): Promise<any> => {
    const res = await apiClient.post("/devices/ota/firmware/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    })
    return res.data
  },

  setActiveFirmware: async (firmwareId: number): Promise<any> => {
    const res = await apiClient.post(`/devices/ota/firmware/${firmwareId}/set-active`)
    return res.data
  },

  deleteFirmwareBinary: async (firmwareId: number): Promise<any> => {
    const res = await apiClient.delete(`/devices/ota/firmware/${firmwareId}`)
    return res.data
  },

  pushOtaToFleet: async (req: PushOtaRequest): Promise<any> => {
    const res = await apiClient.post("/devices/ota/push", req)
    return res.data
  },

  rebootFleetDevices: async (deviceIds: string[]): Promise<any> => {
    const res = await apiClient.post("/devices/ota/reboot", { device_ids: deviceIds })
    return res.data
  },

  calibrateFleetDevices: async (deviceIds: string[]): Promise<any> => {
    const res = await apiClient.post("/devices/ota/calibrate", { device_ids: deviceIds })
    return res.data
  },

  selfTestFleetDevices: async (deviceIds: string[]): Promise<any> => {
    const res = await apiClient.post("/devices/ota/self-test", { device_ids: deviceIds })
    return res.data
  },

  batchConfigFleetDevices: async (
    deviceIds: string[],
    config: { accel_range_g?: number; measurement_axis?: string }
  ): Promise<any> => {
    const res = await apiClient.post("/devices/ota/batch-config", {
      device_ids: deviceIds,
      accel_range_g: config.accel_range_g,
      measurement_axis: config.measurement_axis,
    })
    return res.data
  },

  batchCommandFleetDevices: async (deviceIds: string[], command: string): Promise<any> => {
    const res = await apiClient.post("/devices/ota/batch-command", {
      device_ids: deviceIds,
      command,
    })
    return res.data
  },

  batchStreamControlFleetDevices: async (
    deviceIds: string[],
    action: "START" | "STOP",
    targetIp?: string,
    port?: number
  ): Promise<any> => {
    const res = await apiClient.post("/devices/ota/batch-stream", {
      device_ids: deviceIds,
      action,
      target_ip: targetIp,
      port: port || 12345,
    })
    return res.data
  },

  calibrateDevice: async (deviceId: string): Promise<any> => {
    const res = await apiClient.post(`/devices/${encodeURIComponent(deviceId)}/calibrate`)
    return res.data
  },

  getCalDevice: async (deviceId: string): Promise<any> => {
    const res = await apiClient.post(`/devices/${encodeURIComponent(deviceId)}/get-cal`)
    return res.data
  },

  selfTestDevice: async (deviceId: string): Promise<any> => {
    const res = await apiClient.post(`/devices/${encodeURIComponent(deviceId)}/self-test`)
    return res.data
  },

  setDeviceConfig: async (
    deviceId: string,
    config: {
      accel_range_g?: number
      measurement_axis?: string
      sample_duration_s?: number
      calibration_offset_g?: number
      calibration_status?: string
    }
  ): Promise<any> => {
    const res = await apiClient.post(`/devices/${encodeURIComponent(deviceId)}/config`, config)
    return res.data
  },

  getOtaHistory: async (deviceId?: string): Promise<DeviceOtaHistoryItem[]> => {
    const params = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : ""
    const res = await apiClient.get<DeviceOtaHistoryItem[]>(`/devices/ota/history${params}`)
    return res.data
  },

  getBrokerSettings: async (): Promise<BrokerSettings> => {
    const res = await apiClient.get<BrokerSettings>("/devices/broker")
    return res.data
  },

  updateBrokerSettings: async (req: UpdateBrokerRequest): Promise<any> => {
    const res = await apiClient.post("/devices/broker", req)
    return res.data
  },

  getInfrastructureStatus: async (): Promise<InfrastructureStatusResponse> => {
    const res = await apiClient.get<InfrastructureStatusResponse>("/infrastructure/status", {
      timeout: 8000,
    })
    return res.data
  },

  getEdgeGateways: async (): Promise<EdgeGatewayRecord[]> => {
    const res = await apiClient.get<EdgeGatewayRecord[]>("/infrastructure/gateways")
    return res.data
  },

  createEdgeGateway: async (data: Partial<EdgeGatewayRecord>): Promise<any> => {
    const res = await apiClient.post("/infrastructure/gateways", data)
    return res.data
  },

  updateEdgeGateway: async (id: string | number, data: Partial<EdgeGatewayRecord>): Promise<any> => {
    const res = await apiClient.put(`/infrastructure/gateways/${id}`, data)
    return res.data
  },

  deleteEdgeGateway: async (id: string | number): Promise<any> => {
    const res = await apiClient.delete(`/infrastructure/gateways/${id}`)
    return res.data
  },

  testEdgeGateway: async (id: string | number): Promise<any> => {
    const res = await apiClient.post(`/infrastructure/gateways/${id}/test`)
    return res.data
  },

  getLocations: async (): Promise<PhysicalLocation[]> => {
    const res = await apiClient.get<PhysicalLocation[]>("/locations/")
    return res.data
  },

  createLocation: async (data: PhysicalLocationCreate): Promise<PhysicalLocation> => {
    const res = await apiClient.post<PhysicalLocation>("/locations/", data)
    return res.data
  },

  updateLocation: async (id: number, data: Partial<PhysicalLocationCreate>): Promise<PhysicalLocation> => {
    const res = await apiClient.put<PhysicalLocation>(`/locations/${id}`, data)
    return res.data
  },

  deleteLocation: async (id: number): Promise<{ message: string }> => {
    const res = await apiClient.delete<{ message: string }>(`/locations/${id}`)
    return res.data
  },
}

export interface EdgeGatewayRecord {
  id: number
  gateway_id: string
  name: string
  role: "primary" | "secondary" | string
  host: string
  http_port: number
  mqtt_port: number
  wifi_ap_ip?: string | null
  location?: string | null
  is_enabled: boolean
  http_url?: string
  ws_url?: string
  created_at?: string | null
  updated_at?: string | null
}

export interface InfrastructureAttachedNode {
  device_id: string
  ip?: string | null
  state?: string
  rssi?: number | null
  firmware?: string
  online?: boolean
}

export interface InfrastructureAggregatorItem {
  id: string
  name: string
  role: "primary" | "secondary" | string
  host: string
  location?: string
  wifi_ap_ip: string
  http_url: string
  http_online: boolean
  http_latency_ms: number | null
  mqtt_port: number
  mqtt_online: boolean
  mqtt_latency_ms: number | null
  latency_ms?: number | null
  bridge_status: "primary_broker" | "active" | "disconnected" | string
  overall_status: "online" | "degraded" | "offline" | string
  attached_nodes?: InfrastructureAttachedNode[]
  attached_node_count?: number
}

export interface InfrastructureBrokerStatus {
  host: string
  primary_host: string
  primary_port: number
  backend_client_connected: boolean
  socket_open: boolean
  latency_ms: number | null
  bridge_count: number
  active_bridges: number
  bridge_reports: Record<
    string,
    {
      aggregator_id: string
      status: string
      online: boolean
      updated_at: string
      updated_epoch?: number
    }
  >
  status: "connected" | "disconnected"
}

export interface InfrastructureDatabaseStatus {
  host: string
  database: string
  status: "healthy" | "offline" | string
  latency_ms: number | null
  timescaledb: boolean
  error?: string | null
}

export interface InfrastructureStatusResponse {
  system_status: "healthy" | "degraded" | "critical"
  timestamp: string
  summary: {
    total_aggregators: number
    online_aggregators: number
    active_sensor_nodes: number
    db_healthy: boolean
    broker_healthy: boolean
  }
  database: InfrastructureDatabaseStatus
  broker: InfrastructureBrokerStatus
  aggregators: InfrastructureAggregatorItem[]
  discovered_nodes: any[]
}


