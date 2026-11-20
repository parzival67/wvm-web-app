import { Machine, MasterTable } from "@/services/api"

export type WorkstationMode = "diagnostic" | "trending" | "waterfall"

export interface VibrationWorkstationProps {
  machines: Machine[]
  masterTables: MasterTable[]
  initialMachineId?: number
  initialCheckpointId?: number
  initialMode?: WorkstationMode
  onNavigateToFleet?: () => void
}

export type AnalysisMode = "fft" | "timedomain" | "defects"
export type SpectrumType = "fft" | "psd"
export type VibrationUnit = "accel" | "vel" | "disp"
export type AmplitudeScale = "standard" | "peak" | "rms" | "pk-pk"
export type AxisType = "x" | "y" | "z"

export interface MultiAxisPeak {
  axis: AxisType
  seriesIdx: number
  rank: number
  freq: number
  amp: number
  colorDark: string
  colorLight: string
}

// Industrial Vibration Diagnostic Defect Themes (ISO 15243 Standards)
export const BEARING_DEFECT_THEMES = {
  BPFO: {
    key: "BPFO",
    label: "BPFO",
    subLabel: "Outer Race",
    color: "#f43f5e", // Rose-500 (Outer race impact defect)
    colorMuted: "rgba(244, 63, 94, 0.45)",
    bg: "rgba(244, 63, 94, 0.12)",
    border: "rgba(244, 63, 94, 0.4)",
    textClass: "text-rose-400",
    bgClass: "bg-rose-500/10",
    borderClass: "border-rose-500/30",
    dotClass: "bg-rose-500",
  },
  BPFI: {
    key: "BPFI",
    label: "BPFI",
    subLabel: "Inner Race",
    color: "#f97316", // Orange-500 (Inner race high-energy defect)
    colorMuted: "rgba(249, 115, 22, 0.45)",
    bg: "rgba(249, 115, 22, 0.12)",
    border: "rgba(249, 115, 22, 0.4)",
    textClass: "text-orange-400",
    bgClass: "bg-orange-500/10",
    borderClass: "border-orange-500/30",
    dotClass: "bg-orange-500",
  },
  BSF: {
    key: "BSF",
    label: "BSF",
    subLabel: "Ball Spin",
    color: "#06b6d4", // Cyan-500 (Rolling element spin defect)
    colorMuted: "rgba(6, 182, 212, 0.45)",
    bg: "rgba(6, 182, 212, 0.12)",
    border: "rgba(6, 182, 212, 0.4)",
    textClass: "text-cyan-400",
    bgClass: "bg-cyan-500/10",
    borderClass: "border-cyan-500/30",
    dotClass: "bg-cyan-500",
  },
  FTF: {
    key: "FTF",
    label: "FTF",
    subLabel: "Cage / Train",
    color: "#10b981", // Emerald-500 (Fundamental train cage defect)
    colorMuted: "rgba(16, 185, 129, 0.45)",
    bg: "rgba(16, 185, 129, 0.12)",
    border: "rgba(16, 185, 129, 0.4)",
    textClass: "text-emerald-400",
    bgClass: "bg-emerald-500/10",
    borderClass: "border-emerald-500/30",
    dotClass: "bg-emerald-500",
  },
} as const

// Flat, Minimalist Palette for Industrial Diagnostics
export const THEME = {
  accent: "#38bdf8", // Refined Ice Cyan (Luminous, crisp, eliminates dark-mode blue clutter)
  accentLight: "#0ea5e9", // Precision Sky-500 for light mode (airy, clean)
  baseline: "rgba(255, 255, 255, 0.65)", // Crisp semi-transparent white baseline graph curve (dark mode)
  baselineLight: "rgba(15, 23, 42, 0.55)", // Crisp slate baseline graph curve (light mode)
  dominant: "#f59e0b", // Amber-500 for Dominant Frequency / Harmonic Cursors (1X..10X)
}

