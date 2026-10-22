import React, { useState, useEffect, useCallback, useRef } from "react"
import {
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Server,
  Database,
  Radio,
} from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import {
  api,
  InfrastructureStatusResponse,
} from "@/services/api"

interface InfrastructureStatusModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export const InfrastructureStatusModal: React.FC<InfrastructureStatusModalProps> = ({
  open,
  onOpenChange,
}) => {
  const [data, setData] = useState<InfrastructureStatusResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(false)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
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
      // Auto-refresh telemetry every 10 seconds while modal is open
      pollingTimerRef.current = window.setInterval(() => {
        fetchStatus(true)
      }, 10000)
    } else {
      if (pollingTimerRef.current) {
        window.clearInterval(pollingTimerRef.current)
        pollingTimerRef.current = null
      }
    }
    return () => {
      if (pollingTimerRef.current) {
        window.clearInterval(pollingTimerRef.current)
        pollingTimerRef.current = null
      }
    }
  }, [open, fetchStatus])

  // Derive system health
  const isHealthy = data?.system_status === "healthy"
  const isDegraded = data?.system_status === "degraded"

  const getSystemStatusDot = () => {
    if (loading && !data) {
      return "bg-amber-400 animate-pulse"
    }
    if (isHealthy) {
      return "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]"
    }
    if (isDegraded) {
      return "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.8)]"
    }
    return "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]"
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-4xl bg-card text-card-foreground border-border p-5 shadow-2xl rounded-xl font-sans">
        <DialogDescription className="sr-only">
          Edge gateways, MQTT broker mesh, and TimescaleDB infrastructure status
        </DialogDescription>

        {/* Clean Header with Status Dot and Refresh Button */}
        <DialogHeader className="pb-3 border-b border-border/60">
          <div className="flex items-center justify-between pr-10">
            <div className="flex items-center gap-2.5">
              <span className={`h-2.5 w-2.5 rounded-full shrink-0 transition-colors ${getSystemStatusDot()}`} />
              <div>
                <DialogTitle className="text-sm font-semibold text-foreground tracking-tight">
                  Edge Gateways &amp; Infrastructure
                </DialogTitle>
                {data && (
                  <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                    Gateways: {data.summary.online_aggregators}/{data.summary.total_aggregators} Online
                    {" • "}
                    DB: {data.summary.db_healthy ? "Healthy" : "Offline"}
                    {" • "}
                    Broker: {data.summary.broker_healthy ? "Connected" : "Disconnected"}
                  </p>
                )}
              </div>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => fetchStatus(false)}
              disabled={refreshing}
              className="h-7 px-2.5 text-xs gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer rounded-md border border-border/40 hover:bg-muted/60"
              title="Refresh infrastructure telemetry"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin text-primary" : ""}`} />
              <span>{refreshing ? "Checking..." : "Refresh"}</span>
            </Button>
          </div>
        </DialogHeader>

        {/* Infrastructure Telemetry Table */}
        <div className="rounded-lg border border-border/70 overflow-x-auto my-2 bg-card">
          <table className="w-full min-w-[680px] text-xs text-left">
            <thead className="bg-muted/50 text-[11px] text-muted-foreground border-b border-border/60 font-medium">
              <tr>
                <th className="py-2.5 px-3 whitespace-nowrap">Node / Component</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">Role</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">Endpoint &amp; Network</th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Latency</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50 text-[11px]">
              {/* Loading Skeleton */}
              {loading && !data && (
                <>
                  {[1, 2, 3, 4].map((i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-2 rounded-full bg-muted-foreground/30" />
                          <div className="h-3.5 w-32 bg-muted/80 rounded" />
                        </div>
                      </td>
                      <td className="py-3 px-2.5">
                        <div className="h-4 w-16 bg-muted/60 rounded" />
                      </td>
                      <td className="py-3 px-2.5">
                        <div className="h-3.5 w-40 bg-muted/60 rounded" />
                      </td>
                      <td className="py-3 px-2.5 text-right">
                        <div className="h-3.5 w-12 bg-muted/60 rounded ml-auto" />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="h-3.5 w-14 bg-muted/60 rounded ml-auto" />
                      </td>
                    </tr>
                  ))}
                </>
              )}

              {/* Error State */}
              {error && !data && (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center">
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
                  </td>
                </tr>
              )}

              {/* Real Telemetry Rows */}
              {data && (
                <>
                  {/* Dynamic Edge Gateways */}
                  {data.aggregators && data.aggregators.length > 0 ? (
                    data.aggregators.map((gw, idx) => {
                      const isOnline = gw.overall_status === "online"
                      const isDegraded = gw.overall_status === "degraded"
                      const isOffline = gw.overall_status === "offline"
                      const baseName = gw.name.replace(/\s*\([^)]*\)\s*$/, "").trim()

                      // Calculate best real latency (only when node responded)
                      const latencyVal =
                        gw.latency_ms ??
                        (gw.http_online ? gw.http_latency_ms : (gw.mqtt_online ? gw.mqtt_latency_ms : null))

                      return (
                        <tr key={gw.id || idx} className="hover:bg-muted/30 transition-colors">
                          <td className="py-2.5 px-3 font-medium text-foreground whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${
                                  isOnline
                                    ? "bg-emerald-500 shadow-[0_0_5px_rgba(16,185,129,0.8)]"
                                    : isDegraded
                                    ? "bg-amber-500 shadow-[0_0_5px_rgba(245,158,11,0.8)]"
                                    : "bg-rose-500"
                                }`}
                              />
                              <span>{baseName}</span>
                              <span className="text-[10px] text-muted-foreground font-mono">({gw.id})</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            <span
                              className={`inline-block text-[9.5px] px-1.5 py-0.5 rounded font-mono font-medium whitespace-nowrap ${
                                gw.role === "primary"
                                  ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                  : "bg-purple-500/15 text-purple-700 dark:text-purple-300"
                              }`}
                            >
                              {gw.role === "primary" ? "Primary Host" : "LAN Bridged"}
                            </span>
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-muted-foreground whitespace-nowrap">
                            {gw.host} <span className="text-muted-foreground/60">• AP {gw.wifi_ap_ip || "10.42.0.1"}</span>
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono whitespace-nowrap">
                            {latencyVal != null ? (
                              <span className="text-foreground">{latencyVal}ms</span>
                            ) : (
                              <span className="text-muted-foreground/40">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <span
                              className={`font-semibold font-mono text-[10.5px] ${
                                isOnline
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : isDegraded
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {isOnline
                                ? gw.role === "primary"
                                  ? "Online"
                                  : "Bridge Synced"
                                : isDegraded
                                ? "Degraded"
                                : "Offline"}
                            </span>
                          </td>
                        </tr>
                      )
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-3 px-3 text-center text-muted-foreground">
                        No edge gateways configured.
                      </td>
                    </tr>
                  )}

                  {/* Central Mosquitto MQTT Broker */}
                  <tr className="hover:bg-muted/30 transition-colors">
                    <td className="py-2.5 px-3 font-medium text-foreground whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            data.broker?.status === "connected"
                              ? "bg-emerald-500 shadow-[0_0_5px_rgba(16,185,129,0.8)]"
                              : "bg-rose-500"
                          }`}
                        />
                        <span>Mosquitto Broker</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <span className="inline-block text-[9.5px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono font-medium whitespace-nowrap">
                        Mesh Broker
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 font-mono text-muted-foreground whitespace-nowrap">
                      {data.broker?.host || "172.18.101.64:1883"} <span className="text-muted-foreground/60">• wvm/#</span>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono whitespace-nowrap">
                      {data.broker?.status === "connected" && data.broker?.latency_ms != null ? (
                        <span className="text-foreground">{data.broker.latency_ms}ms</span>
                      ) : (
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <span
                        className={`font-semibold font-mono text-[10.5px] ${
                          data.broker?.status === "connected"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {data.broker?.status === "connected" ? "Connected" : "Disconnected"}
                      </span>
                    </td>
                  </tr>

                  {/* Central TimescaleDB Database */}
                  <tr className="hover:bg-muted/30 transition-colors">
                    <td className="py-2.5 px-3 font-medium text-foreground whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            data.database?.status === "healthy"
                              ? "bg-emerald-500 shadow-[0_0_5px_rgba(16,185,129,0.8)]"
                              : "bg-rose-500"
                          }`}
                        />
                        <span>TimescaleDB</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <span className="inline-block text-[9.5px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono font-medium whitespace-nowrap">
                        PostgreSQL
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 font-mono text-muted-foreground whitespace-nowrap">
                      {data.database?.host || "172.18.7.91:5432"}{" "}
                      <span className="text-muted-foreground/60">• {data.database?.database || "wvm_vibration_db"}</span>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono whitespace-nowrap">
                      {data.database?.status === "healthy" && data.database?.latency_ms != null ? (
                        <span className="text-foreground">{data.database.latency_ms}ms</span>
                      ) : (
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <span
                        className={`font-semibold font-mono text-[10.5px] ${
                          data.database?.status === "healthy"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {data.database?.status === "healthy" ? "Healthy" : "Offline"}
                      </span>
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>

        {/* Diagnostic Footer Details */}
        {data && (
          <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono pt-1">
            <span className="text-muted-foreground/70">
              Last probe: {new Date(data.timestamp).toLocaleTimeString()}
            </span>
            <span>
              {data.broker?.status === "connected"
                ? "Primary broker reachable"
                : "Primary broker unreachable on 172.18.101.64:1883"}
            </span>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
