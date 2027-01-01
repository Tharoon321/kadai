import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../useReducedMotion'

const MS = 1100

// A number that counts up to its value, and from the old value to a new one after a refresh.
export default function CountUp({ value, decimals = 0, suffix = '' }) {
  const still = useReducedMotion()
  const [shown, setShown] = useState(0)
  const from = useRef(0)

  useEffect(() => {
    if (still) return undefined
    const start = performance.now()
    const first = from.current
    let frame
    function step(now) {
      const t = Math.min((now - start) / MS, 1)
      const current = first + (value - first) * (1 - (1 - t) ** 3)
      from.current = current
      setShown(current)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, still])

  const text = (number) =>
    number.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix

  return (
    <>
      <span aria-hidden="true">{text(still ? value : shown)}</span>
      <span className="visually-hidden">{text(value)}</span>
    </>
  )
}
