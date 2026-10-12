import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { changeOrderStatus, getOrder } from '../api'
import StatusMessage from '../components/StatusMessage'
import StatusTracker from '../components/StatusTracker'
import { MODE_LABELS, dateTime, isFinished, rupees, words } from '../format'

const POLL_MS = 10000
const STOP_ON = [401, 403, 404] // no point retrying these

export default function OrderStatus() {
  const { orderId } = useParams()
  const location = useLocation()
  const [order, setOrder] = useState(null)
  const [error, setError] = useState(null)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [restart, setRestart] = useState(0)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')

  // Load now, then every 10 seconds until the order is finished.
  useEffect(() => {
    let stopped = false
    let timer
    async function load() {
      try {
        const latest = await getOrder(orderId)
        if (stopped) return
        setOrder(latest)
        setError(null)
        setUpdatedAt(new Date())
        if (!isFinished(latest)) timer = setTimeout(load, POLL_MS)
      } catch (err) {
        if (stopped) return
        setError(err)
        if (!STOP_ON.includes(err.status)) timer = setTimeout(load, POLL_MS)
      }
    }
    load()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [orderId, restart])

  async function cancel() {
    if (!window.confirm('Cancel this order?')) return
    setCancelling(true)
    setCancelError('')
    try {
      setOrder(await changeOrderStatus(orderId, 'cancelled'))
    } catch (err) {
      setCancelError(err.message)
      setRestart((n) => n + 1) // reload: the shop may have moved it on
    } finally {
      setCancelling(false)
    }
  }

  if (!order && error) {
    return (
      <div className="page">
        <StatusMessage
          type="error"
          title={error.status === 404 ? 'Order not found' : "Couldn't load this order"}
          action={<Link to="/orders" className="button">All my orders</Link>}
        >
          {error.message}
        </StatusMessage>
      </div>
    )
  }
  if (!order) return <div className="page"><StatusMessage type="loading" title="Loading your order…" /></div>

  const finished = isFinished(order)
  const partner = order.delivery?.partner

  return (
    <div className="page narrow">
      {location.state?.message && <StatusMessage type="success" title="Order placed">{location.state.message}</StatusMessage>}

      <section className="card">
        <div className="order-head">
          <div>
            <h1>Order #{order.order_id}</h1>
            <p className="muted">
              <Link to={`/store/${order.store.store_id}`}>{order.store.name}</Link> · {MODE_LABELS[order.delivery_mode]} · {dateTime(order.created_at)}
            </p>
          </div>
          <span className={`tag tag-status-${order.status}`}>{words(order.status)}</span>
        </div>

        <StatusTracker mode={order.delivery_mode} status={order.status} />

        {order.delivery_mode === 'pickup' && order.pickup_code && !finished && (
          <div className="pickup-code">
            <span>Show this code at the shop</span>
            <strong>{order.pickup_code}</strong>
          </div>
        )}
        {order.delivery_mode === 'store_delivery' && !finished && (
          <p className="info">🛵 The shop delivers this order. Questions? <a href={`tel:${order.call_store}`}>Call {order.call_store}</a></p>
        )}
        {order.delivery_mode === 'app_delivery' && !finished && (
          partner
            ? <p className="info">🛵 {partner.full_name} is your delivery partner{partner.phone && <> · <a href={`tel:${partner.phone}`}>{partner.phone}</a></>}</p>
            : <p className="info">🔎 Finding a delivery partner near the shop…</p>
        )}

        {!finished && (
          <p className="muted small">
            Updates every 10 seconds{updatedAt && ` · last checked ${updatedAt.toLocaleTimeString('en-IN')}`}
            {error && ' · connection problem, retrying'}
          </p>
        )}
      </section>

      <section className="card">
        <h2>Items</h2>
        <table className="items-table">
          <tbody>
            {order.items.map((item) => (
              <tr key={item.product_id}>
                <td>{item.qty} × {item.name} <span className="muted">({item.unit})</span></td>
                <td className="num">{rupees(item.line_total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Total</th>
              <th className="num">{rupees(order.total_amount)}</th>
            </tr>
          </tfoot>
        </table>
        {finished && order.status !== 'cancelled' && (
          <p className="muted small">
            Charged a different price?{' '}
            {order.items.map((item, i) => (
              <span key={item.product_id}>
                {i > 0 && ', '}
                <Link to={`/report/${item.product_id}?store=${order.store.store_id}`}>report {item.name}</Link>
              </span>
            ))}
          </p>
        )}
      </section>

      {order.allowed_changes.includes('cancelled') && (
        <div className="actions-row">
          {cancelError && <StatusMessage type="error" title="Not cancelled">{cancelError}</StatusMessage>}
          <button type="button" className="button danger" onClick={cancel} disabled={cancelling}>
            {cancelling ? 'Cancelling…' : 'Cancel order'}
          </button>
        </div>
      )}
    </div>
  )
}
