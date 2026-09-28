import React from "react"
import {
  Sliders,
  LayoutGrid,
  Activity,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Cpu,
  HelpCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useTheme } from "@/context/ThemeContext"

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
  activeNav: string
  onSelectNav: (id: string) => void
  onOpenHelp?: () => void
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggle,
  activeNav,
  onSelectNav,
  onOpenHelp,
}) => {
  const { theme, setTheme } = useTheme()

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
      description: "FFT & Bearing Defect Spectral Overlays",
    },
    {
      id: "analytics",
      label: "Analytics & Trends",
      icon: TrendingUp,
      description: "ISO Severity & Long-Term Health Trends",
    },
  ]

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark")
  }

  return (
    <TooltipProvider delayDuration={150}>
      <aside
        className={`flex flex-col border-r border-[#262626] bg-[#0a0a0a] text-neutral-200 transition-all duration-200 ease-in-out select-none relative z-30 ${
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
                className={`w-full flex items-center gap-2.5 rounded-[3px] px-2 py-1.5 text-xs font-medium transition-colors text-left cursor-pointer ${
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

        {/* Footer Area: Docs/Help & Theme Toggle */}
        <div className="border-t border-[#262626] p-2 space-y-1">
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
