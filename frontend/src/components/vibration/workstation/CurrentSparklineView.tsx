import React from "react"

export interface CurrentSparklineViewProps {
  history: Array<{ time: number; value: number }>
  idleMin?: number | null
  idleMax?: number | null
  target?: number | null
  channel?: string
}

/**
 * Real-time SVG sparkline component for live current node value stream.
 * Displays True-RMS current over time, target idle thresholds, and pulse cursor.
 */
export const CurrentSparklineView: React.FC<CurrentSparklineViewProps> = ({
  history,
  idleMin,
  idleMax,
  target,
}) => {
  const width = 280
  const height = 54
  const padTop = 4
  const padBottom = 4
  const usableH = height - padTop - padBottom

  const values = history.length > 0 ? history.map((h) => h.value) : [0]
  const minVal = Math.max(0, Math.min(...values, idleMin ?? 0) * 0.9)
  const maxVal = Math.max(...values, idleMax ?? 4.0, (target ?? 3.0) * 1.2, 0.5) * 1.15
  const range = maxVal - minVal || 1.0

  const points = history.length > 0 ? history : [{ time: 0, value: 0 }, { time: 1, value: 0 }]
  const coords = points.map((p, idx) => {
    const x = (idx / (points.length - 1 || 1)) * width
    const y = height - padBottom - ((p.value - minVal) / range) * usableH
    return { x, y }
  })

  const pathD = coords.reduce((acc, c, i) => `${acc} ${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`, "")
  const areaD = `${pathD} L ${width} ${height} L 0 ${height} Z`
  const lastPoint = coords[coords.length - 1] || { x: width, y: height / 2 }

  const yIdleMin = idleMin != null ? height - padBottom - ((idleMin - minVal) / range) * usableH : null
  const yIdleMax = idleMax != null ? height - padBottom - ((idleMax - minVal) / range) * usableH : null
  const yTarget = target != null ? height - padBottom - ((target - minVal) / range) * usableH : null

  return (
    <div className="relative w-full rounded-md bg-slate-100/80 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-zinc-800/80 overflow-hidden">
      <div className="relative h-[54px] w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full overflow-hidden"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="currentSparkGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {yIdleMin != null && yIdleMax != null && yIdleMin - yIdleMax >= 3 && (
            <rect
              x="0"
              y={Math.max(0, yIdleMax)}
              width={width}
              height={Math.min(height, yIdleMin - yIdleMax)}
              fill="rgba(16, 185, 129, 0.08)"
            />
          )}

          {yTarget != null && yTarget >= 0 && yTarget <= height && (
            <line
              x1="0"
              y1={yTarget}
              x2={width}
              y2={yTarget}
              stroke="rgba(16, 185, 129, 0.55)"
              strokeDasharray="3 3"
              strokeWidth="0.9"
            />
          )}

          <path d={areaD} fill="url(#currentSparkGradient)" />

          <path
            d={pathD}
            fill="none"
            stroke="#d97706"
            className="stroke-amber-600 dark:stroke-amber-400"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <circle cx={lastPoint.x} cy={lastPoint.y} r="2.5" className="fill-amber-600 dark:fill-amber-400" fill="#d97706" />
        </svg>
      </div>
    </div>
  )
}
