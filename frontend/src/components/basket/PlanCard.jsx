// The best way to buy the whole list: one place, or a split across shops and online apps.
import { CircleCheck, Lightbulb, Smartphone, Store } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { km, rupees } from '../../format'
import LineList from './LineList'
import OrderForm from './OrderForm'

function Stop({ stop, number }) {
  const [ordering, setOrdering] = useState(false)
  const [order, setOrder] = useState(null)
  const online = stop.type === 'online'
  const Icon = online ? Smartphone : Store

  return (
    <li className="card plan-stop">
      <div className="plan-stop-head">
        <Icon size={22} className="icon" aria-hidden="true" />
        <div>
          <h3>{number && `${number}. `}{online ? stop.name : <Link to={`/store/${stop.id}`}>{stop.name}</Link>}</h3>
          <p className="muted small">{online ? `Online app · about ${stop.eta_minutes} min` : `Local shop · ${km(stop.distance_km)}`}</p>
        </div>
        <strong className="price">{rupees(stop.total)}</strong>
      </div>
      <LineList place={stop} lines={stop.lines} />
      {stop.fees > 0 && <p className="line muted small"><span>Delivery and handling</span><span>{rupees(stop.fees)}</span></p>}

      {online ? (
        <p className="muted small">Order these in the {stop.name} app or website.</p>
      ) : order ? (
        <p className="ordered"><CircleCheck size={18} className="icon" aria-hidden="true" /> Order placed. <Link to={`/orders/${order.order_id}`}>View order</Link></p>
      ) : ordering ? (
        <OrderForm storeId={stop.id} lines={stop.lines} total={stop.total} onPlaced={setOrder} />
      ) : (
        <button type="button" className="button primary" onClick={() => setOrdering(true)}>Order from this shop</button>
      )}
    </li>
  )
}

export default function PlanCard({ plan, single, saving, explanation, notes }) {
  const split = plan?.stops.length > 1
  return (
    <section className="plan" aria-labelledby="plan-title">
      <h2 id="plan-title">Best way to buy</h2>
      <div className="ai-note">
        <Lightbulb size={20} className="icon" aria-hidden="true" />
        <p>{explanation}</p>
      </div>
      {notes.map((note) => <p key={note} className="warning">{note}</p>)}
      {plan && (
        <>
          <p className="plan-total">
            <strong>{rupees(plan.total)}</strong> in total
            {plan.fees > 0 && <span className="muted"> including {rupees(plan.fees)} fees</span>}
            {saving > 0 && <span className="tag tag-best">You save {rupees(saving)}</span>}
          </p>
          <ul className="plan-stops">
            {plan.stops.map((stop, i) => <Stop key={stop.key} stop={stop} number={split ? i + 1 : null} />)}
          </ul>
          {split && single && (
            <p className="muted">
              Prefer one place? {single.stops[0].name} has {single.items_missing.length ? `${single.items_found} of ${single.items_found + single.items_missing.length} items` : 'everything'} for {rupees(single.total)}.
            </p>
          )}
        </>
      )}
    </section>
  )
}
