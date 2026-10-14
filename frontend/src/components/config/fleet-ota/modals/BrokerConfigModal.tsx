import React from "react"
import { AlertCircle, RotateCw, Settings, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export interface BrokerConfigModalProps {
  isOpen: boolean
  onClose: () => void
  brokerHost: string
  onChangeBrokerHost: (val: string) => void
  brokerPort: number
  onChangeBrokerPort: (val: number) => void
  brokerUser: string
  onChangeBrokerUser: (val: string) => void
  brokerPasskey: string
  onChangeBrokerPasskey: (val: string) => void
  brokerError: string | null
  savingBroker: boolean
  onSaveBroker: (e: React.FormEvent) => void
}

export const BrokerConfigModal: React.FC<BrokerConfigModalProps> = ({
  isOpen,
  onClose,
  brokerHost,
  onChangeBrokerHost,
  brokerPort,
  onChangeBrokerPort,
  brokerUser,
  onChangeBrokerUser,
  brokerPasskey,
  onChangeBrokerPasskey,
  brokerError,
  savingBroker,
  onSaveBroker,
}) => {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-md bg-card border border-border/80 rounded-xl shadow-2xl p-4 space-y-3.5 text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-border/60">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-md bg-primary/10 text-primary">
              <Settings className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-foreground">
                MQTT Broker Configuration
              </h3>
              <p className="text-[10.5px] text-muted-foreground">
                Telemetry network credentials and connection gateway
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={onSaveBroker} className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2 space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground block">
                Broker Host / IP
              </label>
              <Input
                type="text"
                placeholder="e.g. 172.18.101.64"
                value={brokerHost}
                onChange={(e) => onChangeBrokerHost(e.target.value)}
                className="h-7.5 text-xs font-mono bg-background"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground block">
                Port
              </label>
              <Input
                type="number"
                placeholder="1883"
                value={brokerPort}
                onChange={(e) => onChangeBrokerPort(Number(e.target.value))}
                className="h-7.5 text-xs font-mono bg-background"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground block">
                MQTT Username
              </label>
              <Input
                type="text"
                placeholder="wvm_monitor"
                value={brokerUser}
                onChange={(e) => onChangeBrokerUser(e.target.value)}
                className="h-7.5 text-xs font-mono bg-background"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground block">
                Passkey / Password
              </label>
              <Input
                type="password"
                placeholder="SMPM"
                value={brokerPasskey}
                onChange={(e) => onChangeBrokerPasskey(e.target.value)}
                className="h-7.5 text-xs font-mono bg-background"
              />
            </div>
          </div>

          {brokerError && (
            <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px] flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{brokerError}</span>
            </div>
          )}

          {/* Active Edge Gateways (Option 1 LAN Bridging) */}
          <div className="space-y-1 pt-0.5">
            <span className="text-[10px] font-medium text-muted-foreground uppercase font-mono tracking-wider block">
              Active Edge Gateways (Option 1 Topology)
            </span>
            <div className="grid grid-cols-2 gap-2 text-[10.5px]">
              <div className="p-2 rounded-md bg-muted/30 border border-border/60">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">Aggregator 1 (cmf-25)</span>
                  <span className="text-emerald-500 font-mono text-[10px]">Online</span>
                </div>
                <p className="font-mono text-muted-foreground mt-0.5 text-[10px]">172.18.101.64:1883</p>
              </div>
              <div className="p-2 rounded-md bg-muted/30 border border-border/60">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">Aggregator 2 (cmf-24)</span>
                  <span className="text-purple-400 font-mono text-[10px]">Bridged</span>
                </div>
                <p className="font-mono text-muted-foreground mt-0.5 text-[10px]">172.18.100.206:1883</p>
              </div>
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-muted/20 border border-border/60 text-[10.5px] text-muted-foreground leading-relaxed">
            Re-connecting to the broker will automatically re-subscribe all fleet nodes,
            current state monitors, and vibration streaming channels.
          </div>


          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-7.5 px-3 text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={savingBroker}
              className="h-7.5 px-3.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs gap-1.5"
            >
              {savingBroker ? (
                <>
                  <RotateCw className="h-3 w-3 animate-spin" />
                  <span>Connecting...</span>
                </>
              ) : (
                <span>Apply &amp; Connect</span>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
