// Click the map to choose a point (used for a shop's location).
import { MapPin } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CircleMarker, useMap, useMapEvents } from 'react-leaflet'
import { VIT_CHENNAI } from '../constants'
import BaseMap from './BaseMap'

const PIN_STYLE = { color: '#166534', fillColor: '#22c55e', fillOpacity: 0.95, weight: 3 }

function ClickToPick({ onPick }) {
  useMapEvents({ click: (event) => onPick({ lat: event.latlng.lat, lng: event.latlng.lng }) })
  return null
}

// Moves the map only when asked (after "use my location"), not on every click.
function MoveTo({ target }) {
  const map = useMap()
  useEffect(() => {
    if (target) map.setView([target.lat, target.lng], 17, { animate: false })
  }, [target, map])
  return null
}

// value: { lat, lng } or null
// hint and locateLabel change the wording (defaults are for registering a shop).
export default function LocationPicker({
  value,
  onChange,
  height = 280,
  hint = 'Click the map where your shop is.',
  locateLabel = "I'm at the shop now",
}) {
  const [moveTarget, setMoveTarget] = useState(null)
  const [error, setError] = useState('')
  const [locating, setLocating] = useState(false)

  function pinMyLocation() {
    if (!navigator.geolocation) {
      setError("Your browser can't share location. Click the map instead.")
      return
    }
    setLocating(true)
    setError('')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude }
        onChange(point)
        setMoveTarget(point)
        setLocating(false)
      },
      () => {
        setError("Couldn't get your location. Allow location access, or click the map instead.")
        setLocating(false)
      },
      { timeout: 10000 },
    )
  }

  return (
    <div className="location-picker">
      <BaseMap
        center={value ? [value.lat, value.lng] : [VIT_CHENNAI.lat, VIT_CHENNAI.lng]}
        zoom={value ? 17 : 14}
        height={height}
      >
        <ClickToPick onPick={onChange} />
        <MoveTo target={moveTarget} />
        {value && <CircleMarker center={[value.lat, value.lng]} radius={10} pathOptions={PIN_STYLE} />}
      </BaseMap>
      <div className="location-bar">
        <span className="muted small">
          {value ? <><MapPin size={16} className="icon" aria-hidden="true" /> Pinned at {value.lat.toFixed(5)}, {value.lng.toFixed(5)}</> : hint}
        </span>
        <button type="button" className="button small" onClick={pinMyLocation} disabled={locating}>
          {locating ? 'Finding you…' : locateLabel}
        </button>
      </div>
      {error && <p className="location-error">{error}</p>}
    </div>
  )
}
