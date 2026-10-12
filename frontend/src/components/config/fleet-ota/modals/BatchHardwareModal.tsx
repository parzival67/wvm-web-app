import React from "react"
import { SlidersHorizontal, X } from "lucide-react"
import { Button } from "@/components/ui/button"

export interface BatchHardwareModalProps {
  isOpen: boolean
  onClose: () => void
  selectedDevices: Set<string>
  batchAxis: string
  onChangeBatchAxis: (axis: string) => void
  batchRange: number
  onChangeBatchRange: (range: number) => void
  savingBatchConfig: boolean
  onSaveBatchHwConfig: (e: React.FormEvent) => void
}

export const BatchHardwareModal: React.FC<BatchHardwareModalProps> = ({
  isOpen,
  onClose,
  selectedDevices,
  batchAxis,
  onChangeBatchAxis,
  batchRange,
  onChangeBatchRange,
  savingBatchConfig,
  onSaveBatchHwConfig,
}) => {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-sm bg-card border border-border/80 rounded-xl shadow-2xl p-4 space-y-3.5 text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-border/60">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-md bg-primary/10 text-primary">
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-foreground">
                Batch Hardware Settings
              </h3>
              <p className="text-[10.5px] text-muted-foreground">
                Applying to <strong className="text-foreground">{selectedDevices.size}</strong> selected node(s)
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

        <form onSubmit={onSaveBatchHwConfig} className="space-y-3.5">
          {/* Batch Axis */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground block">
              Measurement Axis
            </label>
            <div className="grid grid-cols-4 gap-1">
              {["X", "Y", "Z", "ALL"].map((axis) => (
                <button
                  key={axis}
                  type="button"
                  onClick={() => onChangeBatchAxis(batchAxis === axis ? "" : axis)}
                  className={`h-7.5 rounded-md text-xs font-mono font-semibold transition-all cursor-pointer ${
                    batchAxis === axis
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-muted/20 border border-border/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {axis}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-muted-foreground block">
              {batchAxis ? `Target axis: ${batchAxis}` : "Unselected (keep existing)"}
            </span>
          </div>

          {/* Batch Range */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground block">
              Full-Scale Range (g)
            </label>
            <div className="grid grid-cols-4 gap-1">
              {[2, 4, 8, 16].map((scale) => (
                <button
                  key={scale}
                  type="button"
                  onClick={() => onChangeBatchRange(batchRange === scale ? 0 : scale)}
                  className={`h-7.5 rounded-md text-xs font-mono font-semibold transition-all cursor-pointer ${
                    batchRange === scale
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-muted/20 border border-border/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  ±{scale}g
                </button>
              ))}
            </div>
            <span className="text-[10px] text-muted-foreground block">
              {batchRange ? `Target range: ±${batchRange}g` : "Unselected (keep existing)"}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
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
              size="sm"
              disabled={savingBatchConfig || (!batchAxis && !batchRange)}
              className="h-7 px-3.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs"
            >
              {savingBatchConfig ? "Applying..." : `Apply to ${selectedDevices.size} Node(s)`}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