// Premium, harmonious color palette for Tri-Axial (X, Y, Z) simultaneous spectrum overlay
export const AXIS_THEME = {
  x: {
    dark: "#fb7185", // Rose-400 (Vivid, luminous coral-rose)
    light: "#f43f5e", // Rose-500 (Soft, bright coral-rose, never harsh or bold)
    label: "X-Axis",
    bgDark: "rgba(251, 113, 133, 0.12)",
    bgLight: "rgba(244, 63, 94, 0.08)",
    borderDark: "rgba(251, 113, 133, 0.35)",
    borderLight: "rgba(244, 63, 94, 0.25)",
  },
  y: {
    dark: "#34d399", // Emerald-400 (Mint-emerald)
    light: "#10b981", // Emerald-500 (Fresh mint-emerald, avoids dark forest tone)
    label: "Y-Axis",
    bgDark: "rgba(52, 211, 153, 0.12)",
    bgLight: "rgba(16, 185, 129, 0.08)",
    borderDark: "rgba(52, 211, 153, 0.35)",
    borderLight: "rgba(16, 185, 129, 0.25)",
  },
  z: {
    dark: "#38bdf8", // Sky-400 (Crisp, vibrant azure)
    light: "#0ea5e9", // Sky-500 (Clean, luminous cyan-sky, avoids dark navy)
    label: "Z-Axis",
    bgDark: "rgba(56, 189, 248, 0.12)",
    bgLight: "rgba(14, 165, 233, 0.08)",
    borderDark: "rgba(56, 189, 248, 0.35)",
    borderLight: "rgba(14, 165, 233, 0.25)",
  },
} as const

/**
 * Calculates default Y-axis bounds for time-domain waveform:
 * Ensures a minimum scale of [-1.0, +1.0] g if signal values are within this range.
 * If peak values exceed this range, scales dynamically to fit the data with padding.
 */
export function computeTimeDomainYRange(
  data?: (number[] | null | undefined)[] | number[] | null,
  fallbackMin?: number | null,
  fallbackMax?: number | null
): [number, number] {
  let minY = Infinity
  let maxY = -Infinity

  if (Array.isArray(data) && data.length > 0) {
    if (typeof data[0] === "number") {
      const numArr = data as number[]
      for (let i = 0; i < numArr.length; i++) {
        const v = numArr[i]
        if (v < minY) minY = v
        if (v > maxY) maxY = v
      }
    } else {
      const multiArr = data as (number[] | null | undefined)[]
      for (let s = 1; s < multiArr.length; s++) {
        const arr = multiArr[s]
        if (arr && arr.length > 0) {
          for (let i = 0; i < arr.length; i++) {
            const v = arr[i]
            if (v < minY) minY = v
            if (v > maxY) maxY = v
          }
        }
      }
    }
  }

  if (!isFinite(minY) || !isFinite(maxY)) {
    if (
      fallbackMin != null &&
      fallbackMax != null &&
      isFinite(fallbackMin) &&
      isFinite(fallbackMax)
    ) {
      minY = fallbackMin
      maxY = fallbackMax
    }
  }

  if (isFinite(minY) && isFinite(maxY)) {
    const pad = Math.max(0.01, (maxY - minY) * 0.1)
    const paddedMin = minY - pad
    const paddedMax = maxY + pad
    // Minimum span of [-1.0, +1.0] g; expand if data exceeds
    return [Math.min(-1.0, paddedMin), Math.max(1.0, paddedMax)]
  }

  return [-1.0, 1.0]
}

export const getCheckpointTag = (cp: { trigger_type?: string | null; is_base?: boolean }) => {
  if (cp.is_base) {
    return {
      tag: "BAS",
      className:
        "bg-rose-50 text-rose-700 border-rose-200/90 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80",
      title: "Baseline Reference",
    }
  }
  const raw = (cp.trigger_type || "interval").toLowerCase().trim()
  if (raw === "idle" || raw === "threshold") {
    return {
      tag: "IDL",
      className:
        "bg-emerald-50 text-emerald-700 border-emerald-200/90 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80",
      title: "Idle State CT Threshold Trigger",
    }
  }
  if (raw === "manual") {
    return {
      tag: "MAN",
      className:
        "bg-purple-50 text-purple-700 border-purple-200/90 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/80",
      title: "Manual On-Demand Trigger",
    }
  }
  if (raw === "machining" || raw === "production" || raw === "cut") {
    return {
      tag: "CUT",
      className:
        "bg-amber-50 text-amber-700 border-amber-200/90 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/80",
      title: "Machining / Production Trigger",
    }
  }
  return {
    tag: "INT",
    className:
      "bg-sky-50 text-sky-700 border-sky-200/90 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/80",
    title: "Periodic Interval Capture",
  }
}

export const formatLiveElapsed = (sec: number): string => {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}
