// The customer's position. Starts at VIT Chennai until they share their location.
import { createContext, useContext, useState } from 'react'
import { VIT_CHENNAI } from '../constants'

const DEFAULT_PLACE = { ...VIT_CHENNAI, label: 'VIT Chennai', isDefault: true }
const STORAGE_KEY = 'kadai.location'

function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lng)) return saved
  } catch {
    // storage blocked or broken: use the default
  }
  return DEFAULT_PLACE
}

const LocationContext = createContext(null)

export function LocationProvider({ children }) {
  const [place, setPlace] = useState(loadSaved)
  const [status, setStatus] = useState('idle') // idle | locating | error
  const [error, setError] = useState('')

  function save(next) {
    setPlace(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // not saved, still works for this visit
    }
  }

  function locateMe() {
    if (!navigator.geolocation) {
      setStatus('error')
      setError("Your browser can't share location. Showing shops near VIT Chennai.")
      return
    }
    setStatus('locating')
    setError('')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        save({ lat: position.coords.latitude, lng: position.coords.longitude, label: 'Your location', isDefault: false })
        setStatus('idle')
      },
      (err) => {
        setStatus('error')
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was blocked. Allow it in your browser, or keep using VIT Chennai.'
            : "We couldn't find your location. Showing shops near VIT Chennai.",
        )
      },
      { timeout: 10000, maximumAge: 300000 },
    )
  }

  function resetToDefault() {
    save(DEFAULT_PLACE)
    setStatus('idle')
    setError('')
  }

  return (
    <LocationContext.Provider value={{ place, status, error, locateMe, resetToDefault }}>
      {children}
    </LocationContext.Provider>
  )
}

export const useLocationPlace = () => useContext(LocationContext)
