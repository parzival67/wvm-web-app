/**
 * Shared DSP & Telemetry Processing Library for Vibration FFT Analysis
 * Used across Diagnostics and 3D Waterfall views.
 */

export type VibrationUnit = "accel" | "vel" | "disp"
export type SpectrumType = "fft" | "psd"
export type AmplitudeScale = "standard" | "peak" | "rms" | "pk-pk"

export interface ConvertFftParams {
  frequencies: number[]
  magnitudes: number[]
  sourceUnit?: string | null
  targetUnit?: VibrationUnit
  amplitudeScale?: AmplitudeScale
  spectrumType?: SpectrumType
  hpCutoffFreq?: number
  samplingRate?: number
  sampleCount?: number
  yScaleType?: "linear" | "log"
}

export interface PeakCandidate {
  freq: number
  amp: number
}

/**
 * Converts FFT magnitudes from any source unit (accel / vel / disp) to the target unit and scale.
 * 
 * Flow:
 * 1. Convert incoming magnitude from sourceUnit to canonical Acceleration g Peak (gPeak).
 * 2. Convert canonical gPeak to targetUnit and requested amplitudeScale (peak, rms, pk-pk).
 * 3. Apply High-pass / DC cutoff suppression.
 * 4. Apply PSD transformation if requested (rms^2 / deltaF).
 */
export function convertFftMagnitudes({
  frequencies,
  magnitudes,
  sourceUnit = "accel",
  targetUnit = "accel",
  amplitudeScale = "standard",
  spectrumType = "fft",
  hpCutoffFreq = 2.0,
  samplingRate = 26666.666,
  sampleCount = 8192,
  yScaleType = "linear",
}: ConvertFftParams): (number | null)[] {
  if (!magnitudes || magnitudes.length === 0) return []

  const sUnit = (sourceUnit || "accel").toLowerCase().trim()
  const tUnit = targetUnit.toLowerCase().trim() as VibrationUnit

  // Delta F for PSD calculation (Hz)
  const sr = samplingRate || 26666.666
  const sc = Math.max(16, sampleCount || 8192)
  const deltaF = Math.max(0.001, sr / sc)

  const effectiveHp = hpCutoffFreq != null && hpCutoffFreq > 0 ? hpCutoffFreq : 0

  const count = Math.min(frequencies.length, magnitudes.length)
  const output: (number | null)[] = new Array(count)

  for (let i = 0; i < count; i++) {
    const f = frequencies[i] ?? 0
    const mag = magnitudes[i] ?? 0
    const twoPiF = 2.0 * Math.PI * Math.max(f, 0.5)

    // 1. Convert incoming magnitude to canonical Acceleration g Peak
    let gPeak = mag
    if (sUnit === "vel" || sUnit === "velocity" || sUnit === "mm/s") {
      // Backend returns mm/s RMS -> vPeak = mag * sqrt(2)
      const vPeak = mag * Math.SQRT2
      gPeak = (vPeak * twoPiF) / 9806.65
    } else if (sUnit === "disp" || sUnit === "displacement" || sUnit === "um" || sUnit === "µm") {
      // Backend returns um pk-pk -> dPeak = mag / 2.0
      const dPeak = mag / 2.0
      gPeak = (dPeak * twoPiF * twoPiF) / (9806.65 * 1000.0)
    }

    // 2. Convert canonical gPeak into requested targetUnit and amplitudeScale
    let convertedMag = gPeak
    let rmsVal = gPeak / Math.SQRT2

    if (tUnit === "vel") {
      const vPeak = (gPeak * 9806.65) / twoPiF
      const vRms = vPeak / Math.SQRT2
      rmsVal = vRms
      if (amplitudeScale === "peak") {
        convertedMag = vPeak
      } else if (amplitudeScale === "pk-pk") {
        convertedMag = 2.0 * vPeak
      } else {
        convertedMag = vRms // standard for velocity is RMS
      }
    } else if (tUnit === "disp") {
      const dPeak = (gPeak * 9806.65 * 1000.0) / (twoPiF * twoPiF)
      const dRms = dPeak / Math.SQRT2
      rmsVal = dRms
      if (amplitudeScale === "peak") {
        convertedMag = dPeak
      } else if (amplitudeScale === "rms") {
        convertedMag = dRms
      } else {
        convertedMag = 2.0 * dPeak // standard for displacement is pk-pk
      }
    } else {
      // tUnit === "accel"
      const aPeak = gPeak
      const aRms = aPeak / Math.SQRT2
      rmsVal = aRms
      if (amplitudeScale === "rms") {
        convertedMag = aRms
      } else if (amplitudeScale === "pk-pk") {
        convertedMag = 2.0 * aPeak
      } else {
        convertedMag = aPeak // standard for accel is peak
      }
    }

    // 3. DC & High-Pass Suppression
    if (effectiveHp > 0 && f < effectiveHp) {
      convertedMag = 0
      rmsVal = 0
    }

    // 4. Power Spectral Density (PSD)
    let finalVal = convertedMag
    if (spectrumType === "psd") {
      finalVal = (rmsVal * rmsVal) / deltaF
    }

    // 5. Logarithmic filtering (null for non-positive)
    if (yScaleType === "log") {
      output[i] = finalVal > 0 && Number.isFinite(finalVal) ? finalVal : null
    } else {
      output[i] = finalVal
    }
  }

  return output
}

