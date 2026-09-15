import React from "react"
import {
  Sliders,
  Layers,
  Activity,
  Radio,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  ShieldCheck,
  Cpu,
  RefreshCw,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useTheme } from "@/context/ThemeContext"

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
  activeNav: string
  onSelectNav: (id: string) => void
  backendOnline: boolean
  onRefreshData?: () => void
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggle,
  activeNav,
  onSelectNav,
  backendOnline,
  onRefreshData,
}) => {
  const { theme, setTheme } = useTheme()

  const navItems = [
    {
      id: "config",
      label: "Configuration Studio",
      icon: Sliders,
      badge: "Active",
      badgeVariant: "default" as const,
      description: "Machines, Sensors & Bearings",
    },
    {
      id: "fleet",
      label: "3D Live Fleet",
      icon: Layers,
      badge: "Roadmap",
      badgeVariant: "secondary" as const,
      description: "Isometric Shopfloor Grid",
    },
    {
      id: "vibration",
      label: "Vibration Workstation",
      icon: Activity,
      badge: "Roadmap",
      badgeVariant: "secondary" as const,
      description: "FFT & Defect Harmonics",
    },
    {
      id: "devices",
      label: "Sensor Hardware Nodes",
      icon: Radio,
      badge: "Roadmap",
      badgeVariant: "secondary" as const,
      description: "26.6 kHz Edge Fleet",
    },
  ]

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark")
  }

  return (
    <TooltipProvider delayDuration={150}>
      <aside
        className={`flex flex-col border-r bg-card transition-all duration-300 ease-in-out select-none relative z-30 ${
          collapsed ? "w-16" : "w-64"
        } h-screen`}
      >
        {/* Brand Header */}
        <div className="flex h-14 items-center px-3 border-b justify-between">
          <div className="flex items-center gap-2 overflow-hidden">
            <div className="h-8 w-8 min-w-[2rem] rounded-md bg-primary flex items-center justify-center text-primary-foreground shadow-sm">
              <Cpu className="h-4 w-4" />
            </div>
            {!collapsed && (
              <div className="flex flex-col truncate">
                <span className="text-sm font-semibold tracking-tight leading-none">
                  WVM Platform
                </span>
                <span className="text-[10px] text-muted-foreground font-mono mt-0.5">
                  Vibration & PdM v2.0
                </span>
              </div>
            )}
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={onToggle}
            className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0"
            title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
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
                className={`w-full flex items-center gap-3 rounded-md px-2.5 py-2 text-sm font-medium transition-colors text-left ${
                  isActive
                    ? "bg-accent text-accent-foreground font-semibold shadow-xs"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                } ${collapsed ? "justify-center px-0" : ""}`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-primary" : ""}`} />
                {!collapsed && (
                  <div className="flex-1 flex items-center justify-between overflow-hidden">
                    <span className="truncate">{item.label}</span>
                    {item.badge && (
                      <Badge
                        variant={item.badgeVariant}
                        className="text-[10px] px-1.5 py-0 h-4 uppercase font-mono"
                      >
                        {item.badge}
                      </Badge>
                    )}
                  </div>
                )}
              </button>
            )

            if (collapsed) {
              return (
                <Tooltip key={item.id}>
                  <TooltipTrigger asChild>{navBtn}</TooltipTrigger>
                  <TooltipContent side="right" className="flex flex-col gap-0.5">
                    <p className="font-semibold text-xs">{item.label}</p>
                    <p className="text-[10px] text-muted-foreground">{item.description}</p>
                  </TooltipContent>
                </Tooltip>
              )
            }

            return navBtn
          })}
        </nav>

        {/* Footer Area: Backend Status & Theme Toggle */}
        <div className="border-t p-2 space-y-2">
          {/* Quick Refresh */}
          {onRefreshData && (
            <Button
              variant="outline"
              size={collapsed ? "icon" : "default"}
              onClick={onRefreshData}
              className={`w-full h-8 text-xs font-normal border-dashed ${
                collapsed ? "px-0" : "justify-start gap-2"
              }`}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {!collapsed && <span>Sync Backend Data</span>}
            </Button>
          )}

          {/* Service Health Indicator */}
          <div
            className={`flex items-center gap-2 rounded-md bg-muted/40 p-2 text-xs text-muted-foreground ${
              collapsed ? "justify-center" : ""
            }`}
          >
            <div
              className={`h-2 w-2 rounded-full shrink-0 ${
                backendOnline ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
              }`}
            />
            {!collapsed && (
              <div className="flex flex-col text-[11px] truncate">
                <span className="font-medium text-foreground">
                  {backendOnline ? "FastAPI Connected" : "Local Mock Mode"}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {backendOnline ? "Port 8000 Online" : "Backend Standby"}
                </span>
              </div>
            )}
          </div>

          {/* Theme Toggle Button */}
          <Button
            variant="ghost"
            size={collapsed ? "icon" : "default"}
            onClick={toggleTheme}
            className={`w-full h-8 text-xs font-normal ${
              collapsed ? "px-0" : "justify-start gap-2"
            }`}
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 text-slate-700" />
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
