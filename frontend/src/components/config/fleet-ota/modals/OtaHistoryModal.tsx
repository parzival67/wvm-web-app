import React from "react"
import { Clock, X } from "lucide-react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { DeviceOtaHistoryItem } from "@/services/api"

export interface OtaHistoryModalProps {
  isOpen: boolean
  onClose: () => void
  history: DeviceOtaHistoryItem[]
  formatShortTime: (isoStr?: string | null) => string
}

export const OtaHistoryModal: React.FC<OtaHistoryModalProps> = ({
  isOpen,
  onClose,
  history,
  formatShortTime,
}) => {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-card border border-border/80 rounded-xl shadow-2xl p-4 space-y-3 max-h-[80vh] overflow-y-auto text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-border/60">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-muted-foreground" />
            <h3 className="font-semibold text-sm text-foreground">
              OTA Deployment Audit History
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-lg border border-border/60 overflow-hidden">
          <Table>
            <TableHeader className="bg-muted/30 text-[11px] text-muted-foreground">
              <TableRow className="h-8">
                <TableHead>Timestamp</TableHead>
                <TableHead>Target Device</TableHead>
                <TableHead>Target Release</TableHead>
                <TableHead>Duration</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs font-mono">
              {history.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-20 text-center text-muted-foreground text-xs font-sans">
                    No historical deployments recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                history.map((h) => (
                  <TableRow key={h.id} className="h-8.5">
                    <TableCell className="text-muted-foreground text-[11px]">
                      {formatShortTime(h.completed_at || h.started_at)}
                    </TableCell>
                    <TableCell className="font-semibold text-foreground">
                      {h.device_id}
                    </TableCell>
                    <TableCell className="text-sky-400">
                      {h.target_firmware || "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-[11px]">
                      {h.duration_sec != null ? `${h.duration_sec}s` : "—"}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`text-[10px] font-semibold uppercase px-1.5 py-0.2 rounded ${
                          h.status === "COMPLETED"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : h.status === "IN_PROGRESS"
                              ? "bg-sky-500/15 text-sky-400"
                              : "bg-rose-500/15 text-rose-400"
                        }`}
                      >
                        {h.status}
                      </span>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}
