import React from "react"
import {
  Box,
  PanelLeftClose,
  Calendar,
  ChevronDown,
  Search,
  X,
  CheckSquare,
  Square,
  Eye,
  SlidersHorizontal,
  Palette,
  RotateCw,
  Camera,
} from "lucide-react"
import { CheckpointBrief } from "@/services/api"
import {
  WaterfallSlice,
  WaterfallStyle,
  ColormapTheme,
  CameraPreset,
} from "@/components/vibration/Waterfall3DPlot"
import { FrequencyDualSlider } from "@/components/vibration/FrequencyDualSlider"
import { FftSettingsSection } from "@/components/vibration/workstation/drawer/FftSettingsSection"
import { TimeHorizon, TriggerFilter, getIsoDotColor } from "./types"

interface WaterfallSidebarProps {
  selectedCheckpointIds: Set<number>
  filteredWaterfallCheckpoints: CheckpointBrief[]
  displayCheckpoints: CheckpointBrief[]
  waterfallSlices: WaterfallSlice[]
  selectedWaterfallSliceIdx: number | null
  hoveredSliceIdx: number | null
  waterfallHorizon: TimeHorizon
  waterfallTriggerFilter: TriggerFilter
  waterfallSearchText: string
  waterfallAxis: "z" | "x" | "y" | "triaxial"
  waterfallUnit: "vel" | "accel"
  waterfallFreqMin?: number
  waterfallFreqMax?: number
  waterfallCutoff?: number
  waterfallAmpScale: "linear" | "sqrt" | "log"
  waterfallStyle: WaterfallStyle
  waterfallColormap: ColormapTheme
  waterfallHeightScale: number
  waterfallAutoRotate: boolean
  waterfallCameraPreset: CameraPreset
  spectrumType?: "fft" | "psd"
  onToggleSpectrumType?: (mode: "fft" | "psd") => void
  windowFunction?: string
  onChangeWindowFunction?: (val: string) => void
  fftLines?: number
  onChangeFftLines?: (val: number) => void
  hpCutoffFreq?: number
  onChangeHpCutoffFreq?: (val: number) => void
  collapsedSections: {
    checkpoints: boolean
    dsp: boolean
    visuals: boolean
    camera: boolean
  }
  allDisplayedSelected: boolean
  toggleSection: (key: "checkpoints" | "dsp" | "visuals" | "camera") => void
  onCloseSidebar: () => void
  setWaterfallHorizon: (h: TimeHorizon) => void
  setWaterfallTriggerFilter: (t: TriggerFilter) => void
  setWaterfallSearchText: (s: string) => void
  handleSelectLatest: (n: number) => void
  handleSelectSpaced: (n?: number) => void
  handleSelectAll: () => void
  handleClearSelection: () => void
  handleToggleAllDisplayed: () => void
  handleToggleCheckpoint: (id: number) => void
  handleInspectCheckpoint: (id: number) => void
  setHoveredSliceIdx: (idx: number | null) => void
  setWaterfallAxis: (a: "z" | "x" | "y" | "triaxial") => void
  setWaterfallUnit: (u: "vel" | "accel") => void
  setWaterfallFreqMin?: (min: number) => void
  setWaterfallFreqMax?: (max: number) => void
  setWaterfallCutoff?: (c: number) => void
  setWaterfallAmpScale: (s: "linear" | "sqrt" | "log") => void
  setWaterfallStyle: (st: WaterfallStyle) => void
  setWaterfallColormap: (c: ColormapTheme) => void
  setWaterfallHeightScale: (h: number) => void
  setWaterfallAutoRotate: (fn: (prev: boolean) => boolean) => void
  setWaterfallCameraPreset: (c: CameraPreset) => void
}

