// Leaflet map with OpenStreetMap tiles: you in blue, shops in green (grey when closed).
import { useEffect } from 'react'
import { CircleMarker, Popup, useMap } from 'react-leaflet'
import { Link } from 'react-router-dom'
import { VIT_CHENNAI } from '../constants'
import BaseMap from './BaseMap'

const YOU_STYLE = { color: '#1d4ed8', fillColor: '#3b82f6', fillOpacity: 0.9, weight: 3 }
const OPEN_STYLE = { color: '#166534', fillColor: '#22c55e', fillOpacity: 0.9, weight: 2 }
const CLOSED_STYLE = { color: '#4b5563', fillColor: '#9ca3af', fillOpacity: 0.9, weight: 2 }

// Zoom so every point is visible whenever the points change. Not animated: Leaflet throws
// if the page is left while the map is still moving.
function FitToPoints({ points }) {
  const map = useMap()
  const key = points.map((p) => p.join(',')).join('|')
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 15, { animate: false })
    else if (points.length > 1) map.fitBounds(points, { padding: [30, 30], maxZoom: 16, animate: false })
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

// you: { lat, lng, label }   stores: [{ id, name, lat, lng, isOpen, subtitle }]
export default function MapView({ you, stores = [], height = 320 }) {
  const points = [...(you ? [[you.lat, you.lng]] : []), ...stores.map((s) => [s.lat, s.lng])]
  const center = points[0] || [VIT_CHENNAI.lat, VIT_CHENNAI.lng]

  return (
    <BaseMap center={center} height={height} scrollWheelZoom={false}>
      <FitToPoints points={points} />
      {you && (
        <CircleMarker center={[you.lat, you.lng]} radius={8} pathOptions={YOU_STYLE}>
          <Popup>{you.label}</Popup>
        </CircleMarker>
      )}
      {stores.map((store) => (
        <CircleMarker
          key={store.id}
          center={[store.lat, store.lng]}
          radius={10}
          pathOptions={store.isOpen ? OPEN_STYLE : CLOSED_STYLE}
        >
          <Popup>
            <strong>{store.name}</strong>
            {!store.isOpen && <div>Closed now</div>}
            {store.subtitle && <div>{store.subtitle}</div>}
            <Link to={`/store/${store.id}`}>Open shop page</Link>
          </Popup>
        </CircleMarker>
      ))}
    </BaseMap>
  )
}
