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
import { StateNode, StateNodeRemoteConfig, MasterTable, api } from "@/services/api"
import {
  Sliders,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ChevronDown,
} from "lucide-react"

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
        idle_threshold: string
        production_threshold: string
      }
    >
  >(() => {
    const init: Record<string, any> = {}
    CHANNELS.forEach((ch) => {
      const c = existingConfig[ch] || {}
      const scale = c.scale_factor != null ? Number(c.scale_factor) : 0.030
      const cutoff = c.noise_cutoff != null ? Number(c.noise_cutoff) : 0.050
      const idle = c.idle_threshold != null && (c.idle_threshold as any) !== "" ? Number(c.idle_threshold) : 3.00
      const prod = c.production_threshold != null ? Number(c.production_threshold) : undefined
      init[ch] = {
        enabled: c.enabled !== false,
        scale_factor: (Number.isFinite(scale) ? scale : 0.030).toFixed(3),
        bias_mv: Math.round(c.bias_mv != null ? Number(c.bias_mv) : 1650.0),
        noise_cutoff: (Number.isFinite(cutoff) ? cutoff : 0.050).toFixed(3),
        idle_threshold: (Number.isFinite(idle) ? idle : 3.00).toFixed(2),
        production_threshold: prod != null && Number.isFinite(prod) ? prod.toFixed(2) : "",
      }
    })
    return init
  })

  // Live readings state, polled every 500ms while the modal is open
  const [liveReadings, setLiveReadings] = useState<Record<string, number>>(
    node.last_readings || {}
  )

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
        const idle = c.idle_threshold != null && (c.idle_threshold as any) !== "" ? Number(c.idle_threshold) : 3.00
        const prod = c.production_threshold != null ? Number(c.production_threshold) : undefined
        updated[ch] = {
          enabled: c.enabled !== false,
          scale_factor: (Number.isFinite(scale) ? scale : 0.030).toFixed(3),
          bias_mv: Math.round(c.bias_mv != null ? Number(c.bias_mv) : 1650.0),
          noise_cutoff: (Number.isFinite(cutoff) ? cutoff : 0.050).toFixed(3),
          idle_threshold: (Number.isFinite(idle) ? idle : 3.00).toFixed(2),
          production_threshold: prod != null && Number.isFinite(prod) ? prod.toFixed(2) : "",
        }
      })
      setChannels(updated)
    }
  }

  // Automatically read from physical device over MQTT (if online) or fallback to DB when modal opens
  useEffect(() => {
    if (!isOpen || !node?.device_id) return
    let active = true

    // Fetch mapped sensors to ensure default idle thresholds match mapped sensors
    api.getMasterTables().then((tables) => {
      if (active && Array.isArray(tables)) {
        const mapped = tables.filter((t) => t.state_node_id === node.device_id)
        setChannels((prev) => {
          let changed = false
          const next = { ...prev }
          CHANNELS.forEach((ch) => {
            const sensor = mapped.find(
              (s) => (s.state_node_channel || "ch0").toLowerCase() === ch.toLowerCase()
            )
            if (sensor && sensor.idle_current != null && Number.isFinite(Number(sensor.idle_current))) {
              const sensorIdleStr = Number(sensor.idle_current).toFixed(2)
              if (!next[ch]?.idle_threshold || next[ch].idle_threshold === "" || next[ch].idle_threshold === "3.00") {
                next[ch] = { ...next[ch], idle_threshold: sensorIdleStr }
                changed = true
              }
            }
          })
          return changed ? next : prev
        })
      }
    }).catch(() => {})

    if (node.publish_interval_ms) {
      setPublishInterval(node.publish_interval_ms)
    }
    if (node.channels_config && Object.keys(node.channels_config).length > 0) {
      applyConfig(node.channels_config, node.publish_interval_ms)
    }
    if (node.last_readings) {
      setLiveReadings(node.last_readings)
    }

    setLoadingConfig(true)

    const readConfig = async () => {
      try {
        let fresh: StateNode | null = null
        if (node.is_online) {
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
          if (fresh.last_readings) {
            setLiveReadings(fresh.last_readings)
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

  // 500ms live polling for real-time True-RMS telemetry while modal is open
  useEffect(() => {
    if (!isOpen || !node?.device_id) return
    let active = true

    const pollLive = async () => {
      try {
        const fresh = await api.getStateNode(node.device_id)
        if (active && fresh?.last_readings) {
          setLiveReadings(fresh.last_readings)
        }
      } catch {
        // silent catch during polling
      }
    }

    const interval = setInterval(pollLive, 500)
    return () => {
      active = false
      clearInterval(interval)
    }
  }, [isOpen, node?.device_id])

  const handleChannelChange = (
    ch: string,
    field:
      | "enabled"
      | "scale_factor"
      | "bias_mv"
      | "noise_cutoff"
      | "idle_threshold"
      | "production_threshold",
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

  const handleFillFromLive = (
    ch: string,
    field: "idle_threshold" | "production_threshold"
  ) => {
    const liveVal = liveReadings[ch] != null ? liveReadings[ch] : 0.0
    handleChannelChange(ch, field, liveVal.toFixed(2))
  }

  const handleBlurRound = (
    ch: string,
    field: "scale_factor" | "noise_cutoff" | "idle_threshold" | "production_threshold",
    fallback?: number
  ) => {
    setChannels((prev) => {
      const raw = prev[ch]?.[field]
      if (raw === "" || raw == null) {
        return prev
      }
      const val = parseFloat(String(raw))
      const decimals = field === "scale_factor" || field === "noise_cutoff" ? 3 : 2
      const formatted = Number.isFinite(val)
        ? val.toFixed(decimals)
        : fallback != null
          ? fallback.toFixed(decimals)
          : ""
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
        const idle =
          cfg.idle_threshold !== "" && cfg.idle_threshold != null
            ? parseFloat(String(cfg.idle_threshold))
            : null
        const prod =
          cfg.production_threshold !== "" && cfg.production_threshold != null
            ? parseFloat(String(cfg.production_threshold))
            : null

        cleanChannels[ch] = {
          enabled: cfg.enabled,
          scale_factor: Number((Number.isFinite(scale) ? scale : 0.030).toFixed(3)),
          bias_mv: Math.round(Number(cfg.bias_mv) || 1650),
          noise_cutoff: Number((Number.isFinite(cutoff) ? cutoff : 0.050).toFixed(3)),
          idle_threshold:
            idle != null && Number.isFinite(idle) ? Number(idle.toFixed(2)) : null,
          production_threshold:
            prod != null && Number.isFinite(prod) ? Number(prod.toFixed(2)) : null,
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
      <DialogContent className="max-w-4xl bg-card border border-slate-200 dark:border-zinc-700 text-foreground shadow-xl p-4 sm:rounded-md">
        {/* Header */}
        <DialogHeader className="pb-2.5 border-b border-slate-200 dark:border-zinc-700">
          <div className="flex items-center justify-between gap-3 pr-7 min-h-6">
            <div className="flex items-center gap-2 min-w-0">
              <Sliders className="h-4 w-4 text-slate-500 dark:text-zinc-400 shrink-0" />
              <DialogTitle className="text-sm font-semibold text-foreground truncate leading-none">
                Configure State Node:{" "}
                <span className="font-mono text-[14px] font-bold text-sky-600 dark:text-sky-400 ml-0.5">
                  {node.device_id}
                </span>
              </DialogTitle>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {loadingConfig && (
                <div className="shrink-0 flex items-center gap-1.5 text-[11px] text-muted-foreground animate-in fade-in">
                  <RefreshCw className="h-3 w-3 animate-spin text-slate-500 shrink-0" />
                  <span>Reading...</span>
                </div>
              )}

              {node.is_online ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 shrink-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Online
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400 border border-slate-200 dark:border-zinc-700 shrink-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                  Offline
                </span>
              )}
            </div>
          </div>
        </DialogHeader>

        {errorMessage && (
          <div className="p-2 rounded text-xs flex items-center gap-2 border font-medium bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="space-y-2.5 py-1">
          {/* Telemetry Interval & Status Strip */}
          <div className="flex items-center justify-between gap-3 px-3 py-1.5 rounded border border-slate-200 dark:border-zinc-700 bg-slate-50/50 dark:bg-zinc-900/50 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-slate-700 dark:text-zinc-300 whitespace-nowrap">
                Telemetry Interval:
              </span>
              <div className="inline-flex rounded border border-slate-200 dark:border-zinc-700 p-0.5 bg-slate-100 dark:bg-zinc-800 text-xs">
                {[
                  { label: "0.5s", ms: 500 },
                  { label: "1s", ms: 1000 },
                  { label: "2s", ms: 2000 },
                ].map((chip) => (
                  <button
                    key={chip.ms}
                    type="button"
                    onClick={() => setPublishInterval(chip.ms)}
                    className={`px-2 py-0.5 text-xs rounded-xs transition-all cursor-pointer ${publishInterval === chip.ms
                        ? "bg-white dark:bg-zinc-700 text-foreground font-semibold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Clean, Precision Table */}
          <div className="border border-slate-200 dark:border-zinc-700 rounded overflow-x-auto bg-card">
            <table className="w-full text-left text-xs border-collapse font-sans">
              <thead className="bg-slate-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-700 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                <tr>
                  <th className="py-2 px-2.5 text-left border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap font-medium">
                    Channel
                  </th>
                  <th className="py-2 px-2 text-center border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap font-medium">
                    State
                  </th>
                  <th className="py-2 px-2.5 text-center border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap font-medium">
                    Live Reading
                  </th>
                  <th className="py-2 px-2.5 text-center border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap font-medium">
                    Idle Thresh (A)
                  </th>
                  <th className="py-2 px-2.5 text-center border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap font-medium">
                    Prod Thresh
                  </th>
                  <th className="py-2 px-2 text-center border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap font-medium">
                    CT Preset
                  </th>
                  <th className="py-2 px-2 text-center border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap font-medium">
                    Scale (A/mV)
                  </th>
                  <th className="py-2 px-2 text-center border-r border-slate-200 dark:border-zinc-700 whitespace-nowrap font-medium">
                    Cutoff (A)
                  </th>
                  <th className="py-2 px-2 text-center whitespace-nowrap font-medium">
                    Bias (mV)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-zinc-700/70 text-xs">
                {CHANNELS.map((ch) => {
                  const cfg = channels[ch]
                  const scaleVal = parseFloat(String(cfg.scale_factor)) || 0
                  const isPreset30 = Math.abs(scaleVal - 0.030) < 0.005
                  const isPreset60 = Math.abs(scaleVal - 0.060) < 0.005
                  const currentAmp =
                    liveReadings[ch] != null ? liveReadings[ch] : 0.0

                  return (
                    <tr
                      key={ch}
                      className={`transition-colors border-b border-slate-200 dark:border-zinc-700/70 ${!cfg.enabled ? "opacity-45 bg-muted/5" : "hover:bg-muted/15"
                        }`}
                    >
                      {/* 1. Channel Label */}
                      <td className="py-1.5 px-2.5 font-semibold text-foreground whitespace-nowrap border-r border-slate-200 dark:border-zinc-700/70">
                        {CHANNEL_LABELS[ch]}
                      </td>

                      {/* 2. Enable/Disable Minimal Segmented Switch */}
                      <td className="py-1.5 px-2 text-center border-r border-slate-200 dark:border-zinc-700/70">
                        <div className="inline-flex rounded border border-slate-200 dark:border-zinc-700 p-0.5 bg-slate-100 dark:bg-zinc-800 text-xs">
                          <button
                            type="button"
                            onClick={() => handleChannelChange(ch, "enabled", true)}
                            className={`px-2 py-0.5 text-xs rounded-xs transition-all cursor-pointer ${cfg.enabled
                                ? "bg-white dark:bg-zinc-700 text-foreground font-semibold shadow-2xs"
                                : "text-muted-foreground hover:text-foreground"
                              }`}
                          >
                            On
                          </button>
                          <button
                            type="button"
                            onClick={() => handleChannelChange(ch, "enabled", false)}
                            className={`px-2 py-0.5 text-xs rounded-xs transition-all cursor-pointer ${!cfg.enabled
                                ? "bg-white dark:bg-zinc-700 text-foreground font-semibold shadow-2xs"
                                : "text-muted-foreground hover:text-foreground"
                              }`}
                          >
                            Off
                          </button>
                        </div>
                      </td>

                      {/* 3. Live Reading (True-RMS Current) */}
                      <td className="py-1.5 px-2.5 text-center border-r border-slate-200 dark:border-zinc-700/70 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5 font-sans tabular-nums">
                          <span
                            className={`h-1.5 w-1.5 rounded-full shrink-0 ${cfg.enabled && node.is_online
                                ? "bg-emerald-500 animate-pulse"
                                : "bg-muted-foreground/30"
                              }`}
                          />
                          <span className="font-semibold text-xs text-foreground">
                            {currentAmp.toFixed(2)}
                          </span>
                          <span className="text-[10px] text-muted-foreground font-normal">
                            A RMS
                          </span>
                        </div>
                      </td>

                      {/* 4. Idle Threshold (A) with docked Live button */}
                      <td className="py-1.5 px-2 text-center border-r border-slate-200 dark:border-zinc-700/70 whitespace-nowrap">
                        <div className="inline-flex items-center border border-slate-200 dark:border-zinc-700 rounded bg-background overflow-hidden focus-within:ring-1 focus-within:ring-slate-400">
                          <input
                            type="number"
                            step={0.01}
                            placeholder="3.00"
                            value={cfg.idle_threshold}
                            onChange={(e) =>
                              handleChannelChange(ch, "idle_threshold", e.target.value)
                            }
                            onBlur={() => handleBlurRound(ch, "idle_threshold", 3.0)}
                            disabled={!cfg.enabled}
                            className="w-12 h-6 px-1 text-xs text-right font-sans tabular-nums bg-transparent border-0 focus:outline-none disabled:opacity-40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <span className="text-[10px] text-muted-foreground pr-1 font-sans">
                            A
                          </span>
                          <button
                            type="button"
                            onClick={() => handleFillFromLive(ch, "idle_threshold")}
                            disabled={!cfg.enabled}
                            title={`Set to live reading (${currentAmp.toFixed(2)} A)`}
                            className="h-6 px-1.5 text-[10px] font-medium border-l border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                          >
                            Live
                          </button>
                        </div>
                      </td>

                      {/* 5. Production Threshold (A) with docked Live button */}
                      <td className="py-1.5 px-2 text-center border-r border-slate-200 dark:border-zinc-700/70 whitespace-nowrap">
                        <div className="inline-flex items-center border border-slate-200 dark:border-zinc-700 rounded bg-background overflow-hidden focus-within:ring-1 focus-within:ring-slate-400">
                          <input
                            type="number"
                            step={0.01}
                            placeholder="0.00"
                            value={cfg.production_threshold}
                            onChange={(e) =>
                              handleChannelChange(
                                ch,
                                "production_threshold",
                                e.target.value
                              )
                            }
                            onBlur={() => handleBlurRound(ch, "production_threshold")}
                            disabled={!cfg.enabled}
                            className="w-12 h-6 px-1 text-xs text-right font-sans tabular-nums bg-transparent border-0 focus:outline-none disabled:opacity-40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <span className="text-[10px] text-muted-foreground pr-1 font-sans">
                            A
                          </span>
                          <button
                            type="button"
                            onClick={() => handleFillFromLive(ch, "production_threshold")}
                            disabled={!cfg.enabled}
                            title={`Set to live reading (${currentAmp.toFixed(2)} A)`}
                            className="h-6 px-1.5 text-[10px] font-medium border-l border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                          >
                            Live
                          </button>
                        </div>
                      </td>

                      {/* 6. CT Preset (30A / 60A Minimal Toggle) */}
                      <td className="py-1.5 px-2 text-center border-r border-slate-200 dark:border-zinc-700/70">
                        <div className="inline-flex rounded border border-slate-200 dark:border-zinc-700 p-0.5 bg-slate-100 dark:bg-zinc-800 text-xs">
                          <button
                            type="button"
                            onClick={() => handlePreset(ch, "30A")}
                            disabled={!cfg.enabled}
                            className={`px-1.5 py-0.5 text-xs rounded-xs transition-all cursor-pointer disabled:cursor-not-allowed ${isPreset30
                                ? "bg-white dark:bg-zinc-700 text-foreground font-semibold shadow-2xs"
                                : "text-muted-foreground hover:text-foreground"
                              }`}
                          >
                            30A
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePreset(ch, "60A")}
                            disabled={!cfg.enabled}
                            className={`px-1.5 py-0.5 text-xs rounded-xs transition-all cursor-pointer disabled:cursor-not-allowed ${isPreset60
                                ? "bg-white dark:bg-zinc-700 text-foreground font-semibold shadow-2xs"
                                : "text-muted-foreground hover:text-foreground"
                              }`}
                          >
                            60A
                          </button>
                        </div>
                      </td>

                      {/* 7. Scale Factor */}
                      <td className="py-1.5 px-2 text-center border-r border-slate-200 dark:border-zinc-700/70">
                        <input
                          type="number"
                          step={0.001}
                          value={cfg.scale_factor}
                          onChange={(e) =>
                            handleChannelChange(ch, "scale_factor", e.target.value)
                          }
                          onBlur={() => handleBlurRound(ch, "scale_factor", 0.030)}
                          disabled={!cfg.enabled}
                          className="h-6 w-14 text-xs text-center mx-auto px-1 border border-slate-200 dark:border-zinc-700 rounded bg-background font-sans tabular-nums disabled:opacity-40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </td>

                      {/* 8. Cutoff A */}
                      <td className="py-1.5 px-2 text-center border-r border-slate-200 dark:border-zinc-700/70">
                        <input
                          type="number"
                          step={0.001}
                          value={cfg.noise_cutoff}
                          onChange={(e) =>
                            handleChannelChange(ch, "noise_cutoff", e.target.value)
                          }
                          onBlur={() => handleBlurRound(ch, "noise_cutoff", 0.050)}
                          disabled={!cfg.enabled}
                          className="h-6 w-14 text-xs text-center mx-auto px-1 border border-slate-200 dark:border-zinc-700 rounded bg-background font-sans tabular-nums disabled:opacity-40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </td>

                      {/* 9. Bias mV */}
                      <td className="py-1.5 px-2 text-center">
                        <input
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
                          className="h-6 w-14 text-xs text-center mx-auto px-1 border border-slate-200 dark:border-zinc-700 rounded bg-background font-sans tabular-nums disabled:opacity-40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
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
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showNetwork ? "rotate-180" : ""
                  }`}
              />
              <span>Network Settings (Optional)</span>
            </button>

            {showNetwork && (
              <div className="grid grid-cols-3 gap-2.5 mt-2 p-2.5 rounded border border-slate-200 dark:border-zinc-700 bg-slate-50/50 dark:bg-zinc-900/50 text-xs">
                <div>
                  <Label className="text-xs text-muted-foreground">Wi-Fi SSID</Label>
                  <Input
                    placeholder="Leave unchanged"
                    value={wifiSsid}
                    onChange={(e) => setWifiSsid(e.target.value)}
                    className="h-7 text-xs mt-1 rounded"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Wi-Fi Password</Label>
                  <Input
                    type="password"
                    placeholder="Leave unchanged"
                    value={wifiPass}
                    onChange={(e) => setWifiPass(e.target.value)}
                    className="h-7 text-xs mt-1 rounded"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">MQTT URI</Label>
                  <Input
                    placeholder="mqtt://172.18.101.64:1883"
                    value={mqttUri}
                    onChange={(e) => setMqttUri(e.target.value)}
                    className="h-7 text-xs mt-1 rounded"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <DialogFooter className="pt-2 border-t border-slate-200 dark:border-zinc-700 flex items-center justify-between sm:justify-between">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <span>Topic:</span>
            <span className="font-sans text-xs font-medium text-slate-700 dark:text-zinc-300">
              state-node/{node.device_id}/config/set
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-7 px-3 text-xs rounded border-slate-200 dark:border-zinc-700 hover:bg-muted font-medium"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={saveStatus !== "idle"}
              className={`h-7 px-4 text-xs gap-1.5 font-medium transition-all rounded ${saveStatus === "success"
                  ? "bg-emerald-600 hover:bg-emerald-600 text-white"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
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
                  <span>Deployed</span>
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
