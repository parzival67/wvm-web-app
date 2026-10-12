import React from "react"
import { RotateCw, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { FirmwareBinary } from "@/services/api"

export interface OtaConfirmModalProps {
  isOpen: boolean
  onClose: () => void
  activeFirmware?: { version?: string; [key: string]: any } | null
  selectedDevices: Set<string>
  dispatchingOta: boolean
  onDispatchOta: () => void
}


export const OtaConfirmModal: React.FC<OtaConfirmModalProps> = ({
  isOpen,
  onClose,
  activeFirmware,
  selectedDevices,
  dispatchingOta,
  onDispatchOta,
}) => {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-sm bg-card border border-border/80 rounded-xl shadow-2xl p-4 space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-md bg-sky-500/10 text-sky-400">
            <Zap className="h-4 w-4" />
          </div>
          <h3 className="font-semibold text-sm text-foreground">
            Confirm Firmware Flash
          </h3>
        </div>

        <p className="text-muted-foreground leading-relaxed">
          Dispatch firmware release{" "}
          <strong className="font-mono text-foreground">{activeFirmware?.version}</strong>{" "}
          over-the-air to <strong className="text-foreground">{selectedDevices.size}</strong> target device(s)?
        </p>

        <div className="p-2 rounded-lg bg-muted/30 border border-border/60 text-[11px] text-muted-foreground font-mono max-h-24 overflow-y-auto">
          Targets: {Array.from(selectedDevices).join(", ")}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            className="h-7 px-3 text-xs cursor-pointer"
          >
            Cancel
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={onDispatchOta}
            disabled={dispatchingOta}
            className="h-7 px-3.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs gap-1"
          >
            {dispatchingOta ? (
              <>
                <RotateCw className="h-3 w-3 animate-spin" />
                <span>Flashing...</span>
              </>
            ) : (
              <>
                <Zap className="h-3 w-3" />
                <span>Flash OTA Now</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}
