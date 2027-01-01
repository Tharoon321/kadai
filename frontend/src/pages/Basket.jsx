import { Lightbulb } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { compareBasket, placeOrder } from '../api'
import DeliveryModePicker from '../components/DeliveryModePicker'
import LoadError from '../components/LoadError'
import LocationBar from '../components/LocationBar'
import OpenTag from '../components/OpenTag'
import QtyStepper from '../components/QtyStepper'
import StatusMessage from '../components/StatusMessage'
import { useAuth } from '../context/AuthContext'
import { useBasket } from '../context/BasketContext'
import { useLocationPlace } from '../context/LocationContext'
import { RADII_KM } from '../constants'
import { km, rupees } from '../format'

export default function Basket() {
  const basket = useBasket()
  const { place } = useLocationPlace()
  const { session } = useAuth()
  const navigate = useNavigate()

  const [newItem, setNewItem] = useState('')
  const [radiusKm, setRadiusKm] = useState(5)
  const [result, setResult] = useState(null)
  const [comparing, setComparing] = useState(false)
  const [error, setError] = useState(null)
  const [openStore, setOpenStore] = useState(null) // store_id whose items are shown
  const [orderStore, setOrderStore] = useState(null) // store_id being ordered from
  const [mode, setMode] = useState('pickup')
  const [placing, setPlacing] = useState(false)
  const [orderError, setOrderError] = useState('')

  // Any change to the list or place makes an old comparison wrong, even one still loading.
  const latestCompare = useRef(0)
  const basketKey = JSON.stringify(basket.items)
  useEffect(() => {
    latestCompare.current += 1
    setComparing(false)
    setError(null)
    setResult(null)
    setOrderStore(null)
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
      if (request === latestCompare.current) setResult(compared)
    } catch (err) {
      if (request === latestCompare.current) setError(err)
    } finally {
      if (request === latestCompare.current) setComparing(false)
    }
  }

  async function orderFrom(store) {
    setPlacing(true)
    setOrderError('')
    try {
      const order = await placeOrder({
        storeId: store.store_id,
        deliveryMode: mode,
        items: store.matched_items.map((line) => ({ productId: line.product_id, qty: line.qty })),
      })
      navigate(`/orders/${order.order_id}`, { state: { message: order.message } })
    } catch (err) {
      setOrderError(err.message)
      setPlacing(false)
    }
  }

  return (
    <div className="page">
      <h1>Your basket</h1>
      <p className="muted">Add everything you need. Kadai finds which nearby shop has it all for the least.</p>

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
            {basket.items.map((item) => (
              <li key={item.name}>
                <span className="basket-name">{item.name}</span>
                <QtyStepper value={item.qty} min={1} label={`Quantity of ${item.name}`} onChange={(qty) => basket.setQty(item.name, qty)} />
                <button type="button" className="link-button danger" onClick={() => basket.remove(item.name)}>Remove</button>
              </li>
            ))}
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
              {comparing ? 'Comparing…' : 'Compare shops'}
            </button>
            <button type="button" className="link-button" onClick={basket.clear}>Clear basket</button>
          </div>
        </>
      )}

      {comparing && <StatusMessage type="loading" title="Checking every nearby shop…" />}
      {error && !comparing && <LoadError title="Couldn't compare shops" error={error} onRetry={compare} />}

      {result && !comparing && (
        result.stores.length === 0 ? (
          <StatusMessage type="empty" title={`No shop within ${radiusKm} km has any of these items`}>
            Try a bigger distance or different item names.
          </StatusMessage>
        ) : (
          <section className="compare">
            <div className="ai-note">
              <Lightbulb size={20} className="icon" aria-hidden="true" />
              <p>{result.explanation}</p>
            </div>

            <table className="compare-table">
              <thead>
                <tr>
                  <th>Shop</th>
                  <th>Items</th>
                  <th>Missing</th>
                  <th className="num">Total</th>
                  <th><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {result.stores.map((store) => (
                  <Fragment key={store.store_id}>
                    <tr className={store.store_id === result.best_store_id ? 'best' : ''}>
                      <td data-label="Shop">
                        {store.store_id === result.best_store_id && <span className="tag tag-best">Best choice</span>}{' '}
                        <Link to={`/store/${store.store_id}`}>{store.store_name}</Link>
                        <div className="muted small">{km(store.distance_km)} · <OpenTag isOpen={store.is_open} /></div>
                      </td>
                      <td data-label="Items">
                        {store.items_found} of {store.items_found + store.items_missing.length}
                        {store.complete && <span className="tick"> ✓ all</span>}
                      </td>
                      <td data-label="Missing">{store.items_missing.length ? store.items_missing.join(', ') : '—'}</td>
                      <td data-label="Total" className="num price">{rupees(store.basket_total)}</td>
                      <td className="actions">
                        <div className="actions-inner">
                          <button type="button" className="link-button" onClick={() => setOpenStore(openStore === store.store_id ? null : store.store_id)}>
                            {openStore === store.store_id ? 'Hide items' : 'See items'}
                          </button>
                          {store.is_open && (
                            <button type="button" className="button small" onClick={() => { setOrderStore(store.store_id); setOpenStore(store.store_id); setOrderError('') }}>
                              Order here
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {openStore === store.store_id && (
                      <tr className="detail-row">
                        <td colSpan={5}>
                          <ul className="plain-list">
                            {store.matched_items.map((line) => (
                              <li key={line.product_id}>
                                {line.qty} × {line.product_name} ({line.unit}) — {rupees(line.unit_price)} each = <strong>{rupees(line.line_total)}</strong>
                                <span className="muted small"> for “{line.item}”</span>
                              </li>
                            ))}
                          </ul>
                          {orderStore === store.store_id && (
                            <div className="order-inline">
                              {store.items_missing.length > 0 && (
                                <p className="warning">This shop doesn't have: {store.items_missing.join(', ')}. Your order will be {rupees(store.basket_total)} without them.</p>
                              )}
                              <DeliveryModePicker value={mode} onChange={setMode} name={`mode-${store.store_id}`} />
                              {orderError && <StatusMessage type="error" title="Order not placed">{orderError}</StatusMessage>}
                              {session ? (
                                <button type="button" className="button primary wide" onClick={() => orderFrom(store)} disabled={placing}>
                                  {placing ? 'Placing order…' : `Place order · ${rupees(store.basket_total)}`}
                                </button>
                              ) : (
                                <Link className="button primary wide" to="/login?next=%2Fbasket">Log in to place the order</Link>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </section>
        )
      )}
    </div>
  )
}
