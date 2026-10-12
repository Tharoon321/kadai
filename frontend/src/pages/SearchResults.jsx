import { Link, useSearchParams } from 'react-router-dom'
import { searchProducts } from '../api'
import LocationBar from '../components/LocationBar'
import MapView from '../components/MapView'
import OpenTag from '../components/OpenTag'
import SearchBox from '../components/SearchBox'
import StatusMessage from '../components/StatusMessage'
import { useBasket } from '../context/BasketContext'
import { useLocationPlace } from '../context/LocationContext'
import { km, rupees } from '../format'
import { useApi } from '../useApi'

const RADII = [2, 5, 10, 20]

// One map pin per shop, using its first (best-sorted) result for the popup.
function shopsOnMap(results) {
  const seen = new Map()
  for (const row of results) {
    if (!seen.has(row.store_id)) {
      seen.set(row.store_id, {
        id: row.store_id,
        name: row.store_name,
        lat: row.store_lat,
        lng: row.store_lng,
        isOpen: row.is_open,
        subtitle: `${row.product_name} · ${rupees(row.price)}`,
      })
    }
  }
  return [...seen.values()]
}

export default function SearchResults() {
  const [params, setParams] = useSearchParams()
  const q = (params.get('q') || '').trim()
  const sortBy = params.get('sort') === 'price' ? 'price' : 'distance'
  const radiusKm = RADII.includes(Number(params.get('radius'))) ? Number(params.get('radius')) : 5
  const { place } = useLocationPlace()
  const basket = useBasket()

  const { loading, error, data, retry } = useApi(
    () => (q ? searchProducts({ q, lat: place.lat, lng: place.lng, radiusKm, sortBy }) : Promise.resolve(null)),
    [q, sortBy, radiusKm, place.lat, place.lng],
  )

  function setParam(key, value) {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next, { replace: true })
  }

  const results = data?.results || []
  const searchedFor = data?.searched_for || q
  const biggerRadius = RADII.find((r) => r > radiusKm)

  return (
    <div className="page">
      <SearchBox initial={q} key={q} />
      <LocationBar />

      {!q ? (
        <StatusMessage type="empty" title="What are you looking for?">Type a product name above.</StatusMessage>
      ) : (
        <>
          <div className="toolbar">
            <div className="segmented" role="group" aria-label="Sort results">
              <button type="button" className={sortBy === 'distance' ? 'active' : ''} onClick={() => setParam('sort', 'distance')}>
                Nearest
              </button>
              <button type="button" className={sortBy === 'price' ? 'active' : ''} onClick={() => setParam('sort', 'price')}>
                Cheapest
              </button>
            </div>
            <label className="radius">
              Within
              <select value={radiusKm} onChange={(e) => setParam('radius', e.target.value)}>
                {RADII.map((r) => <option key={r} value={r}>{r} km</option>)}
              </select>
            </label>
          </div>

          {loading && <StatusMessage type="loading" title="Looking in nearby shops…" />}

          {!loading && error && (
            <StatusMessage
              type="error"
              title="Search didn't work"
              action={<button type="button" className="button" onClick={retry}>Try again</button>}
            >
              {error.message}
            </StatusMessage>
          )}

          {!loading && !error && results.length === 0 && (
            <StatusMessage
              type="empty"
              title={`No shops within ${radiusKm} km have “${q}”`}
              action={biggerRadius && (
                <button type="button" className="button" onClick={() => setParam('radius', biggerRadius)}>
                  Search within {biggerRadius} km
                </button>
              )}
            >
              Try another word, or check the spelling.
            </StatusMessage>
          )}

          {!loading && !error && results.length > 0 && (
            <>
              <div className="results-header">
                <p>
                  <strong>{data.count}</strong> result{data.count > 1 ? 's' : ''}
                  {searchedFor.toLowerCase() !== q.toLowerCase() && <> for <strong>“{searchedFor}”</strong> (you typed “{q}”)</>}
                </p>
                {basket.has(searchedFor) ? (
                  <Link to="/basket" className="button small">In your basket ✓</Link>
                ) : (
                  <button type="button" className="button small" disabled={basket.full} onClick={() => basket.add(searchedFor)}>
                    + Add “{searchedFor}” to basket
                  </button>
                )}
              </div>

              <div className="results-layout">
                <ul className="result-list">
                  {results.map((row) => (
                    <li key={row.product_id} className="card result">
                      <div className="result-main">
                        <p className="result-name">
                          {row.product_name} <span className="muted">· {row.unit}</span>
                        </p>
                        <p className="result-store">
                          <Link to={`/store/${row.store_id}`}>{row.store_name}</Link>
                          <span className="muted"> · {km(row.distance_km)}</span> <OpenTag isOpen={row.is_open} />
                        </p>
                      </div>
                      <div className="result-side">
                        <span className="price">{rupees(row.price)}</span>
                        <Link className="small-link" to={`/report/${row.product_id}?store=${row.store_id}`}>Report price</Link>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="results-map">
                  <MapView you={place} stores={shopsOnMap(results)} height={360} />
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
