import React from "react"
import { SlidersHorizontal, RotateCcw } from "lucide-react"
import { Slider } from "@/components/ui/slider"

export interface FrequencyDualSliderProps {
  freqMin: number
  freqMax: number
  onChangeFreqMin: (min: number) => void
  onChangeFreqMax: (max: number) => void
  onChangeRange?: (min: number, max: number) => void
  minLimit?: number
  maxLimit?: number
  step?: number
  compact?: boolean
  className?: string
}

export const FrequencyDualSlider: React.FC<FrequencyDualSliderProps> = ({
  freqMin,
  freqMax,
  onChangeFreqMin,
  onChangeFreqMax,
  onChangeRange,
  minLimit = 0,
  maxLimit = 10000,
  step = 10,
  compact = false,
  className = "",
}) => {
  // Clamp values safely
  const clampedMin = Math.max(minLimit, Math.min(freqMin, freqMax - step))
  const clampedMax = Math.min(maxLimit, Math.max(freqMax, freqMin + step))

  const handleSliderChange = (vals: number[]) => {
    if (vals.length < 2) return
    const [newMin, newMax] = vals
    if (onChangeRange) {
      onChangeRange(newMin, newMax)
    } else {
      onChangeFreqMin(newMin)
      onChangeFreqMax(newMax)
    }
  }

  const handleMinInputChange = (valStr: string) => {
    const val = Number(valStr)
    if (isNaN(val)) return
    const nextMin = Math.max(minLimit, Math.min(val, clampedMax - step))
    if (onChangeRange) {
      onChangeRange(nextMin, clampedMax)
    } else {
      onChangeFreqMin(nextMin)
    }
  }

  const handleMaxInputChange = (valStr: string) => {
    const val = Number(valStr)
    if (isNaN(val)) return
    const nextMax = Math.min(maxLimit, Math.max(val, clampedMin + step))
    if (onChangeRange) {
      onChangeRange(clampedMin, nextMax)
    } else {
      onChangeFreqMax(nextMax)
    }
  }

  const setPreset = (min: number, max: number) => {
    if (onChangeRange) {
      onChangeRange(min, max)
    } else {
      onChangeFreqMin(min)
      onChangeFreqMax(max)
    }
  }

  const PRESETS: Array<{ label: string; min: number; max: number }> = [
    { label: "0-200", min: 0, max: 200 },
    { label: "0-500", min: 0, max: 500 },
    { label: "0-1k", min: 0, max: 1000 },
    { label: "0-2k", min: 0, max: 2000 },
    { label: "0-5k", min: 0, max: 5000 },
    { label: "Full", min: 0, max: 10000 },
  ]

  const formatFreq = (hz: number) => {
    if (hz >= 1000) return `${(hz / 1000).toFixed(hz % 1000 === 0 ? 0 : 1)}k`
    return `${hz}`
  }

  return (
    <div className={`space-y-2 select-none ${className}`}>
      {/* Header Info */}
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
          <span className="text-[10.5px] uppercase tracking-wider font-semibold text-muted-foreground">
            Frequency Range
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10.5px] font-semibold text-sky-400 bg-sky-500/10 border border-sky-500/20 px-1.5 py-0.5 rounded">
            {formatFreq(clampedMin)} – {formatFreq(clampedMax)} Hz
          </span>
          <button
            type="button"
            onClick={() => setPreset(0, 1000)}
            title="Reset to default 0–1,000 Hz"
            className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted/50 cursor-pointer transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Modern Radix Multi-Thumb Slider */}
      <div className="px-1 py-1">
        <Slider
          min={minLimit}
          max={maxLimit}
          step={step}
          value={[clampedMin, clampedMax]}
          onValueChange={handleSliderChange}
          className="w-full"
        />
      </div>

      {/* Sleek Inline Inputs (Min / Max) */}
      <div className="grid grid-cols-2 gap-2 text-[10.5px]">
        <div className="flex items-center gap-1.5 bg-muted/30 border border-border/60 rounded px-2 py-1">
          <span className="text-muted-foreground uppercase text-[9px] font-semibold tracking-wider">Min</span>
          <input
            type="number"
            min={minLimit}
            max={clampedMax - step}
            step={step}
            value={clampedMin}
            onChange={(e) => handleMinInputChange(e.target.value)}
            className="w-full bg-transparent font-mono text-[10.5px] text-foreground font-semibold text-right focus:outline-none"
          />
          <span className="text-muted-foreground text-[9px] font-mono">Hz</span>
        </div>

        <div className="flex items-center gap-1.5 bg-muted/30 border border-border/60 rounded px-2 py-1">
          <span className="text-muted-foreground uppercase text-[9px] font-semibold tracking-wider">Max</span>
          <input
            type="number"
            min={clampedMin + step}
            max={maxLimit}
            step={step}
            value={clampedMax}
            onChange={(e) => handleMaxInputChange(e.target.value)}
            className="w-full bg-transparent font-mono text-[10.5px] text-foreground font-semibold text-right focus:outline-none"
          />
          <span className="text-muted-foreground text-[9px] font-mono">Hz</span>
        </div>
      </div>

      {/* Quick Range Presets */}
      {!compact && (
        <div className="pt-0.5">
          <div className="grid grid-cols-6 gap-1">
            {PRESETS.map((p) => {
              const isActive = clampedMin === p.min && clampedMax === p.max
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPreset(p.min, p.max)}
                  className={`h-6 rounded text-[9.5px] font-medium text-center transition-all cursor-pointer border ${
                    isActive
                      ? "bg-sky-500/20 border-sky-500/50 text-sky-400 font-semibold shadow-2xs"
                      : "bg-muted/20 border-border/40 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                  }`}
                >
                  {p.label}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
