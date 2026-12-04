import React, { useState, useEffect } from "react"
import {
  Sliders,
  LayoutGrid,
  Activity,
  Sun,
  Moon,
  Cpu,
  HelpCircle,
  Network,
  AlertTriangle,
  AlertCircle,
} from "lucide-react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useTheme } from "@/context/ThemeContext"
import { api } from "@/services/api"
import { cn } from "@/lib/utils"

interface SidebarProps {
  activeNav: string
  onSelectNav: (id: string) => void
  onOpenHelp?: () => void
  onOpenInfrastructure?: () => void
}

interface RailTooltipProps {
  title: string
  description: string
  badge?: string
  badgeTone?: "default" | "success" | "warning" | "error" | "info"
  children: React.ReactNode
}

const RailTooltip: React.FC<RailTooltipProps> = ({
  title,
  description,
  badge,
  badgeTone = "default",
  children,
}) => {
  const badgeClasses =
    badgeTone === "success"
      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
      : badgeTone === "warning"
      ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
      : badgeTone === "error"
      ? "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30"
      : badgeTone === "info"
      ? "bg-primary/15 text-primary border-primary/30"
      : "bg-muted text-muted-foreground border-border/70"

  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side="right"
        sideOffset={10}
        className="max-w-[230px] rounded-lg border border-border/80 bg-popover/95 backdrop-blur-md px-3 py-2 text-popover-foreground shadow-xl"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-semibold leading-tight text-foreground">
            {title}
          </span>
          {badge && (
            <span
              className={cn(
                "text-[9px] font-mono font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border shrink-0 leading-none",
                badgeClasses
              )}
            >
              {badge}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground">
          {description}
        </p>
      </TooltipContent>
    </Tooltip>
  )
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  onOpenHelp,
  onOpenInfrastructure,
}) => {
  const { theme, setTheme } = useTheme()
  const [infraHealth, setInfraHealth] = useState<"healthy" | "warning" | "error">("healthy")
  const [infraWarningMsg, setInfraWarningMsg] = useState<string>("")

  // Periodically check edge gateways & broker status
  useEffect(() => {
    let isMounted = true
    const checkInfra = async () => {
      try {
        const res = await api.getInfrastructureStatus()
        if (!isMounted) return

        const totalAggs = res.aggregators?.length || 0
        const offlineAggs = (res.aggregators || []).filter(
          (a) => a.overall_status === "offline"
        )
        const isBrokerDown = res.broker?.status && res.broker.status !== "connected"
        const isDbDown = res.database?.status && res.database.status !== "healthy"

        if (isBrokerDown || isDbDown || (totalAggs > 0 && offlineAggs.length === totalAggs)) {
          setInfraHealth("error")
          const issues: string[] = []
          if (isBrokerDown) issues.push("Broker disconnected")
          if (isDbDown) issues.push("DB offline")
          if (offlineAggs.length === totalAggs) issues.push("All gateways offline")
          setInfraWarningMsg(issues.join(", "))
        } else if (offlineAggs.length > 0) {
          setInfraHealth("warning")
          setInfraWarningMsg(`${offlineAggs.map((a) => a.id).join(", ")} offline`)
        } else {
          setInfraHealth("healthy")
          setInfraWarningMsg("")
        }
      } catch {
        if (isMounted) {
          setInfraHealth("warning")
          setInfraWarningMsg("Telemetry unreachable")
        }
      }
    }

    checkInfra()
    const interval = setInterval(checkInfra, 8000)
    return () => {
      isMounted = false
      clearInterval(interval)
    }
  }, [])

  const navItems = [
    {
      id: "config",
      label: "Configuration Studio",
      icon: Sliders,
      description: "Machines, zones, sensors & thresholds",
    },
    {
      id: "fleet",
      label: "Fleet Overview",
      icon: LayoutGrid,
      description: "Live machine health & sensor status cards",
    },
    {
      id: "vibration",
      label: "Vibration Diagnostics",
      icon: Activity,
      description: "FFT spectra, trends & 3D waterfall",
    },
  ]

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark")
  }

  return (
    <TooltipProvider delayDuration={100}>
      <aside className="flex h-screen w-[54px] shrink-0 flex-col items-center border-r border-border/70 bg-card/90 text-foreground select-none relative z-30">
        {/* Compact Brand Mark */}
        <div className="flex h-12 w-full items-center justify-center border-b border-border/60">
          <RailTooltip
            title="WVM Platform"
            badge="v2"
            badgeTone="info"
            description="Wireless Vibration Condition Monitoring"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/12 border border-primary/25 text-primary transition-colors hover:bg-primary/18">
              <Cpu className="h-4 w-4" />
            </div>
          </RailTooltip>
        </div>

        {/* Primary Navigation Rail */}
        <nav className="flex-1 w-full flex flex-col items-center gap-1.5 py-3 px-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = activeNav === item.id

            return (
              <RailTooltip
                key={item.id}
                title={item.label}
                description={item.description}
                badge={isActive ? "Active" : undefined}
                badgeTone={isActive ? "info" : "default"}
              >
                <button
                  type="button"
                  onClick={() => onSelectNav(item.id)}
                  aria-label={item.label}
                  className={cn(
                    "relative flex h-9 w-9 items-center justify-center rounded-lg transition-all cursor-pointer",
                    isActive
                      ? "bg-primary/14 text-primary shadow-xs ring-1 ring-inset ring-primary/25"
                      : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                  )}
                >
                  {isActive && (
                    <span className="absolute -left-[7px] top-1/2 -translate-y-1/2 h-4 w-[3px] rounded-r-full bg-primary" />
                  )}
                  <Icon className="h-[17px] w-[17px] shrink-0" />
                </button>
              </RailTooltip>
            )
          })}
        </nav>

        {/* Bottom Utility Rail */}
        <div className="w-full flex flex-col items-center gap-1.5 border-t border-border/60 py-2.5 px-1.5">
          {onOpenInfrastructure && (
            <RailTooltip
              title="Edge Gateways & Broker"
              badge={
                infraHealth === "healthy"
                  ? "Healthy"
                  : infraHealth === "warning"
                  ? "Warning"
                  : "Offline"
              }
              badgeTone={
                infraHealth === "healthy"
                  ? "success"
                  : infraHealth === "warning"
                  ? "warning"
                  : "error"
              }
              description={
                infraWarningMsg || "Central hub, edge spokes, MQTT bridges & TimescaleDB"
              }
            >
              <button
                type="button"
                onClick={onOpenInfrastructure}
                aria-label="Edge Gateways & Infrastructure"
                className={cn(
                  "relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer",
                  infraHealth === "error"
                    ? "text-rose-500 hover:bg-rose-500/12"
                    : infraHealth === "warning"
                    ? "text-amber-500 hover:bg-amber-500/12"
                    : "text-muted-foreground hover:text-emerald-500 hover:bg-muted/80"
                )}
              >
                {infraHealth === "error" ? (
                  <AlertCircle className="h-[17px] w-[17px]" />
                ) : infraHealth === "warning" ? (
                  <AlertTriangle className="h-[17px] w-[17px]" />
                ) : (
                  <Network className="h-[17px] w-[17px]" />
                )}
                <span
                  className={cn(
                    "absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ring-2 ring-card",
                    infraHealth === "error"
                      ? "bg-rose-500"
                      : infraHealth === "warning"
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                  )}
                />
              </button>
            </RailTooltip>
          )}

          {onOpenHelp && (
            <RailTooltip
              title="Docs & Formulas"
              description="Vibration diagnostics guide, ISO 10816 & bearing math"
            >
              <button
                type="button"
                onClick={onOpenHelp}
                aria-label="Docs & Formulas"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
              >
                <HelpCircle className="h-[17px] w-[17px]" />
              </button>
            </RailTooltip>
          )}

          <RailTooltip
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            badge={theme === "dark" ? "Dark" : "Light"}
            description="Toggle application color theme"
          >
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
            >
              {theme === "dark" ? (
                <Sun className="h-[17px] w-[17px] text-amber-400" />
              ) : (
                <Moon className="h-[17px] w-[17px] text-primary" />
              )}
            </button>
          </RailTooltip>
        </div>
      </aside>
    </TooltipProvider>
  )
}
