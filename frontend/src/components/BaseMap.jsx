// An empty OpenStreetMap map. MapView and LocationPicker draw on top of it.
import 'leaflet/dist/leaflet.css'
import { useEffect } from 'react'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'

// Leaflet finishes a zoom with a timer, and throws if the map is gone by then.
// Marking the zoom as finished when the page is left makes the timer do nothing.
function EndZoomOnLeave() {
  const map = useMap()
  useEffect(() => () => {
    map._animatingZoom = false
  }, [map])
  return null
}

// center: [lat, lng]   options: any other MapContainer prop
export default function BaseMap({ center, zoom = 14, height, children, ...options }) {
  return (
    <div className="map" style={{ height }}>
      <MapContainer center={center} zoom={zoom} style={{ height: '100%', width: '100%' }} {...options}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <EndZoomOnLeave />
        {children}
      </MapContainer>
    </div>
  )
}
