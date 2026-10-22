import React from "react"
import { History, X } from "lucide-react"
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
  formatShortTime?: (isoStr?: string | null) => string
}

export const OtaHistoryModal: React.FC<OtaHistoryModalProps> = ({
  isOpen,
  onClose,
  history,
}) => {
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    if (isOpen) {
      window.addEventListener("keydown", handleKeyDown)
    }
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  // Format readable timestamp with local date and hh:mm (e.g. 22 Oct 2026, 17:44)
  const formatDateTime = (isoStr?: string | null) => {
    if (!isoStr) return "—"
    try {
      let str = isoStr.trim()
      if (!str) return "—"
      if (str.includes(" ") && !str.includes("T")) {
        str = str.replace(" ", "T")
      }
      if (!str.endsWith("Z") && !/[+-]\d{2}(:\d{2})?$/.test(str)) {
        str += "Z"
      }
      const d = new Date(str)
      if (isNaN(d.getTime())) return "—"
      const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
      const pad = (n: number) => n.toString().padStart(2, "0")
      return `${pad(d.getDate())} ${months[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`
    } catch {
      return "—"
    }
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div className="w-full max-w-3xl bg-card text-card-foreground border border-border/80 rounded-xl shadow-2xl overflow-hidden flex flex-col font-sans max-h-[85vh]">
        {/* Header - Clean, Minimal & Consistent with Firmware Modal */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-border/70 bg-muted/20">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-foreground/80" />
            <h3 className="font-semibold text-sm text-foreground tracking-tight">
              Deployment Audit History
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            title="Close dialog (Esc)"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 overflow-y-auto">
          {/* Table Container - Configured for max 10 rows before slider */}
          <div className="overflow-hidden rounded-lg border border-border/70 bg-card/40 shadow-2xs">
            <div className="max-h-[395px] overflow-y-auto overflow-x-hidden">
              <Table className="w-full">
                <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs text-[11px] font-medium text-muted-foreground whitespace-nowrap shadow-2xs">
                  <TableRow className="h-8 border-b border-border/60">
                    <TableHead className="w-44 px-3">Timestamp</TableHead>
                    <TableHead className="px-3">Target Node</TableHead>
                    <TableHead className="w-28 px-3">Release Version</TableHead>
                    <TableHead className="w-24 px-3 text-right">Duration</TableHead>
                    <TableHead className="w-28 px-3 text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="text-xs">
                  {history.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-24 text-center text-muted-foreground text-xs font-sans">
                        No historical deployments recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    history.map((h) => (
                      <TableRow
                        key={h.id}
                        className="h-9 border-b border-border/40 whitespace-nowrap transition-colors hover:bg-muted/20"
                      >
                        {/* Timestamp */}
                        <TableCell className="py-1 px-3 font-mono text-[11px] text-muted-foreground tabular-nums">
                          {formatDateTime(h.completed_at || h.started_at)}
                        </TableCell>

                        {/* Target Node */}
                        <TableCell className="py-1 px-3 font-mono font-bold text-foreground text-xs">
                          {h.device_id}
                        </TableCell>

                        {/* Release Version */}
                        <TableCell className="py-1 px-3 font-mono text-xs text-primary font-medium">
                          {h.target_firmware || "—"}
                        </TableCell>

                        {/* Duration */}
                        <TableCell className="py-1 px-3 font-mono text-[11px] text-muted-foreground tabular-nums text-right">
                          {h.duration_sec != null ? `${h.duration_sec}s` : "—"}
                        </TableCell>

                        {/* Status */}
                        <TableCell className="py-1 px-3 text-right">
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                              h.status === "COMPLETED"
                                ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                : h.status === "IN_PROGRESS"
                                  ? "bg-sky-500/15 text-sky-400 border border-sky-500/30 animate-pulse"
                                  : "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                            }`}
                            title={h.error_message || undefined}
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
      </div>
    </div>
  )
}
