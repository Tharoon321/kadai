// Places an order at one shop for the given comparison lines.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { placeOrder } from '../../api'
import { useAuth } from '../../context/AuthContext'
import { rupees } from '../../format'
import { orderItems } from '../../orderItems'
import DeliveryModePicker from '../DeliveryModePicker'
import StatusMessage from '../StatusMessage'

export default function OrderForm({ storeId, lines, total, onPlaced }) {
  const { session } = useAuth()
  const [mode, setMode] = useState('pickup')
  const [placing, setPlacing] = useState(false)
  const [error, setError] = useState('')

  async function order() {
    setPlacing(true)
    setError('')
    try {
      onPlaced(await placeOrder({
        storeId,
        deliveryMode: mode,
        items: orderItems(lines),
      }))
    } catch (err) {
      setError(err.message)
      setPlacing(false)
    }
  }

  return (
    <div className="order-inline">
      <DeliveryModePicker value={mode} onChange={setMode} name={`mode-${storeId}-${lines.length}`} />
      {error && <StatusMessage type="error" title="Order not placed">{error}</StatusMessage>}
      {session ? (
        <button type="button" className="button primary wide" onClick={order} disabled={placing}>
          {placing ? 'Placing order…' : `Place order · ${rupees(total)}`}
        </button>
      ) : (
        <Link className="button primary wide" to="/login?next=%2Fbasket">Log in to place the order</Link>
      )}
    </div>
  )
}
