import React, { useState, useEffect, useCallback } from "react"
import {
  Cpu,
  RefreshCw,
  Sliders,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { StateNode, api } from "@/services/api"
import { StateNodeConfigModal } from "./StateNodeConfigModal"

interface StateNodesTabProps {
  searchQuery?: string
}

export const StateNodesTab: React.FC<StateNodesTabProps> = ({ searchQuery = "" }) => {
  const [nodes, setNodes] = useState<StateNode[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [selectedNode, setSelectedNode] = useState<StateNode | null>(null)
  const [isConfigOpen, setIsConfigOpen] = useState<boolean>(false)

  const fetchNodes = useCallback(async () => {
    try {
      const data = await api.getStateNodes()
      setNodes(data)
    } catch (err) {
      console.error("Failed to fetch state nodes:", err)
    } finally {
      setLoading(false)
    }
  }, [])

  // 500ms live polling for real-time True-RMS telemetry stream
  useEffect(() => {
    fetchNodes()
    const timer = setInterval(fetchNodes, 500)
    return () => clearInterval(timer)
  }, [fetchNodes])

  const filteredNodes = nodes.filter((n) => {
    const q = searchQuery.toLowerCase()
    return (
      n.device_id.toLowerCase().includes(q) ||
      (n.name && n.name.toLowerCase().includes(q)) ||
      (n.ip && n.ip.includes(q))
    )
  })

  const onlineCount = nodes.filter((n) => n.is_online).length

  const formatLastSeen = (isoStr?: string | null) => {
    if (!isoStr) return "Never updated"
    try {
      const d = new Date(isoStr)
      if (isNaN(d.getTime())) return "Never updated"
      const pad = (n: number) => n.toString().padStart(2, "0")
      const year = d.getFullYear()
      const month = pad(d.getMonth() + 1)
      const day = pad(d.getDate())
      const hours = pad(d.getHours())
      const mins = pad(d.getMinutes())
      const secs = pad(d.getSeconds())
      return `${year}-${month}-${day} ${hours}:${mins}:${secs}`
    } catch {
      return "Never updated"
    }
  }

  return (
    <div className="space-y-3">
      {/* Header Toolbar */}
      <div className="flex items-center justify-between pb-1 border-b border-border/50">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-foreground">
            Current State Nodes
          </span>
          <span className="text-xs text-muted-foreground">
            ({onlineCount} of {nodes.length} online)
          </span>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={fetchNodes}
          disabled={loading}
          className="h-7 px-2.5 text-xs font-medium gap-1.5 rounded cursor-pointer text-muted-foreground hover:text-foreground border-border/60"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin text-sky-400" : ""}`} />
          <span>Refresh Fleet</span>
        </Button>
      </div>

      {/* Nodes Cards Grid (Matching Fleet Overview Machine Cards) */}
      {filteredNodes.length === 0 ? (
        <div className="p-8 border border-dashed border-border rounded-lg bg-card/40 text-center space-y-2">
          <Cpu className="h-6 w-6 text-muted-foreground mx-auto opacity-40" />
          <div className="text-sm font-medium text-foreground">
            No Current Monitoring Nodes Discovered
          </div>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Nodes automatically appear when connected to MQTT on{" "}
            <code className="text-foreground font-sans font-medium text-[11px] bg-slate-100 dark:bg-zinc-800 px-1 py-0.5 rounded border border-slate-200 dark:border-zinc-700">
              state-node/&lt;device_id&gt;/readings
            </code>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,260px))] gap-3">
          {filteredNodes.map((node) => {
            const readings = node.last_readings || {}
            const channelsCfg = node.channels_config || {}

            return (
              <div
                key={node.device_id}
                className={`w-full rounded-lg border border-border bg-card shadow-xs hover:shadow-sm hover:border-border/80 transition-all overflow-hidden border-l-4 flex flex-col justify-between ${
                  node.is_online ? "border-l-emerald-500" : "border-l-muted-foreground/30"
                }`}
              >
                <div>
                  {/* Compact Card Header */}
                  <div className="py-2 px-2.5 border-b border-border/60 bg-muted/20 flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-foreground truncate tracking-tight">
                      {node.device_id}
                    </span>

                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setSelectedNode(node)
                        setIsConfigOpen(true)
                      }}
                      className="h-6 w-6 rounded text-muted-foreground hover:text-foreground hover:bg-muted/40 cursor-pointer shrink-0"
                      title="Configure Node"
                    >
                      <Sliders className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  {/* Inline Channels List */}
                  <div className="flex flex-col justify-center divide-y divide-border/50 py-0.5">
                    {[0, 1, 2, 3].map((idx) => {
                      const chKey = `ch${idx}`
                      const currentAmp = readings[chKey] != null ? readings[chKey] : 0.0
                      const isEnabled = channelsCfg[chKey]?.enabled !== false
                      const scaleFactor = channelsCfg[chKey]?.scale_factor || 0.03
                      const rating = scaleFactor >= 0.045 ? "60A" : "30A"
                      const idleThresh = channelsCfg[chKey]?.idle_threshold
                      const prodThresh = channelsCfg[chKey]?.production_threshold

                      return (
                        <div
                          key={chKey}
                          className={`py-1.5 px-2.5 flex items-center justify-between gap-1.5 transition-colors text-xs ${
                            isEnabled
                              ? "hover:bg-muted/15"
                              : "opacity-40 bg-muted/5 select-none"
                          }`}
                        >
                          {/* Channel indicator & CT name */}
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                isEnabled && node.is_online
                                  ? "bg-emerald-500"
                                  : "bg-muted-foreground/30"
                              }`}
                            />
                            <div className="flex flex-col min-w-0">
                              <div className="flex items-center gap-1">
                                <span
                                  className={`font-semibold text-xs ${
                                    isEnabled ? "text-foreground" : "text-muted-foreground"
                                  }`}
                                >
                                  CH{idx}
                                </span>
                                <span className="text-[10px] text-muted-foreground font-normal">
                                  ({rating})
                                </span>
                              </div>
                              {isEnabled && (idleThresh != null || prodThresh != null) && (
                                <span className="text-[9.5px] text-muted-foreground/75 font-sans leading-none mt-0.5">
                                  {idleThresh != null && `Idle: ${idleThresh}A`}
                                  {idleThresh != null && prodThresh != null && " · "}
                                  {prodThresh != null && `Prod: ${prodThresh}A`}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* True-RMS current reading */}
                          <div className="flex items-baseline gap-1 text-xs shrink-0">
                            {isEnabled ? (
                              <>
                                <span className="font-bold text-foreground">
                                  {currentAmp.toFixed(2)}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  A RMS
                                </span>
                              </>
                            ) : (
                              <span className="text-[11px] text-muted-foreground italic">
                                Disabled
                              </span>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Card Footer: Update Datetime */}
                <div className="py-1 px-2.5 border-t border-border/40 bg-muted/10 flex items-center justify-between text-[10px] text-muted-foreground">
                  <span className="text-muted-foreground/70">Updated</span>
                  <span className="font-normal truncate">{formatLastSeen(node.last_seen)}</span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Table-format Configuration Modal */}
      {selectedNode && (
        <StateNodeConfigModal
          node={
            nodes.find((n) => n.device_id === selectedNode.device_id) ||
            selectedNode
          }
          isOpen={isConfigOpen}
          onClose={() => {
            setIsConfigOpen(false)
            setSelectedNode(null)
          }}
          onConfigSaved={fetchNodes}
        />
      )}
    </div>
  )
}
