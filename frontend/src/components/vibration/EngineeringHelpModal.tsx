import React, { useState, useMemo } from "react"
import katex from "katex"
import "katex/dist/katex.min.css"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import {
  Activity,
  BookOpen,
  ChevronRight,
  Cpu,
  Gauge,
  Layers,
  Search,
  Sliders,
  Sparkles,
  Table as TableIcon,
  Waves,
} from "lucide-react"

interface EngineeringHelpModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultSection?: string
}

// KaTeX Math Component with native mathematical typesetting and high contrast
const MathBlock: React.FC<{
  math: string
  block?: boolean
  className?: string
}> = ({ math, block = false, className = "" }) => {
  const html = useMemo(() => {
    try {
      return katex.renderToString(math, {
        displayMode: block,
        throwOnError: false,
      })
    } catch {
      return math
    }
  }, [math, block])

  return (
    <span
      className={`${
        block
          ? "block my-2 text-center overflow-x-auto py-2 px-3 bg-neutral-100/80 dark:bg-[#111114] border border-neutral-200/90 dark:border-neutral-800 rounded-md text-[13px] leading-relaxed select-text [font-family:KaTeX_Main,Times_New_Roman,serif]"
          : "inline-block align-middle mx-0.5 text-[12px] select-text [font-family:KaTeX_Main,Times_New_Roman,serif]"
      } text-neutral-900 dark:text-neutral-100 ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

interface NavSectionItem {
  id: string
  title: string
  category: string
}

const NAV_ITEMS: NavSectionItem[] = [
  { id: "all-pdm-metrics", title: "Complete PdM Metrics Master Table", category: "Master Directory" },
  { id: "spectral-vs-peak", title: "Spectral vs. Peak Superposition", category: "Signal Dynamics" },
  { id: "rms-energy", title: "RMS & Energy Equivalence", category: "Signal Dynamics" },
  { id: "dc-bias-ac", title: "Zero-Mean AC Vibration & Bias", category: "Signal Dynamics" },
  { id: "iso-10816-std", title: "ISO 10816-3 Severity Standards", category: "Fleet & Standards" },
  { id: "vel-vs-accel", title: "Velocity RMS vs. Acceleration RMS", category: "Fleet & Standards" },
  { id: "time-metrics", title: "Time-Domain Statistical Metrics", category: "Mathematical Specifications" },
  { id: "fft-windowing", title: "FFT Windowing & Coherent Gain", category: "Mathematical Specifications" },
  { id: "spectral-integration", title: "Spectral Integration (A → V → D)", category: "Mathematical Specifications" },
  { id: "psd-density", title: "Power Spectral Density (PSD)", category: "Mathematical Specifications" },
  { id: "bearing-kinematics", title: "Bearing Defect Kinematics", category: "Mathematical Specifications" },
  { id: "fault-matrix", title: "Machinery Fault Diagnostic Matrix", category: "Diagnostics & Failure Modes" },
  { id: "crest-kurtosis", title: "Crest Factor & Kurtosis Trending", category: "Diagnostics & Failure Modes" },
]

interface MasterMetric {
  name: string
  symbol: string
  unit: string
  category: "time" | "spectral" | "kinematic"
  formula: string
  purpose: string
  alert: string
}

const MASTER_METRICS: MasterMetric[] = [
  {
    name: "Velocity RMS",
    symbol: "v_{\\text{rms}}",
    unit: "mm/s",
    category: "spectral",
    formula: "v_{\\text{rms}} = \\sqrt{\\frac{1}{N}\\sum v_i^2}",
    purpose: "Broadband destructive fatigue (10–1,000 Hz) from unbalance, misalignment & looseness.",
    alert: "ISO Zone A ≤ 1.4 · Zone C/D > 2.8 mm/s",
  },
  {
    name: "Acceleration RMS",
    symbol: "a_{\\text{rms}}",
    unit: "g",
    category: "time",
    formula: "a_{\\text{rms}} = \\sqrt{\\frac{1}{N}\\sum (a_i - \\bar{a})^2}",
    purpose: "High-frequency continuous friction energy: rolling bearings, gear mesh, cavitation.",
    alert: "Nominal < 1.0 g · Alert > 2.5 g",
  },
  {
    name: "Peak Acceleration",
    symbol: "a_{\\text{pk}}",
    unit: "g pk",
    category: "time",
    formula: "a_{\\text{pk}} = \\max_i |a_i - \\bar{a}|",
    purpose: "Instantaneous extreme crest excursion; detects transient mechanical shock impacts & rubs.",
    alert: "Nominal < 2.5 g · Trip > 4.5 g",
  },
  {
    name: "Displacement P-P",
    symbol: "d_{\\text{p-p}}",
    unit: "μm pk-pk",
    category: "time",
    formula: "d_{\\text{p-p}} = d_{\\max} - d_{\\min}",
    purpose: "Total physical motion envelope; critical for hydrodynamic sleeve & journal bearing clearances.",
    alert: "Nominal < 25 μm · Alert > 75 μm",
  },
  {
    name: "Crest Factor",
    symbol: "CF",
    unit: "ratio",
    category: "time",
    formula: "CF = \\frac{a_{\\text{pk}}}{a_{\\text{rms}}}",
    purpose: "Impulsiveness metric; spikes rapidly during Stage 1–2 bearing raceway spalling.",
    alert: "Sine: 1.41 · Defect > 3.5–5.0",
  },
  {
    name: "Kurtosis",
    symbol: "\\text{Kurt}",
    unit: "factor",
    category: "time",
    formula: "\\frac{\\mu_4}{\\sigma^4} = \\frac{1}{N}\\sum\\left(\\frac{a_i-\\bar{a}}{\\sigma}\\right)^4",
    purpose: "Waveform distribution tailedness; isolates sharp micro-impacts before overall RMS rises.",
    alert: "Gaussian: 3.0 · Alert > 4.0",
  },
  {
    name: "Skewness",
    symbol: "\\text{Skew}",
    unit: "factor",
    category: "time",
    formula: "\\frac{1}{N}\\sum\\left(\\frac{a_i-\\bar{a}}{\\sigma}\\right)^3",
    purpose: "Waveform asymmetry around equilibrium; indicates single-sided rotor rubs & tooth cracks.",
    alert: "Symmetric: 0.0 · |Skew| > 0.5",
  },
  {
    name: "Shape Factor",
    symbol: "SF",
    unit: "ratio",
    category: "time",
    formula: "SF = \\frac{a_{\\text{rms}}}{\\frac{1}{N}\\sum |a_i|}",
    purpose: "Wave deformation metric sensitive to non-linear harmonic distortion independent of sensor gain.",
    alert: "Pure Sine: 1.11 · Distorted > 1.4",
  },
  {
    name: "Impulse Factor",
    symbol: "IF",
    unit: "ratio",
    category: "time",
    formula: "IF = \\frac{a_{\\text{pk}}}{\\frac{1}{N}\\sum |a_i|}",
    purpose: "High sensitivity for discrete transient impact spikes against quiet operational baselines.",
    alert: "Nominal: 1.5–3.0 · Impacts > 4.5",
  },
  {
    name: "Margin Factor",
    symbol: "MF",
    unit: "ratio",
    category: "time",
    formula: "MF = \\frac{a_{\\text{pk}}}{\\left(\\frac{1}{N}\\sum\\sqrt{|a_i|}\\right)^2}",
    purpose: "Square-root weighted impulse ratio; early indicator of gear tooth flank micro-cracking.",
    alert: "Nominal: 2.0–4.0 · Alert > 6.0",
  },
  {
    name: "Clearance Factor",
    symbol: "CLF",
    unit: "ratio",
    category: "time",
    formula: "CLF = \\frac{a_{\\text{pk}}}{\\left(\\frac{1}{N}\\sum\\sqrt{|x_i|}\\right)^2}",
    purpose: "Detects fit degradation, loose guides, and rattling in mechanical bushings.",
    alert: "Nominal: 1.5–3.5 · Wear > 5.0",
  },
  {
    name: "1X Fundamental",
    symbol: "f_{\\text{rot}}",
    unit: "Hz",
    category: "spectral",
    formula: "f_{\\text{rot}} = \\frac{\\text{RPM}}{60}",
    purpose: "Shaft rotational speed; primary hallmark of unbalance, shaft bow, or eccentric sheaves.",
    alert: "Trend baseline · Alert > 2.0×",
  },
  {
    name: "2X Harmonic",
    symbol: "2X",
    unit: "Hz",
    category: "spectral",
    formula: "2 \\times f_{\\text{rot}}",
    purpose: "Hallmark signature of angular/parallel coupling misalignment or cocked bearing seats.",
    alert: "Nominal < 0.5X · Misaligned ≥ 1.0X",
  },
  {
    name: "Subharmonics",
    symbol: "f_{\\text{sub}}",
    unit: "Hz",
    category: "spectral",
    formula: "0.42\\text{–}0.48 \\times f_{\\text{rot}}",
    purpose: "Hydrodynamic oil whirl/whip in sleeve bearings; loose foundation pedestals.",
    alert: "Must be absent · Any peak requires check",
  },
  {
    name: "Total Harmonic Distortion",
    symbol: "\\text{THD}",
    unit: "%",
    category: "spectral",
    formula: "\\text{THD} = \\frac{\\sqrt{\\sum_{k=2}^M A_k^2}}{A_1}",
    purpose: "Higher harmonic power ratio relative to 1X fundamental; quantifies mechanical looseness.",
    alert: "Nominal < 15% · Looseness > 35%",
  },
  {
    name: "Power Spectral Density",
    symbol: "\\text{PSD}",
    unit: "\\text{g}^2/\\text{Hz}",
    category: "spectral",
    formula: "\\text{PSD} = \\frac{|X(f)|^2}{f_s \\sum w_i^2}",
    purpose: "Bin-normalized spectral density invariant to FFT resolution; monitors broadband flow turbulence.",
    alert: "Floor lift > 6 dB",
  },
  {
    name: "Outer Race Defect",
    symbol: "\\text{BPFO}",
    unit: "Hz",
    category: "kinematic",
    formula: "\\text{BPFO} = \\frac{N_b}{2}f_{\\text{rot}}\\left(1-\\frac{d}{D}\\cos\\alpha\\right)",
    purpose: "Ball pass rate across stationary outer raceway; non-synchronous repeating impact harmonics.",
    alert: "In noise floor · Emergence alarm",
  },
  {
    name: "Inner Race Defect",
    symbol: "\\text{BPFI}",
    unit: "Hz",
    category: "kinematic",
    formula: "\\text{BPFI} = \\frac{N_b}{2}f_{\\text{rot}}\\left(1+\\frac{d}{D}\\cos\\alpha\\right)",
    purpose: "Ball pass rate across rotating inner ring; flanked by 1X running speed sidebands.",
    alert: "In noise floor · 1X sideband rise",
  },
  {
    name: "Ball Spin Defect",
    symbol: "\\text{BSF}",
    unit: "Hz",
    category: "kinematic",
    formula: "\\text{BSF} = \\frac{D}{2d}f_{\\text{rot}}\\left[1-\\left(\\frac{d}{D}\\cos\\alpha\\right)^2\\right]",
    purpose: "Damaged rolling element; elevates 2X BSF harmonic line modulated by cage frequency sidebands.",
    alert: "In noise floor · 2X BSF line",
  },
  {
    name: "Cage / Retainer Defect",
    symbol: "\\text{FTF}",
    unit: "Hz",
    category: "kinematic",
    formula: "\\text{FTF} = \\frac{1}{2}f_{\\text{rot}}\\left(1-\\frac{d}{D}\\cos\\alpha\\right)",
    purpose: "Orbital speed of separator cage (< 0.5X); indicates cracked cage pockets or ball skidding.",
    alert: "Must be absent · Any line",
  },
  {
    name: "Gear Mesh Frequency",
    symbol: "\\text{GMF}",
    unit: "Hz",
    category: "kinematic",
    formula: "\\text{GMF} = N_{\\text{teeth}} \\times f_{\\text{rot}}",
    purpose: "Tooth engagement rate; rotational sidebands indicate gear wear, pitch errors, or backlash.",
    alert: "Baseline · Sidebands > 10 dB",
  },
  {
    name: "Blade Pass Frequency",
    symbol: "\\text{BPF}",
    unit: "Hz",
    category: "kinematic",
    formula: "\\text{BPF} = N_{\\text{vanes}} \\times f_{\\text{rot}}",
    purpose: "Impeller vanes passing cutwater/diffusers; detects hydraulic cavitation and flow surges.",
    alert: "Baseline · Cavitation floor lift",
  },
]

export const EngineeringHelpModal: React.FC<EngineeringHelpModalProps> = ({
  open,
  onOpenChange,
  defaultSection = "all-pdm-metrics",
}) => {
  const [activeSection, setActiveSection] = useState<string>(defaultSection)
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [tableCategory, setTableCategory] = useState<"all" | "time" | "spectral" | "kinematic">("all")

  const displayedMetrics = useMemo(() => {
    if (tableCategory === "all") return MASTER_METRICS
    return MASTER_METRICS.filter((m) => m.category === tableCategory)
  }, [tableCategory])

  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) return NAV_ITEMS
    const q = searchQuery.toLowerCase()
    return NAV_ITEMS.filter(
      (item) => item.title.toLowerCase().includes(q) || item.category.toLowerCase().includes(q)
    )
  }, [searchQuery])

  // Group items by category
  const categories = useMemo(() => {
    const map = new Map<string, NavSectionItem[]>()
    for (const item of filteredItems) {
      if (!map.has(item.category)) {
        map.set(item.category, [])
      }
      map.get(item.category)!.push(item)
    }
    return Array.from(map.entries())
  }, [filteredItems])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl w-[94vw] h-[86vh] max-h-[860px] p-0 flex flex-col overflow-hidden bg-white dark:bg-[#0a0a0c] border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 rounded-lg shadow-2xl font-['Noto_Sans',sans-serif]">
        {/* Minimal Clean Header without Theme Toggle */}
        <DialogHeader className="h-12 px-4 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#121215] flex flex-row items-center justify-between shrink-0 select-none">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-neutral-600 dark:text-neutral-400" />
            <DialogTitle className="text-xs font-semibold tracking-wide text-neutral-900 dark:text-neutral-100 uppercase font-['Noto_Sans',sans-serif]">
              Vibration Engineering Reference Manual
            </DialogTitle>
            <span className="text-[10px] font-['Noto_Sans_Mono',monospace] text-neutral-600 dark:text-neutral-400 bg-neutral-200/80 dark:bg-neutral-800/80 px-1.5 py-0.5 rounded border border-neutral-300 dark:border-neutral-700/60 ml-1">
              ISO 10816-3 & DSP Core
            </span>
          </div>
          <DialogDescription className="sr-only">
            Engineering reference documentation on vibration signal processing, PdM metrics, ISO 10816 severity standards, and bearing defect kinematics.
          </DialogDescription>
        </DialogHeader>

        {/* Modal Split View: Internal Sidebar + Content Viewer */}
        <div className="flex-1 min-h-0 flex flex-row overflow-hidden font-['Noto_Sans',sans-serif]">
          {/* Left Navigation Sidebar */}
          <aside className="w-60 sm:w-64 border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-[#0f0f12] flex flex-col shrink-0 select-none">
            {/* Search Filter */}
            <div className="p-2.5 border-b border-neutral-200 dark:border-neutral-800">
              <div className="relative flex items-center">
                <Search className="absolute left-2 h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Filter reference topics..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-7 pl-7 pr-2 text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded text-neutral-900 dark:text-neutral-200 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-neutral-400 dark:focus:border-neutral-600 transition-colors font-['Noto_Sans',sans-serif]"
                />
              </div>
            </div>

            {/* Sidebar Section List */}
            <nav className="flex-1 overflow-y-auto p-2 space-y-3 font-['Noto_Sans',sans-serif]">
              {categories.map(([category, items]) => (
                <div key={category} className="space-y-0.5">
                  <div className="text-[10px] uppercase font-bold tracking-wider text-neutral-500 dark:text-neutral-400 px-2 py-1">
                    {category}
                  </div>
                  {items.map((item) => {
                    const isActive = activeSection === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveSection(item.id)}
                        className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-xs transition-colors text-left cursor-pointer font-['Noto_Sans',sans-serif] ${
                          isActive
                            ? "bg-neutral-200/90 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 font-semibold"
                            : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800/40 hover:text-neutral-900 dark:hover:text-neutral-200"
                        }`}
                      >
                        <span className="truncate">{item.title}</span>
                        {isActive && <ChevronRight className="h-3 w-3 text-neutral-600 dark:text-neutral-400 shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              ))}
            </nav>
          </aside>

          {/* Right Main Content Viewer */}
          <main className="flex-1 overflow-y-auto p-6 space-y-8 bg-neutral-50/30 dark:bg-[#0c0c0e] text-neutral-800 dark:text-neutral-300 font-['Noto_Sans',sans-serif] text-xs leading-relaxed">
            {(activeSection === "all-pdm-metrics" || !activeSection) && (
              <section className="space-y-3.5 font-['Noto_Sans',sans-serif]">
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <TableIcon className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                    Predictive Maintenance (PdM) Metrics Directory
                  </h2>
                  <p className="text-neutral-500 dark:text-neutral-400 mt-0.5 text-xs">
                    Concise reference of primary vibration condition indicators, mathematical expressions, and diagnostic thresholds.
                  </p>
                </div>

                {/* Filter Pills & Universal Notation Bar */}
                <div className="flex flex-col gap-2.5">
                  {/* Category Filter Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTableCategory("all")}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        tableCategory === "all"
                          ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 font-semibold"
                          : "bg-neutral-100 dark:bg-neutral-800/80 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
                      }`}
                    >
                      All Metrics ({MASTER_METRICS.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableCategory("time")}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        tableCategory === "time"
                          ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 font-semibold"
                          : "bg-neutral-100 dark:bg-neutral-800/80 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
                      }`}
                    >
                      Time-Domain ({MASTER_METRICS.filter((m) => m.category === "time").length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableCategory("spectral")}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        tableCategory === "spectral"
                          ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 font-semibold"
                          : "bg-neutral-100 dark:bg-neutral-800/80 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
                      }`}
                    >
                      Spectral & Orders ({MASTER_METRICS.filter((m) => m.category === "spectral").length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableCategory("kinematic")}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        tableCategory === "kinematic"
                          ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 font-semibold"
                          : "bg-neutral-100 dark:bg-neutral-800/80 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
                      }`}
                    >
                      Bearings & Kinematics ({MASTER_METRICS.filter((m) => m.category === "kinematic").length})
                    </button>
                  </div>

                  {/* Universal Notation Legend */}
                  <div className="py-2 px-3 rounded bg-neutral-100/50 dark:bg-[#131316] border border-neutral-200/70 dark:border-neutral-800/70">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-1 text-[10.5px] text-neutral-600 dark:text-neutral-400">
                      <div><MathBlock math="x_i, v_i, a_i" />: discrete samples</div>
                      <div><MathBlock math="\mu, \bar{a}" />: DC offset bias</div>
                      <div><MathBlock math="\sigma" />: standard deviation (<MathBlock math="\text{RMS}_{\text{AC}}" />)</div>
                      <div><MathBlock math="N" />: sample buffer size</div>
                      <div><MathBlock math="a_{\text{pk}}, a_{\text{rms}}" />: peak & RMS</div>
                      <div><MathBlock math="f_{\text{rot}}" />: shaft speed (<MathBlock math="\frac{\text{RPM}}{60}" />)</div>
                      <div><MathBlock math="N_b, d, D, \alpha" />: bearing geometry</div>
                      <div><MathBlock math="N_t, N_v" />: teeth & vanes</div>
                    </div>
                  </div>
                </div>

                {/* Minimal Concise Reference Table */}
                <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#121215] overflow-hidden shadow-2xs">
                  <div className="overflow-x-auto">
                    <table className="min-w-[680px] w-full text-left text-xs border-collapse font-['Noto_Sans',sans-serif]">
                      <thead className="bg-neutral-100/80 dark:bg-[#18181c] text-neutral-600 dark:text-neutral-400 text-[10px] uppercase font-semibold border-b border-neutral-200 dark:border-neutral-800">
                        <tr>
                          <th className="py-2.5 px-3.5 w-[25%]">Metric & Category</th>
                          <th className="py-2.5 px-3.5 w-[27%]">Formula</th>
                          <th className="py-2.5 px-3.5 w-[33%]">Diagnostic Objective</th>
                          <th className="py-2.5 px-3.5 w-[15%]">Nominal / Alert</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200/70 dark:divide-neutral-800/60">
                        {displayedMetrics.map((m) => (
                          <tr key={m.name} className="hover:bg-neutral-50/60 dark:hover:bg-neutral-900/30 transition-colors">
                            <td className="py-2.5 px-3.5 align-middle">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-neutral-900 dark:text-neutral-100 text-xs">
                                  {m.name}
                                </span>
                                <MathBlock math={`(${m.symbol})`} className="text-neutral-700 dark:text-neutral-300 font-medium" />
                              </div>
                              <span className="inline-block mt-0.5 text-[9.5px] font-['Noto_Sans_Mono',monospace] text-neutral-500 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800/60 px-1.5 py-0.5 rounded border border-neutral-200/70 dark:border-neutral-800">
                                {m.unit}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5 align-middle">
                              <MathBlock math={m.formula} />
                            </td>
                            <td className="py-2.5 px-3.5 align-middle text-neutral-700 dark:text-neutral-300 text-[11px] leading-snug">
                              {m.purpose}
                            </td>
                            <td className="py-2.5 px-3.5 align-middle font-['Noto_Sans_Mono',monospace] text-[10.5px] text-neutral-700 dark:text-neutral-300">
                              {m.alert}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 1. SPECTRAL DECOMPOSITION VS. PEAK SUPERPOSITION                      */}
            {/* ===================================================================== */}
            {(activeSection === "spectral-vs-peak" || !activeSection) && (
              <section className="space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                    Spectral Decomposition vs. Time-Domain Peak Superposition
                  </h2>
                  <p className="text-neutral-600 dark:text-neutral-400 mt-1">
                    Relationship between discrete Fourier spectral line amplitudes and composite time-series peak excursions.
                  </p>
                </div>

                <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] p-4 space-y-3.5 shadow-2xs">
                  <div className="space-y-2">
                    <p>
                      In vibration analysis, the Fast Fourier Transform (FFT) performs <strong>orthogonal spectral decomposition</strong>, separating a continuous physical signal into discrete sinusoidal components. Each peak in an FFT spectrum represents exclusively the amplitude (<MathBlock math="A_k" />) of a single isolated frequency bin.
                    </p>
                    <p>
                      Conversely, the time-domain waveform (<MathBlock math="x(t)" />) is the physical <strong>instantaneous superposition</strong> of all constituent harmonics and phases occurring simultaneously:
                    </p>
                  </div>

                  <div className="rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 p-3 space-y-2">
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-['Noto_Sans_Mono',monospace]">
                      Time-Domain Superposition Equation:
                    </div>
                    <MathBlock
                      block
                      math="x(t) = \sum_{k=1}^{M} A_k \cos(2\pi f_k t + \phi_k)"
                    />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 space-y-0.5 border-t border-neutral-200/60 dark:border-neutral-800/60 pt-2 font-['Noto_Sans',sans-serif]">
                      <div><MathBlock math="x(t)" />: instantaneous vibration acceleration at time <MathBlock math="t" /></div>
                      <div><MathBlock math="A_k" />: 0-to-peak amplitude of the <MathBlock math="k" />-th harmonic (g pk)</div>
                      <div><MathBlock math="f_k" />: frequency of the <MathBlock math="k" />-th spectral tone in Hertz (Hz)</div>
                      <div><MathBlock math="\phi_k" />: initial phase angle of harmonic <MathBlock math="k" /> (radians)</div>
                      <div><MathBlock math="M" />: total number of constituent spectral components</div>
                    </div>
                  </div>

                  <div className="rounded bg-neutral-100/60 dark:bg-neutral-900/40 border border-neutral-200/80 dark:border-neutral-800/80 p-3 space-y-1.5">
                    <div className="font-semibold text-neutral-900 dark:text-neutral-100 text-xs">
                      Intuitive Analogy: The Acoustic Musical Chord
                    </div>
                    <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
                      Consider five musicians playing an orchestral chord simultaneously. An audio spectrum analyzer isolates each note separately (e.g., Note 1 at 1.0 Pa, Note 2 at 0.6 Pa, Note 3 at 0.4 Pa). However, when listening in the room, the acoustic sound pressure waves interfere constructively at points where wave crests align, producing an instantaneous composite sound pressure peak reaching over 2.0 Pa.
                      <br />
                      In mechanical vibration, individual harmonic components (unbalance at 1X, misalignment at 2X, blade pass at 10X) sum together in the physical structure, yielding a true instantaneous peak that exceeds any single spectral component.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs">
                      Numerical Synthesis Example (5-Tone Industrial Vibration Signal):
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left font-['Noto_Sans_Mono',monospace] text-[11px] border border-neutral-200 dark:border-neutral-800">
                        <thead className="bg-neutral-100 dark:bg-[#18181c] text-neutral-600 dark:text-neutral-400 text-[10px] uppercase font-['Noto_Sans',sans-serif]">
                          <tr>
                            <th className="py-1 px-2.5 border-b border-neutral-200 dark:border-neutral-800">Harmonic Component</th>
                            <th className="py-1 px-2.5 border-b border-neutral-200 dark:border-neutral-800">Frequency (f)</th>
                            <th className="py-1 px-2.5 border-b border-neutral-200 dark:border-neutral-800">Spectral Peak (A_k)</th>
                            <th className="py-1 px-2.5 border-b border-neutral-200 dark:border-neutral-800">Power (A_k² / 2)</th>
                            <th className="py-1 px-2.5 border-b border-neutral-200 dark:border-neutral-800 font-['Noto_Sans',sans-serif]">Spectral Role</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800/80">
                          <tr>
                            <td className="py-1 px-2.5 text-neutral-900 dark:text-neutral-200 font-semibold">Tone 1 (Fundamental)</td>
                            <td className="py-1 px-2.5">25.0 Hz</td>
                            <td className="py-1 px-2.5 text-neutral-900 dark:text-neutral-100 font-bold">1.000 g pk</td>
                            <td className="py-1 px-2.5 text-neutral-600 dark:text-neutral-400">0.5000 g²</td>
                            <td className="py-1 px-2.5 text-neutral-600 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">Primary dominant line in FFT</td>
                          </tr>
                          <tr>
                            <td className="py-1 px-2.5 text-neutral-900 dark:text-neutral-200 font-semibold">Tone 2</td>
                            <td className="py-1 px-2.5">150.0 Hz</td>
                            <td className="py-1 px-2.5">0.600 g pk</td>
                            <td className="py-1 px-2.5 text-neutral-600 dark:text-neutral-400">0.1800 g²</td>
                            <td className="py-1 px-2.5 text-neutral-600 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">Secondary harmonic peak</td>
                          </tr>
                          <tr>
                            <td className="py-1 px-2.5 text-neutral-900 dark:text-neutral-200 font-semibold">Tone 3</td>
                            <td className="py-1 px-2.5">1,000.0 Hz</td>
                            <td className="py-1 px-2.5">0.400 g pk</td>
                            <td className="py-1 px-2.5 text-neutral-600 dark:text-neutral-400">0.0800 g²</td>
                            <td className="py-1 px-2.5 text-neutral-600 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">Mid-frequency blade/gear mesh line</td>
                          </tr>
                          <tr>
                            <td className="py-1 px-2.5 text-neutral-900 dark:text-neutral-200 font-semibold">Tone 4</td>
                            <td className="py-1 px-2.5">4,500.0 Hz</td>
                            <td className="py-1 px-2.5">0.250 g pk</td>
                            <td className="py-1 px-2.5 text-neutral-600 dark:text-neutral-400">0.0313 g²</td>
                            <td className="py-1 px-2.5 text-neutral-600 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">High-frequency structural resonance</td>
                          </tr>
                          <tr>
                            <td className="py-1 px-2.5 text-neutral-900 dark:text-neutral-200 font-semibold">Tone 5</td>
                            <td className="py-1 px-2.5">10,000.0 Hz</td>
                            <td className="py-1 px-2.5">0.150 g pk</td>
                            <td className="py-1 px-2.5 text-neutral-600 dark:text-neutral-400">0.0113 g²</td>
                            <td className="py-1 px-2.5 text-neutral-600 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">Ultrasonic impact component</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <p className="text-neutral-600 dark:text-neutral-400">
                      When all five tones align in positive phase, the theoretical upper bound on peak acceleration is:
                    </p>
                    <div className="rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 p-3 text-center space-y-1">
                      <MathBlock
                        block
                        math="\text{Peak}_{\text{max}} \le \sum_{k=1}^{5} A_k = 1.00 + 0.60 + 0.40 + 0.25 + 0.15 = 2.40\text{ g}"
                      />
                      <MathBlock
                        block
                        math="\text{Measured True Peak} = \max_n |x[n] - \bar{x}| = \mathbf{2.1809\text{ g}} \quad (\approx 2.18\text{ g to } 2.2\text{ g})"
                      />
                      <MathBlock
                        block
                        math="\text{Peak-to-Peak (P2P)} = \max(x[n]) - \min(x[n]) = \mathbf{4.3615\text{ g}}"
                      />
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 2. RMS COMPUTATION & PARSEVAL'S THEOREM                                */}
            {/* ===================================================================== */}
            {(activeSection === "rms-energy" || !activeSection) && (
              <section className="space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <Activity className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                    Root Mean Square (RMS) & Energy Conservation
                  </h2>
                  <p className="text-neutral-600 dark:text-neutral-400 mt-1">
                    Continuous destructive energy evaluation, Parseval's theorem, and relationship to peak metrics.
                  </p>
                </div>

                <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] p-4 space-y-3.5 shadow-2xs">
                  <div className="space-y-1.5">
                    <p className="text-neutral-800 dark:text-neutral-300">
                      While Peak acceleration captures transient mechanical shocks and clearances, <strong>RMS evaluates continuous fatigue energy</strong>.
                    </p>
                    <div className="rounded bg-neutral-100/60 dark:bg-neutral-900/40 border border-neutral-200/80 dark:border-neutral-800/80 p-3 space-y-1">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-100 text-xs">
                        Intuitive Analogy: Electrical Heating Equivalence
                      </div>
                      <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
                        In electrical engineering, an alternating AC voltage of 1.414 V Peak generates the exact same heating dissipation in a resistor as a steady 1.0 V DC current. Similarly, an AC vibration signal with peak excursions oscillating between +2.18 g and -2.18 g produces the continuous structural wear and heat of an equivalent 0.8958 g steady vibration.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200">1. Time-Domain Formulation:</div>
                    <MathBlock
                      block
                      math="\text{RMS} = \sqrt{\frac{1}{N}\sum_{n=1}^{N} \big(x[n] - \bar{x}\big)^2}"
                    />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 space-y-0.5 font-['Noto_Sans',sans-serif]">
                      <div><MathBlock math="x[n]" />: discrete sampled amplitude at time index <MathBlock math="n" /></div>
                      <div><MathBlock math="\bar{x}" />: mean DC offset bias across acquisition window (<MathBlock math="\bar{x} = \frac{1}{N}\sum_{n=1}^{N} x[n]" />)</div>
                      <div><MathBlock math="N" />: total number of discrete digitized samples in the window</div>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200">2. Frequency-Domain Equivalence (Parseval’s Theorem):</div>
                    <p className="text-neutral-600 dark:text-neutral-400">
                      By Parseval’s energy conservation theorem, the total energy of a discrete signal in the time domain is strictly identical to the integrated spectral power across all frequency bins:
                    </p>
                    <MathBlock
                      block
                      math="P_{\text{total}} = \sum_{k=1}^{M} \frac{A_k^2}{2} = \frac{1.0^2 + 0.6^2 + 0.4^2 + 0.25^2 + 0.15^2}{2} = 0.8025\text{ g}^2"
                    />
                    <MathBlock
                      block
                      math="\text{Total System RMS} = \sqrt{P_{\text{total}}} = \sqrt{0.8025} = \mathbf{0.89582\text{ g}}"
                    />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 space-y-0.5 font-['Noto_Sans',sans-serif]">
                      <div><MathBlock math="P_{\text{total}}" />: total average vibration power (mean square acceleration in <MathBlock math="\text{g}^2" />)</div>
                      <div><MathBlock math="A_k" />: peak amplitude of discrete harmonic tone <MathBlock math="k" /> (g pk)</div>
                      <div><MathBlock math="A_k^2 / 2" />: continuous average power delivered by sinusoid <MathBlock math="k" /></div>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200">3. Crest Factor (CF):</div>
                    <MathBlock
                      block
                      math="CF = \frac{\text{True Peak}}{\text{RMS}} = \frac{2.1809\text{ g}}{0.8958\text{ g}} = \mathbf{2.4345 \approx 2.44}"
                    />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">
                      <MathBlock math="\text{True Peak}" />: extreme instantaneous crest excursion, <MathBlock math="\text{RMS}" />: continuous fatigue energy
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 3. ZERO-MEAN AC DYNAMICS & OFFSET BIAS                                */}
            {/* ===================================================================== */}
            {(activeSection === "dc-bias-ac" || !activeSection) && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                  Zero-Mean AC Vibration Dynamics vs. DC Offset Bias
                </h2>

                <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] p-4 space-y-3 shadow-2xs">
                  <p className="text-neutral-800 dark:text-neutral-300">
                    Industrial piezoelectric and MEMS accelerometers measuring machinery vibration operate on AC dynamics.
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="p-3 rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 space-y-1">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs">Arithmetic Mean (DC Bias):</div>
                      <MathBlock block math="\mu = \frac{1}{N}\sum_{n=1}^{N} x[n] \approx 0.000\text{ g}" />
                      <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                        Because vibration oscillates symmetrically around its resting equilibrium, the arithmetic mean of an AC vibration signal is approximately zero once sensor DC bias is removed.
                      </p>
                    </div>

                    <div className="p-3 rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 space-y-1">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs">Root Mean Square (AC Energy):</div>
                      <MathBlock block math="\text{RMS} = \sqrt{\frac{1}{N}\sum_{n=1}^{N}(x[n] - \mu)^2}" />
                      <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                        Measures the quadratic mean of alternating vibrations. Values previously referenced as "Mean" in older capture interfaces represented the AC RMS metric.
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 4. ISO 10816-3 MACHINERY SEVERITY STANDARDS                           */}
            {/* ===================================================================== */}
            {(activeSection === "iso-10816-std" || !activeSection) && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Gauge className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                  ISO 10816-3 Vibration Severity Standards
                </h2>

                <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] p-4 space-y-3 shadow-2xs">
                  <p className="text-neutral-800 dark:text-neutral-300">
                    The international standard <strong>ISO 10816-3</strong> (and ISO 20816-3) governs condition monitoring of industrial machinery. It establishes <strong>broadband Velocity RMS (<MathBlock math="v_{\text{rms}}" /> in mm/s)</strong> within a standard frequency range of <strong>10 Hz to 1,000 Hz</strong> as the primary criterion for machine operational health.
                  </p>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-['Noto_Sans',sans-serif] text-xs border border-neutral-200 dark:border-neutral-800">
                      <thead className="bg-neutral-100 dark:bg-[#18181c] text-neutral-600 dark:text-neutral-400 text-[10px] uppercase">
                        <tr>
                          <th className="py-1.5 px-3 border-b border-neutral-200 dark:border-neutral-800">ISO Zone</th>
                          <th className="py-1.5 px-3 border-b border-neutral-200 dark:border-neutral-800 font-['Noto_Sans_Mono',monospace]">Velocity RMS Threshold</th>
                          <th className="py-1.5 px-3 border-b border-neutral-200 dark:border-neutral-800">Machine Health State</th>
                          <th className="py-1.5 px-3 border-b border-neutral-200 dark:border-neutral-800">Operational Decision</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800/80 font-['Noto_Sans',sans-serif]">
                        <tr>
                          <td className="py-1.5 px-3 font-semibold text-neutral-900 dark:text-neutral-200">Zone A</td>
                          <td className="py-1.5 px-3 font-['Noto_Sans_Mono',monospace]">≤ 1.4 mm/s</td>
                          <td className="py-1.5 px-3 text-neutral-800 dark:text-neutral-300">Good / Newly Commissioned</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Normal operation, optimal condition</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-semibold text-neutral-900 dark:text-neutral-200">Zone B</td>
                          <td className="py-1.5 px-3 font-['Noto_Sans_Mono',monospace]">1.4 – 2.8 mm/s</td>
                          <td className="py-1.5 px-3 text-neutral-800 dark:text-neutral-300">Acceptable</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Suitable for unrestricted continuous operation</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-semibold text-neutral-900 dark:text-neutral-200">Zone C</td>
                          <td className="py-1.5 px-3 font-['Noto_Sans_Mono',monospace]">2.8 – 4.5 mm/s</td>
                          <td className="py-1.5 px-3 text-neutral-800 dark:text-neutral-300">Unsatisfactory / Warning</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Remedial maintenance required at next planned outage</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-semibold text-neutral-900 dark:text-neutral-200">Zone D</td>
                          <td className="py-1.5 px-3 font-['Noto_Sans_Mono',monospace]">&gt; 4.5 mm/s</td>
                          <td className="py-1.5 px-3 text-neutral-800 dark:text-neutral-300">Unacceptable / Danger</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Immediate shutdown required to prevent catastrophic failure</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 5. VELOCITY RMS VS ACCELERATION RMS                                   */}
            {/* ===================================================================== */}
            {(activeSection === "vel-vs-accel" || !activeSection) && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Layers className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                  Velocity RMS vs. Acceleration RMS
                </h2>

                <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] p-4 space-y-3 shadow-2xs">
                  <p className="text-neutral-800 dark:text-neutral-300">
                    Different vibration parameters monitor distinct physical failure regimes across rotating machinery:
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="p-3 rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 space-y-1.5">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs font-['Noto_Sans',sans-serif]">
                        Velocity RMS (v_rms) — mm/s
                      </div>
                      <p className="text-neutral-600 dark:text-neutral-400 text-[11px]">
                        Bandpass filtered (10 Hz – 1,000 Hz). Directly proportional to destructive fatigue stress on shafts, flexible couplings, and machine casings.
                      </p>
                      <MathBlock
                        block
                        math="v_{\text{rms}} = \sqrt{\frac{1}{N}\sum_{n=1}^{N} v^2[n]}"
                      />
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">
                        <MathBlock math="v[n]" />: integrated velocity sample, <MathBlock math="N" />: sample count
                      </div>
                    </div>

                    <div className="p-3 rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 space-y-1.5">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs font-['Noto_Sans',sans-serif]">
                        Acceleration RMS (a_rms) — g
                      </div>
                      <p className="text-neutral-600 dark:text-neutral-400 text-[11px]">
                        Full sensor bandwidth (up to 10+ kHz). Directly proportional to high-frequency impact force generated by rolling elements striking raceway defects.
                      </p>
                      <MathBlock
                        block
                        math="a_{\text{rms}} = \sqrt{\frac{1}{N}\sum_{n=1}^{N} (a[n] - \bar{a})^2}"
                      />
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">
                        <MathBlock math="a[n]" />: accel sample, <MathBlock math="\bar{a}" />: mean DC bias, <MathBlock math="N" />: sample count
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 6. TIME-DOMAIN STATISTICAL METRICS                                    */}
            {/* ===================================================================== */}
            {(activeSection === "time-metrics" || !activeSection) && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Activity className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                  Time-Domain Statistical Formulas & Definitions
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] space-y-1.5 shadow-2xs">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200 font-['Noto_Sans',sans-serif]">Arithmetic Mean (DC Offset):</div>
                    <MathBlock block math="\mu = \frac{1}{N}\sum_{n=1}^{N} x[n]" />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">
                      <MathBlock math="x[n]" />: raw sample at index <MathBlock math="n" />, <MathBlock math="N" />: total sample count
                    </div>
                  </div>

                  <div className="p-3 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] space-y-1.5 shadow-2xs">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200 font-['Noto_Sans',sans-serif]">True Peak (0-to-Peak):</div>
                    <MathBlock block math="\text{Peak} = \max_{n} |x[n] - \mu|" />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">
                      <MathBlock math="x[n]" />: sample, <MathBlock math="\mu" />: mean baseline offset
                    </div>
                  </div>

                  <div className="p-3 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] space-y-1.5 shadow-2xs">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200 font-['Noto_Sans',sans-serif]">Peak-to-Peak (P2P):</div>
                    <MathBlock block math="\text{P2P} = x_{\max} - x_{\min} = \max_n(x[n]) - \min_n(x[n])" />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">
                      <MathBlock math="x_{\max}" />: upper crest peak, <MathBlock math="x_{\min}" />: lower trough peak
                    </div>
                  </div>

                  <div className="p-3 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] space-y-1.5 shadow-2xs">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200 font-['Noto_Sans',sans-serif]">Root Mean Square (RMS):</div>
                    <MathBlock block math="\text{RMS} = \sqrt{\frac{1}{N}\sum_{n=1}^{N}(x[n] - \mu)^2}" />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">
                      <MathBlock math="x[n]" />: sample, <MathBlock math="\mu" />: mean baseline offset, <MathBlock math="N" />: sample count
                    </div>
                  </div>

                  <div className="p-3 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] space-y-1.5 shadow-2xs">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200 font-['Noto_Sans',sans-serif]">Crest Factor (CF):</div>
                    <MathBlock block math="CF = \frac{\text{Peak}}{\text{RMS}}" />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">
                      <MathBlock math="\text{Peak}" />: maximum shock excursion, <MathBlock math="\text{RMS}" />: continuous vibration energy
                    </div>
                  </div>

                  <div className="p-3 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] space-y-1.5 shadow-2xs">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200 font-['Noto_Sans',sans-serif]">Kurtosis (Impulsiveness):</div>
                    <MathBlock
                      block
                      math="\text{Kurtosis} = \frac{\mu_4}{\sigma^4} = \frac{1}{N}\sum_{n=1}^{N}\left(\frac{x[n] - \mu}{\sigma}\right)^4"
                    />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">
                      <MathBlock math="\mu_4" />: 4th central moment, <MathBlock math="\sigma" />: standard deviation (<MathBlock math="\sigma^2" />: variance)
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 7. FFT WINDOWING & COHERENT GAIN SCALING                              */}
            {/* ===================================================================== */}
            {(activeSection === "fft-windowing" || !activeSection) && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Waves className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                  FFT Windowing & Coherent Gain Scaling
                </h2>

                <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] p-4 space-y-3 shadow-2xs">
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200 font-['Noto_Sans',sans-serif]">Discrete Fourier Transform (DFT):</div>
                    <MathBlock block math="X[k] = \sum_{n=0}^{N-1} x[n] \cdot w[n] \cdot e^{-j \frac{2\pi k n}{N}}" />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 space-y-0.5 font-['Noto_Sans',sans-serif]">
                      <div><MathBlock math="X[k]" />: complex Fourier spectrum at bin <MathBlock math="k" />, <MathBlock math="x[n]" />: discrete time sample</div>
                      <div><MathBlock math="w[n]" />: window taper weight, <MathBlock math="N" />: FFT block length, <MathBlock math="j" />: imaginary unit (<MathBlock math="\sqrt{-1}" />)</div>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200 font-['Noto_Sans',sans-serif]">Coherent Window Gain Correction (<MathBlock math="W_c" />):</div>
                    <MathBlock block math="W_c = \frac{1}{N}\sum_{n=0}^{N-1} w[n]" />
                    <div className="text-[11px] text-neutral-600 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">
                      Hann Window: <MathBlock math="W_c = 0.50" />. Flat Top: <MathBlock math="W_c = 0.2156" />. Rectangular: <MathBlock math="W_c = 1.00" />.
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200 font-['Noto_Sans',sans-serif]">Single-Sided Peak Acceleration Spectrum:</div>
                    <MathBlock block math="A(f_k) = \frac{2 \cdot |X[k]|}{N \cdot W_c} \quad [g\text{ Peak}]" />
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 space-y-0.5 font-['Noto_Sans',sans-serif]">
                      <div><MathBlock math="|X[k]|" />: magnitude of complex FFT coefficient, <MathBlock math="W_c" />: coherent window gain</div>
                      <div>Factor of 2 folds negative frequency mirror energy into the positive single-sided spectrum.</div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 8. SPECTRAL INTEGRATION                                               */}
            {/* ===================================================================== */}
            {(activeSection === "spectral-integration" || !activeSection) && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Layers className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                  Spectral Integration: Acceleration → Velocity → Displacement
                </h2>

                <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] p-4 space-y-3 shadow-2xs">
                  <div className="text-[11px] text-neutral-600 dark:text-neutral-400 font-['Noto_Sans',sans-serif]">
                    Standard gravitational constant: <MathBlock math="1\text{ g} = 9,806.65\text{ mm/s}^2" />.
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="p-3 rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 space-y-1.5">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs font-['Noto_Sans',sans-serif]">Velocity RMS (mm/s):</div>
                      <MathBlock
                        block
                        math="V_{\text{rms}}(f) = \frac{1}{\sqrt{2}} \left( \frac{A(f) \cdot 9806.65}{2\pi f} \right)"
                      />
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400 space-y-0.5 font-['Noto_Sans',sans-serif]">
                        <div><MathBlock math="A(f)" />: accel spectral peak (g), <MathBlock math="f" />: frequency (Hz)</div>
                        <div><MathBlock math="2\pi f" />: angular frequency <MathBlock math="\omega" /> (rad/s), <MathBlock math="1/\sqrt{2}" />: peak-to-RMS factor</div>
                      </div>
                    </div>

                    <div className="p-3 rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 space-y-1.5">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs font-['Noto_Sans',sans-serif]">Displacement P-P (μm):</div>
                      <MathBlock
                        block
                        math="D_{\text{p-p}}(f) = 2 \cdot \left( \frac{A(f) \cdot 9806.65 \cdot 1000}{(2\pi f)^2} \right)"
                      />
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400 space-y-0.5 font-['Noto_Sans',sans-serif]">
                        <div><MathBlock math="A(f)" />: accel peak (g), <MathBlock math="(2\pi f)^2" />: <MathBlock math="\omega^2" /> double integration</div>
                        <div><MathBlock math="1000" />: mm to <MathBlock math="\mu\text{m}" />, <MathBlock math="2" />: 0-to-peak to peak-to-peak conversion</div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 9. POWER SPECTRAL DENSITY (PSD)                                       */}
            {/* ===================================================================== */}
            {(activeSection === "psd-density" || !activeSection) && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Waves className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                  Power Spectral Density (PSD)
                </h2>

                <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] p-4 space-y-2.5 shadow-2xs">
                  <div className="text-xs font-medium text-neutral-900 dark:text-neutral-200 font-['Noto_Sans',sans-serif]">PSD Formulation:</div>
                  <MathBlock
                    block
                    math="\text{PSD}(f) = \frac{|X(f)|^2}{f_s \cdot \sum_{n=0}^{N-1} w[n]^2} \quad \left[\frac{g^2}{\text{Hz}}\right]"
                  />
                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400 space-y-0.5 font-['Noto_Sans',sans-serif]">
                    <div><MathBlock math="|X(f)|^2" />: squared FFT magnitude, <MathBlock math="f_s" />: sampling rate in Hz</div>
                    <div><MathBlock math="w[n]" />: window coefficients, <MathBlock math="\sum w[n]^2" />: noise equivalent power bandwidth factor</div>
                  </div>
                  <p className="text-neutral-600 dark:text-neutral-400 text-[11px] leading-relaxed font-['Noto_Sans',sans-serif]">
                    Unlike raw FFT magnitude, PSD normalizes by Equivalent Noise Bandwidth (<MathBlock math="\Delta f = \frac{f_s}{N}" />).
                    This normalization makes PSD invariant to FFT block size and sampling rate, serving as the standard metric for quantifying broadband stochastic vibration and turbulence.
                  </p>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 10. BEARING KINEMATICS                                                */}
            {/* ===================================================================== */}
            {(activeSection === "bearing-kinematics" || !activeSection) && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                  Rolling Element Bearing Kinematic Defect Formulas (Harris Model)
                </h2>

                <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] p-4 space-y-3 shadow-2xs">
                  <div className="text-[11px] text-neutral-600 dark:text-neutral-400 space-y-1 font-['Noto_Sans',sans-serif] bg-neutral-100/60 dark:bg-neutral-900/40 p-2.5 rounded border border-neutral-200/80 dark:border-neutral-800/80">
                    <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs">Geometric Variables Definition:</div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10.5px]">
                      <div><MathBlock math="f_{\text{rot}}" />: shaft speed (<MathBlock math="\frac{\text{RPM}}{60}" />) in Hz</div>
                      <div><MathBlock math="N_b" />: number of rolling elements</div>
                      <div><MathBlock math="d" />: ball / roller diameter (mm)</div>
                      <div><MathBlock math="D" />: bearing pitch diameter (mm)</div>
                      <div><MathBlock math="\alpha" />: contact angle (degrees)</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="p-3 rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 space-y-1">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs font-['Noto_Sans',sans-serif]">BPFO (Ball Pass Frequency Outer Race):</div>
                      <MathBlock
                        block
                        math="\text{BPFO} = \frac{N_b}{2} \cdot f_{\text{rot}} \left( 1 - \frac{d}{D}\cos\alpha \right)"
                      />
                    </div>

                    <div className="p-3 rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 space-y-1">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs font-['Noto_Sans',sans-serif]">BPFI (Ball Pass Frequency Inner Race):</div>
                      <MathBlock
                        block
                        math="\text{BPFI} = \frac{N_b}{2} \cdot f_{\text{rot}} \left( 1 + \frac{d}{D}\cos\alpha \right)"
                      />
                    </div>

                    <div className="p-3 rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 space-y-1">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs font-['Noto_Sans',sans-serif]">BSF (Ball Spin Frequency):</div>
                      <MathBlock
                        block
                        math="\text{BSF} = \frac{D}{2d} \cdot f_{\text{rot}} \left[ 1 - \left(\frac{d}{D}\cos\alpha\right)^2 \right]"
                      />
                    </div>

                    <div className="p-3 rounded bg-neutral-50 dark:bg-[#0d0d0f] border border-neutral-200 dark:border-neutral-800/80 space-y-1">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs font-['Noto_Sans',sans-serif]">FTF (Fundamental Train Frequency / Cage):</div>
                      <MathBlock
                        block
                        math="\text{FTF} = \frac{1}{2} \cdot f_{\text{rot}} \left( 1 - \frac{d}{D}\cos\alpha \right)"
                      />
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 11. FAULT DIAGNOSTIC MATRIX                                           */}
            {/* ===================================================================== */}
            {(activeSection === "fault-matrix" || !activeSection) && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Activity className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                  Machinery Fault Diagnostic Matrix
                </h2>

                <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] p-4 space-y-3 shadow-2xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-['Noto_Sans',sans-serif] text-xs border border-neutral-200 dark:border-neutral-800">
                      <thead className="bg-neutral-100 dark:bg-[#18181c] text-neutral-600 dark:text-neutral-400 text-[10px] uppercase">
                        <tr>
                          <th className="py-1.5 px-3 border-b border-neutral-200 dark:border-neutral-800">Failure Mode</th>
                          <th className="py-1.5 px-3 border-b border-neutral-200 dark:border-neutral-800 font-['Noto_Sans_Mono',monospace]">Spectral Signature</th>
                          <th className="py-1.5 px-3 border-b border-neutral-200 dark:border-neutral-800">Time-Domain Pattern</th>
                          <th className="py-1.5 px-3 border-b border-neutral-200 dark:border-neutral-800">Corrective Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800/80">
                        <tr>
                          <td className="py-1.5 px-3 font-semibold text-neutral-900 dark:text-neutral-200">Mass Unbalance</td>
                          <td className="py-1.5 px-3 font-['Noto_Sans_Mono',monospace] text-neutral-800 dark:text-neutral-300">1X RPM Radial Dominance</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Pure sinusoidal cycle (CF ≈ 1.41)</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Single or dual-plane rotor balancing</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-semibold text-neutral-900 dark:text-neutral-200">Shaft Misalignment</td>
                          <td className="py-1.5 px-3 font-['Noto_Sans_Mono',monospace] text-neutral-800 dark:text-neutral-300">2X RPM Dominance & Axial 1X</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Double-humped / M-shaped waveform</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Laser alignment and coupling inspection</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-semibold text-neutral-900 dark:text-neutral-200">Mechanical Looseness</td>
                          <td className="py-1.5 px-3 font-['Noto_Sans_Mono',monospace] text-neutral-800 dark:text-neutral-300">0.5X, 1.5X, 2X, 3X, 4X, 5X Harmonics</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Asymmetric clipped waveform</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Torque foundation bolts; inspect bearing fit</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-semibold text-neutral-900 dark:text-neutral-200">Bearing Pitting (Stage 1-2)</td>
                          <td className="py-1.5 px-3 font-['Noto_Sans_Mono',monospace] text-neutral-800 dark:text-neutral-300">High-freq noise floor (&gt; 3 kHz)</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Crest Factor &gt; 3.5, Kurtosis &gt; 4.0</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Inspect lubrication; monitor degradation rate</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 px-3 font-semibold text-neutral-900 dark:text-neutral-200">Bearing Spalling (Stage 3-4)</td>
                          <td className="py-1.5 px-3 font-['Noto_Sans_Mono',monospace] text-neutral-800 dark:text-neutral-300">BPFO / BPFI peaks with 1X sidebands</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">High Velocity RMS (Zone C/D), CF drops</td>
                          <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-400">Replace bearing before mechanical seizure</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* ===================================================================== */}
            {/* 12. CREST FACTOR & KURTOSIS INDICATORS                                */}
            {/* ===================================================================== */}
            {(activeSection === "crest-kurtosis" || !activeSection) && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Activity className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                  Crest Factor & Kurtosis Diagnostic Trending
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] space-y-1.5 shadow-2xs">
                    <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs font-['Noto_Sans',sans-serif]">Crest Factor (CF)</div>
                    <div className="font-['Noto_Sans_Mono',monospace] text-xs text-neutral-700 dark:text-neutral-300">1.41 to 3.0: Nominal baseline machinery</div>
                    <p className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-relaxed font-['Noto_Sans',sans-serif]">
                      A pure sine wave has <MathBlock math="CF = \sqrt{2} \approx 1.414" />. Values rising above 3.5 indicate sharp, spiky impacts from raceway micro-spalls before overall RMS begins to rise.
                    </p>
                  </div>

                  <div className="p-3 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] space-y-1.5 shadow-2xs">
                    <div className="font-semibold text-neutral-900 dark:text-neutral-200 text-xs font-['Noto_Sans',sans-serif]">Kurtosis</div>
                    <div className="font-['Noto_Sans_Mono',monospace] text-xs text-neutral-700 dark:text-neutral-300">3.0: Standard Gaussian distribution</div>
                    <p className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-relaxed font-['Noto_Sans',sans-serif]">
                      Measures the impulsive tailedness of the probability distribution. Values above 4.0 indicate non-Gaussian periodic shocks typical of spalling rolling elements.
                    </p>
                  </div>
                </div>
              </section>
            )}
          </main>
        </div>
      </DialogContent>
    </Dialog>
  )
}
