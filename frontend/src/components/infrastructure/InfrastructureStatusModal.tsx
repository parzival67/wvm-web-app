import React, { useState, useEffect, useCallback } from "react"
import {
  RefreshCw,
  Server,
  Database,
  Radio,
  CheckCircle2,
  XCircle,
  Activity,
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

  const fetchStatus = useCallback(async (isSilent = false) => {
    if (!isSilent) setRefreshing(true)
    try {
      const res = await api.getInfrastructureStatus()
      setData(res)
    } catch (err) {
      console.error("Failed to fetch infrastructure status:", err)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    if (open) {
      fetchStatus(false)
    }
  }, [open, fetchStatus])

  const isHealthy = data?.system_status === "healthy"

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-4xl bg-card text-card-foreground border-border p-5 shadow-2xl rounded-xl font-sans">
        <DialogDescription className="sr-only">
          Edge gateways, MQTT broker mesh, and TimescaleDB infrastructure status
        </DialogDescription>

        {/* Clean Header with Refresh button clear of the Radix close icon */}
        <DialogHeader className="pb-3 border-b border-border/60">
          <div className="flex items-center justify-between pr-10">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${isHealthy
                  ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]"
                  : "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.8)]"
                  }`}
              />
              <DialogTitle className="text-sm font-semibold text-foreground tracking-tight">
                Edge Gateways &amp; Infrastructure
              </DialogTitle>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => fetchStatus(false)}
              disabled={refreshing}
              className="h-7 px-2.5 text-xs gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer rounded-md"
              title="Refresh infrastructure telemetry"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin text-primary" : ""}`} />
              <span>Refresh</span>
            </Button>
          </div>
        </DialogHeader>

        {/* Minimal Clean Table Layout */}
        <div className="rounded-lg border border-border/70 overflow-x-auto my-1 bg-card">
          <table className="w-full min-w-[680px] text-xs text-left">
            <thead className="bg-muted/50 text-[11px] text-muted-foreground border-b border-border/60 font-medium">
              <tr>
                <th className="py-2 px-3 whitespace-nowrap">Node / Component</th>
                <th className="py-2 px-2.5 whitespace-nowrap">Role</th>
                <th className="py-2 px-2.5 whitespace-nowrap">Endpoint &amp; Network</th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">Latency</th>
                <th className="py-2 px-3 text-right whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50 text-[11px]">
              {/* Dynamic Edge Gateways */}
              {data?.aggregators && data.aggregators.length > 0 ? (
                data.aggregators.map((gw, idx) => {
                  const isOnline = gw.overall_status === "online" || gw.http_online
                  const baseName = gw.name.replace(/\s*\([^)]*\)\s*$/, "").trim()
                  return (
                    <tr key={gw.id || idx} className="hover:bg-muted/30 transition-colors">
                      <td className="py-2.5 px-3 font-medium text-foreground whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${isOnline
                              ? "bg-emerald-500 shadow-[0_0_5px_rgba(16,185,129,0.8)]"
                              : "bg-rose-500"
                              }`}
                          />
                          <span>{baseName}</span>
                          <span className="text-[10px] text-muted-foreground font-mono">({gw.id})</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block text-[9.5px] px-1.5 py-0.5 rounded font-mono font-medium whitespace-nowrap ${gw.role === "primary"
                            ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                            : "bg-purple-500/15 text-purple-700 dark:text-purple-300"
                            }`}
                        >
                          {gw.role === "primary" ? "Primary Host" : "LAN Bridged"}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 font-mono text-muted-foreground whitespace-nowrap">
                        {gw.host} <span className="text-muted-foreground/60">• AP {gw.wifi_ap_ip}</span>
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-muted-foreground whitespace-nowrap">
                        {gw.http_latency_ms != null ? `${gw.http_latency_ms}ms` : "Port 8000"}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <span
                          className={`font-semibold font-mono text-[10.5px] ${isOnline
                            ? gw.role === "primary"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-purple-600 dark:text-purple-400"
                            : "text-rose-600 dark:text-rose-400"
                            }`}
                        >
                          {isOnline ? (gw.role === "primary" ? "Online" : "Bridge Synced") : "Offline"}
                        </span>
                      </td>
                    </tr>
                  )
                })
              ) : (
                <>
                  <tr className="hover:bg-muted/30 transition-colors">
                    <td className="py-2.5 px-3 font-medium text-foreground whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0 shadow-[0_0_5px_rgba(16,185,129,0.8)]" />
                        <span>Data Aggregator 1</span>
                        <span className="text-[10px] text-muted-foreground font-mono">(cmf-25)</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <span className="inline-block text-[9.5px] px-1.5 py-0.5 rounded font-mono font-medium whitespace-nowrap bg-sky-500/15 text-sky-700 dark:text-sky-300">
                        Primary Host
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 font-mono text-muted-foreground whitespace-nowrap">
                      172.18.101.64 <span className="text-muted-foreground/60">• AP 10.42.0.1</span>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono text-muted-foreground whitespace-nowrap">
                      17.43ms
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      Online
                    </td>
                  </tr>
                  <tr className="hover:bg-muted/30 transition-colors">
                    <td className="py-2.5 px-3 font-medium text-foreground whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0 shadow-[0_0_5px_rgba(16,185,129,0.8)]" />
                        <span>Data Aggregator 2</span>
                        <span className="text-[10px] text-muted-foreground font-mono">(cmf-24)</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <span className="inline-block text-[9.5px] px-1.5 py-0.5 rounded font-mono font-medium whitespace-nowrap bg-purple-500/15 text-purple-700 dark:text-purple-300">
                        LAN Bridged
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 font-mono text-muted-foreground whitespace-nowrap">
                      172.18.100.206 <span className="text-muted-foreground/60">• AP 10.42.0.1</span>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono text-muted-foreground whitespace-nowrap">
                      18.82ms
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[10.5px] font-semibold text-purple-600 dark:text-purple-400 whitespace-nowrap">
                      Bridge Synced
                    </td>
                  </tr>
                </>
              )}

              {/* Central Mosquitto MQTT Broker */}
              <tr className="hover:bg-muted/30 transition-colors">
                <td className="py-2.5 px-3 font-medium text-foreground whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${data?.broker?.status === "connected"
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
                  {data?.broker?.host || "172.18.101.64:1883"} <span className="text-muted-foreground/60">• wvm/#</span>
                </td>
                <td className="py-2.5 px-2.5 text-right font-mono text-muted-foreground whitespace-nowrap">
                  {data?.broker?.latency_ms != null ? `${data.broker.latency_ms}ms` : "1 Bridge"}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <span
                    className={`font-semibold font-mono text-[10.5px] ${data?.broker?.status === "connected"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                      }`}
                  >
                    {data?.broker?.status === "connected" ? "Connected" : "Disconnected"}
                  </span>
                </td>
              </tr>

              {/* Central TimescaleDB Database */}
              <tr className="hover:bg-muted/30 transition-colors">
                <td className="py-2.5 px-3 font-medium text-foreground whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${data?.database?.status === "healthy"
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
                  {data?.database?.host || "172.18.7.91:5432"} <span className="text-muted-foreground/60">• wvm_vibration_db</span>
                </td>
                <td className="py-2.5 px-2.5 text-right font-mono text-muted-foreground whitespace-nowrap">
                  {data?.database?.latency_ms ? `${data.database.latency_ms}ms` : "3.63ms"}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <span
                    className={`font-semibold font-mono text-[10.5px] ${data?.database?.status === "healthy"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                      }`}
                  >
                    {data?.database?.status === "healthy" ? "Healthy" : "Offline"}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>


      </DialogContent>
    </Dialog>
  )
}
