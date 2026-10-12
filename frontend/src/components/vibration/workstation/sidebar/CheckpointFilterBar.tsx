import React from "react"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Filter,
  Target,
  X,
  ChevronDown,
  ChevronUp,
  Calendar,
} from "lucide-react"
import { Machine, MasterTable, Checkpoint, CheckpointBrief } from "@/services/api"

export interface CheckpointFilterBarProps {
  machines: Machine[]
  selectedMachineId: number | null
  onSelectMachineId: (id: number | null) => void
  availableSensors: MasterTable[]
  selectedMasterId: number | null
  onSelectMasterId: (id: number | null) => void
  currentBaseCheckpoint?: Checkpoint | CheckpointBrief | null
  currentCp?: Checkpoint | null
  activeCheckpointId: number | null
  isSettingBase: boolean
  onSetSelectedAsBase: () => void
  onClearBase: () => void
  isFilterOpen: boolean
  onToggleFilterOpen: () => void
  isDateOrPresetFilterActive: boolean
  timestampFilterPreset: string
  selectedDateFilter: string
  onSelectFilterPreset: (preset: "all" | "today" | "latest10" | "high_rms") => void
  onSelectDateFilter: (val: string) => void
  onResetDateAndPresetFilter: () => void
  checkpointsCount: number
  availableDatesWithCounts: Array<[string, number]>
  formatTimestamp: (ts?: string | null) => { full: string }
}

