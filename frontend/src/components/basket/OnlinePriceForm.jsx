// A customer adds the price they see in an online app.
import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { addOnlinePrice } from '../../api'
import { useAuth } from '../../context/AuthContext'
import StatusMessage from '../StatusMessage'

// unit is fixed for a product the app already has; otherwise the customer types it.
export default function OnlinePriceForm({ place, name, unit, price, onSaved, onCancel }) {
  const { session, profile } = useAuth()
  const id = useId()
  const [newUnit, setNewUnit] = useState(unit || '1 kg')
  const [newPrice, setNewPrice] = useState(price ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  if (!session) return <p className="small"><Link to="/login?next=%2Fbasket">Log in</Link> to add a price.</p>
  if (profile?.role !== 'customer') return <p className="small muted">Only customer accounts can add prices.</p>

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await addOnlinePrice({ platformId: place.id, name, unit: newUnit.trim().toLowerCase(), price: Number(newPrice) })
      onSaved()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <form className="price-form" onSubmit={save}>
      <label htmlFor={`${id}-unit`}>Pack size
        <input id={`${id}-unit`} value={newUnit} onChange={(e) => setNewUnit(e.target.value)} readOnly={price != null} required maxLength={20} />
      </label>
      <label htmlFor={`${id}-price`}>Price in {place.name} (₹)
        <input id={`${id}-price`} type="number" min="0.01" step="0.01" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} required />
      </label>
      <button type="submit" className="button small primary" disabled={saving}>{saving ? 'Saving…' : 'Save price'}</button>
      <button type="button" className="link-button" onClick={onCancel}>Cancel</button>
      {error && <StatusMessage type="error" title="Price not saved">{error}</StatusMessage>}
    </form>
  )
}
