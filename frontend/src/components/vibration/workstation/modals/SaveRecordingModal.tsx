import React from "react"
import { Button } from "@/components/ui/button"
import { Radio, RefreshCw, Check } from "lucide-react"

export interface SaveRecordingModalProps {
  isOpen: boolean
  recordingCheckpointId: number | null
  sessionNameInput: string
  isSavingName: boolean
  onChangeSessionName: (val: string) => void
  onSave: () => void
  onClose: () => void
}

export const SaveRecordingModal: React.FC<SaveRecordingModalProps> = ({
  isOpen,
  recordingCheckpointId,
  sessionNameInput,
  isSavingName,
  onChangeSessionName,
  onSave,
  onClose,
}) => {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-sm rounded-lg border border-border/80 bg-popover shadow-2xl p-4 flex flex-col gap-3.5">
        <div className="flex items-center justify-between border-b border-border/50 pb-2">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-purple-500/20 text-purple-400">
              <Radio className="h-3.5 w-3.5" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-foreground">Save Recorded Session</h3>
              <p className="text-[11px] text-muted-foreground">Session #{recordingCheckpointId} saved to database</p>
            </div>
          </div>
          <span className="inline-flex items-center justify-center w-[26px] h-[14px] rounded-[3px] text-[8px] font-bold font-sans border leading-none bg-purple-50 text-purple-700 border-purple-200/90 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/80 shrink-0">
            MAN
          </span>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-foreground block">
            Enter Session Name:
          </label>
          <input
            type="text"
            autoFocus
            value={sessionNameInput}
            onChange={(e) => onChangeSessionName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSave()
              if (e.key === "Escape") onClose()
            }}
            placeholder="e.g. Spindle 1500 RPM full load..."
            className="w-full h-8 px-2.5 text-xs rounded border border-border/80 bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
          <div className="flex items-center justify-between text-[10.5px] text-muted-foreground font-sans">
            <span>Tag: <strong className="text-purple-600 dark:text-purple-400 font-semibold">MAN</strong></span>
            <span>Max duration: 10 mins</span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={isSavingName}
            className="h-7 text-xs font-sans"
          >
            Skip Name
          </Button>
          <Button
            size="sm"
            onClick={onSave}
            disabled={isSavingName}
            className="h-7 text-xs font-sans bg-sky-600 hover:bg-sky-500 text-white gap-1.5"
          >
            {isSavingName ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
            <span>Save Name</span>
          </Button>
        </div>
      </div>
    </div>
  )
}
