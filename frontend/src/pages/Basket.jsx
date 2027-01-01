import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { compareBasket } from '../api'
import LoadError from '../components/LoadError'
import LocationBar from '../components/LocationBar'
import QtyStepper from '../components/QtyStepper'
import StatusMessage from '../components/StatusMessage'
import PlaceTable from '../components/basket/PlaceTable'
import PlanCard from '../components/basket/PlanCard'
import { RADII_KM, sizesLike } from '../constants'
import { useBasket } from '../context/BasketContext'
import { useLocationPlace } from '../context/LocationContext'

export default function Basket() {
  const basket = useBasket()
  const { place } = useLocationPlace()

  const [newItem, setNewItem] = useState('')
  const [radiusKm, setRadiusKm] = useState(5)
  const [result, setResult] = useState(null)
  const [comparing, setComparing] = useState(false)
  const [error, setError] = useState(null)
  const [comparedSizes, setComparedSizes] = useState({}) // item name -> pack size used last time

  // Any change to the list or place makes an old comparison wrong, even one still loading.
  const latestCompare = useRef(0)
  const basketKey = JSON.stringify(basket.items)
  useEffect(() => {
    latestCompare.current += 1
    setComparing(false)
    setError(null)
    setResult(null)
  }, [basketKey, radiusKm, place.lat, place.lng])

  function addItem(event) {
    event.preventDefault()
    basket.add(newItem)
    setNewItem('')
  }

  async function compare() {
    const request = ++latestCompare.current
    setComparing(true)
    setError(null)
    try {
      const compared = await compareBasket({ items: basket.items, lat: place.lat, lng: place.lng, radiusKm })
      if (request !== latestCompare.current) return
      setResult(compared)
      setComparedSizes(Object.fromEntries(compared.items.map((item) => [item.product_name, item.unit])))
    } catch (err) {
      if (request === latestCompare.current) setError(err)
    } finally {
      if (request === latestCompare.current) setComparing(false)
    }
  }

  const hasSamples = result?.places.some((p) => p.matched_items.some((line) => line.source === 'sample'))

  return (
    <div className="page">
      <h1>Your basket</h1>
      <p className="muted">Add everything you need. Kadai compares nearby shops and online apps, and finds the best way to buy it all.</p>

      <form className="add-item" onSubmit={addItem}>
        <label htmlFor="new-item" className="visually-hidden">Add an item</label>
        <input id="new-item" value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Add an item, e.g. sugar" maxLength={100} />
        <button type="submit" className="button" disabled={!newItem.trim() || basket.full}>Add</button>
      </form>

      {basket.items.length === 0 ? (
        <StatusMessage type="empty" title="Your basket is empty" action={<Link to="/" className="button">Search products</Link>}>
          Add items here, or tap “Add to basket” on a search.
        </StatusMessage>
      ) : (
        <>
          <ul className="card basket-list">
            {basket.items.map((item) => {
              const sizes = sizesLike(item.unit || comparedSizes[item.name])
              return (
                <li key={item.name}>
                  <span className="basket-name">{item.name}</span>
                  {sizes.length > 0 && (
                    <select className="size-select" aria-label={`Pack size of ${item.name}`} value={item.unit || ''} onChange={(e) => basket.setUnit(item.name, e.target.value)}>
                      <option value="">{item.unit ? 'Usual size' : `Usual size (${comparedSizes[item.name]})`}</option>
                      {sizes.map((size) => <option key={size} value={size}>{size}</option>)}
                    </select>
                  )}
                  <QtyStepper value={item.qty} min={1} label={`Quantity of ${item.name}`} onChange={(qty) => basket.setQty(item.name, qty)} />
                  <button type="button" className="link-button danger" onClick={() => basket.remove(item.name)}>Remove</button>
                </li>
              )
            })}
          </ul>

          <LocationBar />
          <div className="toolbar">
            <label className="radius">
              Shops within
              <select value={radiusKm} onChange={(e) => setRadiusKm(Number(e.target.value))}>
                {RADII_KM.map((r) => <option key={r} value={r}>{r} km</option>)}
              </select>
            </label>
            <button type="button" className="button primary" onClick={compare} disabled={comparing}>
              {comparing ? 'Comparing…' : 'Compare prices'}
            </button>
            <button type="button" className="link-button" onClick={basket.clear}>Clear basket</button>
          </div>
        </>
      )}

      {comparing && <StatusMessage type="loading" title="Checking nearby shops and online apps…" />}
      {error && !comparing && <LoadError title="Couldn't compare prices" error={error} onRetry={compare} />}

      {result && !comparing && (
        result.places.length === 0 ? (
          <StatusMessage type="empty" title={`No shop within ${radiusKm} km and no online app has any of these items`}>
            Try a bigger distance or different item names.
          </StatusMessage>
        ) : (
          <>
            {hasSamples && (
              <p className="info small">Online prices and fees marked “Sample price” are demonstration data, not live prices from these apps.</p>
            )}
            <PlanCard plan={result.plan} single={result.single} saving={result.saving} explanation={result.explanation} notes={result.notes} />
            <section className="compare">
              <h2>All places</h2>
              <PlaceTable
                places={result.places}
                singleKey={result.single?.stops[0].key}
                units={Object.fromEntries(result.items.map((item) => [item.searched_for, item.unit]))}
                onPriceSaved={compare}
              />
            </section>
          </>
        )
      )}
    </div>
  )
}
