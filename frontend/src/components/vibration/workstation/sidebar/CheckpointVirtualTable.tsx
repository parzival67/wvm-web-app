import React from "react"
import { Button } from "@/components/ui/button"
import {
  Trash2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  ArrowUpDown,
} from "lucide-react"
import { Checkpoint } from "@/services/api"
import { WorkstationMode, getCheckpointTag } from "../types"

export interface CheckpointVirtualTableProps {
  checkpoints: Checkpoint[]
  filteredCheckpoints: Checkpoint[]
  isFilterActive: boolean
  isDeleteMode: boolean
  selectedDeleteIds: Set<number>
  isManualFilter: boolean
  activeCheckpointId: number | null
  workstationMode: WorkstationMode
  selectedWaterfallIds: Set<number>
  sortField: string
  sortDirection: "asc" | "desc"
  virtualTotalHeight: number
  virtualVisibleItems: Array<{ cp: Checkpoint; top: number; height: number }>
  expandedRows: Record<number, boolean>
  isRefreshingEntries: boolean
  selectedMasterId: number | null
  triggerTypeFilter: string
  tableScrollContainerRef: React.RefObject<HTMLDivElement | null>
  onTableScroll: (e: React.UIEvent<HTMLDivElement>) => void
  onToggleDeleteMode: () => void
  onClearActiveCheckpoint: () => void
  onRefreshCheckpoints: () => void
  onToggleSelectAll: () => void
  onRequestOpenDeleteModal: () => void
  onChangeTriggerTypeFilter: (tabId: any) => void
  onSortChange: (field: any) => void
  onToggleRowSelect: (id: number, shiftKey: boolean) => void
  onSetActiveCheckpointId: (id: number) => void
  onToggleWaterfallId: (id: number) => void
  onToggleRowExpand: (id: number, e: React.MouseEvent) => void
  formatTimestamp: (ts?: string | null) => { date: string; time: string }
  onSelectAllWaterfall: (all: boolean) => void
}