export const CheckpointFilterBar: React.FC<CheckpointFilterBarProps> = ({
  machines,
  selectedMachineId,
  onSelectMachineId,
  availableSensors,
  selectedMasterId,
  onSelectMasterId,
  currentBaseCheckpoint,
  currentCp,
  activeCheckpointId,
  isSettingBase,
  onSetSelectedAsBase,
  onClearBase,
  isFilterOpen,
  onToggleFilterOpen,
  isDateOrPresetFilterActive,
  timestampFilterPreset,
  selectedDateFilter,
  onSelectFilterPreset,
  onSelectDateFilter,
  onResetDateAndPresetFilter,
  checkpointsCount,
  availableDatesWithCounts,
  formatTimestamp,
}) => {
  return (
    <>
      {/* Top Section: Machine & Point Selector */}
      <div className="space-y-1.5 shrink-0">
        {/* Machine Selector */}
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-sans shrink-0">
            Machine:
          </span>
          <Select
            value={selectedMachineId != null ? String(selectedMachineId) : ""}
            onValueChange={(val) => onSelectMachineId(Number(val) || null)}
          >
            <SelectTrigger className="h-7 px-2 py-0.5 text-xs font-medium font-sans rounded border border-border/60 bg-muted/20 hover:bg-muted/40 text-foreground focus:ring-1 focus:ring-sky-500 cursor-pointer w-[235px] xl:w-[260px] gap-1.5 shadow-none truncate">
              <SelectValue placeholder="Select Machine" />
            </SelectTrigger>
            <SelectContent className="bg-popover border-border text-foreground shadow-xl z-50 max-h-64">
              {machines.map((m) => (
                <SelectItem
                  key={m.id}
                  value={String(m.id)}
                  className="text-xs font-medium font-sans cursor-pointer"
                >
                  {m.model || m.type || `Machine #${m.id}`} {m.make ? `(${m.make})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Point / Sensor Selector */}
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground font-sans shrink-0">
            Point:
          </span>
          <Select
            value={selectedMasterId != null ? String(selectedMasterId) : ""}
            onValueChange={(val) => onSelectMasterId(Number(val) || null)}
            disabled={availableSensors.length === 0}
          >
            <SelectTrigger className="h-7 px-2 py-0.5 text-xs font-medium font-sans rounded border border-border/60 bg-muted/20 hover:bg-muted/40 text-foreground focus:ring-1 focus:ring-sky-500 cursor-pointer w-[235px] xl:w-[260px] gap-1.5 disabled:opacity-50 shadow-none truncate">
              <SelectValue placeholder="Select Point" />
            </SelectTrigger>
            <SelectContent className="bg-popover border-border text-foreground shadow-xl z-50 max-h-64">
              {availableSensors.map((s) => (
                <SelectItem
                  key={s.id}
                  value={String(s.id)}
                  className="text-xs font-medium font-sans cursor-pointer"
                >
                  {s.measurement_point || `Point #${s.id}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Compact Minimal Baseline Option */}
      <div className="flex items-center justify-between gap-1.5 px-2 py-1 bg-muted/20 border border-border/60 rounded text-xs font-sans shrink-0">
        <div className="flex items-center gap-1.5 truncate">
          <span className="px-1 py-0.2 text-[8.5px] font-bold uppercase tracking-wider bg-rose-500/15 text-rose-500 border border-rose-500/30 rounded shrink-0">
            BASE
          </span>
          <span className="truncate text-foreground font-medium text-[10.5px]">
            {currentBaseCheckpoint ? formatTimestamp(currentBaseCheckpoint.start).full : "None"}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={onSetSelectedAsBase}
            disabled={isSettingBase || !activeCheckpointId || currentCp?.is_base}
            className={`h-5 px-1.5 text-[9.5px] font-semibold rounded gap-1 ${
              currentCp?.is_base
                ? "bg-rose-500/15 text-rose-400 border-rose-500/40"
                : "hover:bg-sky-500/10 hover:text-sky-400 border-border/70 text-foreground"
            }`}
            title={currentCp?.is_base ? "Selected capture is baseline" : "Set selected capture as baseline"}
          >
            <Target className="h-2.5 w-2.5 text-rose-500" />
            {currentCp?.is_base ? "Active" : "Set Base"}
          </Button>
          {currentBaseCheckpoint && (
            <button
              type="button"
              onClick={onClearBase}
              disabled={isSettingBase}
              className="h-5 px-1 text-[9.5px] text-muted-foreground hover:text-rose-400 transition-colors"
              title="Clear baseline"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Temporal & Condition Filter Strip */}
      <div className="border border-border/70 rounded-md bg-card overflow-hidden shrink-0">
        {/* Header — always visible, acts as toggle */}
        <button
          type="button"
          onClick={onToggleFilterOpen}
          className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-muted/20 transition-colors"
        >
          <div className="flex items-center gap-1.5">
            <Filter
              className={`h-3 w-3 ${isDateOrPresetFilterActive ? "text-sky-500" : "text-muted-foreground"}`}
            />
            <span className="text-[10.5px] font-bold font-sans uppercase tracking-wider text-muted-foreground">
              Filter
            </span>
            {isDateOrPresetFilterActive && (
              <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-sky-500/15 text-sky-500 font-sans">
                {selectedDateFilter !== "all"
                  ? selectedDateFilter
                  : timestampFilterPreset === "high_rms"
                  ? "HIGH RMS"
                  : timestampFilterPreset === "latest10"
                  ? "LATEST 10"
                  : "TODAY"}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {isDateOrPresetFilterActive && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onResetDateAndPresetFilter()
                }}
                className="flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <X className="h-2.5 w-2.5" />
                Reset
              </button>
            )}
            {isFilterOpen ? (
              <ChevronUp className="h-3 w-3 text-muted-foreground" />
            ) : (
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            )}
          </div>
        </button>

        {/* Collapsible body */}
        {isFilterOpen && (
          <div className="border-t border-border/50">
            {/* Preset Pill Buttons */}
            <div className="p-1.5 grid grid-cols-4 gap-1">
              {(
                [
                  { key: "all", label: "All" },
                  { key: "today", label: "Today" },
                  { key: "latest10", label: "Latest 10" },
                  { key: "high_rms", label: "High RMS" },
                ] as const
              ).map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectFilterPreset(key)}
                  className={`h-6 px-1 rounded text-[9.5px] font-semibold transition-all cursor-pointer ${
                    timestampFilterPreset === key && selectedDateFilter === "all"
                      ? key === "high_rms"
                        ? "bg-amber-500/20 text-amber-500 border border-amber-500/40"
                        : "bg-sky-500/20 text-sky-500 border border-sky-500/40"
                      : "bg-muted/40 text-muted-foreground border border-transparent hover:bg-muted/70 hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Date Selector Row with Available Dates dropdown and calendar picker */}
            <div className="px-1.5 pb-1.5 flex items-center gap-1">
              <Select
                value={selectedDateFilter}
                onValueChange={onSelectDateFilter}
              >
                <SelectTrigger className="h-6 text-[10px] bg-background/80 border-border/80 font-sans tabular-nums flex-1 px-2">
                  <SelectValue placeholder="All Dates" />
                </SelectTrigger>
                <SelectContent className="max-h-[220px]">
                  <SelectItem value="all" className="text-[10px] font-sans">
                    All Dates ({checkpointsCount})
                  </SelectItem>
                  {availableDatesWithCounts.map(([d, count]) => (
                    <SelectItem key={d} value={d} className="text-[10px] font-sans tabular-nums">
                      {d} ({count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Native Calendar Picker Input */}
              <div className="relative shrink-0" title="Custom calendar date">
                <input
                  type="date"
                  value={selectedDateFilter !== "all" ? selectedDateFilter : ""}
                  onChange={(e) => {
                    const v = e.target.value
                    if (v) {
                      onSelectDateFilter(v)
                    } else {
                      onSelectDateFilter("all")
                    }
                  }}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
                <button
                  type="button"
                  className={`h-6 w-6 flex items-center justify-center rounded border transition-colors pointer-events-none ${
                    selectedDateFilter !== "all"
                      ? "border-sky-500/50 bg-sky-500/20 text-sky-400"
                      : "border-border/70 bg-muted/40 text-muted-foreground"
                  }`}
                  title="Pick calendar date"
                >
                  <Calendar className="h-3 w-3" />
                </button>
              </div>

              {selectedDateFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => onSelectDateFilter("all")}
                  className="h-6 w-6 flex items-center justify-center rounded border border-border/60 hover:bg-muted/50 text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Clear date filter"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  )
}
