// One friendly box for loading, empty and error states.
const ICONS = { loading: '⏳', empty: '🔍', error: '⚠️', success: '✅' }

export default function StatusMessage({ type = 'empty', title, children, action }) {
  return (
    <div className={`status status-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      {type === 'loading' ? <span className="spinner" aria-hidden="true" /> : <span aria-hidden="true">{ICONS[type]}</span>}
      <div>
        {title && <p className="status-title">{title}</p>}
        {children && <div className="status-text">{children}</div>}
        {action && <div className="status-action">{action}</div>}
      </div>
    </div>
  )
}
