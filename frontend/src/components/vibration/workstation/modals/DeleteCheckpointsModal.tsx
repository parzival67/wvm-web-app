import React from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { AlertTriangle, RefreshCw, Trash2 } from "lucide-react"

export interface DeleteCheckpointsModalProps {
  isOpen: boolean
  count: number
  measurementPoint?: string | null
  deleteErrorMessage: string | null
  isDeleting: boolean
  onClose: () => void
  onConfirm: () => void
}

export const DeleteCheckpointsModal: React.FC<DeleteCheckpointsModalProps> = ({
  isOpen,
  count,
  measurementPoint,
  deleteErrorMessage,
  isDeleting,
  onClose,
  onConfirm,
}) => {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md font-sans border-border/80 bg-popover shadow-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold text-rose-600 dark:text-rose-400">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span>
              Delete {count} Vibration Capture{count > 1 ? "s" : ""}?
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-1 text-xs text-muted-foreground leading-relaxed">
          <p>
            Are you sure you want to permanently delete{" "}
            <strong className="text-foreground font-semibold">{count}</strong> selected capture{count > 1 ? "s" : ""}{" "}
            {measurementPoint ? (
              <>
                from{" "}
                <strong className="text-foreground font-semibold">
                  {measurementPoint}
                </strong>
              </>
            ) : null}
            ?
          </p>
          <div className="text-rose-600/90 dark:text-rose-400/90 bg-rose-500/10 border border-rose-500/30 p-2.5 rounded text-[11.5px] space-y-1">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>Permanent Operation</span>
            </p>
            <p className="text-[11px] leading-normal">
              All associated raw high-frequency waveforms (Tier 2 binary), FFT spectra, and 1 Hz trend telemetry (Tier 1) will be permanently purged from the database. This action cannot be undone.
            </p>
          </div>

          {deleteErrorMessage && (
            <div className="p-2 text-xs bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-400 rounded">
              {deleteErrorMessage}
            </div>
          )}
        </div>

        <DialogFooter className="flex items-center justify-end gap-2 pt-2 border-t border-border/50">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isDeleting}
            onClick={onClose}
            className="h-7 text-xs font-sans"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={isDeleting}
            onClick={onConfirm}
            className="h-7 text-xs font-sans bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5"
          >
            {isDeleting ? (
              <>
                <RefreshCw className="h-3 w-3 animate-spin" />
                <span>Deleting...</span>
              </>
            ) : (
              <>
                <Trash2 className="h-3 w-3" />
                <span>Delete Permanently ({count})</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
