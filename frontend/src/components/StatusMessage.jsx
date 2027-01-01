// One friendly box for loading, empty and error states.
import { CircleCheck, CircleX, SearchX } from 'lucide-react'

const ICONS = { empty: SearchX, error: CircleX, success: CircleCheck }

export default function StatusMessage({ type = 'empty', title, children, action }) {
  const Icon = ICONS[type]
  return (
    <div className={`status status-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      {type === 'loading' ? <span className="spinner" aria-hidden="true" /> : <Icon size={22} className="status-icon" aria-hidden="true" />}
      <div>
        {title && <p className="status-title">{title}</p>}
        {children && <div className="status-text">{children}</div>}
        {action && <div className="status-action">{action}</div>}
      </div>
    </div>
  )
}