export const WaterfallSidebar: React.FC<WaterfallSidebarProps> = ({
  selectedCheckpointIds,
  filteredWaterfallCheckpoints,
  displayCheckpoints,
  waterfallSlices,
  selectedWaterfallSliceIdx,
  hoveredSliceIdx,
  waterfallHorizon,
  waterfallTriggerFilter,
  waterfallSearchText,
  waterfallAxis,
  waterfallUnit,
  waterfallFreqMin = 0,
  waterfallFreqMax = 1000,
  waterfallCutoff = 1000,
  waterfallAmpScale,
  waterfallStyle,
  waterfallColormap,
  waterfallHeightScale,
  waterfallAutoRotate,
  waterfallCameraPreset,
  spectrumType = "fft",
  onToggleSpectrumType,
  windowFunction = "hann",
  onChangeWindowFunction,
  fftLines = 2000,
  onChangeFftLines,
  hpCutoffFreq = 2.0,
  onChangeHpCutoffFreq,
  collapsedSections,
  allDisplayedSelected,
  toggleSection,
  onCloseSidebar,
  setWaterfallHorizon,
  setWaterfallTriggerFilter,
  setWaterfallSearchText,
  handleSelectLatest,
  handleSelectSpaced,
  handleSelectAll,
  handleClearSelection,
  handleToggleAllDisplayed,
  handleToggleCheckpoint,
  handleInspectCheckpoint,
  setHoveredSliceIdx,
  setWaterfallAxis,
  setWaterfallUnit,
  setWaterfallFreqMin,
  setWaterfallFreqMax,
  setWaterfallCutoff,
  setWaterfallAmpScale,
  setWaterfallStyle,
  setWaterfallColormap,
  setWaterfallHeightScale,
  setWaterfallAutoRotate,
  setWaterfallCameraPreset,
}) => {
  const getTriggerBadge = (trigger?: string | null, isBase?: boolean) => {
    if (isBase) {
      return (
        <span className="px-1 py-0.2 rounded text-[8.5px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">
          BASE
        </span>
      )
    }
    const t = (trigger || "interval").toLowerCase()
    if (t === "idle") {
      return (
        <span className="px-1 py-0.2 rounded text-[8.5px] font-medium bg-purple-500/20 text-purple-400 border border-purple-500/30">
          IDL
        </span>
      )
    }
    if (t === "manual") {
      return (
        <span className="px-1 py-0.2 rounded text-[8.5px] font-medium bg-amber-500/20 text-amber-400 border border-amber-500/30">
          MAN
        </span>
      )
    }
    return (
      <span className="px-1 py-0.2 rounded text-[8.5px] font-medium bg-sky-500/15 text-sky-400 border border-sky-500/30">
        INT
      </span>
    )
  }

  const effFreqMin = Math.max(0, waterfallFreqMin ?? 0)
  const effFreqMax = Math.max(effFreqMin + 10, waterfallFreqMax ?? waterfallCutoff ?? 1000)

  return (
    <>
      {/* Header Bar */}
      <div className="rounded border border-border/60 bg-card px-2.5 py-1.5 flex items-center justify-between shrink-0 shadow-2xs">
        <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
          <Box className="h-3.5 w-3.5 text-sky-400" />
          <span>Waterfall Studio</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-400 border border-sky-500/30 font-semibold">
            {selectedCheckpointIds.size} / {filteredWaterfallCheckpoints.length}
          </span>
          <button
            type="button"
            onClick={onCloseSidebar}
            className="h-5 w-5 rounded text-muted-foreground hover:text-foreground hover:bg-muted/50 flex items-center justify-center cursor-pointer transition-colors"
            title="Collapse Sidebar"
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Section 1: Checkpoint Explorer (Collapsible) */}
      <div className="rounded border border-border/60 bg-card overflow-hidden shrink-0 shadow-2xs">
        {/* Collapsible Header */}
        <div
          onClick={() => toggleSection("checkpoints")}
          className="px-2 py-1.5 bg-muted/20 hover:bg-muted/40 cursor-pointer flex items-center justify-between select-none transition-colors border-b border-border/40"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <Calendar className="h-3 w-3 text-sky-400" />
            <span>Checkpoints</span>
            <span className="text-[9.5px] font-mono font-normal text-muted-foreground">
              ({selectedCheckpointIds.size} / {filteredWaterfallCheckpoints.length})
            </span>
          </div>
          <div className="flex items-center gap-1">
            <ChevronDown
              className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ${
                collapsedSections.checkpoints ? "-rotate-90" : "rotate-0"
              }`}
            />
          </div>
        </div>

        {!collapsedSections.checkpoints && (
          <div className="p-2 flex flex-col gap-1.5">
            {/* Horizon Filter Chips */}
            <div className="flex items-center justify-between">
              <span className="text-[9.5px] text-muted-foreground uppercase font-semibold">Horizon:</span>
              <div className="flex items-center bg-muted/40 p-0.5 rounded border border-border/50 text-[9.5px]">
                {(["24h", "7d", "30d", "90d", "all"] as TimeHorizon[]).map((hor) => (
                  <button
                    key={hor}
                    type="button"
                    onClick={() => setWaterfallHorizon(hor)}
                    className={`px-1.5 py-0.2 rounded font-medium cursor-pointer uppercase transition-colors ${
                      waterfallHorizon === hor
                        ? "bg-background text-foreground font-bold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {hor}
                  </button>
                ))}
              </div>
            </div>

            {/* Trigger Filter & Search Row */}
            <div className="flex items-center gap-1.5">
              <div className="flex items-center bg-muted/40 p-0.5 rounded border border-border/50 text-[9.5px] shrink-0">
                {(["all", "interval", "idle", "manual"] as TriggerFilter[]).map((trg) => (
                  <button
                    key={trg}
                    type="button"
                    onClick={() => setWaterfallTriggerFilter(trg)}
                    className={`px-1.5 py-0.2 rounded font-medium cursor-pointer capitalize transition-colors ${
                      waterfallTriggerFilter === trg
                        ? "bg-background text-foreground font-bold shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {trg === "interval" ? "Int" : trg === "manual" ? "Man" : trg}
                  </button>
                ))}
              </div>

              {/* Search Input */}
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-1.5 top-1/2 -translate-y-1/2 h-2.5 w-2.5 text-muted-foreground pointer-events-none" />
                <input
                  type="text"
                  value={waterfallSearchText}
                  onChange={(e) => setWaterfallSearchText(e.target.value)}
                  placeholder="Filter #ID..."
                  className="w-full h-5 pl-5 pr-4 text-[10px] font-mono bg-muted/20 border border-border/50 rounded focus:border-sky-500/50 focus:outline-none placeholder:text-muted-foreground/60 text-foreground"
                />
                {waterfallSearchText && (
                  <button
                    type="button"
                    onClick={() => setWaterfallSearchText("")}
                    className="absolute right-1 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground hover:text-foreground flex items-center justify-center cursor-pointer"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Smart Sampling Actions */}
            <div className="grid grid-cols-5 gap-1 text-[9.5px]">
              <button
                type="button"
                onClick={() => handleSelectLatest(10)}
                className="py-0.5 rounded bg-muted/30 hover:bg-muted/70 border border-border/50 text-foreground font-medium text-center cursor-pointer transition-colors"
                title="Select Latest 10 Checkpoints"
              >
                Latest 10
              </button>
              <button
                type="button"
                onClick={() => handleSelectSpaced(10)}
                className="py-0.5 rounded bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-400 font-semibold text-center cursor-pointer transition-colors"
                title="Smart Spaced: Pick 10 equidistant checkpoints across time"
              >
                Spaced 10
              </button>
              <button
                type="button"
                onClick={() => handleSelectSpaced(20)}
                className="py-0.5 rounded bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-400 font-semibold text-center cursor-pointer transition-colors"
                title="Smart Spaced: Pick 20 equidistant checkpoints across time"
              >
                Spaced 20
              </button>
              <button
                type="button"
                onClick={handleSelectAll}
                className="py-0.5 rounded bg-muted/30 hover:bg-muted/70 border border-border/50 text-foreground font-medium text-center cursor-pointer transition-colors"
                title="Select All Filtered Checkpoints"
              >
                All ({displayCheckpoints.length})
              </button>
              <button
                type="button"
                onClick={handleClearSelection}
                className="py-0.5 rounded bg-muted/30 hover:bg-rose-500/20 border border-border/50 text-muted-foreground hover:text-rose-400 font-medium text-center cursor-pointer transition-colors"
                title="Clear Selection"
              >
                Clear
              </button>
            </div>

            {/* Checkpoint Data Table */}
            <div className="border border-border/50 rounded overflow-hidden bg-card/60 flex flex-col">
              <div className="flex items-center justify-between px-1.5 py-1 bg-muted/40 border-b border-border/50 text-[9.5px] font-semibold text-muted-foreground select-none">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleAllDisplayed}
                    className="text-muted-foreground hover:text-foreground cursor-pointer"
                    title={allDisplayedSelected ? "Deselect All Filtered" : "Select All Filtered"}
                  >
                    {allDisplayedSelected ? (
                      <CheckSquare className="h-3 w-3 text-sky-400" />
                    ) : (
                      <Square className="h-3 w-3" />
                    )}
                  </button>
                  <span>#ID</span>
                  <span className="text-border/80">·</span>
                  <span>Time</span>
                </div>
                <div className="flex items-center gap-2">
                  <span>Trig</span>
                  <span className="text-border/80">·</span>
                  <span>RMS (mm/s)</span>
                </div>
              </div>

              <div className="max-h-[170px] 2xl:max-h-[200px] overflow-y-auto custom-scrollbar divide-y divide-border/20">
                {displayCheckpoints.length === 0 ? (
                  <div className="py-5 text-center text-[10.5px] text-muted-foreground">
                    No checkpoints match criteria.
                  </div>
                ) : (
                  displayCheckpoints.map((chk) => {
                    const isSelected = selectedCheckpointIds.has(chk.id)
                    const sliceIdx = waterfallSlices.findIndex((s) => s.checkpointId === chk.id)
                    const isActiveSlice = sliceIdx >= 0 && sliceIdx === selectedWaterfallSliceIdx
                    const isHovered = sliceIdx >= 0 && sliceIdx === hoveredSliceIdx

                    const dateFormatted = chk.start
                      ? new Date(chk.start).toLocaleDateString(undefined, {
                          month: "numeric",
                          day: "numeric",
                        }) +
                        " " +
                        new Date(chk.start).toLocaleTimeString(undefined, {
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: false,
                        })
                      : "—"

                    return (
                      <div
                        id={`checkpoint-row-${chk.id}`}
                        key={chk.id}
                        onClick={() => handleToggleCheckpoint(chk.id)}
                        onMouseEnter={() => {
                          if (sliceIdx >= 0) setHoveredSliceIdx(sliceIdx)
                        }}
                        onMouseLeave={() => setHoveredSliceIdx(null)}
                        className={`flex items-center justify-between px-1.5 h-[23px] text-[10px] font-mono cursor-pointer transition-all select-none ${
                          isActiveSlice
                            ? "bg-sky-500/25 border-l-4 border-l-sky-400 font-bold text-foreground shadow-xs ring-1 ring-sky-500/30"
                            : isHovered
                            ? "bg-sky-500/12 border-l-2 border-l-sky-400/60"
                            : isSelected
                            ? "bg-sky-500/8 hover:bg-sky-500/15"
                            : "hover:bg-muted/40 opacity-75 hover:opacity-100"
                        }`}
                      >
                        {/* Left: Checkbox + ID + Timestamp */}
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isSelected ? (
                            <CheckSquare className="h-3 w-3 text-sky-400 shrink-0" />
                          ) : (
                            <Square className="h-3 w-3 text-muted-foreground shrink-0" />
                          )}
                          <span className="font-bold text-foreground w-8 shrink-0">
                            #{chk.id}
                          </span>
                          <span className="text-[9.5px] text-muted-foreground truncate">
                            {dateFormatted}
                          </span>
                        </div>

                        {/* Right: Trigger + RMS with ISO dot + Inspect */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          {getTriggerBadge(chk.trigger_type, chk.is_base)}
                          <div className="flex items-center gap-1 w-14 justify-end">
                            <span
                              className={`w-1.5 h-1.5 rounded-full inline-block shrink-0 ${getIsoDotColor(
                                chk.velocity_rms
                              )}`}
                              title={
                                chk.velocity_rms != null
                                  ? `RMS: ${chk.velocity_rms.toFixed(2)} mm/s`
                                  : "No RMS"
                              }
                            />
                            <span className="text-foreground">
                              {chk.velocity_rms != null ? chk.velocity_rms.toFixed(2) : "—"}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleInspectCheckpoint(chk.id)
                            }}
                            className={`p-0.5 rounded hover:bg-sky-500/20 text-muted-foreground hover:text-sky-400 cursor-pointer ${
                              isActiveSlice ? "text-sky-400" : ""
                            }`}
                            title="Focus in 2D Cross-Section"
                          >
                            <Eye className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Section 2: DSP & Acquisition (Collapsible) */}
      <div className="rounded border border-border/60 bg-card overflow-hidden shrink-0 shadow-2xs">
        {/* Collapsible Header */}
        <div
          onClick={() => toggleSection("dsp")}
          className="px-2 py-1.5 bg-muted/20 hover:bg-muted/40 cursor-pointer flex items-center justify-between select-none transition-colors border-b border-border/40"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <SlidersHorizontal className="h-3 w-3 text-sky-400" />
            <span>DSP &amp; Acquisition</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-mono text-muted-foreground bg-muted/50 px-1 py-0.2 rounded border border-border/40">
              {waterfallAxis.toUpperCase()} · {waterfallUnit === "vel" ? "Vel" : "Acc"} · {effFreqMin}–{effFreqMax}Hz
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ${
                collapsedSections.dsp ? "-rotate-90" : "rotate-0"
              }`}
            />
          </div>
        </div>

        {!collapsedSections.dsp && (
          <div className="p-2 flex flex-col gap-1.5">
            {/* Axis & Unit */}
            <div className="grid grid-cols-2 gap-1.5">
              <div className="flex flex-col gap-0.5">
                <span className="text-[9px] text-muted-foreground uppercase font-semibold">Axis</span>
                <div className="grid grid-cols-4 gap-0.5 text-[9.5px]">
                  {(["z", "x", "y", "triaxial"] as const).map((ax) => (
                    <button
                      key={ax}
                      type="button"
                      onClick={() => setWaterfallAxis(ax)}
                      className={`py-0.5 rounded font-medium cursor-pointer uppercase text-center border transition-colors ${
                        waterfallAxis === ax
                          ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                          : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                      }`}
                    >
                      {ax === "triaxial" ? "Tri" : ax.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-0.5">
                <span className="text-[9px] text-muted-foreground uppercase font-semibold">Unit</span>
                <div className="grid grid-cols-2 gap-0.5 text-[9.5px]">
                  <button
                    type="button"
                    onClick={() => setWaterfallUnit("vel")}
                    className={`py-0.5 rounded font-medium cursor-pointer text-center border transition-colors ${
                      waterfallUnit === "vel"
                        ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                        : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                    }`}
                  >
                    Vel (mm/s)
                  </button>
                  <button
                    type="button"
                    onClick={() => setWaterfallUnit("accel")}
                    className={`py-0.5 rounded font-medium cursor-pointer text-center border transition-colors ${
                      waterfallUnit === "accel"
                        ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                        : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                    }`}
                  >
                    Acc (g)
                  </button>
                </div>
              </div>
            </div>

            {/* Frequency Range Dual Slider */}
            <FrequencyDualSlider
              freqMin={effFreqMin}
              freqMax={effFreqMax}
              onChangeFreqMin={(min) => setWaterfallFreqMin?.(min)}
              onChangeFreqMax={(max) => {
                setWaterfallFreqMax?.(max)
                setWaterfallCutoff?.(max)
              }}
              onChangeRange={(min, max) => {
                setWaterfallFreqMin?.(min)
                setWaterfallFreqMax?.(max)
                setWaterfallCutoff?.(max)
              }}
            />

            {/* Amp Scale */}
            <div className="flex flex-col gap-0.5">
              <span className="text-[9px] text-muted-foreground uppercase font-semibold">Amplitude Scale</span>
              <div className="grid grid-cols-3 gap-0.5 text-[9.5px]">
                {[
                  { key: "linear", label: "Linear" },
                  { key: "sqrt", label: "Sqrt (Enhanced)" },
                  { key: "log", label: "Log (dB)" },
                ].map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setWaterfallAmpScale(m.key as any)}
                    className={`py-0.5 rounded font-medium cursor-pointer text-center border transition-colors ${
                      waterfallAmpScale === m.key
                        ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                        : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* FFT Settings & Transform (Identical to Diagnostics) */}
            <div className="pt-1.5 border-t border-border/40">
              <FftSettingsSection
                spectrumType={spectrumType}
                onToggleSpectrumType={(s) => onToggleSpectrumType?.(s)}
                windowFunction={windowFunction}
                onChangeWindowFunction={(w) => onChangeWindowFunction?.(w)}
                fftLines={fftLines}
                onChangeFftLines={(l) => onChangeFftLines?.(l)}
                hpCutoffFreq={hpCutoffFreq}
                onChangeHpCutoffFreq={(c) => onChangeHpCutoffFreq?.(c)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Section 3: 3D Visualization & Geometry (Collapsible) */}
      <div className="rounded border border-border/60 bg-card overflow-hidden shrink-0 shadow-2xs">
        {/* Collapsible Header */}
        <div
          onClick={() => toggleSection("visuals")}
          className="px-2 py-1.5 bg-muted/20 hover:bg-muted/40 cursor-pointer flex items-center justify-between select-none transition-colors border-b border-border/40"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <Palette className="h-3 w-3 text-sky-400" />
            <span>3D Display &amp; Palette</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-mono text-muted-foreground bg-muted/50 px-1 py-0.2 rounded border border-border/40 capitalize">
              {waterfallStyle} · {waterfallColormap} · {waterfallHeightScale.toFixed(1)}x
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ${
                collapsedSections.visuals ? "-rotate-90" : "rotate-0"
              }`}
            />
          </div>
        </div>

        {!collapsedSections.visuals && (
          <div className="p-2 flex flex-col gap-1.5">
            {/* Render Style */}
            <div className="flex flex-col gap-0.5">
              <span className="text-[9px] text-muted-foreground uppercase font-semibold">Render Style</span>
              <div className="grid grid-cols-4 gap-0.5 text-[9.5px]">
                {(["ribbons", "lines", "surface", "wireframe"] as WaterfallStyle[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setWaterfallStyle(st)}
                    className={`py-0.5 rounded font-medium cursor-pointer capitalize text-center border transition-colors ${
                      waterfallStyle === st
                        ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                        : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                    }`}
                  >
                    {st === "wireframe" ? "Wire" : st}
                  </button>
                ))}
              </div>
            </div>

            {/* Colormap Palette */}
            <div className="flex flex-col gap-0.5">
              <span className="text-[9px] text-muted-foreground uppercase font-semibold">Color Scale</span>
              <div className="grid grid-cols-5 gap-1 text-[10px]">
                {[
                  { key: "neon", label: "Neon", bar: "bg-gradient-to-r from-blue-900 via-sky-400 to-white" },
                  { key: "magma", label: "Thermal", bar: "bg-gradient-to-r from-purple-950 via-rose-500 to-amber-200" },
                  { key: "viridis", label: "Viridis", bar: "bg-gradient-to-r from-purple-800 via-teal-500 to-yellow-300" },
                  { key: "turbo", label: "Turbo", bar: "bg-gradient-to-r from-indigo-700 via-emerald-400 to-red-500" },
                  { key: "mono", label: "Mono", bar: "bg-gradient-to-r from-neutral-900 via-neutral-500 to-neutral-100" },
                ].map((cm) => (
                  <button
                    key={cm.key}
                    type="button"
                    onClick={() => setWaterfallColormap(cm.key as ColormapTheme)}
                    className={`py-1 px-1 rounded font-medium cursor-pointer flex flex-col gap-1 border transition-all text-center ${
                      waterfallColormap === cm.key
                        ? "bg-sky-500/15 border-sky-500/60 text-sky-400 font-bold shadow-xs"
                        : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                    }`}
                  >
                    <span className="truncate text-[9.5px] leading-tight">{cm.label}</span>
                    <span className={`w-full h-1 rounded-full ${cm.bar}`} />
                  </button>
                ))}
              </div>
            </div>

            {/* Peak Gain & Turntable */}
            <div className="grid grid-cols-2 gap-1.5 items-center">
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between text-[9px]">
                  <span className="text-muted-foreground uppercase font-semibold">Peak Gain</span>
                  <span className="font-mono font-bold text-foreground">
                    {waterfallHeightScale.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="3.0"
                  step="0.1"
                  value={waterfallHeightScale}
                  onChange={(e) => setWaterfallHeightScale(parseFloat(e.target.value))}
                  className="w-full accent-sky-400 cursor-pointer h-1 bg-muted rounded"
                />
              </div>

              <div className="flex flex-col gap-0.5">
                <span className="text-[9px] text-muted-foreground uppercase font-semibold">Turntable</span>
                <button
                  type="button"
                  onClick={() => setWaterfallAutoRotate((prev) => !prev)}
                  className={`py-0.5 rounded text-[9.5px] font-medium border flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    waterfallAutoRotate
                      ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-semibold"
                      : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                  }`}
                >
                  <RotateCw className={`h-2.5 w-2.5 ${waterfallAutoRotate ? "animate-spin" : ""}`} />
                  <span>{waterfallAutoRotate ? "Spinning: ON" : "Rotate: OFF"}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Section 4: Camera & Views (Collapsible) */}
      <div className="rounded border border-border/60 bg-card overflow-hidden shrink-0 shadow-2xs">
        {/* Collapsible Header */}
        <div
          onClick={() => toggleSection("camera")}
          className="px-2 py-1.5 bg-muted/20 hover:bg-muted/40 cursor-pointer flex items-center justify-between select-none transition-colors border-b border-border/40"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <Camera className="h-3 w-3 text-sky-400" />
            <span>Camera Angles</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-mono text-muted-foreground bg-muted/50 px-1 py-0.2 rounded border border-border/40 uppercase">
              {waterfallCameraPreset}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ${
                collapsedSections.camera ? "-rotate-90" : "rotate-0"
              }`}
            />
          </div>
        </div>

        {!collapsedSections.camera && (
          <div className="p-2 flex flex-col gap-1.5">
            <div className="grid grid-cols-4 gap-0.5 text-[9.5px]">
              {[
                { key: "iso", label: "3D Iso" },
                { key: "front", label: "Front" },
                { key: "top", label: "Top" },
                { key: "side", label: "Side" },
              ].map((cam) => (
                <button
                  key={cam.key}
                  type="button"
                  onClick={() => setWaterfallCameraPreset(cam.key as CameraPreset)}
                  className={`py-0.5 rounded font-medium cursor-pointer text-center border transition-colors ${
                    waterfallCameraPreset === cam.key
                      ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-bold"
                      : "border-border/40 text-muted-foreground hover:text-foreground bg-muted/20"
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  )
}
