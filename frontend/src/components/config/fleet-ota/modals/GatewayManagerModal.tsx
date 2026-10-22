import React, { useState, useEffect } from "react"
import {
  Server,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Activity,
  X,
  Radio,
  RadioTower,
  ArrowRightLeft,
  RotateCw,
  Check,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  api,
  EdgeGatewayRecord,
  InfrastructureStatusResponse,
} from "@/services/api"

export interface GatewayManagerModalProps {
  isOpen: boolean
  onClose: () => void
  onUpdated?: () => void
  onFeedback?: (feedback: { type: "success" | "error" | "info"; msg: string }) => void
  defaultTab?: "gateways" | "broker"
}

export const GatewayManagerModal: React.FC<GatewayManagerModalProps> = ({
  isOpen,
  onClose,
  onUpdated,
  onFeedback,
  defaultTab = "gateways",
}) => {
  const [tab, setTab] = useState<"gateways" | "broker">(defaultTab)
  const [gateways, setGateways] = useState<EdgeGatewayRecord[]>([])
  const [infraStatus, setInfraStatus] = useState<InfrastructureStatusResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [testingId, setTestingId] = useState<string | null>(null)
  const [testResults, setTestResults] = useState<Record<string, { online: boolean; latency?: number | null }>>({})

  // Gateway Edit/Add Modal State
  const [isEditing, setIsEditing] = useState<boolean>(false)
  const [editingGw, setEditingGw] = useState<Partial<EdgeGatewayRecord> | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [savingGw, setSavingGw] = useState<boolean>(false)

  // Broker Settings Form State
  const [brokerHost, setBrokerHost] = useState<string>("172.18.101.64")
  const [brokerPort, setBrokerPort] = useState<number>(1883)
  const [brokerUser, setBrokerUser] = useState<string>("wvm_monitor")
  const [brokerPasskey, setBrokerPasskey] = useState<string>("SMPM")
  const [savingBroker, setSavingBroker] = useState<boolean>(false)
  const [brokerFeedback, setBrokerFeedback] = useState<{ success: boolean; msg: string } | null>(null)

  const loadData = async () => {
    setLoading(true)
    try {
      const [gwList, statusData, brokerData] = await Promise.all([
        api.getEdgeGateways(),
        api.getInfrastructureStatus().catch(() => null),
        api.getBrokerSettings().catch(() => null),
      ])
      setGateways(gwList)
      if (statusData) setInfraStatus(statusData)
      if (brokerData) {
        setBrokerHost(brokerData.broker || "172.18.101.64")
        setBrokerPort(brokerData.port || 1883)
        if (brokerData.user) setBrokerUser(brokerData.user)
        if (brokerData.passkey) setBrokerPasskey(brokerData.passkey)
      }
    } catch (err) {
      console.error("Failed to load gateway settings:", err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (isOpen) {
      setTab(defaultTab)
      loadData()
      setIsEditing(false)
      setEditingGw(null)
      setFormError(null)
      setBrokerFeedback(null)
    }
  }, [isOpen, defaultTab])

  // Single gateway live probe
  const handleTestGateway = async (gw: EdgeGatewayRecord) => {
    setTestingId(gw.gateway_id)
    try {
      const res = await api.testEdgeGateway(gw.gateway_id)
      setTestResults((prev) => ({
        ...prev,
        [gw.gateway_id]: { online: res.overall_status === "online", latency: res.http_latency_ms },
      }))
    } catch {
      setTestResults((prev) => ({
        ...prev,
        [gw.gateway_id]: { online: false, latency: null },
      }))
    } finally {
      setTestingId(null)
    }
  }

  // Open Edit Form
  const handleStartEdit = (gw: EdgeGatewayRecord) => {
    setEditingGw({ ...gw })
    setFormError(null)
    setIsEditing(true)
  }

  // Open Create Form
  const handleStartCreate = () => {
    setEditingGw({
      gateway_id: `cmf-${23 + gateways.length}`,
      name: `Data Aggregator ${gateways.length + 1}`,
      role: "secondary",
      host: "172.18.100.207",
      http_port: 8000,
      mqtt_port: 1883,
      wifi_ap_ip: "10.42.0.1",
      location: `Physical Bay ${gateways.length + 1}`,
      is_enabled: true,
    })
    setFormError(null)
    setIsEditing(true)
  }

  // Save Gateway (Create or Update)
  const handleSaveGateway = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingGw?.name || !editingGw?.host) {
      setFormError("Name and Host IP address are required.")
      return
    }

    setSavingGw(true)
    setFormError(null)
    try {
      if (editingGw.id) {
        await api.updateEdgeGateway(editingGw.gateway_id!, editingGw)
      } else {
        await api.createEdgeGateway(editingGw)
      }
      setIsEditing(false)
      setEditingGw(null)
      await loadData()
      onUpdated?.()
    } catch (err: any) {
      setFormError(err.response?.data?.detail || "Failed to save gateway configuration.")
    } finally {
      setSavingGw(false)
    }
  }

  // Delete Gateway
  const handleDeleteGateway = async (gw: EdgeGatewayRecord) => {
    if (!window.confirm(`Remove Edge Gateway '${gw.name}' (${gw.host})?`)) return
    try {
      await api.deleteEdgeGateway(gw.gateway_id)
      await loadData()
      onUpdated?.()
    } catch (err: any) {
      alert(err.response?.data?.detail || "Failed to delete gateway.")
    }
  }

  // Save Broker Settings
  const handleSaveBroker = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingBroker(true)
    try {
      await api.updateBrokerSettings({
        broker: brokerHost.trim(),
        port: Number(brokerPort) || 1883,
        user: brokerUser.trim(),
        passkey: brokerPasskey.trim(),
      })
      onFeedback?.({ type: "success", msg: `Broker updated & re-subscribed at ${brokerHost}:${brokerPort}.` })
      await loadData()
      onUpdated?.()
    } catch (err: any) {
      onFeedback?.({
        type: "error",
        msg: err.response?.data?.detail || "Failed to update broker configuration.",
      })
    } finally {
      setSavingBroker(false)
    }
  }

  if (!isOpen) return null

  const isBrokerConnected = infraStatus?.broker?.status === "connected"

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150 font-sans">
      <div className="w-full max-w-[680px] bg-card text-card-foreground border border-border/80 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-4 py-3 border-b border-border/70 bg-muted/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-foreground/80" />
              <h3 className="font-semibold text-sm text-foreground tracking-tight">
                Network &amp; Edge Infrastructure
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              title="Close modal"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Segmented Tab Switcher */}
        <div className="flex items-center gap-1 p-0.5 mx-4 mt-3 rounded-lg bg-muted/50 border border-border/60 text-xs">
          <button
            type="button"
            onClick={() => {
              setTab("gateways")
              setIsEditing(false)
            }}
            className={`flex-1 py-1 px-3 rounded-md text-xs font-medium transition-all text-center cursor-pointer ${
              tab === "gateways"
                ? "bg-background text-foreground font-semibold shadow-2xs border border-border/70"
                : "text-muted-foreground hover:text-foreground hover:bg-background/40"
            }`}
          >
            Edge Gateways ({gateways.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("broker")
              setIsEditing(false)
            }}
            className={`flex-1 py-1 px-3 rounded-md text-xs font-medium transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === "broker"
                ? "bg-background text-foreground font-semibold shadow-2xs border border-border/70"
                : "text-muted-foreground hover:text-foreground hover:bg-background/40"
            }`}
          >
            <span>MQTT Broker</span>
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                isBrokerConnected
                  ? "bg-emerald-500 shadow-[0_0_5px_rgba(16,185,129,0.8)]"
                  : "bg-rose-500"
              }`}
            />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 overflow-y-auto space-y-3 flex-1 text-xs">
          {tab === "gateways" ? (
            <>
              {isEditing && editingGw ? (
                /* Flat Gateway Form (Add or Edit) */
                <form onSubmit={handleSaveGateway} className="space-y-3">
                  <div className="flex items-center justify-between pb-1.5 border-b border-border/40 text-xs">
                    <span className="font-semibold text-foreground">
                      {editingGw.id ? `Edit ${editingGw.name}` : "Add New Edge Gateway"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">Gateway Name</label>
                      <Input
                        type="text"
                        placeholder="Data Aggregator 2"
                        value={editingGw.name || ""}
                        onChange={(e) => setEditingGw({ ...editingGw, name: e.target.value })}
                        className="h-8 text-xs bg-background/80"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">Hostname / ID</label>
                      <Input
                        type="text"
                        placeholder="cmf-24"
                        value={editingGw.gateway_id || ""}
                        onChange={(e) => setEditingGw({ ...editingGw, gateway_id: e.target.value })}
                        disabled={!!editingGw.id}
                        className="h-8 text-xs font-mono bg-background/80"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">Host LAN IP</label>
                      <Input
                        type="text"
                        placeholder="172.18.100.206"
                        value={editingGw.host || ""}
                        onChange={(e) => setEditingGw({ ...editingGw, host: e.target.value })}
                        className="h-8 text-xs font-mono bg-background/80"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">Topology Role</label>
                      <select
                        value={editingGw.role || "secondary"}
                        onChange={(e) => setEditingGw({ ...editingGw, role: e.target.value })}
                        className="w-full h-8 px-2 text-xs rounded-md border border-border bg-background/80 text-foreground"
                      >
                        <option value="primary">Primary Host</option>
                        <option value="secondary">LAN Bridged (Secondary)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">HTTP Port</label>
                      <Input
                        type="number"
                        value={editingGw.http_port || 8000}
                        onChange={(e) => setEditingGw({ ...editingGw, http_port: Number(e.target.value) })}
                        className="h-8 text-xs font-mono bg-background/80"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">MQTT Port</label>
                      <Input
                        type="number"
                        value={editingGw.mqtt_port || 1883}
                        onChange={(e) => setEditingGw({ ...editingGw, mqtt_port: Number(e.target.value) })}
                        className="h-8 text-xs font-mono bg-background/80"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">Wi-Fi AP Subnet</label>
                      <Input
                        type="text"
                        placeholder="10.42.0.1"
                        value={editingGw.wifi_ap_ip || "10.42.0.1"}
                        onChange={(e) => setEditingGw({ ...editingGw, wifi_ap_ip: e.target.value })}
                        className="h-8 text-xs font-mono bg-background/80"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Physical Bay Location</label>
                    <Input
                      type="text"
                      placeholder="e.g. Bay 2 / Machine Cell North"
                      value={editingGw.location || ""}
                      onChange={(e) => setEditingGw({ ...editingGw, location: e.target.value })}
                      className="h-8 text-xs bg-background/80"
                    />
                  </div>

                  {formError && (
                    <div className="p-2 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px] flex items-center gap-1.5">
                      <AlertCircle className="h-3 w-3 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-border/50">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIsEditing(false)}
                      className="h-7 px-3 text-xs cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={savingGw}
                      size="sm"
                      className="h-7 px-3 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-semibold cursor-pointer gap-1"
                    >
                      {savingGw ? (
                        <>
                          <RotateCw className="h-3 w-3 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <Check className="h-3 w-3" />
                          <span>Save Gateway</span>
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              ) : (
                /* Minimal Gateway List Table */
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs px-0.5">
                    <span className="text-[11px] text-muted-foreground font-medium">
                      Configured Gateways ({gateways.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleStartCreate}
                      className="h-6.5 px-2.5 text-xs gap-1 font-medium bg-background hover:bg-muted text-foreground border border-border/70 rounded transition-all cursor-pointer inline-flex items-center shadow-2xs"
                    >
                      <Plus className="h-3 w-3 text-primary" />
                      <span>Add Gateway</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xs">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-slate-50/80 dark:bg-zinc-800/60 text-[11px] text-muted-foreground border-b border-slate-200 dark:border-zinc-700 font-medium">
                        <tr>
                          <th className="py-2 px-3 text-left font-medium">Gateway</th>
                          <th className="py-2 px-2.5 text-left font-medium">Role</th>
                          <th className="py-2 px-2.5 text-left font-medium">Endpoint</th>
                          <th className="py-2 px-2.5 text-center font-medium">Latency</th>
                          <th className="py-2 px-3 text-right font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                        {gateways.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-xs text-muted-foreground">
                              No edge gateways configured.
                            </td>
                          </tr>
                        ) : (
                          gateways.map((gw) => {
                            const testInfo = testResults[gw.gateway_id]
                            const liveInfo = infraStatus?.aggregators?.find((a) => a.id === gw.gateway_id)
                            const isLive = testInfo ? testInfo.online : liveInfo?.http_online ?? true
                            const latency = testInfo?.latency ?? liveInfo?.http_latency_ms

                            return (
                              <tr key={gw.id} className="hover:bg-slate-50/50 dark:hover:bg-zinc-800/40 transition-colors">
                                <td className="py-2 px-3 whitespace-nowrap">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={`h-2 w-2 rounded-full shrink-0 ${
                                        isLive
                                          ? "bg-emerald-500 shadow-[0_0_5px_rgba(16,185,129,0.8)]"
                                          : "bg-rose-500"
                                      }`}
                                      title={isLive ? "Online" : "Offline"}
                                    />
                                    <span className="font-medium text-xs text-foreground">{gw.name}</span>
                                  </div>
                                  {gw.location && (
                                    <div className="text-[10px] text-muted-foreground pl-3.5 leading-tight mt-0.5">
                                      {gw.location}
                                    </div>
                                  )}
                                </td>

                                <td className="py-2 px-2.5 text-xs text-muted-foreground font-medium whitespace-nowrap">
                                  {gw.role === "primary" ? "Primary" : "Bridged"}
                                </td>

                                <td className="py-2 px-2.5 font-mono whitespace-nowrap">
                                  <div className="text-foreground text-[11px] leading-tight">
                                    {gw.host}:{gw.http_port}
                                  </div>
                                  <div className="text-muted-foreground text-[10px] leading-tight mt-0.5">
                                    AP {gw.wifi_ap_ip}
                                  </div>
                                </td>

                                <td className="py-2 px-2.5 text-center font-mono text-[11px] whitespace-nowrap">
                                  {testingId === gw.gateway_id ? (
                                    <span className="text-sky-500 inline-flex items-center gap-1 text-[10.5px]">
                                      <Activity className="h-3 w-3 animate-spin" />
                                      <span>probing</span>
                                    </span>
                                  ) : latency != null ? (
                                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                      {latency}ms
                                    </span>
                                  ) : (
                                    <span className="text-muted-foreground/50">—</span>
                                  )}
                                </td>

                                <td className="py-2 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1 justify-end">
                                    <button
                                      type="button"
                                      onClick={() => handleTestGateway(gw)}
                                      disabled={testingId === gw.gateway_id}
                                      className="h-6 px-2 text-[10.5px] rounded border border-border/70 bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-all cursor-pointer inline-flex items-center gap-1 font-medium shadow-2xs disabled:opacity-50"
                                      title="Test live connectivity"
                                    >
                                      <Activity className={`h-2.5 w-2.5 ${testingId === gw.gateway_id ? "animate-spin text-sky-500" : ""}`} />
                                      <span>Test</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleStartEdit(gw)}
                                      className="h-6 px-2 text-[10.5px] rounded border border-border/70 bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-all cursor-pointer inline-flex items-center gap-1 font-medium shadow-2xs"
                                      title="Edit gateway configuration"
                                    >
                                      <Edit2 className="h-2.5 w-2.5" />
                                      <span>Edit</span>
                                    </button>

                                    {gateways.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteGateway(gw)}
                                        className="h-6 w-6 rounded border border-border/70 bg-background hover:bg-rose-50 dark:hover:bg-rose-950/40 text-muted-foreground hover:text-rose-600 transition-all cursor-pointer inline-flex items-center justify-center shadow-2xs"
                                        title="Remove gateway"
                                      >
                                        <Trash2 className="h-2.5 w-2.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Flat Minimal Broker Settings Form */
            <form onSubmit={handleSaveBroker} className="space-y-3">
              {/* Minimal Broker Status Strip */}
              <div className="flex items-center justify-between p-2 rounded-md bg-muted/20 border border-border/50 text-[10.5px] font-mono">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isBrokerConnected
                        ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]"
                        : "bg-rose-500"
                    }`}
                  />
                  <span className="text-muted-foreground">Status:</span>
                  <strong className={isBrokerConnected ? "text-emerald-400" : "text-rose-400"}>
                    {isBrokerConnected ? "CONNECTED" : "OFFLINE"}
                  </strong>
                </div>
                <span className="text-muted-foreground">
                  {infraStatus?.broker?.active_bridges ?? 1} LAN Bridge Synced
                </span>
              </div>

              {/* Form Fields */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2 space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Broker Host / LAN IP</label>
                  <Input
                    type="text"
                    value={brokerHost}
                    onChange={(e) => setBrokerHost(e.target.value)}
                    className="h-8 text-xs font-mono bg-background/80"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Port</label>
                  <Input
                    type="number"
                    value={brokerPort}
                    onChange={(e) => setBrokerPort(Number(e.target.value))}
                    className="h-8 text-xs font-mono bg-background/80"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Username</label>
                  <Input
                    type="text"
                    value={brokerUser}
                    onChange={(e) => setBrokerUser(e.target.value)}
                    className="h-8 text-xs font-mono bg-background/80"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Passkey / Password</label>
                  <Input
                    type="password"
                    value={brokerPasskey}
                    onChange={(e) => setBrokerPasskey(e.target.value)}
                    className="h-8 text-xs font-mono bg-background/80"
                  />
                </div>
              </div>

              <p className="text-[10px] text-muted-foreground/80 leading-relaxed font-sans">
                Primary Mosquitto broker that all edge gateways and UI telemetry streams connect to. Updates apply live without server restarts.
              </p>

              <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-border/50">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onClose}
                  className="h-7 px-3 text-xs cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={savingBroker}
                  size="sm"
                  className="h-7 px-3 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-semibold cursor-pointer gap-1"
                >
                  {savingBroker ? (
                    <>
                      <RotateCw className="h-3 w-3 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Check className="h-3 w-3" />
                      <span>Save &amp; Reconnect</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Clean Bottom Footer (Only in gateways list view) */}
        {tab === "gateways" && !isEditing && (
          <div className="px-4 py-2.5 border-t border-border/70 bg-muted/20 flex items-center justify-end">
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-3 text-xs font-medium bg-background hover:bg-muted text-foreground border border-border/70 rounded transition-colors cursor-pointer shadow-2xs"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
