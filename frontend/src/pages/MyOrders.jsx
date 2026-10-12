import { Link } from 'react-router-dom'
import { myOrders } from '../api'
import StatusMessage from '../components/StatusMessage'
import { MODE_LABELS, dateTime, rupees, words } from '../format'
import { useApi } from '../useApi'

export default function MyOrders() {
  const { loading, error, data, retry } = useApi(myOrders, [])

  return (
    <div className="page narrow">
      <h1>My orders</h1>
      {loading && <StatusMessage type="loading" title="Loading your orders…" />}
      {error && (
        <StatusMessage type="error" title="Couldn't load your orders" action={<button type="button" className="button" onClick={retry}>Try again</button>}>
          {error.message}
        </StatusMessage>
      )}
      {data && data.length === 0 && (
        <StatusMessage type="empty" title="No orders yet" action={<Link to="/" className="button">Find something</Link>}>
          Orders you place will show up here.
        </StatusMessage>
      )}
      {data && data.length > 0 && (
        <ul className="order-list">
          {data.map((order) => (
            <li key={order.order_id}>
              <Link to={`/orders/${order.order_id}`} className="card order-row">
                <div>
                  <strong>Order #{order.order_id}</strong>
                  <p className="muted small">{MODE_LABELS[order.delivery_mode]} · {dateTime(order.created_at)}</p>
                </div>
                <div className="result-side">
                  <span className="price">{rupees(order.total_amount)}</span>
                  <span className={`tag tag-status-${order.status}`}>{words(order.status)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
