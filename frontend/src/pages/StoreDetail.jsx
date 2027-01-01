import { Clock, Phone } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getStore, getStoreProducts, placeOrder } from '../api'
import DeliveryModePicker from '../components/DeliveryModePicker'
import MapView from '../components/MapView'
import OpenTag from '../components/OpenTag'
import QtyStepper from '../components/QtyStepper'
import StatusMessage from '../components/StatusMessage'
import { useAuth } from '../context/AuthContext'
import { useLocationPlace } from '../context/LocationContext'
import { clock, rupees } from '../format'
import { useApi } from '../useApi'

export default function StoreDetail() {
  const { storeId } = useParams()
  const { session } = useAuth()
  const { place } = useLocationPlace()
  const navigate = useNavigate()
  const { loading, error, data, retry } = useApi(
    () => Promise.all([getStore(storeId), getStoreProducts(storeId)]),
    [storeId],
  )
  const [filter, setFilter] = useState('')
  const [cart, setCart] = useState({}) // product_id -> qty
  const [mode, setMode] = useState('pickup')
  const [placing, setPlacing] = useState(false)
  const [orderError, setOrderError] = useState('')

  if (loading) return <div className="page"><StatusMessage type="loading" title="Opening the shop…" /></div>
  if (error) {
    return (
      <div className="page">
        <StatusMessage
          type="error"
          title={error.status === 404 ? 'This shop is not on Kadai right now' : "Couldn't load this shop"}
          action={error.status === 404
            ? <Link to="/" className="button">Back to search</Link>
            : <button type="button" className="button" onClick={retry}>Try again</button>}
        >
          {error.status === 404 ? 'It may have closed or been suspended.' : error.message}
        </StatusMessage>
      </div>
    )
  }

  const [store, products] = data
  const shown = products.filter((p) => p.name_raw.toLowerCase().includes(filter.trim().toLowerCase())
    || p.name_normalized.includes(filter.trim().toLowerCase()))
  const chosen = products.filter((p) => cart[p.product_id] > 0)

  async function submitOrder() {
    setPlacing(true)
    setOrderError('')
    try {
      const order = await placeOrder({
        storeId: store.store_id,
        deliveryMode: mode,
        items: chosen.map((p) => ({ productId: p.product_id, qty: cart[p.product_id] })),
      })
      navigate(`/orders/${order.order_id}`, { state: { message: order.message } })
    } catch (err) {
      setOrderError(err.message)
      setPlacing(false)
    }
  }

  return (
    <div className="page">
      <section className="card store-header">
        <div>
          <h1>{store.name} <OpenTag isOpen={store.is_open} /></h1>
          <p className="muted">{store.address}</p>
          <p>
            <Clock size={15} className="icon" aria-hidden="true" /> {clock(store.open_time)} – {clock(store.close_time)} · <Phone size={15} className="icon" aria-hidden="true" /> <a href={`tel:${store.phone}`}>{store.phone}</a>
          </p>
        </div>
        <MapView you={place} stores={[{ id: store.store_id, name: store.name, lat: store.lat, lng: store.lng, isOpen: store.is_open }]} height={200} />
      </section>

      <div className="section-head">
        <h2>Products ({products.length})</h2>
        <input
          type="search"
          className="filter"
          placeholder="Filter this shop…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filter products"
        />
      </div>

      {shown.length === 0 ? (
        <StatusMessage type="empty" title={products.length ? 'Nothing matches that filter' : 'This shop has not listed products yet'} />
      ) : (
        <ul className="product-list">
          {shown.map((p) => (
            <li key={p.product_id} className="card product">
              <div className="result-main">
                <p className="result-name">{p.name_raw} <span className="muted">· {p.unit}</span></p>
                <p className="muted small">
                  {p.quantity > 0 ? `${p.quantity} in stock` : <span className="tag tag-closed">Out of stock</span>}
                  {' · '}
                  <Link className="small-link" to={`/report/${p.product_id}?store=${store.store_id}`}>Report price</Link>
                </p>
              </div>
              <div className="result-side">
                <span className="price">{rupees(p.price)}</span>
                {p.quantity > 0 && (
                  <QtyStepper
                    value={cart[p.product_id] || 0}
                    max={Math.min(p.quantity, 100)}
                    label={`Quantity of ${p.name_raw}`}
                    onChange={(qty) => setCart({ ...cart, [p.product_id]: qty })}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {chosen.length > 0 && (
        <section className="card order-panel" aria-label="Your order">
          <h2>Your order</h2>
          <ul className="plain-list">
            {chosen.map((p) => (
              <li key={p.product_id}>
                {cart[p.product_id]} × {p.name_raw} ({p.unit}) <span className="muted">at {rupees(p.price)} each</span>
              </li>
            ))}
          </ul>
          <p className="muted small">Kadai works out the exact total when you place the order.</p>
          <DeliveryModePicker value={mode} onChange={setMode} />
          {orderError && <StatusMessage type="error" title="Order not placed">{orderError}</StatusMessage>}
          {!store.is_open && <p className="warning">This shop is closed now, so it can't take orders.</p>}
          {session ? (
            <button type="button" className="button primary wide" onClick={submitOrder} disabled={placing || !store.is_open}>
              {placing ? 'Placing order…' : 'Place order'}
            </button>
          ) : (
            <Link className="button primary wide" to={`/login?next=${encodeURIComponent(`/store/${store.store_id}`)}`}>
              Log in to place the order
            </Link>
          )}
        </section>
      )}
    </div>
  )
}