/**
 * Searches for top prominent spectral peaks with noise rejection and non-maximum suppression.
 */
export function findTopPeaks({
  frequencies,
  magnitudes,
  minFreq = 0,
  viewMin,
  viewMax,
  maxCount = 5,
  minSeparationHz,
}: {
  frequencies: number[]
  magnitudes: (number | null)[]
  minFreq?: number
  viewMin?: number
  viewMax?: number
  maxCount?: number
  minSeparationHz?: number
}): PeakCandidate[] {
  const len = Math.min(frequencies.length, magnitudes.length)
  if (len < 3) return []

  const f0 = frequencies[0] ?? 0
  const fn = frequencies[len - 1] ?? 10000
  const vMin = viewMin != null && viewMin > f0 ? viewMin : f0
  const vMax = viewMax != null && viewMax < fn ? viewMax : fn

  // Compute maximum in visible range to establish noise floor
  let maxVisibleAmp = 0
  for (let i = 0; i < len; i++) {
    const f = frequencies[i] ?? 0
    if (f >= vMin && f <= vMax) {
      const a = magnitudes[i] ?? 0
      if (a > maxVisibleAmp) maxVisibleAmp = a
    }
  }

  const noiseFloor = maxVisibleAmp * 0.02
  const avgDeltaF = len > 1 ? (fn - f0) / (len - 1) : 1.0
  const minSeparation = minSeparationHz != null ? minSeparationHz : Math.max(3.0 * avgDeltaF, 3.0)

  const candidates: PeakCandidate[] = []

  for (let i = 1; i < len - 1; i++) {
    const f = frequencies[i] ?? 0
    if (f < minFreq) continue
    if (f < vMin || f > vMax) continue

    const y = magnitudes[i] ?? 0
    if (y <= noiseFloor) continue

    const yPrev = magnitudes[i - 1] ?? 0
    const yNext = magnitudes[i + 1] ?? 0

    // Local peak condition
    if (y >= yPrev && y >= yNext && (y > yPrev || y > yNext)) {
      const yPrev2 = i >= 2 ? (magnitudes[i - 2] ?? 0) : yPrev
      const yNext2 = i < len - 2 ? (magnitudes[i + 2] ?? 0) : yNext
      if (y >= yPrev2 && y >= yNext2) {
        candidates.push({ freq: f, amp: y })
      }
    }
  }

  // Sort descending by amplitude
  candidates.sort((a, b) => b.amp - a.amp)

  // Non-maximum suppression with minimum frequency distance
  const selected: PeakCandidate[] = []
  for (const c of candidates) {
    if (selected.length >= maxCount) break
    const tooClose = selected.some((s) => Math.abs(s.freq - c.freq) < minSeparation)
    if (!tooClose) {
      selected.push(c)
    }
  }

  return selected
}

/**
 * Returns clean engineering unit string for display in axes and badges.
 */
export function formatFftUnitLabel(
  unit: VibrationUnit,
  spectrumType: SpectrumType = "fft",
  amplitudeScale: AmplitudeScale = "standard"
): string {
  if (spectrumType === "psd") {
    return unit === "vel" ? "(mm/s)²/Hz" : unit === "disp" ? "µm²/Hz" : "g²/Hz"
  }
  if (unit === "vel") {
    return amplitudeScale === "peak"
      ? "mm/s pk"
      : amplitudeScale === "pk-pk"
      ? "mm/s pk-pk"
      : "mm/s RMS"
  }
  if (unit === "disp") {
    return amplitudeScale === "peak"
      ? "µm pk"
      : amplitudeScale === "rms"
      ? "µm RMS"
      : "µm pk-pk"
  }
  return amplitudeScale === "rms"
    ? "g RMS"
    : amplitudeScale === "pk-pk"
    ? "g pk-pk"
    : "g pk"
}
