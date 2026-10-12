import { useState } from 'react'
import LocationPicker from './LocationPicker'
import StatusMessage from './StatusMessage'

// Register or edit a shop. onSubmit gets { name, phone, address, lat, lng, open_time, close_time }.
export default function StoreForm({ initial, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState({
    name: initial?.name || '',
    phone: initial?.phone || '',
    address: initial?.address || '',
    open_time: initial?.open_time?.slice(0, 5) || '08:00',
    close_time: initial?.close_time?.slice(0, 5) || '21:00',
  })
  const [point, setPoint] = useState(initial ? { lat: initial.lat, lng: initial.lng } : null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value })
  const sameHours = form.open_time === form.close_time

  async function submit(event) {
    event.preventDefault()
    if (!point) {
      setError('Click the map to show where the shop is.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSubmit({ ...form, name: form.name.trim(), address: form.address.trim(), lat: point.lat, lng: point.lng })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <label>
        Shop name
        <input required maxLength={100} value={form.name} onChange={set('name')} placeholder="Sri Murugan Stores" />
      </label>
      <label>
        Shop phone
        <input type="tel" inputMode="numeric" required pattern="[0-9]{10}" title="10 digits" value={form.phone} onChange={set('phone')} />
      </label>
      <label>
        Address
        <input required maxLength={300} value={form.address} onChange={set('address')} placeholder="Street, area" />
      </label>
      <div className="two-cols">
        <label>
          Opens at
          <input type="time" required value={form.open_time} onChange={set('open_time')} />
        </label>
        <label>
          Closes at
          <input type="time" required value={form.close_time} onChange={set('close_time')} />
        </label>
      </div>
      {sameHours && <p className="warning">Opening and closing times can't be the same.</p>}
      <p className="muted small">Open past midnight? Set a closing time like 01:00; that works.</p>
      <div>
        <p className="form-label">Shop location</p>
        <LocationPicker value={point} onChange={setPoint} />
      </div>
      {error && <StatusMessage type="error">{error}</StatusMessage>}
      <div className="actions-row two">
        {onCancel && <button type="button" className="button" onClick={onCancel}>Cancel</button>}
        <button type="submit" className="button primary" disabled={busy || sameHours}>{busy ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  )
}
