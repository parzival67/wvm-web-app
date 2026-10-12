import React from "react"
import { AlertCircle, RotateCw, Trash2, Upload, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-card border border-border/80 rounded-xl shadow-2xl p-4 space-y-3.5 max-h-[85vh] overflow-y-auto text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-border/60">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-md bg-sky-500/10 text-sky-400">
              <Upload className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-foreground">
                Firmware Release Management
              </h3>
              <p className="text-[10.5px] text-muted-foreground">
                Compile binary upload, SHA-256 verification &amp; active deployment targets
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

        {/* Upload Area */}
        <form onSubmit={onUploadFirmware} className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                Compiled Binary (.bin)
              </label>
              <Input
                type="file"
                accept=".bin"
                onChange={(e) => onChangeUploadFile(e.target.files?.[0] || null)}
                className="h-7 text-xs bg-background p-1"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                Release Version Tag
              </label>
              <Input
                type="text"
                placeholder="e.g. v2.4.1"
                value={uploadVersion}
                onChange={(e) => onChangeUploadVersion(e.target.value)}
                className="h-7 text-xs bg-background font-mono"
              />
            </div>
          </div>

          {uploadError && (
            <div className="text-rose-400 text-[11px] flex items-center gap-1.5">
              <AlertCircle className="h-3 w-3 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-1.5 text-muted-foreground cursor-pointer text-[11px]">
              <input
                type="checkbox"
                checked={uploadActive}
                onChange={(e) => onChangeUploadActive(e.target.checked)}
                className="rounded border-border text-primary cursor-pointer h-3.5 w-3.5 accent-primary"
              />
              <span>Mark as active fleet release</span>
            </label>

            <Button
              type="submit"
              size="sm"
              disabled={uploading}
              className="h-7 px-3.5 text-xs bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer shadow-xs gap-1"
            >
              {uploading ? (
                <>
                  <RotateCw className="h-3 w-3 animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <Upload className="h-3 w-3" />
                  <span>Upload Binary</span>
                </>
              )}
            </Button>
          </div>
        </form>

        {/* Releases Repository List */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
            Firmware Library ({firmwares.length})
          </span>

          {firmwares.length === 0 ? (
            <div className="p-4 text-center text-xs text-muted-foreground border border-dashed border-border rounded-lg">
              No firmware binaries uploaded yet.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
              {firmwares.map((fw) => (
                <div
                  key={fw.id}
                  className={`p-2.5 rounded-lg border flex items-center justify-between text-xs transition-colors ${
                    fw.is_active
                      ? "bg-primary/5 border-primary/40 shadow-2xs"
                      : "bg-muted/10 border-border/50"
                  }`}
                >
                  <div className="flex items-center gap-2 font-mono">
                    <span className="font-bold text-foreground text-xs">{fw.version}</span>
                    {fw.is_active && (
                      <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-primary/20 text-primary font-semibold font-sans">
                        ACTIVE
                      </span>
                    )}
                    <span className="text-muted-foreground text-[11px]">
                      ({fw.file_size_mb} MB)
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!fw.is_active && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onSetActiveFirmware(fw.id, fw.version)}
                        className="h-6 px-2 text-[11px] cursor-pointer"
                      >
                        Set Active
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onDeleteFirmware(fw.id, fw.version)}
                      className="h-6 w-6 p-0 text-muted-foreground hover:text-rose-400 cursor-pointer rounded"
                      title="Delete firmware binary"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
