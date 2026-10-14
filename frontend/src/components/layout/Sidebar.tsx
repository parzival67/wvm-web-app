import React, { useState, useEffect } from "react"
import {
  Sliders,
  LayoutGrid,
  Activity,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Cpu,
  HelpCircle,
  Network,
  AlertTriangle,
  AlertCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useTheme } from "@/context/ThemeContext"
import { api } from "@/services/api"

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
  activeNav: string
  onSelectNav: (id: string) => void
  onOpenHelp?: () => void
  onOpenInfrastructure?: () => void
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggle,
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
          (a) => a.overall_status === "offline" || (!a.http_online && a.role === "primary")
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
          setInfraWarningMsg(`${offlineAggs.map((a) => a.id).join(", ")} disconnected`)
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
      description: "Machines & Sensor Mapping",
    },
    {
      id: "fleet",
      label: "Fleet Overview",
      icon: LayoutGrid,
      description: "Card View for Machines & Sensors",
    },
    {
      id: "vibration",
      label: "Vibration Diagnostics",
      icon: Activity,
      description: "FFT Diagnostics, Trending & 3D Waterfall",
    },
  ]

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark")
  }

  return (
    <TooltipProvider delayDuration={150}>
      <aside
        className={`flex flex-col border-r border-[#262626] bg-[#0a0a0a] text-neutral-200 transition-[width] duration-200 ease-in-out select-none relative z-30 ${
          collapsed ? "w-14" : "w-60"
        } h-screen`}
      >
        {/* Brand Header */}
        <div className="flex h-12 items-center px-3 border-b border-[#262626] justify-between">
          <div className="flex items-center gap-2 overflow-hidden">
            <div className="h-7 w-7 min-w-[1.75rem] rounded-[3px] bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shadow-xs">
              <Cpu className="h-3.5 w-3.5" />
            </div>
            {!collapsed && (
              <div className="flex flex-col truncate">
                <span className="text-xs font-bold tracking-tight leading-none text-neutral-100">
                  WVM Platform
                </span>
                <span className="text-[9px] text-neutral-400 font-mono mt-0.5">
                  Condition Monitoring
                </span>
              </div>
            )}
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={onToggle}
            className="h-6 w-6 text-neutral-400 hover:text-neutral-100 hover:bg-[#1a1a1a] shrink-0 rounded-[2px] cursor-pointer"
            title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>

        {/* Navigation List */}
        <nav className="flex-1 space-y-1 p-2 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = activeNav === item.id

            const navBtn = (
              <button
                key={item.id}
                onClick={() => onSelectNav(item.id)}
                className={`w-full flex items-center gap-2.5 rounded-[3px] px-2 py-1.5 text-xs font-medium text-left cursor-pointer ${
                  isActive
                    ? "bg-sky-500/15 text-sky-400 font-semibold border border-sky-500/30"
                    : "text-neutral-400 hover:bg-[#181818] hover:text-neutral-200 border border-transparent"
                } ${collapsed ? "justify-center px-0" : ""}`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${isActive ? "text-sky-400" : "text-neutral-400"}`} />
                {!collapsed && (
                  <span className="truncate flex-1">{item.label}</span>
                )}
              </button>
            )

            if (collapsed) {
              return (
                <Tooltip key={item.id}>
                  <TooltipTrigger asChild>{navBtn}</TooltipTrigger>
                  <TooltipContent side="right" className="flex flex-col gap-0.5 rounded-[3px] p-2 text-xs bg-[#181818] text-neutral-100 border border-[#333333] shadow-lg">
                    <p className="font-semibold text-xs text-neutral-100">{item.label}</p>
                    <p className="text-[10px] text-neutral-400">{item.description}</p>
                  </TooltipContent>
                </Tooltip>
              )
            }

            return navBtn
          })}
        </nav>

        {/* Footer Area: Infrastructure, Docs/Help & Theme Toggle */}
        <div className="border-t border-[#262626] p-2 space-y-1">
          {onOpenInfrastructure && (
            collapsed ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={onOpenInfrastructure}
                    className={`w-full h-7 text-xs font-normal rounded-[3px] hover:bg-[#181818] cursor-pointer relative ${
                      infraHealth === "error"
                        ? "text-rose-500 hover:text-rose-400"
                        : infraHealth === "warning"
                        ? "text-amber-400 hover:text-amber-300"
                        : "text-neutral-400 hover:text-emerald-400"
                    }`}
                    title="Edge Gateways & Broker"
                  >
                    {infraHealth === "error" ? (
                      <AlertCircle className="h-3.5 w-3.5 text-rose-500 animate-pulse" />
                    ) : infraHealth === "warning" ? (
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400 animate-pulse" />
                    ) : (
                      <Network className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    <span
                      className={`absolute top-1 right-1 h-1.5 w-1.5 rounded-full ${
                        infraHealth === "error"
                          ? "bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.9)] animate-ping"
                          : infraHealth === "warning"
                          ? "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)] animate-pulse"
                          : "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]"
                      }`}
                    />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right" className="rounded-[3px] p-2 text-xs bg-[#181818] text-neutral-100 border border-[#333333] shadow-lg">
                  <p className="font-semibold text-xs text-neutral-100 flex items-center gap-1.5">
                    <span>Edge Gateways &amp; Broker</span>
                    {infraHealth !== "healthy" && (
                      <span className={`text-[9.5px] px-1 py-0 rounded font-mono font-bold uppercase ${
                        infraHealth === "error" ? "bg-rose-500/20 text-rose-400" : "bg-amber-500/20 text-amber-300"
                      }`}>
                        {infraHealth}
                      </span>
                    )}
                  </p>
                  <p className="text-[10px] text-neutral-400">
                    {infraWarningMsg || "Aggregators 1 & 2, MQTT Bridge, TimescaleDB"}
                  </p>
                </TooltipContent>
              </Tooltip>
            ) : (
              <Button
                variant="ghost"
                size="default"
                onClick={onOpenInfrastructure}
                className={`w-full h-7 text-xs font-normal rounded-[3px] hover:bg-[#181818] cursor-pointer justify-start gap-2 relative ${
                  infraHealth === "error"
                    ? "text-rose-400 hover:text-rose-300 bg-rose-500/10 border border-rose-500/30"
                    : infraHealth === "warning"
                    ? "text-amber-400 hover:text-amber-300 bg-amber-500/10 border border-amber-500/30"
                    : "text-neutral-400 hover:text-emerald-400"
                }`}
              >
                {infraHealth === "error" ? (
                  <AlertCircle className="h-3.5 w-3.5 text-rose-500 shrink-0 animate-pulse" />
                ) : infraHealth === "warning" ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 animate-pulse" />
                ) : (
                  <Network className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                )}
                <span className="truncate flex-1 text-left">Gateways &amp; Broker</span>
                <span
                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                    infraHealth === "error"
                      ? "bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.9)] animate-ping"
                      : infraHealth === "warning"
                      ? "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)] animate-pulse"
                      : "bg-emerald-400 animate-pulse"
                  }`}
                />
              </Button>
            )
          )}

          {onOpenHelp && (
            collapsed ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={onOpenHelp}
                    className="w-full h-7 text-xs font-normal rounded-[3px] text-neutral-400 hover:text-sky-400 hover:bg-[#181818] cursor-pointer"
                    title="Docs & Formulas"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-sky-400" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right" className="rounded-[3px] p-2 text-xs bg-[#181818] text-neutral-100 border border-[#333333] shadow-lg">
                  <p className="font-semibold text-xs text-neutral-100">Docs &amp; Formulas</p>
                  <p className="text-[10px] text-neutral-400">Engineering guide, FFT vs Peak, ISO 10816</p>
                </TooltipContent>
              </Tooltip>
            ) : (
              <Button
                variant="ghost"
                size="default"
                onClick={onOpenHelp}
                className="w-full h-7 text-xs font-normal rounded-[3px] text-neutral-400 hover:text-sky-400 hover:bg-[#181818] cursor-pointer justify-start gap-2"
              >
                <HelpCircle className="h-3.5 w-3.5 text-sky-400" />
                <span>Docs &amp; Formulas</span>
              </Button>
            )
          )}

          {/* Theme Toggle */}
          <Button
            variant="ghost"
            size={collapsed ? "icon" : "default"}
            onClick={toggleTheme}
            className={`w-full h-7 text-xs font-normal rounded-[3px] text-neutral-400 hover:text-neutral-100 hover:bg-[#181818] cursor-pointer ${
              collapsed ? "px-0" : "justify-start gap-2"
            }`}
          >
            {theme === "dark" ? (
              <Sun className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-sky-400" />
            )}
            {!collapsed && (
              <span>{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
            )}
          </Button>
        </div>
      </aside>
    </TooltipProvider>
  )
}
