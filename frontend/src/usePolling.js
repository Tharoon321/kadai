import { useEffect, useState } from 'react'

// Run an API call now and every `everyMs`, so new data appears on its own.
// Pauses while the tab is hidden and refreshes when it is shown again.
// A failed refresh sets `error` but keeps the last good data.
// Pass a function that never changes, such as one imported from api.js.
export function usePolling(load, everyMs) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stopped = false
    let busy = false

    async function refresh() {
      if (busy || document.hidden) return
      busy = true
      try {
        const next = await load()
        if (stopped) return
        // Same answer: keep the same object, so nothing is drawn again.
        setData((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
        setError(null)
      } catch (err) {
        if (!stopped) setError(err)
      } finally {
        busy = false
      }
    }

    refresh()
    const timer = setInterval(refresh, everyMs)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load, everyMs, attempt])

  return { data, error, reload: () => setAttempt((n) => n + 1) }
}
