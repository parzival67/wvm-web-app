import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
} from "lucide-react"

export type TimeHorizon = "24h" | "7d" | "30d" | "90d" | "all"
export type AxisFilter = "ALL" | "X" | "Y" | "Z"
export type TriggerFilter = "all" | "idle" | "interval" | "manual"

export interface IsoZoneDef {
  zone: string
  range: string
  condition: string
  description: string
  textColor: string
  dotColor: string
  activeBg: string
  badgeClass: string
}

export const ISO_ZONES: IsoZoneDef[] = [
  {
    zone: "A",
    range: "< 2.30",
    condition: "Good",
    description: "Newly commissioned machines in prime condition",
    textColor: "text-emerald-500 dark:text-emerald-400",
    dotColor: "bg-emerald-500",
    activeBg: "bg-emerald-500/10 border-emerald-500/40",
    badgeClass: "text-emerald-500 bg-emerald-500/15 border-emerald-500/30",
  },
  {
    zone: "B",
    range: "2.30 – 4.50",
    condition: "Acceptable",
    description: "Unrestricted long-term continuous operation",
    textColor: "text-sky-500 dark:text-sky-400",
    dotColor: "bg-sky-500",
    activeBg: "bg-sky-500/10 border-sky-500/40",
    badgeClass: "text-sky-400 bg-sky-500/15 border-sky-500/30",
  },
  {
    zone: "C",
    range: "4.50 – 7.10",
    condition: "Warning",
    description: "Remedial action required; limited operation",
    textColor: "text-amber-500 dark:text-amber-400",
    dotColor: "bg-amber-500",
    activeBg: "bg-amber-500/10 border-amber-500/40",
    badgeClass: "text-amber-400 bg-amber-500/15 border-amber-500/30",
  },
  {
    zone: "D",
    range: "> 7.10",
    condition: "Critical",
    description: "Danger of damage; immediate shutdown recommended",
    textColor: "text-rose-500 dark:text-rose-400",
    dotColor: "bg-rose-500",
    activeBg: "bg-rose-500/10 border-rose-500/40",
    badgeClass: "text-rose-400 bg-rose-500/15 border-rose-500/30",
  },
]

export const getIsoZoneBadge = (zone?: string | null) => {
  switch (zone?.toUpperCase()) {
    case "A":
      return {
        label: "Zone A (Good)",
        color: "text-emerald-500 bg-emerald-500/10 border-emerald-500/20",
        icon: ShieldCheck,
      }
    case "B":
      return {
        label: "Zone B (Acceptable)",
        color: "text-sky-400 bg-sky-500/10 border-sky-500/20",
        icon: CheckCircle2,
      }
    case "C":
      return {
        label: "Zone C (Warning)",
        color: "text-amber-400 bg-amber-500/10 border-amber-500/20",
        icon: AlertTriangle,
      }
    case "D":
      return {
        label: "Zone D (Critical)",
        color: "text-rose-400 bg-rose-500/10 border-rose-500/20",
        icon: AlertOctagon,
      }
    default:
      return {
        label: `Zone ${zone || "A"}`,
        color: "text-muted-foreground bg-muted border-border",
        icon: ShieldCheck,
      }
  }
}

export const getIsoDotColor = (rms: number | null | undefined) => {
  if (rms == null) return "bg-muted-foreground/30"
  if (rms <= 1.8) return "bg-emerald-400 shadow-[0_0_4px_rgba(52,211,153,0.6)]"
  if (rms <= 4.5) return "bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.6)]"
  if (rms <= 11.0) return "bg-orange-500 shadow-[0_0_4px_rgba(249,115,22,0.6)]"
  return "bg-rose-500 shadow-[0_0_4px_rgba(244,63,94,0.6)]"
}
