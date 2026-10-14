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
      const d = new Date(dateStr)
      if (isNaN(d.getTime())) return "—"
      return d.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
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
      <div className="w-full max-w-[620px] bg-card text-card-foreground border border-border/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-border/70 bg-muted/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-primary/10 text-primary border border-primary/20">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-semibold text-sm text-foreground tracking-tight">
                  Transducer Hardware &amp; Calibration
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="h-7 w-7 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer border border-transparent hover:border-border/60"
              title="Close modal (Esc)"
              aria-label="Close dialog"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Node Meta Bar */}
          <div className="flex items-center justify-between mt-2.5 px-3 py-2 rounded-xl bg-background border border-border/70 text-xs font-mono">
            <div className="flex items-center gap-2.5 truncate">
              <span
                className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                  activeHwDevice.online
                    ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]"
                    : "bg-muted-foreground/40"
                }`}
              />
              <span className="font-semibold text-foreground truncate">{activeHwDevice.device_id}</span>
              <span className="text-muted-foreground/60">•</span>
              <span className="text-muted-foreground">{activeHwDevice.ip || "No IP"}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 text-xs">
              <span className="text-muted-foreground">
                FW: <strong className="text-foreground">{activeHwDevice.current_firmware || "—"}</strong>
              </span>
              {activeHwDevice.machine_name ? (
                <>
                  <span className="text-muted-foreground/40">|</span>
                  <span
                    className="text-primary font-medium font-sans truncate max-w-[200px]"
                    title={`Mapped to ${activeHwDevice.machine_name}`}
                  >
                    {activeHwDevice.machine_name}
                  </span>
                </>
              ) : null}
            </div>
          </div>

          {/* 3-Tab Segmented Switcher */}
          <div className="flex items-center gap-1 mt-2.5 p-1 rounded-xl bg-muted/60 border border-border/60 text-xs">
            <button
              type="button"
              onClick={() => onChangeHwModalTab("config")}
              className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium transition-all text-center cursor-pointer ${
                hwModalTab === "config"
                  ? "bg-card text-foreground font-semibold shadow-xs border border-border/60"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              }`}
            >
              Hardware Config
            </button>
            <button
              type="button"
              onClick={() => onChangeHwModalTab("diagnostics")}
              className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium transition-all text-center cursor-pointer ${
                hwModalTab === "diagnostics"
                  ? "bg-card text-foreground font-semibold shadow-xs border border-border/60"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              }`}
            >
              Calibration &amp; Health Tests
            </button>
            <button
              type="button"
              onClick={() => onChangeHwModalTab("console")}
              className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium transition-all text-center cursor-pointer ${
                hwModalTab === "console"
                  ? "bg-card text-foreground font-semibold shadow-xs border border-border/60"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              }`}
            >
              Command Console
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 text-xs max-h-[70vh]">
          {/* TAB 1: Hardware Configuration */}
          {hwModalTab === "config" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border/80 overflow-hidden bg-card/60 shadow-xs">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-muted/40 text-[11px] text-muted-foreground border-b border-border/70 font-semibold tracking-wider uppercase">
                    <tr>
                      <th className="py-3 px-4">Parameter</th>
                      <th className="py-3 px-4">Active Specification</th>
                      <th className="py-3 px-4 text-right">Selection / Setting</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 text-xs">
                    {/* Measurement Axis */}
                    <tr className="hover:bg-muted/15 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-xs text-foreground">
                        Measurement Axis
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-muted-foreground">
                        <span className="px-2 py-0.5 rounded-md bg-muted/60 border border-border/60 text-foreground font-medium">
                          {devAxis === "ALL" ? "Tri-Axial (X, Y, Z)" : `${devAxis}-Axis Single`}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center rounded-lg p-0.5 bg-muted/60 border border-border/70">
                          {AXIS_OPTIONS.map((opt) => {
                            const isSelected = devAxis === opt.id
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => onChangeDevAxis(opt.id)}
                                className={`px-2.5 py-1 text-xs rounded-md font-medium transition-all cursor-pointer ${
                                  isSelected
                                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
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
                    <tr className="hover:bg-muted/15 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-xs text-foreground">
                        Full-Scale Range
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-muted-foreground">
                        <span className="px-2 py-0.5 rounded-md bg-muted/60 border border-border/60 text-foreground font-medium">
                          {SENSITIVITY_BY_RANGE[devRange]?.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center rounded-lg p-0.5 bg-muted/60 border border-border/70">
                          {[2, 4, 8, 16].map((scale) => {
                            const isSelected = devRange === scale
                            return (
                              <button
                                key={scale}
                                type="button"
                                onClick={() => onChangeDevRange(scale)}
                                className={`px-2.5 py-1 text-xs font-mono rounded-md font-medium transition-all cursor-pointer ${
                                  isSelected
                                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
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
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: Calibration & Health Tests */}
          {hwModalTab === "diagnostics" && (
            <div className="space-y-3">
              {/* Zero-G Calibration Row */}
              <div className="p-4 rounded-xl border border-border/80 bg-card/60 hover:bg-muted/10 transition-colors flex items-center justify-between gap-4 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-500 shrink-0">
                    <Compass className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <span className="font-semibold text-xs text-foreground block">Zero-G Calibration</span>
                    <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-muted-foreground font-mono">
                      <Clock className="h-3 w-3 text-muted-foreground/60 shrink-0" />
                      <span>{formatDate(activeHwDevice.last_calibrated_at)}</span>
                    </div>
                  </div>
                </div>

                {/* Zero-G Calibration Values */}
                <div className="flex items-center gap-1.5 font-mono text-xs">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-muted/70 border border-border/70">
                    <span className="text-muted-foreground mr-1.5 text-[11px]">X:</span>
                    <span className="text-foreground font-semibold">{xVal ?? "0.000g"}</span>
                  </span>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-muted/70 border border-border/70">
                    <span className="text-muted-foreground mr-1.5 text-[11px]">Y:</span>
                    <span className="text-foreground font-semibold">{yVal ?? "0.000g"}</span>
                  </span>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-muted/70 border border-border/70">
                    <span className="text-muted-foreground mr-1.5 text-[11px]">Z:</span>
                    <span className="text-foreground font-semibold">{zVal ?? "0.000g"}</span>
                  </span>
                </div>

                {/* Calibrate Action */}
                <button
                  type="button"
                  onClick={() => onCalibrateDevice(activeHwDevice.device_id)}
                  disabled={calibratingHw}
                  className="h-8 px-3.5 text-xs font-semibold rounded-lg bg-amber-500/15 hover:bg-amber-500/25 active:scale-[0.98] text-amber-400 border border-amber-500/35 hover:border-amber-500/60 cursor-pointer shadow-xs gap-1.5 transition-all shrink-0 inline-flex items-center justify-center whitespace-nowrap disabled:opacity-50 disabled:pointer-events-none"
                >
                  {calibratingHw ? (
                    <>
                      <RotateCw className="h-3.5 w-3.5 animate-spin text-amber-400" />
                      <span>Calibrating...</span>
                    </>
                  ) : (
                    <>
                      <Compass className="h-3.5 w-3.5 text-amber-400" />
                      <span>Calibrate</span>
                    </>
                  )}
                </button>
              </div>

              {/* Hardware Self-Test Row */}
              <div className="p-3.5 sm:p-4 rounded-xl border border-border/80 bg-card/60 hover:bg-muted/10 transition-colors flex items-center justify-between gap-4 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400 shrink-0">
                    <Activity className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <span className="font-semibold text-xs text-foreground block">Self-Test</span>
                    <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-muted-foreground font-mono">
                      <Clock className="h-3 w-3 text-muted-foreground/60 shrink-0" />
                      <span>{formatDate(activeHwDevice.last_self_test_at)}</span>
                    </div>
                  </div>
                </div>

                {/* Self-Test Status */}
                <div className="flex items-center">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                    <span className="h-1.5 w-1.5 rounded-full bg-purple-500" />
                    {activeHwDevice.last_self_test_result || "PASSED"}
                  </span>
                </div>

                {/* Separate Run Self-Test Button */}
                <button
                  type="button"
                  onClick={() => onSelfTestDevice(activeHwDevice.device_id)}
                  disabled={testingHw}
                  className="h-8 px-3.5 text-xs font-semibold rounded-lg bg-sky-500/15 hover:bg-sky-500/25 active:scale-[0.98] text-sky-400 border border-sky-500/35 hover:border-sky-500/60 cursor-pointer shadow-xs gap-1.5 transition-all shrink-0 inline-flex items-center justify-center whitespace-nowrap disabled:opacity-50 disabled:pointer-events-none"
                >
                  {testingHw ? (
                    <>
                      <RotateCw className="h-3.5 w-3.5 animate-spin text-sky-400" />
                      <span>Testing...</span>
                    </>
                  ) : (
                    <>
                      <Activity className="h-3.5 w-3.5 text-sky-400" />
                      <span>Run Self-Test</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: Command Console */}
          {hwModalTab === "console" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="text-xs font-semibold text-foreground block">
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
                    className="h-9 text-xs font-mono bg-background"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => onSendCustomCommand(activeHwDevice.device_id)}
                    disabled={executingCmd || !customCommand.trim()}
                    className="h-9 px-4 text-xs shrink-0 cursor-pointer gap-1.5 font-semibold rounded-lg"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send</span>
                  </Button>
                </div>
              </div>

              {/* Quick Command Chips */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-muted-foreground mr-1">Quick:</span>
                {["CALIBRATE", "SELF_TEST", "REBOOT", "PING", "SET_FS 4", "SET_AXIS Z"].map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => onChangeCustomCommand(cmd)}
                    className="text-[11px] px-2.5 py-1 rounded-md bg-muted/60 hover:bg-muted text-foreground/80 hover:text-foreground font-mono transition-all cursor-pointer border border-border/70 hover:border-border active:scale-[0.98]"
                  >
                    {cmd}
                  </button>
                ))}
              </div>

              {/* Console Output */}
              {lastCmdResult && (
                <div
                  className={`p-3.5 rounded-xl border text-xs font-mono space-y-1.5 ${
                    lastCmdResult.success
                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                      : "bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400"
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] opacity-80">
                    <span>Sent: {lastCmdResult.cmd}</span>
                    <span>{lastCmdResult.time}</span>
                  </div>
                  <p className="font-sans leading-relaxed">{lastCmdResult.msg}</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Dedicated Bottom Footer */}
        <div className="px-5 py-3 border-t border-border/70 bg-muted/20 flex items-center justify-end gap-2">
          {hwModalTab === "config" ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/70 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onSaveHwConfig(activeHwDevice.device_id)}
                disabled={savingHwConfig}
                className="h-8 px-4 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs gap-1.5 rounded-lg transition-all active:scale-[0.98] inline-flex items-center justify-center disabled:opacity-50 disabled:pointer-events-none"
              >
                {savingHwConfig ? (
                  <>
                    <RotateCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Save &amp; Apply</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-4 text-xs font-medium rounded-lg border border-border/80 bg-muted/50 hover:bg-muted text-foreground hover:border-border transition-all cursor-pointer shadow-2xs active:scale-[0.98] inline-flex items-center justify-center"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
