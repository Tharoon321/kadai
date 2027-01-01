import { Lightbulb, Scale } from 'lucide-react'
import { useState } from 'react'
import { adminComplaints, decideComplaint } from '../../api'
import LoadError from '../../components/LoadError'
import PenaltyDialog from '../../components/PenaltyDialog'
import StatusMessage from '../../components/StatusMessage'
import { dateTime, rupees, words } from '../../format'
import { useApi } from '../../useApi'

const TABS = [['pending', 'Pending'], ['approved', 'Approved'], ['dismissed', 'Dismissed'], ['all', 'All']]

function ComplaintCard({ complaint, busy, onDecide, onPenalise }) {
  const c = complaint
  return (
    <li className="card complaint">
      <div className="order-head">
        <div>
          <p className="result-name">
            {c.product ? `${c.product.name_raw} · ${c.product.unit}` : 'Product removed'}
            <span className="muted"> at {c.store.name}</span>
          </p>
          <p className="muted small">
            #{c.complaint_id} · {dateTime(c.created_at)} · by {c.customer?.full_name || 'a customer'}
          </p>
        </div>
        <span className={`tag tag-complaint-${c.status}`}>{c.status}</span>
      </div>

      <p>
        Customer paid <strong>{rupees(c.claimed_price)}</strong>, Kadai showed <strong>{rupees(c.app_price_at_time)}</strong>
        {c.product && <span className="muted"> (now {rupees(c.product.price)})</span>}
      </p>
      {c.ai_note && <p className="ai-note small"><Lightbulb size={18} className="icon" aria-hidden="true" /> {c.ai_note}</p>}
      {c.photo_url && <p className="small"><a href={c.photo_url} target="_blank" rel="noreferrer noopener">View photo ↗</a></p>}

      <p className="muted small">
        Store is <strong>{c.store.status}</strong> · {c.store.approved_last_90_days} upheld complaint
        {c.store.approved_last_90_days === 1 ? '' : 's'} in 90 days
        {c.suggested_penalty && !c.penalty && <> · suggested: <strong>{c.suggested_penalty.label}</strong>{c.status === 'pending' && ' if approved'}</>}
      </p>
      {c.penalty && (
        <p className="info small">
          <Scale size={16} className="icon" aria-hidden="true" /> {words(c.penalty.type)} applied{c.penalty.fine_amount && ` (${rupees(c.penalty.fine_amount)})`} on {dateTime(c.penalty.applied_at)}
        </p>
      )}

      <div className="button-row">
        {c.status === 'pending' && (
          <>
            <button type="button" className="button primary" disabled={busy} onClick={() => onDecide(c, 'approved')}>Approve</button>
            <button type="button" className="button" disabled={busy} onClick={() => onDecide(c, 'dismissed')}>Dismiss</button>
          </>
        )}
        {c.status === 'approved' && !c.penalty && (
          <button type="button" className="button primary" onClick={() => onPenalise(c)}>Apply penalty…</button>
        )}
      </div>
    </li>
  )
}

export default function AdminComplaints() {
  const [tab, setTab] = useState('pending')
  const { loading, error, data, retry } = useApi(() => adminComplaints(tab), [tab])
  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState('')
  const [dialog, setDialog] = useState(null) // complaint being penalised
  const [notice, setNotice] = useState('')

  async function decide(complaint, status) {
    setBusyId(complaint.complaint_id)
    setActionError('')
    setNotice('')
    try {
      const updated = await decideComplaint(complaint.complaint_id, status)
      retry()
      if (status === 'approved' && updated.suggested_penalty) setDialog(updated) // go straight to the penalty
      else setNotice(`Complaint #${complaint.complaint_id} ${status}. The customer has been told.`)
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  function applied(result) {
    setDialog(null)
    setNotice(`${result.applied.label} applied to ${result.store.name}. It is now ${result.store.status}; wallet ${rupees(result.store.wallet_balance)}.${result.overridden ? ' (Overrode the suggestion.)' : ''}`)
    retry()
  }

  return (
    <div className="page narrow">
      <h1>Price complaints</h1>
      <div className="segmented" role="group" aria-label="Filter complaints">
        {TABS.map(([value, label]) => (
          <button key={value} type="button" className={tab === value ? 'active' : ''} onClick={() => setTab(value)}>{label}</button>
        ))}
      </div>

      {notice && <StatusMessage type="success">{notice}</StatusMessage>}
      {actionError && <StatusMessage type="error" title="That didn't work">{actionError}</StatusMessage>}
      {loading && !data && <StatusMessage type="loading" title="Loading complaints…" />}
      {error && <LoadError title="Couldn't load complaints" error={error} onRetry={retry} />}
      {data && data.length === 0 && <StatusMessage type="empty" title={tab === 'pending' ? 'No complaints waiting' : 'Nothing here'} />}

      {data && data.length > 0 && (
        <ul className="order-list">
          {data.map((c) => (
            <ComplaintCard key={c.complaint_id} complaint={c} busy={busyId === c.complaint_id} onDecide={decide} onPenalise={setDialog} />
          ))}
        </ul>
      )}

      {dialog && (
        <PenaltyDialog
          target={{ complaintId: dialog.complaint_id, storeId: dialog.store_id, storeName: dialog.store.name, suggested: dialog.suggested_penalty }}
          onClose={() => setDialog(null)}
          onApplied={applied}
        />
      )}
    </div>
  )
}
