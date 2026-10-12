// Modal for applying a penalty. Starts on the suggested tier; the admin can override it.
import { useEffect, useRef, useState } from 'react'
import { applyPenalty } from '../api'
import { rupees } from '../format'
import StatusMessage from './StatusMessage'

const TYPES = [
  ['warning', 'Warning'],
  ['fine', 'Fine from wallet'],
  ['suspend', 'Suspend'],
  ['block', 'Block'],
]

// target: { storeId, storeName, complaintId?, suggested? }
export default function PenaltyDialog({ target, onClose, onApplied }) {
  const dialogRef = useRef(null)
  const suggested = target.suggested
  const [type, setType] = useState(suggested?.type || 'warning')
  const [fine, setFine] = useState(String(suggested?.fine_amount ?? 500))
  const [days, setDays] = useState(String(suggested?.suspend_days ?? 7))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await applyPenalty({
        ...(target.complaintId ? { complaint_id: target.complaintId } : { store_id: target.storeId }),
        type,
        ...(type === 'fine' ? { fine_amount: fine } : {}),
        ...(type === 'suspend' ? { suspend_days: Number(days) } : {}),
      })
      onApplied(result)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    // Esc fires "cancel"; route it through onClose so React state stays in step.
    <dialog ref={dialogRef} className="dialog" onCancel={(e) => { e.preventDefault(); onClose() }} aria-labelledby="penalty-title">
      <form className="form" onSubmit={submit}>
        <h2 id="penalty-title" className="first">Penalty for {target.storeName}</h2>
        {suggested ? (
          <p className="info">
            Suggested: <strong>{suggested.label}</strong> ({suggested.approved_complaints} upheld complaint
            {suggested.approved_complaints === 1 ? '' : 's'} in 90 days).
          </p>
        ) : (
          <p className="muted small">No upheld complaints in the last 90 days, so there's no suggestion.</p>
        )}

        <fieldset className="mode-picker">
          <legend>Penalty</legend>
          {TYPES.map(([value, label]) => (
            <label key={value} className={`mode-option ${type === value ? 'selected' : ''}`}>
              <input type="radio" name="penalty-type" value={value} checked={type === value} onChange={() => setType(value)} />
              <span>
                <strong>{label}</strong>
                {suggested?.type === value && <small>Suggested</small>}
              </span>
            </label>
          ))}
        </fieldset>

        {type === 'fine' && (
          <label>
            Fine amount (₹)
            <input type="number" min="1" max="100000" step="0.01" required value={fine} onChange={(e) => setFine(e.target.value)} />
          </label>
        )}
        {type === 'suspend' && (
          <label>
            Suspend for how many days?
            <input type="number" min="1" max="90" step="1" required value={days} onChange={(e) => setDays(e.target.value)} />
          </label>
        )}
        {suggested && type !== suggested.type && <p className="warning">You're choosing a different penalty from the suggestion.</p>}

        {error && <StatusMessage type="error" title="Not applied">{error}</StatusMessage>}
        <div className="actions-row two">
          <button type="button" className="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? 'Applying…' : type === 'fine' ? `Fine ${rupees(fine || 0)}` : 'Apply penalty'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
