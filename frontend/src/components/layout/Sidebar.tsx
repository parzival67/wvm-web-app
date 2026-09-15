import React from "react"
import {
  Sliders,
  LayoutGrid,
  Activity,
  Radio,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Cpu,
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
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggle,
  activeNav,
  onSelectNav,
}) => {
  const { theme, setTheme } = useTheme()

  const navItems = [
    {
      id: "config",
      label: "Configuration Studio",
      icon: Sliders,
      badge: "Active",
      badgeVariant: "default" as const,
      description: "Machines & Sensor Mapping",
    },
    {
      id: "fleet",
      label: "Fleet Overview",
      icon: LayoutGrid,
      badge: "Cards",
      badgeVariant: "secondary" as const,
      description: "Card View for Machines & Sensors",
    },
    {
      id: "vibration",
      label: "Vibration Diagnostics",
      icon: Activity,
      badge: "Roadmap",
      badgeVariant: "secondary" as const,
      description: "FFT & Bearing Defect Spectral Overlays",
    },
    {
      id: "devices",
      label: "Sensor Hardware Nodes",
      icon: Radio,
      badge: "Roadmap",
      badgeVariant: "secondary" as const,
      description: "Edge Hardware Telemetry",
    },
  ]

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark")
  }

  return (
    <TooltipProvider delayDuration={150}>
      <aside
        className={`flex flex-col border-r bg-card transition-all duration-200 ease-in-out select-none relative z-30 ${
          collapsed ? "w-14" : "w-60"
        } h-screen`}
      >
        {/* Brand Header */}
        <div className="flex h-12 items-center px-3 border-b justify-between">
          <div className="flex items-center gap-2 overflow-hidden">
            <div className="h-7 w-7 min-w-[1.75rem] rounded-[3px] bg-primary flex items-center justify-center text-primary-foreground shadow-xs">
              <Cpu className="h-3.5 w-3.5" />
            </div>
            {!collapsed && (
              <div className="flex flex-col truncate">
                <span className="text-xs font-bold tracking-tight leading-none">
                  WVM Platform
                </span>
                <span className="text-[9px] text-muted-foreground font-mono mt-0.5">
                  Condition Monitoring
                </span>
              </div>
            )}
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={onToggle}
            className="h-6 w-6 text-muted-foreground hover:text-foreground shrink-0 rounded-[2px]"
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
                className={`w-full flex items-center gap-2.5 rounded-[3px] px-2 py-1.5 text-xs font-medium transition-colors text-left ${
                  isActive
                    ? "bg-accent text-accent-foreground font-semibold shadow-xs"
                    : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                } ${collapsed ? "justify-center px-0" : ""}`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${isActive ? "text-primary" : ""}`} />
                {!collapsed && (
                  <div className="flex-1 flex items-center justify-between overflow-hidden">
                    <span className="truncate">{item.label}</span>
                    {item.badge && (
                      <Badge
                        variant={item.badgeVariant}
                        className="text-[9px] px-1 py-0 h-3.5 uppercase font-mono rounded-[2px]"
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
                  <TooltipContent side="right" className="flex flex-col gap-0.5 rounded-[3px] p-2 text-xs">
                    <p className="font-semibold text-xs">{item.label}</p>
                    <p className="text-[10px] text-muted-foreground">{item.description}</p>
                  </TooltipContent>
                </Tooltip>
              )
            }

            return navBtn
          })}
        </nav>

        {/* Footer Area: Theme Toggle */}
        <div className="border-t p-2">
          <Button
            variant="ghost"
            size={collapsed ? "icon" : "default"}
            onClick={toggleTheme}
            className={`w-full h-7 text-xs font-normal rounded-[3px] ${
              collapsed ? "px-0" : "justify-start gap-2"
            }`}
          >
            {theme === "dark" ? (
              <Sun className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-slate-700" />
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
