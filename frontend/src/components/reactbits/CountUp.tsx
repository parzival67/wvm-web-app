import React, { useEffect, useState } from "react"

interface CountUpProps {
  to: number
  from?: number
  durationMs?: number
  decimals?: number
  suffix?: string
  className?: string
}

/**
 * ReactBits-inspired smooth numeric CountUp display for live telemetry metrics.
 */
export const CountUp: React.FC<CountUpProps> = ({
  to,
  from = 0,
  durationMs = 450,
  decimals = 0,
  suffix = "",
  className = "",
}) => {
  const [val, setVal] = useState<number>(to)

  useEffect(() => {
    const startVal = Number.isFinite(val) ? val : from
    if (startVal === to) return

    let rafId = 0
    const startTime = performance.now()

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs)
      const eased = 1 - Math.pow(1 - progress, 3)
      setVal(startVal + (to - startVal) * eased)
      if (progress < 1) {
        rafId = requestAnimationFrame(tick)
      }
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to, durationMs])

  const formatted = decimals > 0 ? val.toFixed(decimals) : Math.round(val).toString()

  return (
    <span className={className}>
      {formatted}
      {suffix}
    </span>
  )
}

export default CountUp
