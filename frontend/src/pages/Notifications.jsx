import { Bike, Flag, Info, Package, Scale } from 'lucide-react'
import { useState } from 'react'
import { getNotifications, markAllNotificationsRead } from '../api'
import LoadError from '../components/LoadError'
import StatusMessage from '../components/StatusMessage'
import { dateTime } from '../format'
import { useApi } from '../useApi'

const ICONS = { order: Package, delivery: Bike, complaint: Flag, penalty: Scale, system: Info }

export default function Notifications() {
  const { loading, error, data, retry } = useApi(getNotifications, [])
  const [marking, setMarking] = useState(false)

  async function markAll() {
    setMarking(true)
    try {
      await markAllNotificationsRead()
      retry()
    } finally {
      setMarking(false)
    }
  }

  return (
    <div className="page narrow">
      <div className="section-head">
        <h1>Notifications</h1>
        {data?.unread > 0 && (
          <button type="button" className="button small" onClick={markAll} disabled={marking}>Mark all as read</button>
        )}
      </div>
      {loading && !data && <StatusMessage type="loading" title="Loading notifications…" />}
      {error && <LoadError title="Couldn't load notifications" error={error} onRetry={retry} />}
      {data && data.notifications.length === 0 && <StatusMessage type="empty" title="Nothing yet">Order updates and messages will show up here.</StatusMessage>}
      {data && data.notifications.length > 0 && (
        <ul className="order-list">
          {data.notifications.map((n) => {
            const Icon = ICONS[n.type] || Info
            return (
            <li key={n.notif_id} className={`card notification ${n.is_read ? '' : 'unread'}`}>
              <Icon size={20} className="status-icon" aria-hidden="true" />
              <div>
                <p>{n.message}</p>
                <p className="muted small">{dateTime(n.created_at)}{!n.is_read && ' · new'}</p>
              </div>
            </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
