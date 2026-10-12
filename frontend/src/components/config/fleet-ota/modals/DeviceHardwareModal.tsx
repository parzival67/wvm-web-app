import React from "react"
import {
  Activity,
  Check,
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
  if (!isOpen || !activeHwDevice) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-card border border-border/80 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header & Hero Device Information */}
        <div className="p-4 border-b border-border/60 bg-muted/20 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-primary/10 text-primary border border-primary/20">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-semibold text-sm text-foreground tracking-tight">
                  Hardware Settings
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Transducer configuration, offset trim &amp; hardware commands
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              title="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Node Identity Hero Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 px-3 py-1.5 rounded-lg bg-background/70 border border-border/50 text-[11px] font-mono">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  activeHwDevice.online
                    ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]"
                    : "bg-muted-foreground/40"
                }`}
              />
              <span className="font-bold text-foreground">{activeHwDevice.device_id}</span>
              <span className="text-muted-foreground/60">·</span>
              <span className="text-muted-foreground">{activeHwDevice.ip || "No IP"}</span>
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              <span>State: <strong className="text-foreground">{activeHwDevice.state}</strong></span>
              <span className="text-muted-foreground/60">·</span>
              <span>FW: <strong className="text-primary">{activeHwDevice.current_firmware}</strong></span>
            </div>
          </div>

          {/* Clean Segmented Tab Switcher */}
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-muted/60 border border-border/60 text-xs">
            <button
              type="button"
              onClick={() => onChangeHwModalTab("config")}
              className={`flex-1 py-1 px-2.5 rounded-md font-medium transition-all text-center cursor-pointer ${
                hwModalTab === "config"
                  ? "bg-background text-foreground font-semibold shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Configuration
            </button>
            <button
              type="button"
              onClick={() => onChangeHwModalTab("diagnostics")}
              className={`flex-1 py-1 px-2.5 rounded-md font-medium transition-all text-center cursor-pointer ${
                hwModalTab === "diagnostics"
                  ? "bg-background text-foreground font-semibold shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Calibration &amp; Tests
            </button>
            <button
              type="button"
              onClick={() => onChangeHwModalTab("console")}
              className={`flex-1 py-1 px-2.5 rounded-md font-medium transition-all text-center cursor-pointer ${
                hwModalTab === "console"
                  ? "bg-background text-foreground font-semibold shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Command Console
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 overflow-y-auto space-y-4 text-xs">
          {/* TAB 1: Hardware Configuration (Axis & Full-Scale Range) */}
          {hwModalTab === "config" && (
            <div className="space-y-4">
              {/* Axis Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-foreground">
                    Measurement Axis
                  </label>
                  <span className="text-[10.5px] text-muted-foreground font-mono">
                    Command: SET_AXIS {devAxis}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {AXIS_OPTIONS.map((opt) => {
                    const isSelected = devAxis === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeDevAxis(opt.id)}
                        title={opt.title}
                        className={`py-2 px-2 rounded-lg border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary shadow-xs"
                            : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                        }`}
                      >
                        <span className="font-mono font-bold text-xs">{opt.short}</span>
                        <span
                          className={`text-[9.5px] ${
                            isSelected ? "text-primary-foreground/80" : "text-muted-foreground"
                          }`}
                        >
                          {opt.id === "ALL" ? "Tri-Axial" : "Single"}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Range Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-foreground">
                    Full-Scale Range (g)
                  </label>
                  <span className="text-[10.5px] text-muted-foreground font-mono">
                    Sensitivity: {SENSITIVITY_BY_RANGE[devRange]?.label}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {[2, 4, 8, 16].map((scale) => {
                    const isSelected = devRange === scale
                    const spec = SENSITIVITY_BY_RANGE[scale]
                    return (
                      <button
                        key={scale}
                        type="button"
                        onClick={() => onChangeDevRange(scale)}
                        title={spec?.desc}
                        className={`py-2 px-2 rounded-lg border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary shadow-xs"
                            : "bg-muted/20 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                        }`}
                      >
                        <span className="font-mono font-bold text-xs">±{scale}g</span>
                        <span
                          className={`text-[9.5px] font-mono ${
                            isSelected ? "text-primary-foreground/80" : "text-muted-foreground"
                          }`}
                        >
                          {spec?.mgLsb} mg
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Transducer Specs Strip */}
              <div className="p-2.5 rounded-lg bg-muted/20 border border-border/60 grid grid-cols-3 gap-2 text-center text-[10.5px]">
                <div>
                  <span className="text-muted-foreground block text-[10px]">Sampling Rate</span>
                  <span className="font-mono font-semibold text-foreground">26,666 Hz</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px]">ADC Resolution</span>
                  <span className="font-mono font-semibold text-foreground">16-Bit Dynamic</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px]">Max Shock Limit</span>
                  <span className="font-mono font-semibold text-foreground">10,000 g</span>
                </div>
              </div>

              {/* Apply Configuration Action */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onClose}
                  className="h-8 px-3 text-xs cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onSaveHwConfig(activeHwDevice.device_id)}
                  disabled={savingHwConfig}
                  className="h-8 px-4 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs gap-1.5"
                >
                  {savingHwConfig ? (
                    <>
                      <RotateCw className="h-3 w-3 animate-spin" />
                      <span>Applying...</span>
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Apply Hardware Settings</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* TAB 2: Hardware Calibration & Transducer Diagnostics */}
          {hwModalTab === "diagnostics" && (
            <div className="space-y-3">
              {/* Zero-G Calibration Card */}
              <div className="p-3 rounded-lg bg-muted/20 border border-border/60 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground text-xs">
                    <Compass className="h-3.5 w-3.5 text-amber-400" />
                    <span>Zero-G Offset Calibration</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Measures and nulls static gravitational bias and mechanical mounting tilt
                    across accelerometer channels. Transducer must be at rest during calibration.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onCalibrateDevice(activeHwDevice.device_id)}
                  disabled={calibratingHw}
                  className="h-7 px-3 text-xs shrink-0 border-amber-500/30 text-amber-400 hover:bg-amber-500/10 cursor-pointer shadow-2xs gap-1"
                >
                  <Compass className={`h-3 w-3 ${calibratingHw ? "animate-spin" : ""}`} />
                  <span>{calibratingHw ? "Calibrating..." : "Calibrate"}</span>
                </Button>
              </div>

              {/* Transducer Self-Test Card */}
              <div className="p-3 rounded-lg bg-muted/20 border border-border/60 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground text-xs">
                    <Activity className="h-3.5 w-3.5 text-purple-400" />
                    <span>MEMS Transducer Self-Test</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Electrostatically deflects internal MEMS proof mass fingers to verify
                    mechanical suspension integrity, signal path wiring, and silicon health.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onSelfTestDevice(activeHwDevice.device_id)}
                  disabled={testingHw}
                  className="h-7 px-3 text-xs shrink-0 border-purple-500/30 text-purple-400 hover:bg-purple-500/10 cursor-pointer shadow-2xs gap-1"
                >
                  <Activity className={`h-3 w-3 ${testingHw ? "animate-spin" : ""}`} />
                  <span>{testingHw ? "Testing..." : "Run Test"}</span>
                </Button>
              </div>

              {/* Status / Output Feedback */}
              {lastCmdResult && (
                <div
                  className={`p-2.5 rounded-lg border text-xs space-y-0.5 ${
                    lastCmdResult.success
                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                      : "bg-rose-500/10 border-rose-500/20 text-rose-400"
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[10.5px]">
                    <span>Command: {lastCmdResult.cmd}</span>
                    <span>{lastCmdResult.time}</span>
                  </div>
                  <p className="text-[11px] leading-snug">{lastCmdResult.msg}</p>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Direct Hardware Command Console */}
          {hwModalTab === "console" && (
            <div className="space-y-3">
              {/* Custom Command Input */}
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground block">
                  Custom MQTT Command String
                </label>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="text"
                    placeholder="e.g. CALIBRATE, REBOOT, SET_FS 8, PING..."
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
                    className="h-8 px-3 text-xs shrink-0 cursor-pointer gap-1"
                  >
                    <Send className="h-3 w-3" />
                    <span>Send</span>
                  </Button>
                </div>
              </div>

              {/* Console Execution Result */}
              {lastCmdResult && (
                <div
                  className={`p-2.5 rounded-lg border text-xs space-y-1 font-mono ${
                    lastCmdResult.success
                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                      : "bg-rose-500/10 border-rose-500/20 text-rose-400"
                  }`}
                >
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span>Last Dispatch: {lastCmdResult.cmd}</span>
                    <span>{lastCmdResult.time}</span>
                  </div>
                  <p className="text-[11px] font-sans text-foreground/90">{lastCmdResult.msg}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
