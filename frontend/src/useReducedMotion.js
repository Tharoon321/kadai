import { useSyncExternalStore } from 'react'

const query = window.matchMedia('(prefers-reduced-motion: reduce)')

function subscribe(onChange) {
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

// True when the person asked their device for less animation.
export const useReducedMotion = () => useSyncExternalStore(subscribe, () => query.matches)
