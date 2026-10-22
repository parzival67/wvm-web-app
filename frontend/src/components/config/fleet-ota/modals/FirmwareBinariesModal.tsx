import React from "react"
import { AlertCircle, Cpu, RotateCw, Trash2, Upload, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { FirmwareBinary } from "@/services/api"

export interface FirmwareBinariesModalProps {
  isOpen: boolean
  onClose: () => void
  uploadFile: File | null
  onChangeUploadFile: (file: File | null) => void
  uploadVersion: string
  onChangeUploadVersion: (val: string) => void
  uploadActive: boolean
  onChangeUploadActive: (val: boolean) => void
  uploading: boolean
  uploadError: string | null
  onUploadFirmware: (e: React.FormEvent) => void
  firmwares: FirmwareBinary[]
  onSetActiveFirmware: (id: number, version: string) => void
  onDeleteFirmware: (id: number, version: string) => void
}

export const FirmwareBinariesModal: React.FC<FirmwareBinariesModalProps> = ({
  isOpen,
  onClose,
  uploadFile,
  onChangeUploadFile,
  uploadVersion,
  onChangeUploadVersion,
  uploadActive,
  onChangeUploadActive,
  uploading,
  uploadError,
  onUploadFirmware,
  firmwares,
  onSetActiveFirmware,
  onDeleteFirmware,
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

  // Format readable uploaded timestamp with local date and hh:mm (e.g. 22 Oct 2026, 18:17)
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
        {/* Header - Clean & Minimal without Subtitle */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-border/70 bg-muted/20">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-foreground/80" />
            <h3 className="font-semibold text-sm text-foreground tracking-tight">
              Firmware Releases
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
        <div className="p-4 space-y-3.5 overflow-y-auto">
          {/* Dense & Clean Upload Form */}
          <form
            onSubmit={onUploadFirmware}
            className="p-2.5 rounded-lg bg-muted/30 border border-border/70 space-y-2"
          >
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              {/* Custom Styled Binary File Picker */}
              <div className="relative flex-1 min-w-[200px]">
                <input
                  id="firmware-file-input"
                  type="file"
                  accept=".bin"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null
                    onChangeUploadFile(f)
                    if (f && !uploadVersion) {
                      const m = f.name.match(/v\d+\.\d+(\.\d+)?/i)
                      if (m) onChangeUploadVersion(m[0])
                    }
                  }}
                  className="sr-only"
                />
                <label
                  htmlFor="firmware-file-input"
                  className="h-7 px-2.5 rounded border border-border/80 bg-background hover:bg-muted/60 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors shadow-2xs group"
                  title={uploadFile ? uploadFile.name : "Click to select a compiled .bin firmware"}
                >
                  <span className="truncate text-foreground font-mono text-[11px]">
                    {uploadFile ? uploadFile.name : "Select binary (.bin)..."}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground group-hover:text-foreground font-medium shrink-0">
                    Browse
                  </span>
                </label>
              </div>

              {/* Version Tag Input */}
              <div className="w-28 shrink-0">
                <Input
                  type="text"
                  placeholder="e.g. v1.1.2"
                  value={uploadVersion}
                  onChange={(e) => onChangeUploadVersion(e.target.value)}
                  className="h-7 text-[11px] font-mono bg-background px-2"
                />
              </div>

              {/* Active Toggle */}
              <label className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer text-[11px] shrink-0 select-none px-1">
                <input
                  type="checkbox"
                  checked={uploadActive}
                  onChange={(e) => onChangeUploadActive(e.target.checked)}
                  className="rounded border-border text-primary cursor-pointer h-3.5 w-3.5 accent-primary"
                />
                <span>Active</span>
              </label>

              {/* Upload Button */}
              <Button
                type="submit"
                size="sm"
                disabled={uploading || !uploadFile || !uploadVersion.trim()}
                className="h-7 px-3 text-xs bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-2xs shrink-0 gap-1.5 disabled:opacity-50"
              >
                {uploading ? (
                  <>
                    <RotateCw className="h-3 w-3 animate-spin" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-3 w-3" />
                    <span>Upload Release</span>
                  </>
                )}
              </Button>
            </div>

            {uploadError && (
              <div className="text-rose-400 text-[11px] flex items-center gap-1.5 pt-0.5">
                <AlertCircle className="h-3 w-3 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}
          </form>

          {/* Firmware Library Table - Sized cleanly without horizontal overflow */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Firmware Library ({firmwares.length})
              </span>
            </div>

            <div className="overflow-hidden rounded-lg border border-border/70 bg-card/40 shadow-2xs">
              <div className="max-h-[395px] overflow-y-auto overflow-x-hidden">
                <Table className="w-full">
                  <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs text-[11px] font-medium text-muted-foreground whitespace-nowrap shadow-2xs">
                    <TableRow className="h-8 border-b border-border/60">
                      <TableHead className="w-20 px-3">Version</TableHead>
                      <TableHead className="px-3 min-w-[140px]">Binary File</TableHead>
                      <TableHead className="w-18 px-3 text-right">Size</TableHead>
                      <TableHead className="w-38 px-3">Uploaded At</TableHead>
                      <TableHead className="w-28 px-3">Status</TableHead>
                      <TableHead className="w-24 px-3 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {firmwares.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-20 text-center text-muted-foreground text-xs font-sans">
                          No firmware binaries registered in library.
                        </TableCell>
                      </TableRow>
                    ) : (
                      firmwares.map((fw) => (
                        <TableRow
                          key={fw.id}
                          className={`h-9 border-b border-border/40 whitespace-nowrap transition-colors hover:bg-muted/20 ${
                            fw.is_active ? "bg-primary/5" : ""
                          }`}
                        >
                          {/* Version */}
                          <TableCell className="py-1 px-3 font-mono">
                            <span className="font-bold text-foreground text-xs">
                              {fw.version}
                            </span>
                          </TableCell>

                          {/* File Name */}
                          <TableCell className="py-1 px-3 font-mono text-[11px] text-muted-foreground">
                            <span className="truncate max-w-[210px] inline-block align-middle" title={fw.filename}>
                              {fw.filename}
                            </span>
                          </TableCell>

                          {/* Size */}
                          <TableCell className="py-1 px-3 font-mono text-xs text-foreground/90 tabular-nums text-right">
                            {fw.file_size_mb ? `${fw.file_size_mb} MB` : `${fw.file_size_kb || 0} KB`}
                          </TableCell>

                          {/* Uploaded Timestamp */}
                          <TableCell className="py-1 px-3 font-mono text-[11px] text-muted-foreground tabular-nums">
                            {formatDateTime(fw.uploaded_at)}
                          </TableCell>

                          {/* Status */}
                          <TableCell className="py-1 px-3">
                            {fw.is_active ? (
                              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-emerald-500 dark:text-emerald-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]" />
                                Active Release
                              </span>
                            ) : (
                              <span className="text-[10.5px] text-muted-foreground/60">
                                Archived
                              </span>
                            )}
                          </TableCell>

                          {/* Actions */}
                          <TableCell className="text-right py-1 px-3">
                            <div className="flex items-center justify-end gap-1.5">
                              {!fw.is_active && (
                                <button
                                  type="button"
                                  onClick={() => onSetActiveFirmware(fw.id, fw.version)}
                                  className="h-6 px-2 text-[10.5px] font-medium rounded border border-border/80 bg-background hover:bg-muted text-foreground transition-all cursor-pointer shadow-2xs whitespace-nowrap"
                                  title="Set as target firmware for OTA updates"
                                >
                                  Set Active
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onDeleteFirmware(fw.id, fw.version)}
                                className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                title="Delete firmware binary"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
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
    </div>
  )
}
