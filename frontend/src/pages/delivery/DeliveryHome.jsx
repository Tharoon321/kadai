import { useEffect, useState } from 'react'
import { changeOrderStatus, deliveryJobs, deliveryMe, updateDeliveryMe } from '../../api'
import MapView from '../../components/MapView'
import StatusMessage from '../../components/StatusMessage'
import StatusTracker from '../../components/StatusTracker'
import { dateTime, rupees, words } from '../../format'
import { useApi } from '../../useApi'

const POLL_MS = 15000
const ACTION_LABELS = {
  picked_up: 'Picked up from shop',
  out_for_delivery: "I'm on the way",
  delivered: 'Delivered',
}

// Get the phone's position as a promise.
function currentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Your browser can't share location."))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error('Allow location access so Kadai can send you nearby jobs.')),
      { timeout: 10000 },
    )
  })
}

// On duty / off duty, with the partner's position sent when going on duty.
function DutyCard() {
  const me = useApi(deliveryMe, [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function setDuty(isAvailable) {
    setBusy(true)
    setError('')
    try {
      const where = isAvailable ? await currentPosition() : {}
      await updateDeliveryMe({ isAvailable, ...where })
      me.retry()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (me.loading && !me.data) return <StatusMessage type="loading" title="Checking your status…" />
  if (me.error) return <StatusMessage type="error" title="Couldn't load your status">{me.error.message}</StatusMessage>

  const onDuty = me.data.is_available
  return (
    <section className={`card duty ${onDuty ? 'on' : ''}`}>
      <div>
        <strong>{onDuty ? '🟢 On duty' : '⚪ Off duty'}</strong>
        <p className="muted small">
          {onDuty ? 'You can get new jobs near your last location.' : 'Go on duty to receive delivery jobs.'}
        </p>
      </div>
      <div className="button-row">
        {onDuty && <button type="button" className="button small" disabled={busy} onClick={() => setDuty(true)}>Update my location</button>}
        <button type="button" className={`button ${onDuty ? '' : 'primary'}`} disabled={busy} onClick={() => setDuty(!onDuty)}>
          {busy ? 'Please wait…' : onDuty ? 'Go off duty' : 'Go on duty'}
        </button>
      </div>
      {error && <p className="warning full">{error}</p>}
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
          <p><a href={`tel:${store.phone}`}>📞 {store.phone}</a></p>
        </div>
        <div>
          <p className="form-label">2. Deliver to</p>
          <p><strong>{customer?.full_name || 'Customer'}</strong></p>
          {customer?.phone ? <p><a href={`tel:${customer.phone}`}>📞 {customer.phone}</a></p> : <p className="muted small">No phone number</p>}
          <p className="muted small">Call the customer for the delivery address.</p>
        </div>
      </div>
      <MapView stores={[{ id: store.store_id, name: store.name, lat: store.lat, lng: store.lng, isOpen: true }]} height={200} />

      {job.order_status === 'confirmed' || job.order_status === 'placed' ? (
        <p className="info">⏳ The shop is still packing this order. Wait before collecting it.</p>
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
  const [jobs, setJobs] = useState(null)
  const [error, setError] = useState(null)
  const [tick, setTick] = useState(0)

  // Check for jobs now and every 15 seconds.
  useEffect(() => {
    let stopped = false
    let timer
    async function load() {
      try {
        const rows = await deliveryJobs()
        if (!stopped) {
          setJobs(rows)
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

  const active = (jobs || []).filter((j) => ['assigned', 'picked_up'].includes(j.status))
  const past = (jobs || []).filter((j) => !['assigned', 'picked_up'].includes(j.status))

  return (
    <div className="page narrow">
      <h1>Deliveries</h1>
      <DutyCard />

      {!jobs && !error && <StatusMessage type="loading" title="Looking for your jobs…" />}
      {error && (
        <StatusMessage type="error" title="Couldn't load your jobs" action={<button type="button" className="button" onClick={() => setTick((n) => n + 1)}>Try again</button>}>
          {error.message}
        </StatusMessage>
      )}
      {jobs && active.length === 0 && (
        <StatusMessage type="empty" title="No delivery right now">
          New jobs show up here automatically. Stay on duty to get them.
        </StatusMessage>
      )}
      {active.map((job) => <ActiveJob key={job.order_id} job={job} onChanged={() => setTick((n) => n + 1)} />)}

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