export const CheckpointVirtualTable: React.FC<CheckpointVirtualTableProps> = ({
  checkpoints,
  filteredCheckpoints,
  isFilterActive,
  isDeleteMode,
  selectedDeleteIds,
  isManualFilter,
  activeCheckpointId,
  workstationMode,
  selectedWaterfallIds,
  sortField,
  sortDirection,
  virtualTotalHeight,
  virtualVisibleItems,
  expandedRows,
  isRefreshingEntries,
  selectedMasterId,
  triggerTypeFilter,
  tableScrollContainerRef,
  onTableScroll,
  onToggleDeleteMode,
  onClearActiveCheckpoint,
  onRefreshCheckpoints,
  onToggleSelectAll,
  onRequestOpenDeleteModal,
  onChangeTriggerTypeFilter,
  onSortChange,
  onToggleRowSelect,
  onSetActiveCheckpointId,
  onToggleWaterfallId,
  onToggleRowExpand,
  formatTimestamp,
  onSelectAllWaterfall,
}) => {
  return (
    <div className="flex-1 min-h-0 flex flex-col border border-border/70 rounded-md bg-card overflow-hidden">
      {/* Table Header Row */}
      <div className="px-2 py-1 bg-muted/30 border-b border-border/70 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="text-[10.5px] font-bold font-sans uppercase tracking-wider text-foreground">
            Captures
          </span>
          <span className="text-[10px] font-semibold text-sky-500 font-sans tabular-nums">
            {isFilterActive
              ? `${filteredCheckpoints.length}/${checkpoints.length}`
              : `${filteredCheckpoints.length}`}
          </span>
          {isFilterActive && (
            <span className="text-[9px] text-muted-foreground font-sans">filtered</span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {/* Delete Mode Option Toggle Button */}
          <button
            type="button"
            onClick={onToggleDeleteMode}
            disabled={checkpoints.length === 0}
            className={`h-5 px-1.5 flex items-center gap-1 rounded text-[9.5px] font-sans font-medium transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
              isDeleteMode
                ? "bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/40 font-bold"
                : "text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 border border-transparent"
            }`}
            title={isDeleteMode ? "Exit delete mode" : "Enable multi-select delete mode"}
          >
            <Trash2 className="h-3 w-3" />
            <span>{isDeleteMode ? "Cancel" : "Delete"}</span>
          </button>

          {!isDeleteMode && (activeCheckpointId != null || (workstationMode === "waterfall" && selectedWaterfallIds.size > 0)) && (
            <button
              type="button"
              onClick={onClearActiveCheckpoint}
              className="px-1.5 py-0.5 rounded text-[9.5px] font-sans font-medium text-sky-600 dark:text-sky-400 hover:text-sky-500 hover:bg-sky-500/10 border border-sky-500/30 transition-colors cursor-pointer"
              title={workstationMode === "waterfall" ? "Clear all selected captures" : "Deselect active capture"}
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onRefreshCheckpoints}
            disabled={isRefreshingEntries}
            className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:text-sky-500 hover:bg-muted/50 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            title="Refresh entries"
          >
            <RefreshCw className={`h-3 w-3 ${isRefreshingEntries ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Delete Mode Active Toolbar */}
      {isDeleteMode && (
        <div className="px-2 py-1 bg-rose-500/10 dark:bg-rose-950/40 border-b border-rose-500/30 flex items-center justify-between gap-1.5 shrink-0 animate-in fade-in duration-150">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex items-center gap-1 text-[10px] font-sans">
              <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                {selectedDeleteIds.size}
              </span>
              <span className="text-muted-foreground">of</span>
              <span className="font-medium text-foreground tabular-nums">
                {filteredCheckpoints.length}
              </span>
              <span className="text-muted-foreground">selected</span>
            </div>

            {filteredCheckpoints.length > 0 && (
              <button
                type="button"
                onClick={onToggleSelectAll}
                className="text-[9px] font-sans font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                {filteredCheckpoints.length > 0 &&
                filteredCheckpoints.every((cp) => selectedDeleteIds.has(cp.id))
                  ? "Deselect All"
                  : "Select All"}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <Button
              type="button"
              size="sm"
              disabled={selectedDeleteIds.size === 0}
              onClick={onRequestOpenDeleteModal}
              className="h-5 px-2 text-[9.5px] font-sans font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded gap-1 shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title={
                selectedDeleteIds.size === 0
                  ? "Select captures to delete"
                  : `Delete ${selectedDeleteIds.size} selected capture(s)`
              }
            >
              <Trash2 className="h-3 w-3" />
              <span>Delete ({selectedDeleteIds.size})</span>
            </Button>
          </div>
        </div>
      )}

      {/* Trigger Filter Tabs */}
      <div className="flex items-center gap-1 px-1.5 py-1 bg-muted/15 border-b border-border/50 text-[10px] overflow-x-auto custom-scrollbar">
        {[
          { id: "all", label: "ALL", title: "All trigger types" },
          { id: "interval", label: "INT", title: "Periodic interval captures" },
          { id: "idle", label: "IDL", title: "Idle state CT threshold captures" },
          { id: "manual", label: "MAN", title: "Manual on-demand captures" },
          { id: "machining", label: "CUT", title: "Machining / Production captures" },
        ].map((tab) => {
          const active =
            triggerTypeFilter === tab.id ||
            (tab.id === "idle" && triggerTypeFilter === "threshold") ||
            (tab.id === "machining" && triggerTypeFilter === "production")
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTriggerTypeFilter(tab.id)}
              className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold tracking-wide transition-colors cursor-pointer ${
                active
                  ? "bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/30 font-bold"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              }`}
              title={tab.title}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Column Headers */}
      {isManualFilter ? (
        <div className="grid grid-cols-[20px_68px_52px_1fr_38px_18px] items-center pl-1.5 pr-1.5 py-1 bg-muted/20 border-b border-border/60 text-[9px] font-semibold font-sans uppercase tracking-wider text-muted-foreground select-none shrink-0">
          <div className="flex items-center justify-center">
            {isDeleteMode ? (
              (() => {
                const isAll =
                  filteredCheckpoints.length > 0 &&
                  filteredCheckpoints.every((cp) => selectedDeleteIds.has(cp.id))
                const isSome =
                  !isAll && filteredCheckpoints.some((cp) => selectedDeleteIds.has(cp.id))
                return (
                  <button
                    type="button"
                    onClick={onToggleSelectAll}
                    className={`flex h-3 w-3 items-center justify-center rounded-full transition-all cursor-pointer ${
                      isAll
                        ? "border-2 border-rose-600 bg-rose-500/30 text-rose-600"
                        : isSome
                        ? "border-2 border-rose-500/70 bg-rose-500/20 text-rose-500"
                        : "border border-border/80 hover:border-rose-500 hover:bg-rose-500/10 opacity-40 hover:opacity-100"
                    }`}
                    title={
                      isAll ? "Deselect all visible" : "Select all visible"
                    }
                    aria-label="Toggle select all for deletion"
                  >
                    {isAll && <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />}
                    {isSome && <span className="h-1 w-1 rounded-full bg-rose-500" />}
                  </button>
                )
              })()
            ) : (
              <div className="w-3" />
            )}
          </div>
          <div
            onClick={() => onSortChange("date")}
            className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500 text-sky-600 dark:text-sky-400 truncate"
          >
            <span>DATE</span>
            {sortField === "date" ? (
              sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
            ) : (
              <ArrowUpDown className="h-2 w-2 opacity-30" />
            )}
          </div>
          <div
            onClick={() => onSortChange("time")}
            className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500 truncate"
          >
            <span>TIME</span>
            {sortField === "time" ? (
              sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
            ) : (
              <ArrowUpDown className="h-2 w-2 opacity-30" />
            )}
          </div>
          <div
            onClick={() => onSortChange("name")}
            className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500 truncate pl-0.5"
            title="Session name"
          >
            <span>NAME</span>
            {sortField === "name" ? (
              sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
            ) : (
              <ArrowUpDown className="h-2 w-2 opacity-30" />
            )}
          </div>
          <div
            onClick={() => onSortChange("tag")}
            className="flex items-center justify-center gap-0.5 cursor-pointer hover:text-sky-500 text-center"
            title="Filter / trigger tag (3 letters)"
          >
            <span>TAG</span>
            {sortField === "tag" ? (
              sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
            ) : (
              <ArrowUpDown className="h-2 w-2 opacity-30" />
            )}
          </div>
          <div></div>
        </div>
      ) : (
        <div className="grid grid-cols-[20px_68px_52px_38px_48px_1fr_18px] items-center pl-1.5 pr-1.5 py-1 bg-muted/20 border-b border-border/60 text-[9px] font-semibold font-sans uppercase tracking-wider text-muted-foreground select-none shrink-0">
          <div className="flex items-center justify-center">
            {isDeleteMode ? (
              (() => {
                const isAll =
                  filteredCheckpoints.length > 0 &&
                  filteredCheckpoints.every((cp) => selectedDeleteIds.has(cp.id))
                const isSome =
                  !isAll && filteredCheckpoints.some((cp) => selectedDeleteIds.has(cp.id))
                return (
                  <button
                    type="button"
                    onClick={onToggleSelectAll}
                    className={`flex h-3 w-3 items-center justify-center rounded-full transition-all cursor-pointer ${
                      isAll
                        ? "border-2 border-rose-600 bg-rose-500/30 text-rose-600"
                        : isSome
                        ? "border-2 border-rose-500/70 bg-rose-500/20 text-rose-500"
                        : "border border-border/80 hover:border-rose-500 hover:bg-rose-500/10 opacity-40 hover:opacity-100"
                    }`}
                    title={
                      isAll ? "Deselect all visible" : "Select all visible"
                    }
                    aria-label="Toggle select all for deletion"
                  >
                    {isAll && <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />}
                    {isSome && <span className="h-1 w-1 rounded-full bg-rose-500" />}
                  </button>
                )
              })()
            ) : workstationMode === "waterfall" ? (
              (() => {
                const candidates = filteredCheckpoints.filter((cp) => cp.has_waveform !== false)
                const isAll =
                  candidates.length > 0 &&
                  candidates.every((cp) => selectedWaterfallIds.has(cp.id))
                const isSome =
                  !isAll && candidates.some((cp) => selectedWaterfallIds.has(cp.id))
                return (
                  <button
                    type="button"
                    onClick={() => onSelectAllWaterfall(!isAll)}
                    className={`flex h-3 w-3 items-center justify-center rounded-full transition-all cursor-pointer ${
                      isAll
                        ? "border-2 border-sky-600 bg-sky-500/30 text-sky-600"
                        : isSome
                        ? "border-2 border-sky-500/70 bg-sky-500/20 text-sky-500"
                        : "border border-border/80 hover:border-sky-500 hover:bg-sky-500/10 opacity-40 hover:opacity-100"
                    }`}
                    title={
                      isAll
                        ? "Deselect all visible from 3D Waterfall"
                        : "Select all visible for 3D Waterfall"
                    }
                    aria-label="Toggle select all for 3D waterfall"
                  >
                    {isAll && <span className="h-1.5 w-1.5 rounded-full bg-sky-600" />}
                    {isSome && <span className="h-1 w-1 rounded-full bg-sky-500" />}
                  </button>
                )
              })()
            ) : (
              <div className="w-3" />
            )}
          </div>
          <div
            onClick={() => onSortChange("date")}
            className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500 text-sky-600 dark:text-sky-400 truncate"
          >
            <span>DATE</span>
            {sortField === "date" ? (
              sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
            ) : (
              <ArrowUpDown className="h-2 w-2 opacity-30" />
            )}
          </div>
          <div
            onClick={() => onSortChange("time")}
            className="flex items-center gap-0.5 cursor-pointer hover:text-sky-500 truncate"
          >
            <span>TIME</span>
            {sortField === "time" ? (
              sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
            ) : (
              <ArrowUpDown className="h-2 w-2 opacity-30" />
            )}
          </div>
          <div
            onClick={() => onSortChange("tag")}
            className="flex items-center justify-center gap-0.5 cursor-pointer hover:text-sky-500 text-center"
            title="Filter / trigger tag (3 letters)"
          >
            <span>TAG</span>
            {sortField === "tag" ? (
              sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />
            ) : (
              <ArrowUpDown className="h-2 w-2 opacity-30" />
            )}
          </div>
          <div
            onClick={() => onSortChange("peak")}
            className="text-right cursor-pointer hover:text-sky-500 pr-1 truncate"
            title="Peak acceleration (g)"
          >
            <span>PEAK</span>
            {sortField === "peak" ? (
              sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5 inline ml-0.5" /> : <ChevronDown className="h-2.5 w-2.5 inline ml-0.5" />
            ) : (
              <ArrowUpDown className="h-2 w-2 opacity-30 inline ml-0.5" />
            )}
          </div>
          <div
            onClick={() => onSortChange("rms")}
            className="text-right cursor-pointer hover:text-sky-500 pr-1 truncate"
            title="RMS vibration severity"
          >
            <span>RMS</span>
            {sortField === "rms" ? (
              sortDirection === "asc" ? <ChevronUp className="h-2.5 w-2.5 inline ml-0.5" /> : <ChevronDown className="h-2.5 w-2.5 inline ml-0.5" />
            ) : (
              <ArrowUpDown className="h-2 w-2 opacity-30 inline ml-0.5" />
            )}
          </div>
          <div></div>
        </div>
      )}

      {/* Virtualized Checkpoints Scroll Area */}
      <div
        ref={tableScrollContainerRef}
        onScroll={onTableScroll}
        className="flex-1 overflow-y-auto custom-scrollbar min-h-0 relative select-none"
      >
        {filteredCheckpoints.length === 0 ? (
          <div className="p-3 text-center text-xs text-muted-foreground font-sans">
            {selectedMasterId ? "No checkpoints found." : "Select a machine and point."}
          </div>
        ) : (
          <div style={{ height: `${virtualTotalHeight}px`, position: "relative", width: "100%" }}>
            {virtualVisibleItems.map(({ cp, top, height }) => {
              const isSelected = cp.id === activeCheckpointId
              const isExpanded = !!expandedRows[cp.id]
              const dt = formatTimestamp(cp.start)
              const rmsVal = cp.accel_rms ?? cp.velocity_rms ?? null
              const tagInfo = getCheckpointTag(cp)

              // Determine severity for RMS status indicator (ISO 10816 / ISO 20816 vibration standards)
              const zone = cp.iso_zone?.toUpperCase()
              const isCritical =
                zone === "D" ||
                (cp.velocity_rms != null && cp.velocity_rms > 4.5) ||
                (cp.accel_rms != null && cp.accel_rms > 10.0) ||
                (rmsVal != null && rmsVal > 15.0)
              const isWarning =
                !isCritical &&
                (zone === "C" ||
                  (cp.velocity_rms != null && cp.velocity_rms > 2.8) ||
                  (cp.accel_rms != null && cp.accel_rms > 5.0) ||
                  (rmsVal != null && rmsVal > 5.0))
              const isGood = !isCritical && !isWarning && (zone === "A" || zone === "B" || rmsVal != null)

              let statusDot = null
              let rmsTooltip = ""
              if (isCritical) {
                rmsTooltip = `Critical State${zone ? ` (ISO Zone ${zone})` : ""}: Immediate inspection recommended`
                statusDot = (
                  <span className="relative flex h-2 w-2 items-center justify-center shrink-0" title={rmsTooltip}>
                    <span className="animate-subtle-pulse absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-40" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-rose-500 shadow-[0_0_4px_rgba(244,63,94,0.6)]" />
                  </span>
                )
              } else if (isWarning) {
                rmsTooltip = `Warning State${zone ? ` (ISO Zone ${zone})` : ""}: Elevated vibrations detected`
                statusDot = (
                  <span className="relative flex h-2 w-2 items-center justify-center shrink-0" title={rmsTooltip}>
                    <span className="animate-subtle-pulse absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-40" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.6)]" />
                  </span>
                )
              } else if (isGood && rmsVal != null) {
                rmsTooltip = `Normal Operating State${zone ? ` (ISO Zone ${zone})` : ""}`
                statusDot = (
                  <span className="relative flex h-1.5 w-1.5 items-center justify-center shrink-0" title={rmsTooltip}>
                    <span className="inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500/80 dark:bg-emerald-400/80" />
                  </span>
                )
              }

              const isMarkedForDelete = isDeleteMode && selectedDeleteIds.has(cp.id)

              return (
                <div
                  key={cp.id}
                  id={`checkpoint-row-${cp.id}`}
                  style={{
                    position: "absolute",
                    top: `${top}px`,
                    left: 0,
                    right: 0,
                    height: `${height}px`,
                  }}
                  className={`group transition-all border-b border-border/40 overflow-hidden ${
                    isMarkedForDelete
                      ? "bg-rose-500/15 dark:bg-rose-950/60 border-l-2 border-l-rose-500"
                      : isSelected
                      ? "bg-sky-100 dark:bg-sky-950/70"
                      : "hover:bg-muted/40"
                  }`}
                >
                  {/* Table Row Main */}
                  {isManualFilter ? (
                    <div
                      onClick={(e) => {
                        if (isDeleteMode) {
                          onToggleRowSelect(cp.id, e.shiftKey)
                        } else {
                          onSetActiveCheckpointId(cp.id)
                        }
                      }}
                      className="grid grid-cols-[20px_68px_52px_1fr_38px_18px] items-center pl-1.5 pr-1.5 py-1 cursor-pointer text-[10px] font-sans h-[30px]"
                    >
                      {/* Selection Indicator or Multi-select Checkbox */}
                      <div
                        className="flex items-center justify-start"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isDeleteMode ? (
                          (() => {
                            const isSelectedDel = selectedDeleteIds.has(cp.id)
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  onToggleRowSelect(cp.id, e.shiftKey)
                                }}
                                className={`flex h-3 w-3 items-center justify-center rounded-full transition-all cursor-pointer ${
                                  isSelectedDel
                                    ? "border-2 border-rose-600 bg-rose-500/30 text-rose-600"
                                    : "border border-border/80 group-hover:border-rose-500 group-hover:bg-rose-500/10 opacity-40 group-hover:opacity-100"
                                }`}
                                title="Select for deletion (Shift+Click to select range)"
                                aria-label={`Select capture ${cp.id} for deletion`}
                              >
                                {isSelectedDel && <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />}
                              </button>
                            )
                          })()
                        ) : workstationMode === "waterfall" ? (
                          (() => {
                            const hasWaveform = cp.has_waveform !== false
                            if (!hasWaveform) {
                              return (
                                <button
                                  type="button"
                                  disabled
                                  className="flex h-3 w-3 items-center justify-center rounded-full border border-border/40 opacity-20 cursor-not-allowed"
                                  title="No raw waveform burst stored for this capture (summary metrics only)"
                                  aria-label={`Capture ${cp.id} has no waveform data`}
                                />
                              )
                            }
                            const isIncluded = selectedWaterfallIds.has(cp.id)
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  onToggleWaterfallId(cp.id)
                                }}
                                className={`flex h-3 w-3 items-center justify-center rounded-full transition-all cursor-pointer ${
                                  isIncluded
                                    ? "border-2 border-sky-600 bg-sky-500/30 text-sky-600"
                                    : "border border-border/80 group-hover:border-sky-500 group-hover:bg-sky-500/10 opacity-40 group-hover:opacity-100"
                                }`}
                                title={
                                  isIncluded
                                    ? "Included in 3D Waterfall (Click to deselect)"
                                    : "Click to include in 3D Waterfall"
                                }
                                aria-label={`Capture ${cp.id} ${isIncluded ? "included in" : "excluded from"} waterfall`}
                              >
                                {isIncluded && <span className="h-1.5 w-1.5 rounded-full bg-sky-600" />}
                              </button>
                            )
                          })()
                        ) : isSelected ? (
                          <span
                            className="flex h-3 w-3 items-center justify-center rounded-full border-2 border-sky-600 bg-sky-500/30 text-sky-600"
                            title="Active capture"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-sky-600" />
                          </span>
                        ) : (
                          <span
                            className="flex h-3 w-3 items-center justify-center rounded-full border border-border/80 group-hover:border-sky-500 group-hover:bg-sky-500/10 transition-all opacity-40 group-hover:opacity-100"
                            title="Click to select capture"
                          />
                        )}
                      </div>

                      {/* Date */}
                      <div className="truncate">
                        <span
                          className={`truncate text-[10px] font-sans tabular-nums tracking-tight ${
                            isSelected
                              ? "font-semibold text-sky-950 dark:text-sky-100"
                              : "font-normal text-foreground"
                          }`}
                        >
                          {dt.date}
                        </span>
                      </div>

                      {/* Time */}
                      <div
                        className={`truncate text-[10px] font-sans tabular-nums tracking-tight ${
                          isSelected
                            ? "text-sky-800/90 dark:text-sky-200/90 font-medium"
                            : "text-muted-foreground"
                        }`}
                      >
                        {dt.time}
                      </div>

                      {/* Name (Dedicated Column - taking up 1fr) */}
                      <div
                        className="truncate text-[10.5px] font-sans font-medium px-0.5"
                        title={cp.name || "—"}
                      >
                        {cp.name ? (
                          <span className="text-sky-600 dark:text-sky-400 font-semibold truncate block">
                            {cp.name}
                          </span>
                        ) : (
                          <span className="text-muted-foreground/35 italic font-normal">—</span>
                        )}
                      </div>

                      {/* Tag Chip */}
                      <div className="flex items-center justify-center">
                        <span
                          className={`inline-flex items-center justify-center w-[26px] h-[14px] rounded-[3px] text-[8px] font-bold font-sans border leading-none shrink-0 ${tagInfo.className}`}
                          title={tagInfo.title}
                        >
                          {tagInfo.tag}
                        </span>
                      </div>

                      {/* Expand Accordion Button */}
                      <div className="flex items-center justify-center">
                        <button
                          type="button"
                          onClick={(e) => onToggleRowExpand(cp.id, e)}
                          className={`p-0.5 rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted/60 transition-all cursor-pointer ${
                            isExpanded ? "text-sky-600 dark:text-sky-400" : ""
                          }`}
                          title={isExpanded ? "Collapse KPI details" : "Expand KPI details"}
                        >
                          <ChevronDown
                            className={`h-3 w-3 transition-transform duration-200 ${
                              isExpanded ? "rotate-180 text-sky-500" : ""
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={(e) => {
                        if (isDeleteMode) {
                          onToggleRowSelect(cp.id, e.shiftKey)
                        } else {
                          onSetActiveCheckpointId(cp.id)
                        }
                      }}
                      className="grid grid-cols-[20px_68px_52px_38px_48px_1fr_18px] items-center pl-1.5 pr-1.5 py-1 cursor-pointer text-[10px] font-sans h-[30px]"
                    >
                      {/* Selection Indicator or Multi-select Checkbox */}
                      <div
                        className="flex items-center justify-start"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isDeleteMode ? (
                          (() => {
                            const isSelectedDel = selectedDeleteIds.has(cp.id)
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  onToggleRowSelect(cp.id, e.shiftKey)
                                }}
                                className={`flex h-3 w-3 items-center justify-center rounded-full transition-all cursor-pointer ${
                                  isSelectedDel
                                    ? "border-2 border-rose-600 bg-rose-500/30 text-rose-600"
                                    : "border border-border/80 group-hover:border-rose-500 group-hover:bg-rose-500/10 opacity-40 group-hover:opacity-100"
                                }`}
                                title="Select for deletion (Shift+Click to select range)"
                                aria-label={`Select capture ${cp.id} for deletion`}
                              >
                                {isSelectedDel && <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />}
                              </button>
                            )
                          })()
                        ) : workstationMode === "waterfall" ? (
                          (() => {
                            const hasWaveform = cp.has_waveform !== false
                            if (!hasWaveform) {
                              return (
                                <button
                                  type="button"
                                  disabled
                                  className="flex h-3 w-3 items-center justify-center rounded-full border border-border/40 opacity-20 cursor-not-allowed"
                                  title="No raw waveform burst stored for this capture (summary metrics only)"
                                  aria-label={`Capture ${cp.id} has no waveform data`}
                                />
                              )
                            }
                            const isIncluded = selectedWaterfallIds.has(cp.id)
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  onToggleWaterfallId(cp.id)
                                }}
                                className={`flex h-3 w-3 items-center justify-center rounded-full transition-all cursor-pointer ${
                                  isIncluded
                                    ? "border-2 border-sky-600 bg-sky-500/30 text-sky-600"
                                    : "border border-border/80 group-hover:border-sky-500 group-hover:bg-sky-500/10 opacity-40 group-hover:opacity-100"
                                }`}
                                title={
                                  isIncluded
                                    ? "Included in 3D Waterfall (Click to deselect)"
                                    : "Click to include in 3D Waterfall"
                                }
                                aria-label={`Capture ${cp.id} ${isIncluded ? "included in" : "excluded from"} waterfall`}
                              >
                                {isIncluded && <span className="h-1.5 w-1.5 rounded-full bg-sky-600" />}
                              </button>
                            )
                          })()
                        ) : isSelected ? (
                          <span
                            className="flex h-3 w-3 items-center justify-center rounded-full border-2 border-sky-600 bg-sky-500/30 text-sky-600"
                            title="Active capture"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-sky-600" />
                          </span>
                        ) : (
                          <span
                            className="flex h-3 w-3 items-center justify-center rounded-full border border-border/80 group-hover:border-sky-500 group-hover:bg-sky-500/10 transition-all opacity-40 group-hover:opacity-100"
                            title="Click to select capture"
                          />
                        )}
                      </div>

                      {/* Date */}
                      <div className="truncate">
                        <span
                          className={`truncate text-[10px] font-sans tabular-nums tracking-tight ${
                            isSelected
                              ? "font-semibold text-sky-950 dark:text-sky-100"
                              : "font-normal text-foreground"
                          }`}
                        >
                          {dt.date}
                        </span>
                      </div>

                      {/* Time */}
                      <div
                        className={`truncate text-[10px] font-sans tabular-nums tracking-tight ${
                          isSelected
                            ? "text-sky-800/90 dark:text-sky-200/90 font-medium"
                            : "text-muted-foreground"
                        }`}
                      >
                        {dt.time}
                      </div>

                      {/* Tag Chip */}
                      <div className="flex items-center justify-center">
                        <span
                          className={`inline-flex items-center justify-center w-[26px] h-[14px] rounded-[3px] text-[8px] font-bold font-sans border leading-none shrink-0 ${tagInfo.className}`}
                          title={tagInfo.title}
                        >
                          {tagInfo.tag}
                        </span>
                      </div>

                      {/* PEAK Value */}
                      <div
                        className="flex items-center justify-end pr-1 truncate"
                        title={
                          cp.accel_peak != null
                            ? `Peak Acceleration: ${cp.accel_peak.toFixed(2)} g`
                            : "Peak not available"
                        }
                      >
                        <span
                          className={`tabular-nums text-[10px] font-sans ${
                            isSelected
                              ? "text-sky-950 dark:text-sky-100 font-medium"
                              : cp.accel_peak != null
                              ? "text-foreground font-medium"
                              : "text-muted-foreground/60"
                          }`}
                        >
                          {cp.accel_peak != null ? `${cp.accel_peak.toFixed(1)}g` : "—"}
                        </span>
                      </div>

                      {/* RMS with Status Indicator */}
                      <div
                        className="flex items-center justify-end gap-1.5 pr-0.5 truncate"
                        title={rmsTooltip}
                      >
                        {statusDot}
                        <span
                          className={`font-semibold tabular-nums text-[10px] font-sans ${
                            isCritical
                              ? "text-rose-600 font-bold"
                              : isWarning
                              ? "text-amber-600 dark:text-amber-400"
                              : isSelected
                              ? "text-sky-950 dark:text-sky-100"
                              : rmsVal != null
                              ? "text-foreground"
                              : "text-muted-foreground"
                          }`}
                        >
                          {rmsVal != null ? rmsVal.toFixed(1) : "—"}
                        </span>
                      </div>

                      {/* Expand Accordion Button */}
                      <div className="flex items-center justify-center">
                        <button
                          type="button"
                          onClick={(e) => onToggleRowExpand(cp.id, e)}
                          className={`p-0.5 rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted/60 transition-all cursor-pointer ${
                            isExpanded ? "text-sky-600 dark:text-sky-400" : ""
                          }`}
                          title={isExpanded ? "Collapse KPI details" : "Expand KPI details"}
                        >
                          <ChevronDown
                            className={`h-3 w-3 transition-transform duration-200 ${
                              isExpanded ? "rotate-180 text-sky-500" : ""
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Expandable Accordion KPI Details */}
                  {isExpanded && (
                    <div className="bg-muted/40 dark:bg-muted/20 border-t border-border/50 px-2.5 py-1.5 space-y-1.5 text-[10.5px] font-sans tabular-nums select-text">
                      <div className="grid grid-cols-3 gap-1">
                        <div>
                          <div className="text-[8px] uppercase tracking-wider text-muted-foreground font-sans font-bold truncate">
                            RMS
                          </div>
                          <div className="font-semibold text-foreground truncate">
                            {cp.accel_rms != null
                              ? `${cp.accel_rms.toFixed(2)} g`
                              : cp.velocity_rms != null
                              ? `${cp.velocity_rms.toFixed(2)} mm/s`
                              : "—"}
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] uppercase tracking-wider text-muted-foreground font-sans font-bold truncate">
                            PEAK
                          </div>
                          <div className="font-semibold text-foreground truncate">
                            {cp.accel_peak != null
                              ? `${cp.accel_peak.toFixed(2)} g`
                              : "—"}
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] uppercase tracking-wider text-muted-foreground font-sans font-bold truncate">
                            P2P
                          </div>
                          <div className="font-semibold text-foreground truncate">
                            {cp.accel_p2p != null
                              ? `${cp.accel_p2p.toFixed(2)} g`
                              : "—"}
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-dashed border-border/60 pt-1 text-[9.5px] font-sans tabular-nums text-muted-foreground whitespace-nowrap overflow-hidden flex items-center justify-between">
                        <div className="truncate">
                          <span className="text-muted-foreground">Window: </span>
                          <span className="text-foreground font-medium">
                            {formatTimestamp(cp.start).time} → {formatTimestamp(cp.end).time}
                          </span>
                        </div>
                        {cp.duration != null ? (
                          <span className="text-sky-500 font-semibold shrink-0 ml-1">
                            ({cp.duration.toFixed(1)}s)
                          </span>
                        ) : null}
                      </div>

                      {/* Session Name (For MAN tag and named captures) */}
                      {(tagInfo.tag === "MAN" || cp.trigger_type === "manual" || cp.name) && (
                        <div className="border-t border-dashed border-border/60 pt-1 text-[9.5px] text-muted-foreground flex items-center justify-between gap-1.5">
                          <span className="shrink-0 font-sans font-semibold text-foreground/85 flex items-center gap-1">
                            <span className="inline-flex items-center justify-center w-[26px] h-[14px] rounded-[3px] text-[8px] font-bold font-sans border leading-none bg-purple-50 text-purple-700 border-purple-200/90 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/80 shrink-0">
                              MAN
                            </span>
                            <span>Session Name:</span>
                          </span>
                          <span
                            className="text-sky-600 dark:text-sky-400 font-semibold font-sans text-[10.5px] truncate"
                            title={cp.name || "—"}
                          >
                            {cp.name ? cp.name : <span className="text-muted-foreground/40 italic font-normal">—</span>}
                          </span>
                        </div>
                      )}

                      {cp.trigger_type && (
                        <div className="border-t border-dashed border-border/60 pt-1 text-[9.5px] text-muted-foreground flex items-center justify-between">
                          <span>
                            Trigger: <strong className="text-foreground uppercase">{cp.trigger_type}</strong>
                          </span>
                          {cp.trigger_details?.current_rms != null && (
                            <span className="text-emerald-500 font-medium">
                              I_rms: {cp.trigger_details.current_rms.toFixed(2)}A
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
