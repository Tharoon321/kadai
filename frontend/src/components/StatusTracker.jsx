import { FLOWS, STEP_LABELS } from '../format'

// Step-by-step order progress for the order's delivery mode.
export default function StatusTracker({ mode, status }) {
  if (status === 'cancelled') {
    return <div className="tracker-cancelled">This order was cancelled.</div>
  }
  const steps = FLOWS[mode]
  const current = steps.indexOf(status)

  return (
    <ol className="tracker">
      {steps.map((step, index) => {
        // The last step is finished as soon as it is reached.
        const state = index < current || (index === current && index === steps.length - 1) ? 'done' : index === current ? 'current' : 'todo'
        const label = mode === 'pickup' && step === 'picked_up' ? 'Collected' : STEP_LABELS[step]
        return (
          <li key={step} className={`tracker-step ${state}`} aria-current={index === current ? 'step' : undefined}>
            <span className="tracker-dot" aria-hidden="true">{state === 'done' ? '✓' : ''}</span>
            <span>{label}</span>
          </li>
        )
      })}
    </ol>
  )
}
