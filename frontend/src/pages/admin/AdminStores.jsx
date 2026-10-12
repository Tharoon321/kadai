import { useState } from 'react'
import { Link } from 'react-router-dom'
import { adminStores, reinstateStore } from '../../api'
import PenaltyDialog from '../../components/PenaltyDialog'
import StatusMessage from '../../components/StatusMessage'
import { dateTime, rupees } from '../../format'
import { useApi } from '../../useApi'

const FILTERS = ['all', 'active', 'warned', 'suspended', 'blocked']

export default function AdminStores() {
  const [status, setStatus] = useState('all')
  const { loading, error, data, retry } = useApi(() => adminStores(status), [status])
  const [dialog, setDialog] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')

  async function reinstate(store) {
    const verb = store.status === 'blocked' ? 'Unblock' : 'Reinstate'
    if (!window.confirm(`${verb} ${store.name}? It will be active and show in search again.`)) return
    setBusyId(store.store_id)
    setActionError('')
    setNotice('')
    try {
      await reinstateStore(store.store_id)
      setNotice(`${store.name} is active again. The owner has been told.`)
      retry()
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  function applied(result) {
    setDialog(null)
    setNotice(`${result.applied.label} applied to ${result.store.name}. It is now ${result.store.status}.`)
    retry()
  }

  return (
    <div className="page">
      <h1>Stores</h1>
      <div className="segmented wrap" role="group" aria-label="Filter by status">
        {FILTERS.map((value) => (
          <button key={value} type="button" className={status === value ? 'active capitalize' : 'capitalize'} onClick={() => setStatus(value)}>{value}</button>
        ))}
      </div>

      {notice && <StatusMessage type="success">{notice}</StatusMessage>}
      {actionError && <StatusMessage type="error" title="That didn't work">{actionError}</StatusMessage>}
      {loading && !data && <StatusMessage type="loading" title="Loading stores…" />}
      {error && <StatusMessage type="error" title="Couldn't load stores" action={<button type="button" className="button" onClick={retry}>Try again</button>}>{error.message}</StatusMessage>}
      {data && data.length === 0 && <StatusMessage type="empty" title={`No ${status === 'all' ? '' : status} stores`} />}

      {data && data.length > 0 && (
        <table className="compare-table admin-table">
          <thead>
            <tr>
              <th>Store</th>
              <th>Status</th>
              <th className="num">Wallet</th>
              <th className="num">Complaints (90 days)</th>
              <th><span className="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {data.map((s) => (
              <tr key={s.store_id}>
                <td data-label="Store">
                  {s.is_visible ? <Link to={`/store/${s.store_id}`}>{s.name}</Link> : s.name}
                </td>
                <td data-label="Status">
                  <span className={`tag tag-store-${s.status}`}>{s.status}</span>
                  {s.suspended_until && <div className="muted small">until {dateTime(s.suspended_until)}</div>}
                </td>
                <td data-label="Wallet" className={`num ${Number(s.wallet_balance) < 0 ? 'negative' : ''}`}>{rupees(s.wallet_balance)}</td>
                <td data-label="Complaints (90 days)" className="num">
                  {s.approved_last_90_days}
                  {s.suggested_penalty && <div className="muted small">suggests {s.suggested_penalty.label.toLowerCase()}</div>}
                </td>
                <td className="actions">
                  <div className="actions-inner">
                    <button type="button" className="button small" onClick={() => setDialog(s)}>Penalty…</button>
                    {s.status !== 'active' && (
                      <button type="button" className="button small primary" disabled={busyId === s.store_id} onClick={() => reinstate(s)}>
                        {s.status === 'blocked' ? 'Unblock' : 'Reinstate'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {dialog && (
        <PenaltyDialog
          target={{ storeId: dialog.store_id, storeName: dialog.name, suggested: dialog.suggested_penalty }}
          onClose={() => setDialog(null)}
          onApplied={applied}
        />
      )}
    </div>
  )
}
