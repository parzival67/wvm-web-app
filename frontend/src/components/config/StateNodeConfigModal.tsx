import React, { useState, useEffect } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { StateNode, StateNodeRemoteConfig, api } from "@/services/api"
import { Sliders, CheckCircle2, AlertTriangle, RefreshCw, ChevronDown, Download } from "lucide-react"

interface StateNodeConfigModalProps {
  node: StateNode | null
  isOpen: boolean
  onClose: () => void
  onConfigSaved: () => void
}

const CHANNELS = ["ch0", "ch1", "ch2", "ch3"] as const
const CHANNEL_LABELS: Record<string, string> = {
  ch0: "CH0 (GPIO 1)",
  ch1: "CH1 (GPIO 2)",
  ch2: "CH2 (GPIO 3)",
  ch3: "CH3 (GPIO 4)",
}

export const StateNodeConfigModal: React.FC<StateNodeConfigModalProps> = ({
  node,
  isOpen,
  onClose,
  onConfigSaved,
}) => {
  if (!node) return null

  const existingConfig = node.channels_config || {}

  const [publishInterval, setPublishInterval] = useState<number>(
    node.publish_interval_ms || 1000
  )

  const [channels, setChannels] = useState<
    Record<
      string,
      {
        enabled: boolean
        scale_factor: string
        bias_mv: number
        noise_cutoff: string
      }
    >
  >(() => {
    const init: Record<string, any> = {}
    CHANNELS.forEach((ch) => {
      const c = existingConfig[ch] || {}
      const scale = c.scale_factor != null ? Number(c.scale_factor) : 0.030
      const cutoff = c.noise_cutoff != null ? Number(c.noise_cutoff) : 0.050
      init[ch] = {
        enabled: c.enabled !== false,
        scale_factor: (Number.isFinite(scale) ? scale : 0.030).toFixed(3),
        bias_mv: Math.round(c.bias_mv != null ? Number(c.bias_mv) : 1650.0),
        noise_cutoff: (Number.isFinite(cutoff) ? cutoff : 0.050).toFixed(3),
      }
    })
    return init
  })

  const [wifiSsid, setWifiSsid] = useState("")
  const [wifiPass, setWifiPass] = useState("")
  const [mqttUri, setMqttUri] = useState("")
  const [showNetwork, setShowNetwork] = useState(false)

  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "success">("idle")
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [loadingConfig, setLoadingConfig] = useState(false)

  const applyConfig = (cfgs: Record<string, any>, interval?: number) => {
    if (interval) {
      setPublishInterval(interval)
    }
    if (cfgs && Object.keys(cfgs).length > 0) {
      const updated: Record<string, any> = {}
      CHANNELS.forEach((ch) => {
        const c = cfgs[ch] || {}
        const scale = c.scale_factor != null ? Number(c.scale_factor) : 0.030
        const cutoff = c.noise_cutoff != null ? Number(c.noise_cutoff) : 0.050
        updated[ch] = {
          enabled: c.enabled !== false,
          scale_factor: (Number.isFinite(scale) ? scale : 0.030).toFixed(3),
          bias_mv: Math.round(c.bias_mv != null ? Number(c.bias_mv) : 1650.0),
          noise_cutoff: (Number.isFinite(cutoff) ? cutoff : 0.050).toFixed(3),
        }
      })
      setChannels(updated)
    }
  }

  // Automatically read from physical device over MQTT (if online) or fallback to DB when modal opens
  useEffect(() => {
    if (!isOpen || !node?.device_id) return
    let active = true

    // Immediately apply existing cached interval and config
    if (node.publish_interval_ms) {
      setPublishInterval(node.publish_interval_ms)
    }
    if (node.channels_config && Object.keys(node.channels_config).length > 0) {
      applyConfig(node.channels_config, node.publish_interval_ms)
    }

    setLoadingConfig(true)

    const readConfig = async () => {
      try {
        let fresh: StateNode | null = null
        if (node.is_online) {
          // Query physical ESP32 via MQTT config/get
          fresh = await api.retrieveStateNodeConfig(node.device_id)
        }
        if (!fresh || !fresh.channels_config || Object.keys(fresh.channels_config).length === 0) {
          fresh = await api.getStateNode(node.device_id)
        }
        if (active && fresh) {
          if (fresh.publish_interval_ms) {
            setPublishInterval(fresh.publish_interval_ms)
          }
          if (fresh.channels_config && Object.keys(fresh.channels_config).length > 0) {
            applyConfig(fresh.channels_config, fresh.publish_interval_ms)
          }
        }
      } catch (err) {
        console.error("Failed to automatically read configuration:", err)
      } finally {
        if (active) setLoadingConfig(false)
      }
    }

    readConfig()

    return () => {
      active = false
    }
  }, [isOpen, node?.device_id, node?.is_online])

  const handleChannelChange = (
    ch: string,
    field: "enabled" | "scale_factor" | "bias_mv" | "noise_cutoff",
    value: any
  ) => {
    setChannels((prev) => ({
      ...prev,
      [ch]: {
        ...prev[ch],
        [field]: value,
      },
    }))
  }

  const handleBlurRound = (
    ch: string,
    field: "scale_factor" | "noise_cutoff",
    fallback: number
  ) => {
    setChannels((prev) => {
      const val = parseFloat(String(prev[ch]?.[field]))
      const formatted = (Number.isFinite(val) ? val : fallback).toFixed(3)
      return {
        ...prev,
        [ch]: {
          ...prev[ch],
          [field]: formatted,
        },
      }
    })
  }

  const handlePreset = (ch: string, preset: "30A" | "60A") => {
    handleChannelChange(ch, "scale_factor", preset === "60A" ? "0.060" : "0.030")
  }

  const handleSave = async () => {
    setSaveStatus("saving")
    setErrorMessage(null)
    try {
      const cleanChannels: Record<string, any> = {}
      Object.entries(channels).forEach(([ch, cfg]) => {
        const scale = parseFloat(String(cfg.scale_factor))
        const cutoff = parseFloat(String(cfg.noise_cutoff))
        cleanChannels[ch] = {
          enabled: cfg.enabled,
          scale_factor: Number((Number.isFinite(scale) ? scale : 0.030).toFixed(3)),
          bias_mv: Math.round(Number(cfg.bias_mv) || 1650),
          noise_cutoff: Number((Number.isFinite(cutoff) ? cutoff : 0.050).toFixed(3)),
        }
      })

      const payload: StateNodeRemoteConfig = {
        device_id: node.device_id,
        publish_interval_ms: publishInterval,
        channels: cleanChannels,
      }

      if (wifiSsid) {
        payload.wifi = { ssid: wifiSsid, password: wifiPass }
      }
      if (mqttUri) {
        payload.mqtt = { uri: mqttUri, client_id: node.device_id }
      }

      await api.updateStateNodeConfig(node.device_id, payload)
      setSaveStatus("success")
      setTimeout(() => {
        onConfigSaved()
        onClose()
      }, 900)
    } catch (err: any) {
      setSaveStatus("idle")
      setErrorMessage(err?.response?.data?.detail || "Failed to dispatch configuration.")
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl bg-card border-border text-foreground shadow-2xl p-5 pt-4">
        <DialogHeader className="pb-3 border-b border-border/50">
          <div className="flex items-center justify-between gap-3 pr-7 min-h-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <Sliders className="h-4 w-4 text-sky-500 shrink-0" />
              <DialogTitle className="text-base font-semibold text-foreground truncate leading-none">
                Configure State Node:{" "}
                <span className="font-bold text-sky-600 dark:text-sky-400">
                  {node.device_id}
                </span>
              </DialogTitle>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {loadingConfig && (
                <div className="shrink-0 flex items-center gap-1.5 text-[11px] text-muted-foreground animate-in fade-in">
                  <RefreshCw className="h-3 w-3 animate-spin text-sky-500 shrink-0" />
                  <span>Reading...</span>
                </div>
              )}

              {node.is_online ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Online
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-muted text-muted-foreground border border-border shrink-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40" />
                  Offline
                </span>
              )}
            </div>
          </div>
        </DialogHeader>

        {errorMessage && (
          <div className="p-2.5 rounded text-xs flex items-center gap-2 border font-medium bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="space-y-3 py-1">
          {/* Rate Control Row */}
          <div className="flex items-center gap-3 p-2.5 rounded-md bg-muted/20 border border-border/60 text-xs">
            <span className="font-medium text-foreground whitespace-nowrap">
              MQTT Telemetry Interval
            </span>
            <div className="h-4 w-px bg-border shrink-0" />
            <div className="flex items-center gap-1.5">
              {[
                { label: "0.5s", ms: 500 },
                { label: "1s", ms: 1000 },
                { label: "2s", ms: 2000 },
              ].map((chip) => (
                <button
                  key={chip.ms}
                  type="button"
                  onClick={() => setPublishInterval(chip.ms)}
                  className={`h-6 px-2.5 text-xs rounded border transition-colors cursor-pointer ${
                    publishInterval === chip.ms
                      ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/35 font-semibold shadow-2xs"
                      : "bg-muted/40 text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted/60"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Table-based Channels Configuration */}
          <div className="border border-border/70 rounded-md overflow-x-auto bg-card">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-muted/30 border-b border-border/60 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="py-2 px-3 text-left">Channel</th>
                  <th className="py-2 px-2 text-center">State</th>
                  <th className="py-2 px-2 text-center">CT Preset</th>
                  <th className="py-2 px-2 text-center">Scale (A/mV)</th>
                  <th className="py-2 px-2 text-center">Bias (mV)</th>
                  <th className="py-2 px-2 text-center">Cutoff (A)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 text-xs">
                {CHANNELS.map((ch) => {
                  const cfg = channels[ch]
                  const scaleVal = parseFloat(String(cfg.scale_factor)) || 0
                  const isPreset30 = Math.abs(scaleVal - 0.030) < 0.005
                  const isPreset60 = Math.abs(scaleVal - 0.060) < 0.005

                  return (
                    <tr
                      key={ch}
                      className={`transition-colors ${
                        !cfg.enabled ? "opacity-45 bg-muted/5" : "hover:bg-muted/15"
                      }`}
                    >
                      {/* Channel Label */}
                      <td className="py-2 px-3 font-medium text-foreground whitespace-nowrap">
                        {CHANNEL_LABELS[ch]}
                      </td>

                      {/* Enable/Disable Segmented Toggle Pill */}
                      <td className="py-2 px-2 text-center">
                        <div className="inline-flex p-0.5 rounded bg-muted/50 border border-border/70 text-xs">
                          <button
                            type="button"
                            onClick={() => handleChannelChange(ch, "enabled", true)}
                            className={`px-2 py-0.5 text-xs rounded transition-all cursor-pointer ${
                              cfg.enabled
                                ? "bg-sky-600 text-white font-semibold shadow-2xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            On
                          </button>
                          <button
                            type="button"
                            onClick={() => handleChannelChange(ch, "enabled", false)}
                            className={`px-2 py-0.5 text-xs rounded transition-all cursor-pointer ${
                              !cfg.enabled
                                ? "bg-muted-foreground/30 text-foreground font-semibold shadow-2xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            Off
                          </button>
                        </div>
                      </td>

                      {/* Sensor Preset Pills (30A/1V and 60A/1V) */}
                      <td className="py-2 px-2 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handlePreset(ch, "30A")}
                            disabled={!cfg.enabled}
                            className={`h-6 px-1.5 text-xs rounded border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                              isPreset30
                                ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/35 font-medium shadow-2xs"
                                : "text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted/40"
                            }`}
                          >
                            30A/1V
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePreset(ch, "60A")}
                            disabled={!cfg.enabled}
                            className={`h-6 px-1.5 text-xs rounded border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                              isPreset60
                                ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/35 font-medium shadow-2xs"
                                : "text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted/40"
                            }`}
                          >
                            60A/1V
                          </button>
                        </div>
                      </td>

                      {/* Scale Factor (3 decimal places: 0.030, 0.060, etc.) */}
                      <td className="py-2 px-2 text-center">
                        <Input
                          type="number"
                          step={0.001}
                          value={cfg.scale_factor}
                          onChange={(e) =>
                            handleChannelChange(ch, "scale_factor", e.target.value)
                          }
                          onBlur={() => handleBlurRound(ch, "scale_factor", 0.030)}
                          disabled={!cfg.enabled}
                          className="h-7 w-[68px] text-xs text-center mx-auto px-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </td>

                      {/* Bias mV */}
                      <td className="py-2 px-2 text-center">
                        <Input
                          type="number"
                          step={10}
                          value={cfg.bias_mv}
                          onChange={(e) =>
                            handleChannelChange(
                              ch,
                              "bias_mv",
                              parseFloat(e.target.value) || 1650
                            )
                          }
                          disabled={!cfg.enabled}
                          className="h-7 w-[68px] text-xs text-center mx-auto px-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </td>

                      {/* Cutoff A (3 decimal places: 0.050, etc.) */}
                      <td className="py-2 px-2 text-center">
                        <Input
                          type="number"
                          step={0.001}
                          value={cfg.noise_cutoff}
                          onChange={(e) =>
                            handleChannelChange(ch, "noise_cutoff", e.target.value)
                          }
                          onBlur={() => handleBlurRound(ch, "noise_cutoff", 0.050)}
                          disabled={!cfg.enabled}
                          className="h-7 w-[68px] text-xs text-center mx-auto px-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Optional Network Credentials Collapsible */}
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => setShowNetwork(!showNetwork)}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${
                  showNetwork ? "rotate-180" : ""
                }`}
              />
              <span>Network Settings (Optional)</span>
            </button>

            {showNetwork && (
              <div className="grid grid-cols-3 gap-2.5 mt-2 p-3 rounded-md bg-muted/20 border border-border/50 text-xs">
                <div>
                  <Label className="text-xs text-muted-foreground">Wi-Fi SSID</Label>
                  <Input
                    placeholder="Leave unchanged"
                    value={wifiSsid}
                    onChange={(e) => setWifiSsid(e.target.value)}
                    className="h-7 text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Wi-Fi Password</Label>
                  <Input
                    type="password"
                    placeholder="Leave unchanged"
                    value={wifiPass}
                    onChange={(e) => setWifiPass(e.target.value)}
                    className="h-7 text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">MQTT URI</Label>
                  <Input
                    placeholder="mqtt://172.18.101.64:1883"
                    value={mqttUri}
                    onChange={(e) => setMqttUri(e.target.value)}
                    className="h-7 text-xs mt-1"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="pt-2 border-t border-border/50 flex items-center justify-between sm:justify-between">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <span>Topic:</span>
            <span className="text-sky-600 dark:text-sky-400 font-medium">
              state-node/{node.device_id}/config/set
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-7 px-3 text-xs"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={saveStatus !== "idle"}
              className={`h-7 px-3 text-xs gap-1.5 font-medium transition-all min-w-[105px] justify-center ${
                saveStatus === "success"
                  ? "bg-emerald-600 hover:bg-emerald-600 text-white"
                  : "bg-sky-600 hover:bg-sky-500 text-white"
              }`}
            >
              {saveStatus === "saving" && (
                <>
                  <RefreshCw className="h-3 w-3 animate-spin shrink-0" />
                  <span>Deploying...</span>
                </>
              )}
              {saveStatus === "success" && (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Successful</span>
                </>
              )}
              {saveStatus === "idle" && <span>Deploy Config</span>}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
