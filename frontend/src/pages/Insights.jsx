import { ArrowRight, MapPin, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getInsights } from '../api'
import ErrorBoundary from '../components/ErrorBoundary'
import { canDraw3D } from '../components/insights/canDraw3D'
import KpiTiles from '../components/insights/KpiTiles'
import { headline, METRICS } from '../components/insights/layout'
import PriceGaps from '../components/insights/PriceGaps'
import Scene from '../components/insights/Scene'
import ShopTable from '../components/insights/ShopTable'
import LoadError from '../components/LoadError'
import OpenTag from '../components/OpenTag'
import StatusMessage from '../components/StatusMessage'
import { km } from '../format'
import { usePolling } from '../usePolling'
import { useReducedMotion } from '../useReducedMotion'
import '../insights.css'

const REFRESH_MS = 30000
const HAS_3D = canDraw3D()

function Finding({ stores }) {
  const found = headline(stores)
  if (!found) {
    return <><h1>Prices around VIT Chennai</h1><p className="lead">Every shop on Kadai, what it stocks and where it is cheapest.</p></>
  }
  const { nearest, cheapest, same } = found
  const items = (number) => `${number} item${number === 1 ? '' : 's'}`
  return same ? (
    <>
      <h1>Closest is also cheapest today</h1>
      <p className="lead">{nearest.name}, {km(nearest.distance_km)} from VIT Chennai, has more best prices than any other shop: {items(nearest.best_prices)}.</p>
    </>
  ) : (
    <>
      <h1>Closest isn’t always cheapest</h1>
      <p className="lead">
        {cheapest.name}, {km(cheapest.distance_km)} from VIT Chennai, has the best price on {items(cheapest.best_prices)}, more than
        any other shop. The nearest shop, {nearest.name}, has it on {nearest.best_prices}.
      </p>
    </>
  )
}

function ShopPanel({ store, onClose }) {
  return (
    <aside className="shop-panel" aria-live="polite">
      <button type="button" className="icon-button" onClick={onClose} aria-label="Close shop details"><X size={18} /></button>
      <p className="shop-panel-name">{store.name}</p>
      <p><OpenTag isOpen={store.is_open} /></p>
      <p className="small">{store.address}</p>
      <dl>
        <div><dt>Distance</dt><dd>{km(store.distance_km)}</dd></div>
        {Object.entries(METRICS).map(([key, { label }]) => (
          <div key={key}><dt>{label}</dt><dd>{store[key].toLocaleString('en-IN')}</dd></div>
        ))}
      </dl>
      <Link to={`/store/${store.store_id}`} className="button primary small">See products <ArrowRight size={16} aria-hidden="true" /></Link>
    </aside>
  )
}

export default function Insights() {
  const { data, error, reload } = usePolling(getInsights, REFRESH_MS)
  const [metric, setMetric] = useState('best_prices')
  const [selectedId, setSelectedId] = useState(null)
  const still = useReducedMotion()

  if (!data) {
    return (
      <div className="page">
        {error ? (
          <LoadError title="Couldn't load the market" error={error} onRetry={reload} />
        ) : (
          <StatusMessage type="loading" title="Setting up the market…" />
        )}
      </div>
    )
  }

  const { totals, stores, price_gaps: gaps } = data
  if (!stores.length) {
    return <div className="page"><StatusMessage type="empty" title="No shops yet">Insights appear as soon as the first shop is listed.</StatusMessage></div>
  }
  const selected = stores.find((store) => store.store_id === selectedId)
  const no3D = <p className="scene-off">This device can’t draw the 3D view. The same numbers are in the table below.</p>

  return (
    <div className="page insights">
      <header className="insights-head">
        <p className="eyebrow"><MapPin size={15} aria-hidden="true" /> Market around VIT Chennai</p>
        <Finding stores={stores} />
      </header>

      <section className="stage" aria-label="3D view of the shops">
        {HAS_3D ? (
          <ErrorBoundary fallback={no3D}>
            <Scene stores={stores} metric={metric} selectedId={selectedId} onSelect={setSelectedId} still={still} />
          </ErrorBoundary>
        ) : no3D}
        <div className="stage-controls" role="group" aria-label="What the crates show">
          {Object.entries(METRICS).map(([key, { label }]) => (
            <button key={key} type="button" className={key === metric ? 'active' : ''} aria-pressed={key === metric} onClick={() => setMetric(key)}>
              {label}
            </button>
          ))}
        </div>
        <ul className="stage-legend">
          <li><span className="key crate" /> {METRICS[metric].legend}</li>
          <li><span className="key open" /> Open now</li>
          <li><span className="key closed" /> Closed now</li>
        </ul>
        {selected && <ShopPanel store={selected} onClose={() => setSelectedId(null)} />}
      </section>
      <p className="muted small stage-note">
        Drag to turn, choose a shop for details. Rings mark the distance from campus; shops close to each other are moved slightly apart.
      </p>

      <KpiTiles totals={totals} />
      <div className="insights-columns">
        <PriceGaps gaps={gaps} />
        <ShopTable stores={stores} metric={metric} selectedId={selectedId} onSelect={setSelectedId} />
      </div>
      {error && <p className="warning" role="status">These numbers may be out of date: {error.message}</p>}
    </div>
  )
}
