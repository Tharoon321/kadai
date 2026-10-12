// Click the map to choose a point (used for a shop's location).
import { useEffect, useState } from 'react'
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet'

const VIT_CHENNAI = [12.8406, 80.1534]
const PIN_STYLE = { color: '#166534', fillColor: '#22c55e', fillOpacity: 0.95, weight: 3 }

function ClickToPick({ onPick }) {
  useMapEvents({ click: (event) => onPick({ lat: event.latlng.lat, lng: event.latlng.lng }) })
  return null
}

// Moves the map only when asked (after "use my location"), not on every click.
function FlyTo({ target }) {
  const map = useMap()
  useEffect(() => {
    if (target) map.setView([target.lat, target.lng], 17)
  }, [target, map])
  return null
}

// value: { lat, lng } or null
export default function LocationPicker({ value, onChange, height = 280 }) {
  const [flyTarget, setFlyTarget] = useState(null)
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
        setFlyTarget(point)
        setLocating(false)
      },
      () => {
        setError("Couldn't get your location. Click the map where the shop is.")
        setLocating(false)
      },
      { timeout: 10000 },
    )
  }

  return (
    <div className="location-picker">
      <div className="map" style={{ height }}>
        <MapContainer
          center={value ? [value.lat, value.lng] : VIT_CHENNAI}
          zoom={value ? 17 : 14}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClickToPick onPick={onChange} />
          <FlyTo target={flyTarget} />
          {value && <CircleMarker center={[value.lat, value.lng]} radius={10} pathOptions={PIN_STYLE} />}
        </MapContainer>
      </div>
      <div className="location-bar">
        <span className="muted small">
          {value ? `📍 Pinned at ${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}` : 'Click the map where your shop is.'}
        </span>
        <button type="button" className="button small" onClick={pinMyLocation} disabled={locating}>
          {locating ? 'Finding you…' : "I'm at the shop now"}
        </button>
      </div>
      {error && <p className="location-error">{error}</p>}
    </div>
  )
}
