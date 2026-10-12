import React from "react"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Cpu } from "lucide-react"

export interface FftSettingsSectionProps {
  spectrumType: "fft" | "psd"
  onToggleSpectrumType: (mode: "fft" | "psd") => void
  windowFunction: string
  onChangeWindowFunction: (val: string) => void
  fftLines: number
  onChangeFftLines: (val: number) => void
  hpCutoffFreq: number
  onChangeHpCutoffFreq: (val: number) => void
  className?: string
}

export const FftSettingsSection: React.FC<FftSettingsSectionProps> = ({
  spectrumType,
  onToggleSpectrumType,
  windowFunction,
  onChangeWindowFunction,
  fftLines,
  onChangeFftLines,
  hpCutoffFreq,
  onChangeHpCutoffFreq,
  className = "",
}) => {
  return (
    <div className={`space-y-2 select-none ${className}`}>
      <div className="flex items-center gap-1.5 text-muted-foreground">
        <Cpu className="h-3.5 w-3.5 text-sky-400" />
        <span className="text-[10.5px] uppercase tracking-wider font-semibold text-muted-foreground block">
          FFT Settings &amp; Transform
        </span>
      </div>

      <div className="bg-muted/20 p-2 rounded border border-border/50 space-y-2">
        {/* Spectrum Mode */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">Spectrum Mode</span>
          <div className="flex items-center bg-background/80 p-0.5 rounded border border-border/70 text-xs w-[160px]">
            <button
              type="button"
              onClick={() => onToggleSpectrumType("fft")}
              className={`flex-1 py-0.5 rounded text-[10.5px] font-semibold text-center transition-all cursor-pointer ${
                spectrumType === "fft"
                  ? "bg-sky-500/20 text-sky-400 border border-sky-500/40 shadow-2xs"
                  : "text-muted-foreground hover:text-foreground border border-transparent"
              }`}
              title="Fast Fourier Transform Amplitude Spectrum"
            >
              FFT
            </button>
            <button
              type="button"
              onClick={() => onToggleSpectrumType("psd")}
              className={`flex-1 py-0.5 rounded text-[10.5px] font-semibold text-center transition-all cursor-pointer ${
                spectrumType === "psd"
                  ? "bg-sky-500/20 text-sky-400 border border-sky-500/40 shadow-2xs"
                  : "text-muted-foreground hover:text-foreground border border-transparent"
              }`}
              title="Power Spectral Density (Energy per unit bandwidth)"
            >
              PSD
            </button>
          </div>
        </div>

        {/* Window Function */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">Window</span>
          <Select value={windowFunction} onValueChange={onChangeWindowFunction}>
            <SelectTrigger className="h-6.5 w-[160px] text-[11px] bg-background/80 border-border/70 font-medium">
              <SelectValue placeholder="Window Function" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="hann" className="text-xs">Hann (Standard)</SelectItem>
              <SelectItem value="hamming" className="text-xs">Hamming</SelectItem>
              <SelectItem value="flattop" className="text-xs">Flat Top (Peak Amp)</SelectItem>
              <SelectItem value="blackman" className="text-xs">Blackman</SelectItem>
              <SelectItem value="rectangular" className="text-xs">Uniform (Rectangular)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Spectral Lines */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">FFT Lines</span>
          <Select value={String(fftLines)} onValueChange={(v) => onChangeFftLines(Number(v))}>
            <SelectTrigger className="h-6.5 w-[160px] text-[11px] bg-background/80 border-border/70 font-medium">
              <div className="grid grid-cols-[72px_1fr] items-center text-left w-full pr-1">
                <span className="text-foreground font-medium truncate">
                  {fftLines.toLocaleString()} L
                </span>
                <span className="text-[10px] text-muted-foreground text-right tabular-nums">
                  {[
                    { lines: 400, df: "25 Hz" },
                    { lines: 800, df: "12.5 Hz" },
                    { lines: 1600, df: "6.25 Hz" },
                    { lines: 2500, df: "4.00 Hz" },
                    { lines: 3200, df: "3.13 Hz" },
                    { lines: 6400, df: "1.56 Hz" },
                    { lines: 12800, df: "0.78 Hz" },
                    { lines: 20000, df: "0.50 Hz" },
                  ].find((opt) => opt.lines === fftLines)?.df || `${(10000 / fftLines).toFixed(1)} Hz`}
                </span>
              </div>
            </SelectTrigger>
            <SelectContent className="w-[200px]" align="end">
              {[
                { lines: 400, df: "25.0 Hz" },
                { lines: 800, df: "12.5 Hz" },
                { lines: 1600, df: "6.25 Hz" },
                { lines: 2500, df: "4.00 Hz" },
                { lines: 3200, df: "3.13 Hz" },
                { lines: 6400, df: "1.56 Hz" },
                { lines: 12800, df: "0.78 Hz" },
                { lines: 20000, df: "0.50 Hz" },
              ].map((opt) => (
                <SelectItem key={opt.lines} value={String(opt.lines)} className="text-xs py-1.5 cursor-pointer">
                  <div className="grid grid-cols-[82px_1fr] items-center gap-2 w-full">
                    <span className="font-medium text-foreground">
                      {opt.lines.toLocaleString()} Lines
                    </span>
                    <span className="text-[10.5px] text-muted-foreground text-right tabular-nums">
                      {opt.df}
                    </span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* DC / HP Cutoff */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">DC Cutoff</span>
          <Select value={String(hpCutoffFreq)} onValueChange={(v) => onChangeHpCutoffFreq(Number(v))}>
            <SelectTrigger className="h-6.5 w-[160px] text-[11px] bg-background/80 border-border/70 font-medium">
              <SelectValue placeholder="Cutoff" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0" className="text-xs">DC (0.0 Hz - Off)</SelectItem>
              <SelectItem value="1" className="text-xs">1.0 Hz</SelectItem>
              <SelectItem value="2" className="text-xs">2.0 Hz (Standard)</SelectItem>
              <SelectItem value="5" className="text-xs">5.0 Hz</SelectItem>
              <SelectItem value="10" className="text-xs">10.0 Hz</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  )
}
