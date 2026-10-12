import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { assignPartner, changeOrderStatus, getOrder, myOrders } from '../../api'
import StatusMessage from '../../components/StatusMessage'
import StatusTracker from '../../components/StatusTracker'
import { MODE_LABELS, dateTime, isFinished, rupees, words } from '../../format'
import StoreSwitcher from './StoreSwitcher'
import { useShopStores } from './useShopStores'

const POLL_MS = 20000

// What the shop's buttons say for each next status.
const ACTION_LABELS = {
  confirmed: 'Confirm order',
  packed: 'Mark packed',
  picked_up: 'Customer collected it',
  out_for_delivery: 'Out for delivery',
  delivered: 'Mark delivered',
  cancelled: 'Cancel order',
}

// One order: summary row that opens into items, customer and action buttons.
function OrderCard({ summary, onChanged }) {
  const [open, setOpen] = useState(false)
  const [order, setOrder] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!open) return
    let cancelled = false
    getOrder(summary.order_id)
      .then((o) => !cancelled && setOrder(o))
      .catch((err) => !cancelled && setError(err.message))
    return () => {
      cancelled = true
    }
  }, [open, summary.order_id, summary.status])

  async function run(action, successNote = '') {
    setBusy(true)
    setError('')
    setNote('')
    try {
      const updated = await action()
      setOrder(updated)
      setNote(updated.message || successNote)
      setCode('')
      onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const needsCode = (status) => summary.delivery_mode === 'pickup' && status === 'picked_up'
  const needsPartner = order && order.delivery_mode === 'app_delivery' && !isFinished(order) && !order.delivery?.partner

  return (
    <li className="card">
      <button type="button" className="order-summary" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          <strong>Order #{summary.order_id}</strong>
          <span className="muted small"> · {MODE_LABELS[summary.delivery_mode]} · {dateTime(summary.created_at)}</span>
        </span>
        <span className="result-side">
          <span className="price">{rupees(summary.total_amount)}</span>
          <span className={`tag tag-status-${summary.status}`}>{words(summary.status)}</span>
        </span>
      </button>

      {open && !order && !error && <StatusMessage type="loading" title="Loading order…" />}
      {open && order && (
        <div className="order-detail">
          <StatusTracker mode={order.delivery_mode} status={order.status} />
          <table className="items-table">
            <tbody>
              {order.items.map((item) => (
                <tr key={item.product_id}>
                  <td>{item.qty} × {item.name} <span className="muted">({item.unit})</span></td>
                  <td className="num">{rupees(item.line_total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><th>Total</th><th className="num">{rupees(order.total_amount)}</th></tr></tfoot>
          </table>
          {order.customer && (
            <p className="info">
              👤 {order.customer.full_name}
              {order.customer.phone && <> · <a href={`tel:${order.customer.phone}`}>{order.customer.phone}</a></>}
            </p>
          )}
          {order.delivery_mode === 'app_delivery' && order.delivery?.partner && (
            <p className="muted small">🛵 Partner: {order.delivery.partner.full_name}{order.delivery.partner.phone && ` · ${order.delivery.partner.phone}`}</p>
          )}
          {needsPartner && (
            <div className="warning">
              No delivery partner yet.{' '}
              <button type="button" className="button small" disabled={busy} onClick={() => run(() => assignPartner(order.order_id))}>
                Find a partner now
              </button>
            </div>
          )}

          {order.allowed_changes.length > 0 && (
            <div className="button-row">
              {order.allowed_changes.map((status) => (
                needsCode(status) ? (
                  <form
                    key={status}
                    className="code-form"
                    onSubmit={(e) => {
                      e.preventDefault()
                      run(() => changeOrderStatus(order.order_id, status, code))
                    }}
                  >
                    <label>
                      Customer's 4-digit code
                      <input inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required value={code} onChange={(e) => setCode(e.target.value)} />
                    </label>
                    <button type="submit" className="button primary" disabled={busy || code.length !== 4}>{ACTION_LABELS[status]}</button>
                  </form>
                ) : (
                  <button
                    key={status}
                    type="button"
                    className={`button ${status === 'cancelled' ? 'danger' : 'primary'}`}
                    disabled={busy}
                    onClick={() => (status !== 'cancelled' || window.confirm('Cancel this order? Stock goes back on the shelf.'))
                      && run(() => changeOrderStatus(order.order_id, status))}
                  >
                    {ACTION_LABELS[status]}
                  </button>
                )
              ))}
            </div>
          )}
          {order.delivery_mode === 'app_delivery' && order.status === 'packed' && (
            <p className="muted small">The delivery partner marks it picked up when they collect it.</p>
          )}
          {note && <StatusMessage type="success">{note}</StatusMessage>}
        </div>
      )}
      {open && error && <StatusMessage type="error" title="Something went wrong">{error}</StatusMessage>}
    </li>
  )
}

export default function ShopOrders() {
  const shop = useShopStores()
  const [orders, setOrders] = useState(null)
  const [error, setError] = useState(null)
  const [tab, setTab] = useState('active')
  const [tick, setTick] = useState(0)

  // Load now and every 20 seconds so new orders appear on their own.
  useEffect(() => {
    let stopped = false
    let timer
    async function load() {
      try {
        const rows = await myOrders()
        if (!stopped) {
          setOrders(rows)
          setError(null)
        }
      } catch (err) {
        if (!stopped) setError(err)
      }
      if (!stopped) timer = setTimeout(load, POLL_MS)
    }
    load()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [tick])

  if (shop.loading) return <div className="page"><StatusMessage type="loading" title="Loading your shop…" /></div>
  if (!shop.store) {
    return <div className="page narrow"><StatusMessage type="empty" title="Register your shop first" action={<Link to="/shop" className="button primary">Register shop</Link>} /></div>
  }

  const mine = (orders || []).filter((o) => o.store_id === shop.store.store_id)
  const shown = mine.filter((o) => (tab === 'active' ? !isFinished(o) : isFinished(o)))
  const activeCount = mine.filter((o) => !isFinished(o)).length

  return (
    <div className="page narrow">
      <div className="section-head">
        <h1>Orders</h1>
        <StoreSwitcher stores={shop.stores} store={shop.store} onSelect={shop.select} />
      </div>
      <div className="segmented" role="group" aria-label="Which orders">
        <button type="button" className={tab === 'active' ? 'active' : ''} onClick={() => setTab('active')}>Active ({activeCount})</button>
        <button type="button" className={tab === 'done' ? 'active' : ''} onClick={() => setTab('done')}>Finished</button>
      </div>
      <p className="muted small">New orders appear here on their own every 20 seconds.</p>

      {!orders && !error && <StatusMessage type="loading" title="Loading orders…" />}
      {error && (
        <StatusMessage type="error" title="Couldn't load orders" action={<button type="button" className="button" onClick={() => setTick((n) => n + 1)}>Try again</button>}>
          {error.message}
        </StatusMessage>
      )}
      {orders && shown.length === 0 && (
        <StatusMessage type="empty" title={tab === 'active' ? 'No orders waiting' : 'No finished orders yet'}>
          {tab === 'active' && 'You will also get a notification when a new order comes in.'}
        </StatusMessage>
      )}
      <ul className="order-list">
        {shown.map((o) => <OrderCard key={o.order_id} summary={o} onChanged={() => setTick((n) => n + 1)} />)}
      </ul>
    </div>
  )
}
