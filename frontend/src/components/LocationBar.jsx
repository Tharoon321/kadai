import { MapPin } from 'lucide-react'
import { useLocationPlace } from '../context/LocationContext'

// Shows where we search from, with a "Use my location" button.
export default function LocationBar() {
  const { place, status, error, locateMe, resetToDefault } = useLocationPlace()

  return (
    <div className="location-bar">
      <span className="location-label">
        <MapPin size={16} className="icon" aria-hidden="true" /> Near <strong>{place.label}</strong>
      </span>
      <button type="button" className="button small" onClick={locateMe} disabled={status === 'locating'}>
        {status === 'locating' ? 'Finding you…' : 'Use my location'}
      </button>
      {!place.isDefault && (
        <button type="button" className="link-button small" onClick={resetToDefault}>
          Use VIT Chennai
        </button>
      )}
      {error && <p className="location-error">{error}</p>}
    </div>
  )
}
