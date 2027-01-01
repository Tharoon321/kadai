import { Hourglass, Phone } from 'lucide-react'
import { useState } from 'react'
import { changeOrderStatus, deliveryJobs, deliveryMe, updateDeliveryMe } from '../../api'
import LoadError from '../../components/LoadError'
import LocationPicker from '../../components/LocationPicker'
import MapView from '../../components/MapView'
import StatusMessage from '../../components/StatusMessage'
import StatusTracker from '../../components/StatusTracker'
import { dateTime, rupees, words } from '../../format'
import { useApi } from '../../useApi'
import { usePolling } from '../../usePolling'

const POLL_MS = 15000
const ACTION_LABELS = {
  picked_up: 'Picked up from shop',
  out_for_delivery: "I'm on the way",
  delivered: 'Delivered',
}

// True if two points are the same spot (ignores tiny rounding from the database).
const samePoint = (a, b) => Boolean(a && b) && Math.abs(a.lat - b.lat) < 1e-7 && Math.abs(a.lng - b.lng) < 1e-7

// The partner's saved position: tap the map or use the phone's location, then save.
function LocationSection({ saved, isAvailable, onSaved }) {
  const [draft, setDraft] = useState(saved)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const changed = Boolean(draft) && !samePoint(draft, saved)

  async function save() {
    setSaving(true)
    setError('')
    setNote('')
    try {
      await updateDeliveryMe({ isAvailable, lat: draft.lat, lng: draft.lng })
      setNote('Location saved. You get jobs from shops within 5 km of this point.')
      onSaved()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="partner-location">
      <p className="form-label">Your location</p>
      <p className="muted small">Tap the map where you are, or use your phone's location. Then save it.</p>
      <LocationPicker
        value={draft}
        onChange={(point) => {
          setDraft(point)
          setNote('')
        }}
        height={240}
        hint="Tap the map where you are."
        locateLabel="Use my current location"
      />
      {error && <p className="warning">{error}</p>}
      {note && <StatusMessage type="success">{note}</StatusMessage>}
      <button type="button" className="button primary" disabled={!changed || saving} onClick={save}>
        {saving ? 'Saving…' : changed ? 'Save location' : 'Location saved'}
      </button>
    </div>
  )
}

// On duty / off duty, plus where the partner is. During a job (onJob) the database marks the
// partner as not available, and frees them when it ends, so check again at both moments.
function DutyCard({ onJob }) {
  const me = useApi(deliveryMe, [onJob])
  const [justSaved, setJustSaved] = useState(false) // true before the saved location is loaded again
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function setDuty(isAvailable) {
    if (isAvailable && !me.data.has_location && !justSaved) {
      setError('Set your location first: tap the map below or use your current location, then click Save location.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await updateDeliveryMe({ isAvailable })
      me.retry()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  function locationSaved() {
    setJustSaved(true)
    setError('')
    me.retry()
  }

  if (me.loading && !me.data) return <StatusMessage type="loading" title="Checking your status…" />
  if (me.error) return <LoadError title="Couldn't load your status" error={me.error} onRetry={me.retry} />

  const onDuty = me.data.is_available
  const saved = me.data.has_location ? { lat: me.data.lat, lng: me.data.lng } : null
  return (
    <section className={`card duty ${onDuty || onJob ? 'on' : ''}`}>
      <div className="duty-head">
        <div>
          <strong><span className={`duty-dot ${onDuty || onJob ? 'on' : ''}`} aria-hidden="true" /> {onJob ? 'On a delivery' : onDuty ? 'On duty' : 'Off duty'}</strong>
          <p className="muted small">
            {onJob ? 'You can get the next job when this one is delivered.' : onDuty ? 'You get new jobs from shops near your saved location.' : 'Go on duty to receive delivery jobs.'}
          </p>
        </div>
        {!onJob && (
          <button type="button" className={`button ${onDuty ? '' : 'primary'}`} disabled={busy} onClick={() => setDuty(!onDuty)}>
            {busy ? 'Please wait…' : onDuty ? 'Go off duty' : 'Go on duty'}
          </button>
        )}
      </div>
      {error && <p className="warning">{error}</p>}
      <LocationSection saved={saved} isAvailable={onDuty} onSaved={locationSaved} />
    </section>
  )
}

function ActiveJob({ job, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function move(status) {
    setBusy(true)
    setError('')
    try {
      await changeOrderStatus(job.order_id, status)
      onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const { store, customer } = job
  return (
    <section className="card">
      <div className="order-head">
        <h2 className="first">Order #{job.order_id}</h2>
        <span className="price">{rupees(job.total_amount)}</span>
      </div>
      <StatusTracker mode="app_delivery" status={job.order_status} />

      <div className="two-cols">
        <div>
          <p className="form-label">1. Collect from</p>
          <p><strong>{store.name}</strong></p>
          <p className="muted small">{store.address}</p>
          <p><a href={`tel:${store.phone}`}><Phone size={15} className="icon" aria-hidden="true" /> {store.phone}</a></p>
        </div>
        <div>
          <p className="form-label">2. Deliver to</p>
          <p><strong>{customer?.full_name || 'Customer'}</strong></p>
          {customer?.phone ? <p><a href={`tel:${customer.phone}`}><Phone size={15} className="icon" aria-hidden="true" /> {customer.phone}</a></p> : <p className="muted small">No phone number</p>}
          <p className="muted small">Call the customer for the delivery address.</p>
        </div>
      </div>
      <MapView stores={[{ id: store.store_id, name: store.name, lat: store.lat, lng: store.lng, isOpen: true }]} height={200} />

      {job.order_status === 'confirmed' || job.order_status === 'placed' ? (
        <p className="info"><Hourglass size={16} className="icon" aria-hidden="true" /> The shop is still packing this order. Wait before collecting it.</p>
      ) : null}
      {error && <StatusMessage type="error" title="Not updated">{error}</StatusMessage>}
      <div className="button-row">
        {job.allowed_changes.map((status) => (
          <button key={status} type="button" className="button primary wide" disabled={busy} onClick={() => move(status)}>
            {busy ? 'Saving…' : ACTION_LABELS[status] || words(status)}
          </button>
        ))}
      </div>
    </section>
  )
}

export default function DeliveryHome() {
  const { data: jobs, error, reload } = usePolling(deliveryJobs, POLL_MS)
  const active = (jobs || []).filter((j) => ['assigned', 'picked_up'].includes(j.status))
  const past = (jobs || []).filter((j) => !['assigned', 'picked_up'].includes(j.status))

  return (
    <div className="page narrow">
      <h1>Deliveries</h1>
      <DutyCard onJob={active.length > 0} />

      {!jobs && !error && <StatusMessage type="loading" title="Looking for your jobs…" />}
      {error && <LoadError title="Couldn't load your jobs" error={error} onRetry={reload} />}
      {jobs && active.length === 0 && (
        <StatusMessage type="empty" title="No delivery right now">
          New jobs show up here automatically. Stay on duty to get them.
        </StatusMessage>
      )}
      {active.map((job) => <ActiveJob key={job.order_id} job={job} onChanged={reload} />)}

      {past.length > 0 && (
        <>
          <h2>Past deliveries</h2>
          <ul className="order-list">
            {past.map((job) => (
              <li key={job.order_id} className="card order-row">
                <div>
                  <strong>Order #{job.order_id}</strong> · {job.store.name}
                  <p className="muted small">{dateTime(job.delivered_at || job.assigned_at)}</p>
                </div>
                <span className={`tag tag-status-${job.status}`}>{words(job.status)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
