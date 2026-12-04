import React, { useState, useEffect, useCallback, useRef, useMemo } from "react"
import {
  RefreshCw,
  AlertCircle,
  Server,
  Database,
  Radio,
  Wifi,
  Cpu,
  Router,
  ChevronDown,
  ChevronUp,
  Search,
  X,
} from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  api,
  InfrastructureAggregatorItem,
  InfrastructureStatusResponse,
} from "@/services/api"
import { CountUp } from "@/components/reactbits/CountUp"

interface InfrastructureStatusModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function extractHostIp(hostPort?: string | null): string {
  if (!hostPort) return "172.18.7.91"
  return hostPort.split(":")[0].trim()
}

function extractPort(hostPort?: string | null, fallback = ""): string {
  if (!hostPort || !hostPort.includes(":")) return fallback
  return hostPort.split(":")[1].trim()
}

function isHotspotIp(ip?: string | null): boolean {
  if (!ip) return true
  return ip.startsWith("10.42.")
}

export const InfrastructureStatusModal: React.FC<InfrastructureStatusModalProps> = ({
  open,
  onOpenChange,
}) => {
  const [data, setData] = useState<InfrastructureStatusResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(false)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [expandedSensors, setExpandedSensors] = useState<Record<string, boolean>>({})
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "issues">("all")
  const pollingTimerRef = useRef<number | null>(null)

  const fetchStatus = useCallback(async (isSilent = false) => {
    if (isSilent) {
      setRefreshing(true)
    } else {
      setLoading(true)
      setRefreshing(true)
    }
    setError(null)
    try {
      const res = await api.getInfrastructureStatus()
      setData(res)
    } catch (err: any) {
      console.error("Failed to fetch infrastructure status:", err)
      setError(err?.message || "Failed to reach backend infrastructure diagnostics.")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    if (open) {
      fetchStatus(false)
      pollingTimerRef.current = window.setInterval(() => {
        fetchStatus(true)
      }, 10000)
    } else if (pollingTimerRef.current) {
      window.clearInterval(pollingTimerRef.current)
      pollingTimerRef.current = null
    }
    return () => {
      if (pollingTimerRef.current) {
        window.clearInterval(pollingTimerRef.current)
        pollingTimerRef.current = null
      }
    }
  }, [open, fetchStatus])

  const isHealthy = data?.system_status === "healthy"
  const isDegraded = data?.system_status === "degraded"

  const getSystemStatusDot = () => {
    if (loading && !data) return "bg-amber-400"
    if (isHealthy) return "bg-emerald-500"
    if (isDegraded) return "bg-amber-500"
    return "bg-rose-500"
  }

  const brokerHealthy = data?.broker?.status === "connected"
  const dbHealthy = data?.database?.status === "healthy"
  const brokerIp = extractHostIp(data?.broker?.primary_host || data?.broker?.host)
  const brokerPort = String(data?.broker?.primary_port || extractPort(data?.broker?.host, "1883"))
  const dbIp = extractHostIp(data?.database?.host)
  const dbPort = extractPort(data?.database?.host, "5432")
  const coHostedHub = brokerIp === dbIp

  const hubFullyHealthy = brokerHealthy && dbHealthy
  const hubPartial = (brokerHealthy || dbHealthy) && !hubFullyHealthy

  const aggregators: InfrastructureAggregatorItem[] = useMemo(
    () => data?.aggregators || [],
    [data?.aggregators]
  )

  const spokeNodesById = useMemo(() => {
    const map: Record<string, any[]> = {}
    for (const gw of aggregators) {
      if (Array.isArray(gw.attached_nodes) && gw.attached_nodes.length > 0) {
        map[gw.id] = gw.attached_nodes
      } else {
        const apPrefix = gw.wifi_ap_ip?.split(".").slice(0, 2).join(".")
        const matched = (data?.discovered_nodes || []).filter((n: any) => {
          if (!n?.online || !n?.ip || !apPrefix) return false
          return n.ip.startsWith(apPrefix + ".")
        })
        map[gw.id] = matched
      }
    }
    return map
  }, [aggregators, data?.discovered_nodes])

  const totalSpokeSensors = useMemo(() => {
    const fromSpokes = Object.values(spokeNodesById).reduce((acc, list) => acc + list.length, 0)
    return Math.max(fromSpokes, data?.summary?.active_sensor_nodes ?? 0)
  }, [spokeNodesById, data?.summary?.active_sensor_nodes])

  const avgSpokeLatency = useMemo(() => {
    const vals = aggregators
      .map((gw) => gw.latency_ms ?? (gw.http_online ? gw.http_latency_ms : gw.mqtt_online ? gw.mqtt_latency_ms : null))
      .filter((v): v is number => v != null)
    if (vals.length === 0) return null
    return (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)
  }, [aggregators])

  const issueCount = useMemo(
    () => aggregators.filter((gw) => gw.overall_status !== "online").length,
    [aggregators]
  )

  const filteredAggregators = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return aggregators.filter((gw) => {
      if (statusFilter === "online" && gw.overall_status !== "online") return false
      if (statusFilter === "issues" && gw.overall_status === "online") return false
      if (!q) return true
      return (
        gw.name.toLowerCase().includes(q) ||
        gw.id.toLowerCase().includes(q) ||
        gw.host.toLowerCase().includes(q) ||
        (gw.location || "").toLowerCase().includes(q) ||
        (gw.wifi_ap_ip || "").toLowerCase().includes(q)
      )
    })
  }, [aggregators, searchQuery, statusFilter])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-card text-card-foreground border-border p-5 shadow-2xl rounded-xl font-sans">
        <DialogDescription className="sr-only">
          Scalable hub-and-spoke overview of central server services, edge gateways, and active wireless sensor counts
        </DialogDescription>

        {/* Simple Header */}
        <DialogHeader className="pb-3 border-b border-border/60">
          <div className="flex items-center justify-between pr-10 gap-3">
            <div className="flex items-center gap-2.5">
              <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${getSystemStatusDot()}`} />
              <div>
                <DialogTitle className="text-sm font-semibold text-foreground tracking-tight">
                  Edge Gateways &amp; Infrastructure
                </DialogTitle>
                {data && (
                  <p className="text-[11px] text-muted-foreground font-mono mt-0.5 flex flex-wrap items-center gap-x-2">
                    <span>
                      <span className="text-foreground font-medium">
                        <CountUp to={data.summary.online_aggregators} />/{data.summary.total_aggregators}
                      </span>{" "}
                      Gateways Online
                    </span>
                    <span className="opacity-40">•</span>
                    <span>
                      <span className="text-foreground font-medium">
                        <CountUp to={totalSpokeSensors} />
                      </span>{" "}
                      Active {totalSpokeSensors === 1 ? "Sensor" : "Sensors"}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {data && (
                <span className="hidden sm:inline-block text-[10.5px] text-muted-foreground/75 font-mono">
                  Last probe: {new Date(data.timestamp).toLocaleTimeString()}
                </span>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => fetchStatus(false)}
                disabled={refreshing}
                className="h-7 px-2.5 text-xs gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer rounded-md border border-border/50 hover:bg-muted/60"
              >
                <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin text-primary" : ""}`} />
                <span>{refreshing ? "Checking..." : "Refresh"}</span>
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Loading State */}
        {loading && !data && (
          <div className="my-2 rounded-xl border border-border/60 bg-muted/15 p-5 space-y-4 animate-pulse">
            <div className="mx-auto max-w-2xl h-24 rounded-xl bg-muted/50 border border-border/40" />
            <div className="h-10" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="h-28 rounded-xl bg-muted/50 border border-border/40" />
              <div className="h-28 rounded-xl bg-muted/50 border border-border/40" />
            </div>
          </div>
        )}

        {/* Error State */}
        {error && !data && (
          <div className="my-4 rounded-xl border border-rose-500/30 bg-rose-500/5 py-8 px-4 text-center">
            <div className="flex flex-col items-center justify-center gap-2 text-rose-400">
              <AlertCircle className="h-5 w-5" />
              <span className="font-medium text-xs">{error}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => fetchStatus(false)}
                className="h-7 text-xs mt-1"
              >
                Try Again
              </Button>
            </div>
          </div>
        )}

        {/* Scalable Hub-and-Spoke Topology */}
        {data && (
          <div className="mt-2 rounded-xl border border-border/70 bg-muted/10 p-4">
            <div className="flex flex-col items-center">
              {/* ==================== TIER 1: CENTRAL SERVER HUB ==================== */}
              <div className="w-full max-w-2xl">
                <div
                  className={`rounded-xl border bg-card p-3.5 ${
                    hubFullyHealthy
                      ? "border-emerald-500/35"
                      : hubPartial
                      ? "border-amber-500/40"
                      : "border-rose-500/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-border/60">
                    <div className="flex items-center gap-2">
                      <div
                        className={`flex h-6 w-6 items-center justify-center rounded-md border ${
                          hubFullyHealthy
                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500"
                            : hubPartial
                            ? "bg-amber-500/10 border-amber-500/30 text-amber-500"
                            : "bg-rose-500/10 border-rose-500/30 text-rose-500"
                        }`}
                      >
                        <Server className="h-3.5 w-3.5" />
                      </div>
                      <span className="text-xs font-semibold text-foreground tracking-tight">
                        Central Server
                      </span>
                      <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-muted text-foreground/85 border border-border/60">
                        {coHostedHub ? brokerIp : `${brokerIp} / ${dbIp}`}
                      </span>
                    </div>

                    <span className="text-[10.5px] font-mono text-muted-foreground">
                      {data.broker?.active_bridges ?? 0}/{data.broker?.bridge_count ?? aggregators.length} bridges
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Radio className={`h-3.5 w-3.5 shrink-0 ${brokerHealthy ? "text-emerald-500" : "text-rose-500"}`} />
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-semibold text-foreground truncate">
                            Mosquitto Broker
                          </div>
                          <div className="text-[10px] font-mono text-muted-foreground">:{brokerPort}</div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono">
                        <div className={`text-[10.5px] font-semibold ${brokerHealthy ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                          {brokerHealthy ? "Connected" : "Offline"}
                        </div>
                        <div className="text-[9.5px] text-muted-foreground">
                          {brokerHealthy && data.broker?.latency_ms != null ? `${data.broker.latency_ms}ms` : "—"}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Database className={`h-3.5 w-3.5 shrink-0 ${dbHealthy ? "text-emerald-500" : "text-rose-500"}`} />
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-semibold text-foreground truncate">
                            TimescaleDB
                          </div>
                          <div className="text-[10px] font-mono text-muted-foreground truncate">
                            :{dbPort} • {data.database?.database || "wvm_vibration_db"}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono">
                        <div className={`text-[10.5px] font-semibold ${dbHealthy ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                          {dbHealthy ? "Healthy" : "Offline"}
                        </div>
                        <div className="text-[9.5px] text-muted-foreground">
                          {dbHealthy && data.database?.latency_ms != null ? `${data.database.latency_ms}ms` : "—"}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* ==================== TIER 2: SCALABLE CURVED HUB TRUNK ==================== */}
              <div className="relative w-full max-w-2xl h-12 flex items-center justify-center select-none">
                <svg
                  viewBox="0 0 600 48"
                  preserveAspectRatio="none"
                  className="w-full h-full overflow-visible"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="hub-trunk-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor={hubFullyHealthy ? "#10b981" : "#f59e0b"} stopOpacity="0.7" />
                      <stop offset="100%" stopColor={issueCount === 0 ? "#10b981" : "#f59e0b"} stopOpacity="0.65" />
                    </linearGradient>
                  </defs>
                  {/* Smooth flared curved bus splitting from central hub into edge fleet */}
                  <path
                    d="M 300 0 L 300 48"
                    fill="none"
                    stroke="url(#hub-trunk-grad)"
                    strokeWidth="1.75"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d="M 300 4 C 300 28, 120 22, 120 48"
                    fill="none"
                    stroke="url(#hub-trunk-grad)"
                    strokeOpacity="0.35"
                    strokeWidth="1.25"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d="M 300 4 C 300 28, 480 22, 480 48"
                    fill="none"
                    stroke="url(#hub-trunk-grad)"
                    strokeOpacity="0.35"
                    strokeWidth="1.25"
                    vectorEffect="non-scaling-stroke"
                  />
                  <circle cx="300" cy="2" r="3" fill={hubFullyHealthy ? "#10b981" : "#f59e0b"} vectorEffect="non-scaling-stroke" />
                  <circle cx="300" cy="46" r="2.5" fill={issueCount === 0 ? "#10b981" : "#f59e0b"} vectorEffect="non-scaling-stroke" />
                </svg>

                <span className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full px-2.5 py-0.5 text-[10px] font-mono border border-border/80 bg-card text-muted-foreground shadow-xs whitespace-nowrap">
                  {aggregators.length} {aggregators.length === 1 ? "Spoke" : "Spokes"}
                  {avgSpokeLatency != null ? ` • ${avgSpokeLatency}ms avg` : ""}
                </span>
              </div>

              {/* ==================== TIER 3: SCALABLE EDGE SPOKES FLEET PANEL ==================== */}
              <div className="w-full rounded-xl border border-border/70 bg-card/60 p-3">
                {/* Search & Status Filter Bar (scales to 10-50+ aggregators cleanly) */}
                {aggregators.length > 2 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-border/50">
                    <div className="relative flex-1 min-w-[180px] max-w-xs">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                      <Input
                        type="text"
                        placeholder="Search gateway, IP, or location..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="h-7 pl-7 pr-6 text-[11px] bg-background/80 border-border/70"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery("")}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1 text-[10px] font-mono">
                      {(
                        [
                          { id: "all", label: `All (${aggregators.length})` },
                          { id: "online", label: `Online (${aggregators.length - issueCount})` },
                          { id: "issues", label: `Issues (${issueCount})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStatusFilter(tab.id)}
                          className={`px-2 py-1 rounded-md border transition-colors cursor-pointer ${
                            statusFilter === tab.id
                              ? "bg-primary/12 text-primary border-primary/30 font-semibold"
                              : "bg-muted/30 text-muted-foreground border-transparent hover:bg-muted/60 hover:text-foreground"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {filteredAggregators.length > 0 ? (
                  <div
                    className={`grid gap-2.5 max-h-[340px] overflow-y-auto pr-0.5 ${
                      filteredAggregators.length === 1
                        ? "grid-cols-1 max-w-xl mx-auto"
                        : "grid-cols-1 md:grid-cols-2"
                    }`}
                  >
                    {filteredAggregators.map((gw, idx) => {
                      const isOnline = gw.overall_status === "online"
                      const isDeg = gw.overall_status === "degraded"
                      const baseName = gw.name.replace(/\s*\([^)]*\)\s*$/, "").trim()
                      const latencyVal =
                        gw.latency_ms ??
                        (gw.http_online ? gw.http_latency_ms : gw.mqtt_online ? gw.mqtt_latency_ms : null)
                      const hotspotMode = isHotspotIp(gw.wifi_ap_ip)
                      const attachedNodes = spokeNodesById[gw.id] || []
                      const sensorCount = attachedNodes.length
                      const streamingCount = attachedNodes.filter((n: any) => n.state === "STREAMING").length
                      const isExpanded = !!expandedSensors[gw.id]

                      return (
                        <div
                          key={gw.id || idx}
                          className={`rounded-lg border bg-card p-3 ${
                            isOnline
                              ? "border-border/80"
                              : isDeg
                              ? "border-amber-500/40"
                              : "border-rose-500/40"
                          }`}
                        >
                          {/* Spoke Header */}
                          <div className="flex items-start justify-between gap-2 pb-2 border-b border-border/50">
                            <div className="flex items-start gap-2 min-w-0">
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 mt-1.5 ${
                                  isOnline
                                    ? "bg-emerald-500"
                                    : isDeg
                                    ? "bg-amber-500"
                                    : "bg-rose-500"
                                }`}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-semibold text-foreground truncate">
                                    {baseName}
                                  </span>
                                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-muted text-muted-foreground border border-border/50">
                                    {gw.id}
                                  </span>
                                </div>
                                {gw.location && (
                                  <p className="text-[10.5px] text-muted-foreground truncate mt-0.5">
                                    {gw.location}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {latencyVal != null && (
                                <span className="text-[10px] font-mono text-muted-foreground">
                                  {latencyVal}ms
                                </span>
                              )}
                              <span
                                className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
                                  isOnline
                                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                                    : isDeg
                                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                                    : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                                }`}
                              >
                                {isOnline ? "Online" : isDeg ? "Degraded" : "Offline"}
                              </span>
                            </div>
                          </div>

                          {/* Compact Network Row */}
                          <div className="grid grid-cols-2 gap-2 my-2 text-[10px]">
                            <div className="rounded-md bg-muted/30 border border-border/50 px-2 py-1.5">
                              <div className="flex items-center justify-between text-[9.5px] text-muted-foreground mb-0.5">
                                <span>LAN</span>
                                <span className="inline-flex items-center gap-1.5 font-mono">
                                  <span className="inline-flex items-center gap-0.5">
                                    <span className={`h-1.5 w-1.5 rounded-full ${gw.http_online ? "bg-emerald-500" : "bg-rose-500"}`} />
                                    :8000
                                  </span>
                                  <span className="inline-flex items-center gap-0.5">
                                    <span className={`h-1.5 w-1.5 rounded-full ${gw.mqtt_online ? "bg-emerald-500" : "bg-rose-500"}`} />
                                    :{gw.mqtt_port || 1883}
                                  </span>
                                </span>
                              </div>
                              <div className="font-mono font-medium text-foreground truncate">
                                {gw.host}
                              </div>
                            </div>

                            <div className="rounded-md bg-muted/30 border border-border/50 px-2 py-1.5">
                              <div className="flex items-center gap-1 text-[9.5px] text-muted-foreground mb-0.5">
                                {hotspotMode ? (
                                  <Wifi className="h-2.5 w-2.5 text-sky-500" />
                                ) : (
                                  <Router className="h-2.5 w-2.5 text-violet-400" />
                                )}
                                <span>{hotspotMode ? "Pi Hotspot" : "Wi-Fi Router"}</span>
                              </div>
                              <div className="font-mono font-medium text-foreground truncate">
                                {gw.wifi_ap_ip || "10.42.0.1"}
                              </div>
                            </div>
                          </div>

                          {/* Connected Sensors Count Bar */}
                          {sensorCount > 0 ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSensors((prev) => ({ ...prev, [gw.id]: !prev[gw.id] }))
                                }
                                className="w-full flex items-center justify-between rounded-md border border-border/60 bg-background/50 hover:bg-muted/40 px-2.5 py-1 text-[10px] transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Cpu className="h-3 w-3 text-emerald-500 shrink-0" />
                                  <span className="font-semibold text-foreground font-mono">
                                    {sensorCount} {sensorCount === 1 ? "Sensor" : "Sensors"}
                                  </span>
                                  {streamingCount > 0 && (
                                    <span className="px-1.5 py-0.2 rounded text-[9px] font-mono bg-sky-500/15 text-sky-400 border border-sky-500/30">
                                      {streamingCount} streaming
                                    </span>
                                  )}
                                </div>
                                <span className="inline-flex items-center gap-0.5 text-[9.5px] font-mono text-muted-foreground shrink-0">
                                  <span>{isExpanded ? "Hide" : "View"}</span>
                                  {isExpanded ? (
                                    <ChevronUp className="h-3 w-3" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3" />
                                  )}
                                </span>
                              </button>

                              {isExpanded && (
                                <div className="mt-1.5 max-h-28 overflow-y-auto space-y-1 pr-0.5">
                                  {attachedNodes.map((node: any) => {
                                    const isStreaming = node.state === "STREAMING"
                                    return (
                                      <div
                                        key={node.device_id}
                                        className="flex items-center justify-between gap-2 rounded border border-border/50 bg-background/60 px-2 py-1 text-[9.5px]"
                                      >
                                        <span className="font-mono font-medium text-foreground truncate">
                                          {node.device_id}
                                        </span>
                                        <div className="flex items-center gap-2 shrink-0 font-mono text-muted-foreground">
                                          {node.firmware && <span>{node.firmware}</span>}
                                          {node.rssi != null && <span>{node.rssi} dBm</span>}
                                          <span
                                            className={`font-semibold ${
                                              isStreaming ? "text-sky-400" : "text-emerald-500"
                                            }`}
                                          >
                                            {node.state || "IDLE"}
                                          </span>
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="flex items-center gap-1.5 rounded-md border border-border/50 bg-background/30 px-2.5 py-1 text-[10px] font-mono text-muted-foreground/75">
                              <Cpu className="h-3 w-3 opacity-60" />
                              <span>0 Sensors</span>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-border py-5 text-center text-xs text-muted-foreground">
                    {aggregators.length === 0
                      ? "No edge gateways configured."
                      : "No gateways match the current filter."}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
