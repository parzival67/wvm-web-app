import React, { useState, useEffect, useRef, useMemo, useCallback } from "react"
import { createPortal } from "react-dom"
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react"
import { cn } from "@/lib/utils"

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]

function parseIsoDate(iso?: string): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const [y, m, d] = iso.split("-").map(Number)
  const dt = new Date(y, m - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null
  return dt
}

function toIsoDate(dt: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`
}

function formatDisplayDate(iso?: string): string {
  const dt = parseIsoDate(iso)
  if (!dt) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(dt.getDate())} ${SHORT_MONTHS[dt.getMonth()]} ${dt.getFullYear()}`
}

export interface DatePickerProps {
  value: string
  onChange: (isoDate: string) => void
  placeholder?: string
  title?: string
  rangeStart?: string
  rangeEnd?: string
  highlightedDates?: Record<string, number>
  allowClear?: boolean
  className?: string
}

export const DatePicker: React.FC<DatePickerProps> = ({
  value,
  onChange,
  placeholder = "Select date",
  title,
  rangeStart,
  rangeEnd,
  highlightedDates,
  allowClear = false,
  className,
}) => {
  const [open, setOpen] = useState(false)
  const [viewMode, setViewMode] = useState<"days" | "months">("days")
  const [viewYear, setViewYear] = useState<number>(() => {
    return (parseIsoDate(value) || new Date()).getFullYear()
  })
  const [viewMonth, setViewMonth] = useState<number>(() => {
    return (parseIsoDate(value) || new Date()).getMonth()
  })
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 })

  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)

  const todayIso = useMemo(() => toIsoDate(new Date()), [])

  const updatePosition = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const popoverWidth = 248
    const popoverHeight = 292
    const vw = window.innerWidth
    const vh = window.innerHeight

    let left = rect.left
    if (left + popoverWidth > vw - 8) {
      left = Math.max(8, vw - popoverWidth - 8)
    }

    let top = rect.bottom + 6
    if (top + popoverHeight > vh - 8 && rect.top - popoverHeight - 6 > 8) {
      top = rect.top - popoverHeight - 6
    }

    setCoords({ top, left })
  }, [])

  const handleOpenToggle = () => {
    if (!open) {
      const base = parseIsoDate(value) || new Date()
      setViewYear(base.getFullYear())
      setViewMonth(base.getMonth())
      setViewMode("days")
      updatePosition()
      setOpen(true)
    } else {
      setOpen(false)
    }
  }

  useEffect(() => {
    if (!open) return
    const onMouseDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (triggerRef.current?.contains(t) || popoverRef.current?.contains(t)) {
        return
      }
      setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    const onViewportChange = () => updatePosition()

    document.addEventListener("mousedown", onMouseDown)
    document.addEventListener("keydown", onKeyDown)
    window.addEventListener("resize", onViewportChange)
    window.addEventListener("scroll", onViewportChange, true)
    return () => {
      document.removeEventListener("mousedown", onMouseDown)
      document.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("resize", onViewportChange)
      window.removeEventListener("scroll", onViewportChange, true)
    }
  }, [open, updatePosition])

  // Build Monday-first 42-day calendar grid for (viewYear, viewMonth)
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1)
    const jsDay = firstOfMonth.getDay() // 0 = Sun ... 6 = Sat
    const mondayOffset = (jsDay + 6) % 7 // 0 = Mon ... 6 = Sun
    const gridStart = new Date(viewYear, viewMonth, 1 - mondayOffset)

    const cells: Array<{ iso: string; day: number; inMonth: boolean }> = []
    for (let i = 0; i < 42; i++) {
      const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i)
      cells.push({
        iso: toIsoDate(dt),
        day: dt.getDate(),
        inMonth: dt.getMonth() === viewMonth && dt.getFullYear() === viewYear,
      })
    }
    return cells
  }, [viewYear, viewMonth])

  const stepMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth())
  }

  const normalizedRange = useMemo(() => {
    if (!rangeStart || !rangeEnd) return null
    return rangeStart <= rangeEnd
      ? { start: rangeStart, end: rangeEnd }
      : { start: rangeEnd, end: rangeStart }
  }, [rangeStart, rangeEnd])

  const formattedValue = formatDisplayDate(value)

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleOpenToggle}
        title={title}
        className={cn(
          "h-7 w-full px-2 rounded border text-[10.5px] font-sans tabular-nums flex items-center justify-between gap-1.5 transition-colors cursor-pointer select-none",
          "bg-muted/20 hover:bg-muted/40 border-border/70 text-foreground",
          open && "border-sky-500/70 ring-1 ring-sky-500/40 bg-muted/40",
          className
        )}
      >
        <span className={cn("truncate", !formattedValue && "text-muted-foreground/70")}>
          {formattedValue || placeholder}
        </span>
        <CalendarIcon
          className={cn(
            "h-3 w-3 shrink-0 transition-colors",
            open ? "text-sky-500" : "text-muted-foreground"
          )}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[100] w-[248px] rounded-lg border border-border bg-popover text-popover-foreground shadow-2xl p-2.5 select-none animate-in fade-in-0 zoom-in-95 duration-100"
          >
            {/* Header Navigation */}
            <div className="flex items-center justify-between gap-1 mb-2 pb-1.5 border-b border-border/60">
              <button
                type="button"
                onClick={() =>
                  viewMode === "days" ? stepMonth(-1) : setViewYear((y) => y - 1)
                }
                className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer"
                title={viewMode === "days" ? "Previous month" : "Previous year"}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setViewMode((m) => (m === "days" ? "months" : "days"))}
                className="px-2 py-0.5 rounded text-[11.5px] font-semibold font-sans text-foreground hover:bg-muted/70 transition-colors cursor-pointer"
                title="Switch month / year view"
              >
                {viewMode === "days"
                  ? `${MONTH_NAMES[viewMonth]} ${viewYear}`
                  : `${viewYear}`}
              </button>

              <button
                type="button"
                onClick={() =>
                  viewMode === "days" ? stepMonth(1) : setViewYear((y) => y + 1)
                }
                className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer"
                title={viewMode === "days" ? "Next month" : "Next year"}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {viewMode === "months" ? (
              /* Quick Month Selector */
              <div className="grid grid-cols-3 gap-1.5 py-1">
                {SHORT_MONTHS.map((mName, mIdx) => {
                  const isCurrent = mIdx === viewMonth
                  return (
                    <button
                      key={mName}
                      type="button"
                      onClick={() => {
                        setViewMonth(mIdx)
                        setViewMode("days")
                      }}
                      className={cn(
                        "h-7 rounded text-[11px] font-medium font-sans transition-colors cursor-pointer",
                        isCurrent
                          ? "bg-primary text-primary-foreground font-semibold"
                          : "text-foreground/85 hover:bg-muted/70 hover:text-foreground"
                      )}
                    >
                      {mName}
                    </button>
                  )
                })}
              </div>
            ) : (
              <>
                {/* Weekday Header */}
                <div className="grid grid-cols-7 gap-0.5 mb-1">
                  {WEEKDAYS.map((wd) => (
                    <div
                      key={wd}
                      className="h-5 flex items-center justify-center text-[9.5px] font-semibold text-muted-foreground font-sans"
                    >
                      {wd}
                    </div>
                  ))}
                </div>

                {/* Day Grid */}
                <div className="grid grid-cols-7 gap-0.5">
                  {calendarDays.map((cell) => {
                    const isSelected = value === cell.iso
                    const isToday = todayIso === cell.iso
                    const count = highlightedDates?.[cell.iso] || 0
                    const inRange =
                      normalizedRange &&
                      cell.iso >= normalizedRange.start &&
                      cell.iso <= normalizedRange.end

                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => {
                          onChange(cell.iso)
                          setOpen(false)
                        }}
                        title={
                          count > 0
                            ? `${formatDisplayDate(cell.iso)} • ${count} recording${count === 1 ? "" : "s"}`
                            : formatDisplayDate(cell.iso)
                        }
                        className={cn(
                          "relative h-7 rounded text-[11px] font-sans tabular-nums flex flex-col items-center justify-center transition-colors cursor-pointer",
                          !cell.inMonth && "text-muted-foreground/35 hover:text-muted-foreground/70",
                          cell.inMonth && !isSelected && "text-foreground hover:bg-muted/80",
                          inRange && !isSelected && "bg-sky-500/10 text-sky-500 dark:text-sky-300",
                          isToday && !isSelected && "ring-1 ring-inset ring-sky-500/45 font-semibold",
                          isSelected && "bg-sky-500 text-white font-semibold shadow-sm hover:bg-sky-500"
                        )}
                      >
                        <span>{cell.day}</span>
                        {count > 0 && (
                          <span
                            className={cn(
                              "absolute bottom-0.5 h-1 w-1 rounded-full",
                              isSelected ? "bg-white/90" : "bg-emerald-500"
                            )}
                          />
                        )}
                      </button>
                    )
                  })}
                </div>
              </>
            )}

            {/* Footer Shortcuts */}
            <div className="mt-2 pt-1.5 border-t border-border/60 flex items-center justify-between text-[10px] font-sans">
              <button
                type="button"
                onClick={() => {
                  onChange(todayIso)
                  setOpen(false)
                }}
                className="px-2 py-0.5 rounded text-sky-500 hover:bg-sky-500/10 font-semibold transition-colors cursor-pointer"
              >
                Today
              </button>
              <div className="flex items-center gap-1.5">
                {highlightedDates && Object.keys(highlightedDates).length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[9px] text-muted-foreground">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Data
                  </span>
                )}
                {allowClear && value && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange("")
                      setOpen(false)
                    }}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    <X className="h-2.5 w-2.5" />
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
