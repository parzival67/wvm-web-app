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
  Database,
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
      <div className="w-full max-w-lg bg-card/95 border border-border/80 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Minimal Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/60 bg-muted/20">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-md bg-primary/10 text-primary border border-primary/20">
              <Server className="h-3.5 w-3.5" />
            </div>
            <div>
              <h3 className="font-semibold text-xs text-foreground tracking-tight">
                Network &amp; Edge Infrastructure
              </h3>
              <p className="text-[10.5px] text-muted-foreground font-mono">
                Distributed edge gateways &amp; central MQTT broker
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
            title="Close modal"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Flat Segmented Tab Switcher */}
        <div className="flex items-center gap-1 p-0.5 mx-4 mt-3 rounded-lg bg-muted/50 border border-border/50 text-xs">
          <button
            type="button"
            onClick={() => {
              setTab("gateways")
              setIsEditing(false)
            }}
            className={`flex-1 py-1 px-3 rounded-md text-xs font-medium transition-all text-center cursor-pointer ${
              tab === "gateways"
                ? "bg-background text-foreground font-semibold shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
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
                ? "bg-background text-foreground font-semibold shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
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
                /* Flat Gateway List */
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[11px] text-muted-foreground font-medium">
                      Configured Gateways ({gateways.length})
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleStartCreate}
                      className="h-6.5 px-2 text-[11px] gap-1 font-medium bg-background/80 border-border/70 hover:bg-muted cursor-pointer"
                    >
                      <Plus className="h-3 w-3 text-primary" />
                      <span>Add Gateway</span>
                    </Button>
                  </div>

                  <div className="space-y-1.5">
                    {gateways.map((gw) => {
                      const testInfo = testResults[gw.gateway_id]
                      const liveInfo = infraStatus?.aggregators?.find((a) => a.id === gw.gateway_id)
                      const isLive = testInfo ? testInfo.online : liveInfo?.http_online ?? true

                      return (
                        <div
                          key={gw.id}
                          className="p-2.5 rounded-lg border border-border/60 bg-muted/20 hover:bg-muted/30 transition-all flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 truncate">
                            <span
                              className={`h-2 w-2 rounded-full shrink-0 ${
                                isLive
                                  ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]"
                                  : "bg-rose-500"
                              }`}
                            />
                            <div className="truncate">
                              <div className="flex items-center gap-1.5 truncate">
                                <span className="font-semibold text-xs text-foreground truncate">{gw.name}</span>
                                <span className="text-[9.5px] font-mono px-1 py-0 rounded bg-muted text-muted-foreground">
                                  {gw.gateway_id}
                                </span>
                                <span
                                  className={`text-[9px] px-1 py-0 rounded font-mono ${
                                    gw.role === "primary"
                                      ? "bg-sky-500/10 text-sky-400"
                                      : "bg-purple-500/10 text-purple-400"
                                  }`}
                                >
                                  {gw.role === "primary" ? "Primary" : "Bridged"}
                                </span>
                              </div>
                              <p className="font-mono text-[10px] text-muted-foreground mt-0.5 truncate">
                                {gw.host} • HTTP :{gw.http_port} • AP {gw.wifi_ap_ip}
                                {gw.location ? ` • ${gw.location}` : ""}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleTestGateway(gw)}
                              disabled={testingId === gw.gateway_id}
                              className="h-6 px-1.5 text-[10px] gap-1 text-muted-foreground hover:text-foreground cursor-pointer"
                              title="Test live connectivity"
                            >
                              <Activity className={`h-2.5 w-2.5 ${testingId === gw.gateway_id ? "animate-spin text-sky-400" : ""}`} />
                              <span>{testingId === gw.gateway_id ? "..." : testInfo?.latency != null ? `${testInfo.latency}ms` : "Test"}</span>
                            </Button>

                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleStartEdit(gw)}
                              className="h-6 px-1.5 text-[10px] gap-1 text-muted-foreground hover:text-foreground cursor-pointer"
                              title="Edit gateway"
                            >
                              <Edit2 className="h-2.5 w-2.5" />
                              <span>Edit</span>
                            </Button>

                            {gateways.length > 1 && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDeleteGateway(gw)}
                                className="h-6 w-6 p-0 text-muted-foreground hover:text-rose-400 cursor-pointer"
                                title="Remove gateway"
                              >
                                <Trash2 className="h-2.5 w-2.5" />
                              </Button>
                            )}
                          </div>
                        </div>
                      )
                    })}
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

        {/* Flat Bottom Strip (Only in gateways list view) */}
        {tab === "gateways" && !isEditing && (
          <div className="px-4 py-2 border-t border-border/60 bg-muted/20 flex items-center justify-between text-[10.5px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <Database className="h-3 w-3 text-emerald-400" />
              <span>Persisted in PostgreSQL</span>
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-6 px-2.5 text-xs bg-background/80 border-border/70 text-foreground cursor-pointer"
            >
              Close
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
