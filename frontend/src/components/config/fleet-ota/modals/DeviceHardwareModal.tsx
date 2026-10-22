import React, { useEffect } from "react"
import {
  Activity,
  Check,
  Clock,
  Compass,
  RotateCw,
  Send,
  SlidersHorizontal,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { FleetOtaDevice } from "@/services/api"
import { AXIS_OPTIONS, SENSITIVITY_BY_RANGE } from "../types"

export interface DeviceHardwareModalProps {
  isOpen: boolean
  onClose: () => void
  activeHwDevice: FleetOtaDevice | null
  hwModalTab: "config" | "diagnostics" | "console"
  onChangeHwModalTab: (tab: "config" | "diagnostics" | "console") => void
  devAxis: string
  onChangeDevAxis: (axis: string) => void
  devRange: number
  onChangeDevRange: (range: number) => void
  savingHwConfig: boolean
  onSaveHwConfig: (deviceId: string) => void
  calibratingHw: boolean
  onCalibrateDevice: (deviceId: string) => void
  testingHw: boolean
  onSelfTestDevice: (deviceId: string) => void
  lastCmdResult: { cmd: string; time: string; success: boolean; msg: string } | null
  customCommand: string
  onChangeCustomCommand: (cmd: string) => void
  executingCmd: boolean
  onSendCustomCommand: (deviceId: string) => void
}

export const DeviceHardwareModal: React.FC<DeviceHardwareModalProps> = ({
  isOpen,
  onClose,
  activeHwDevice,
  hwModalTab,
  onChangeHwModalTab,
  devAxis,
  onChangeDevAxis,
  devRange,
  onChangeDevRange,
  savingHwConfig,
  onSaveHwConfig,
  calibratingHw,
  onCalibrateDevice,
  testingHw,
  onSelfTestDevice,
  lastCmdResult,
  customCommand,
  onChangeCustomCommand,
  executingCmd,
  onSendCustomCommand,
}) => {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || !activeHwDevice) return null

  const calStatus = activeHwDevice.calibration_status || "CALIBRATED"
  const calOffsetX = activeHwDevice.cal_offset_x
  const calOffsetY = activeHwDevice.cal_offset_y
  const calOffsetZ =
    activeHwDevice.cal_offset_z !== undefined && activeHwDevice.cal_offset_z !== null
      ? activeHwDevice.cal_offset_z
      : activeHwDevice.calibration_offset_g !== undefined
      ? activeHwDevice.calibration_offset_g
      : null

  const formatOffsetVal = (val: number | null | undefined) => {
    if (val === null || val === undefined) return null
    const num = Number(val)
    if (isNaN(num)) return null
    return num === 0 ? "0.000g" : `${num > 0 ? "+" : ""}${num.toFixed(3)}g`
  }

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return "—"
    try {
      let str = dateStr.trim()
      if (!str) return "—"
      if (str.includes(" ") && !str.includes("T")) {
        str = str.replace(" ", "T")
      }
      if (!str.endsWith("Z") && !/[+-]\d{2}(:\d{2})?$/.test(str)) {
        str += "Z"
      }
      const d = new Date(str)
      if (isNaN(d.getTime())) return "—"
      return d.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    } catch {
      return "—"
    }
  }

  const xVal = formatOffsetVal(calOffsetX)
  const yVal = formatOffsetVal(calOffsetY)
  const zVal = formatOffsetVal(calOffsetZ)

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        className={`w-full ${
          hwModalTab === "diagnostics" ? "max-w-[640px]" : "max-w-[460px]"
        } bg-card text-card-foreground border border-border/80 rounded-xl shadow-2xl overflow-hidden flex flex-col font-sans transition-[max-width] duration-150 ease-out`}
      >
        {/* Modal Header */}
        <div className="px-4 py-3 border-b border-border/70 bg-muted/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-foreground/80" />
              <h3 className="font-semibold text-sm text-foreground tracking-tight">
                Transducer Hardware &amp; Calibration
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              title="Close dialog (Esc)"
              aria-label="Close dialog"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Node Meta Bar */}
          <div className="flex items-center justify-between mt-2.5 px-3 py-1.5 rounded-lg bg-muted/30 border border-border/70 text-xs font-mono">
            <div className="flex items-center gap-2 truncate">
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  activeHwDevice.online ? "bg-emerald-500" : "bg-muted-foreground/40"
                }`}
              />
              <span className="font-semibold text-foreground truncate">{activeHwDevice.device_id}</span>
              <span className="text-muted-foreground/50">•</span>
              <span className="text-muted-foreground">{activeHwDevice.ip || "No IP"}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 text-xs">
              <span className="text-muted-foreground font-mono">
                FW: <strong className="text-foreground font-semibold">{activeHwDevice.current_firmware || "—"}</strong>
              </span>
              {activeHwDevice.machine_name && (
                <>
                  <span className="text-muted-foreground/30">|</span>
                  <span className="text-muted-foreground font-sans truncate max-w-[180px]">
                    {activeHwDevice.machine_name}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* 3-Tab Segmented Switcher */}
          <div className="flex items-center gap-1 mt-2.5 p-0.5 rounded-lg bg-muted/50 border border-border/60 text-xs">
            <button
              type="button"
              onClick={() => onChangeHwModalTab("config")}
              className={`flex-1 py-1 px-1.5 sm:px-2 rounded-md text-xs font-medium transition-all text-center cursor-pointer truncate ${
                hwModalTab === "config"
                  ? "bg-background text-foreground font-semibold shadow-2xs border border-border/70"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/40"
              }`}
            >
              Hardware Config
            </button>
            <button
              type="button"
              onClick={() => onChangeHwModalTab("diagnostics")}
              className={`flex-1 py-1 px-1.5 sm:px-2 rounded-md text-xs font-medium transition-all text-center cursor-pointer truncate ${
                hwModalTab === "diagnostics"
                  ? "bg-background text-foreground font-semibold shadow-2xs border border-border/70"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/40"
              }`}
            >
              Calibration &amp; Tests
            </button>
            <button
              type="button"
              onClick={() => onChangeHwModalTab("console")}
              className={`flex-1 py-1 px-1.5 sm:px-2 rounded-md text-xs font-medium transition-all text-center cursor-pointer truncate ${
                hwModalTab === "console"
                  ? "bg-background text-foreground font-semibold shadow-2xs border border-border/70"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/40"
              }`}
            >
              Command Console
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 overflow-y-auto space-y-3.5 text-xs max-h-[70vh]">
          {/* TAB 1: Hardware Configuration */}
          {hwModalTab === "config" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground font-sans px-0.5">
                <span>Transducer Settings</span>
              </div>
              <div className="overflow-hidden rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xs">
                <table className="w-full text-xs border-collapse">
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {/* Measurement Axis */}
                    <tr>
                      <td className="py-1.5 px-3 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                        Measurement Axis
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <div className="inline-flex items-center rounded-md p-0.5 bg-muted/60 border border-border/70">
                          {AXIS_OPTIONS.map((opt) => {
                            const isSelected = devAxis === opt.id
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => onChangeDevAxis(opt.id)}
                                className={`px-2 py-0.5 text-xs rounded font-medium transition-all cursor-pointer ${
                                  isSelected
                                    ? "bg-primary text-primary-foreground font-semibold shadow-2xs"
                                    : "text-muted-foreground hover:text-foreground hover:bg-background/40"
                                }`}
                              >
                                {opt.short}
                              </button>
                            )
                          })}
                        </div>
                      </td>
                    </tr>

                    {/* Full-Scale Range */}
                    <tr>
                      <td className="py-1.5 px-3 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                        Full-Scale Range
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <div className="inline-flex items-center rounded-md p-0.5 bg-muted/60 border border-border/70">
                          {[2, 4, 8, 16].map((scale) => {
                            const isSelected = devRange === scale
                            return (
                              <button
                                key={scale}
                                type="button"
                                onClick={() => onChangeDevRange(scale)}
                                className={`px-2 py-0.5 text-xs font-mono rounded font-medium transition-all cursor-pointer ${
                                  isSelected
                                    ? "bg-primary text-primary-foreground font-semibold shadow-2xs"
                                    : "text-muted-foreground hover:text-foreground hover:bg-background/40"
                                }`}
                              >
                                ±{scale}g
                              </button>
                            )
                          })}
                        </div>
                      </td>
                    </tr>

                    {/* Digital Sensitivity */}
                    <tr>
                      <td className="py-1.5 px-3 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                        Digital Sensitivity
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono text-xs text-foreground font-medium tabular-nums">
                        {SENSITIVITY_BY_RANGE[devRange]?.label || "0.000122 g/LSB"}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: Calibration & Health Tests (Redesigned like Ball Bearing Kinematics in SensorModal) */}
          {hwModalTab === "diagnostics" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Left: Zero-G Bias Calibration Table */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground font-sans px-0.5">
                  <span className="font-semibold text-foreground text-xs">Zero-G Calibration</span>
                  <button
                    type="button"
                    onClick={() => onCalibrateDevice(activeHwDevice.device_id)}
                    disabled={calibratingHw}
                    className="h-6 px-2.5 text-[11px] font-medium rounded border border-border/80 bg-background hover:bg-muted text-foreground hover:border-border transition-all cursor-pointer shadow-2xs inline-flex items-center gap-1.5 disabled:opacity-50 disabled:pointer-events-none"
                  >
                    {calibratingHw ? (
                      <>
                        <RotateCw className="h-3 w-3 animate-spin text-muted-foreground" />
                        <span>Calibrating...</span>
                      </>
                    ) : (
                      <>
                        <Compass className="h-3 w-3 text-muted-foreground" />
                        <span>Calibrate</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="overflow-hidden rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xs">
                  <table className="w-full text-xs border-collapse">
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                      <tr>
                        <td className="py-1.5 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                          Last Calibrated
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-xs text-foreground tabular-nums">
                          {formatDate(activeHwDevice.last_calibrated_at)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                          Status
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-xs">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            {calStatus}
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                          X-Axis Bias
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-xs text-foreground font-semibold tabular-nums">
                          {xVal ?? "0.000g"}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                          Y-Axis Bias
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-xs text-foreground font-semibold tabular-nums">
                          {yVal ?? "0.000g"}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                          Z-Axis Bias
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-xs text-foreground font-semibold tabular-nums">
                          {zVal ?? "0.000g"}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Right: Hardware Self-Test Table */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground font-sans px-0.5">
                  <span className="font-semibold text-foreground text-xs">Hardware Self-Test</span>
                  <button
                    type="button"
                    onClick={() => onSelfTestDevice(activeHwDevice.device_id)}
                    disabled={testingHw}
                    className="h-6 px-2.5 text-[11px] font-medium rounded border border-border/80 bg-background hover:bg-muted text-foreground hover:border-border transition-all cursor-pointer shadow-2xs inline-flex items-center gap-1.5 disabled:opacity-50 disabled:pointer-events-none"
                  >
                    {testingHw ? (
                      <>
                        <RotateCw className="h-3 w-3 animate-spin text-muted-foreground" />
                        <span>Testing...</span>
                      </>
                    ) : (
                      <>
                        <Activity className="h-3 w-3 text-muted-foreground" />
                        <span>Run Self-Test</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="overflow-hidden rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xs">
                  <table className="w-full text-xs border-collapse">
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                      <tr>
                        <td className="py-1.5 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                          Last Executed
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-xs text-foreground tabular-nums">
                          {formatDate(activeHwDevice.last_self_test_at)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2.5 text-xs text-muted-foreground font-medium border-r border-slate-200 dark:border-zinc-700/60 whitespace-nowrap">
                          Diagnostic Result
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-xs">
                          <span
                            className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                              (activeHwDevice.last_self_test_result || "PASSED").toUpperCase() === "PASSED"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-600 dark:text-amber-400"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                (activeHwDevice.last_self_test_result || "PASSED").toUpperCase() === "PASSED"
                                  ? "bg-emerald-500"
                                  : "bg-amber-500"
                              }`}
                            />
                            {activeHwDevice.last_self_test_result || "PASSED"}
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Live Firmware Runtime & Hardware Telemetry */}
              {(activeHwDevice.pkts != null || activeHwDevice.samples != null || activeHwDevice.reg_dump != null || activeHwDevice.reset_reason != null) && (
                <div className="col-span-1 sm:col-span-2 space-y-1.5 mt-1">
                  <div className="text-[11px] font-semibold text-foreground font-sans px-0.5">
                    Live Transducer Telemetry (Firmware v1.1)
                  </div>
                  <div className="overflow-hidden rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xs p-2.5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                      <div className="bg-muted/40 p-1.5 rounded border border-border/50">
                        <div className="text-[10px] text-muted-foreground uppercase">Packets TX</div>
                        <div className="font-semibold text-foreground">{activeHwDevice.pkts?.toLocaleString() ?? "0"}</div>
                      </div>
                      <div className="bg-muted/40 p-1.5 rounded border border-border/50">
                        <div className="text-[10px] text-muted-foreground uppercase">Samples Read</div>
                        <div className="font-semibold text-foreground">{activeHwDevice.samples?.toLocaleString() ?? "0"}</div>
                      </div>
                      <div className="bg-muted/40 p-1.5 rounded border border-border/50">
                        <div className="text-[10px] text-muted-foreground uppercase">FIFO Queue / Lvl</div>
                        <div className="font-semibold text-foreground">
                          {activeHwDevice.q_len ?? 0} / {activeHwDevice.fifo_lvl ?? 0}
                        </div>
                      </div>
                      <div className="bg-muted/40 p-1.5 rounded border border-border/50">
                        <div className="text-[10px] text-muted-foreground uppercase">Reset Reason</div>
                        <div className="font-semibold text-foreground">
                          {activeHwDevice.reset_reason === 1
                            ? "Power-On (1)"
                            : activeHwDevice.reset_reason === 3
                            ? "SW Reset (3)"
                            : activeHwDevice.reset_reason === 4
                            ? "Panic (4)"
                            : activeHwDevice.reset_reason === 9
                            ? "Brownout (9)"
                            : activeHwDevice.reset_reason != null
                            ? `Code ${activeHwDevice.reset_reason}`
                            : "—"}
                        </div>
                      </div>
                    </div>

                    {activeHwDevice.reg_dump && (
                      <div className="mt-2 pt-2 border-t border-border/40 flex items-center justify-between text-[11px] text-muted-foreground font-mono">
                        <span>CTRL1: 0x{activeHwDevice.reg_dump.ctrl1?.toString(16).padStart(2, "0") || "00"}</span>
                        <span>FIFO_CTRL3: 0x{activeHwDevice.reg_dump.fifo_ctrl3?.toString(16).padStart(2, "0") || "00"}</span>
                        <span>FIFO_CTRL4: 0x{activeHwDevice.reg_dump.fifo_ctrl4?.toString(16).padStart(2, "0") || "00"}</span>
                        <span>STATUS: 0x{activeHwDevice.reg_dump.status?.toString(16).padStart(2, "0") || "00"}</span>
                        <span>FIFO_STAT: 0x{activeHwDevice.reg_dump.fifo_status?.toString(16).padStart(4, "0") || "0000"}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Command Console */}
          {hwModalTab === "console" && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-muted-foreground font-sans px-0.5 block">
                  MQTT Direct Transducer Command
                </span>
                <div className="flex items-center gap-2">
                  <Input
                    type="text"
                    placeholder="e.g. CALIBRATE, SELF_TEST, REBOOT, SET_FS 8..."
                    value={customCommand}
                    onChange={(e) => onChangeCustomCommand(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") onSendCustomCommand(activeHwDevice.device_id)
                    }}
                    className="h-8 text-xs font-mono bg-background"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => onSendCustomCommand(activeHwDevice.device_id)}
                    disabled={executingCmd || !customCommand.trim()}
                    className="h-8 px-3 text-xs shrink-0 cursor-pointer gap-1.5 font-medium rounded-md"
                  >
                    <Send className="h-3 w-3" />
                    <span>Send</span>
                  </Button>
                </div>
              </div>

              {/* Quick Command Chips */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-muted-foreground mr-0.5">Quick:</span>
                {["CALIBRATE", "SELF_TEST", "REBOOT", "PING", "SET_FS 4", "SET_AXIS Z"].map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => onChangeCustomCommand(cmd)}
                    className="text-[11px] px-2 py-0.5 rounded bg-muted/60 hover:bg-muted text-foreground/80 hover:text-foreground font-mono transition-all cursor-pointer border border-border/70 hover:border-border"
                  >
                    {cmd}
                  </button>
                ))}
              </div>

              {/* Console Output */}
              {lastCmdResult && (
                <div className="p-3 rounded-lg border border-border bg-muted/30 text-xs font-mono space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Sent: {lastCmdResult.cmd}</span>
                    <span>{lastCmdResult.time}</span>
                  </div>
                  <p className="font-sans leading-relaxed text-foreground">{lastCmdResult.msg}</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Dedicated Bottom Footer */}
        <div className="px-4 py-2.5 border-t border-border/70 bg-muted/20 flex items-center justify-end gap-2">
          {hwModalTab === "config" ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-7 px-3 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/70 rounded transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onSaveHwConfig(activeHwDevice.device_id)}
                disabled={savingHwConfig}
                className="h-7 px-3 text-xs font-medium bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-2xs gap-1.5 rounded transition-all active:scale-[0.98] inline-flex items-center justify-center disabled:opacity-50 disabled:pointer-events-none"
              >
                {savingHwConfig ? (
                  <>
                    <RotateCw className="h-3 w-3 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3 w-3" />
                    <span>Save &amp; Apply</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-3.5 text-xs font-medium rounded border border-border/80 bg-background hover:bg-muted text-foreground hover:border-border transition-all cursor-pointer shadow-2xs active:scale-[0.98] inline-flex items-center justify-center"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
