import { Link, Navigate, useLocation } from 'react-router-dom'
import { ROLE_NAMES, homeFor, useAuth } from '../context/AuthContext'
import StatusMessage from './StatusMessage'

// Sends people to /login (and back here afterwards) if they aren't logged in.
// With `roles`, only those roles see the page; others get a short explanation.
export default function RequireLogin({ roles, children }) {
  const { ready, session, profile } = useAuth()
  const location = useLocation()

  if (!ready) return <div className="page"><StatusMessage type="loading" title="Checking your login…" /></div>
  if (!session) {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} replace />
  }
  if (roles && !profile) {
    return (
      <div className="page narrow">
        <StatusMessage type="error" title="Couldn't load your account">
          Kadai's server may be down. Refresh the page in a minute.
        </StatusMessage>
      </div>
    )
  }
  if (roles && !roles.includes(profile.role)) {
    const wanted = roles.map((role) => ROLE_NAMES[role]).join(' or ')
    return (
      <div className="page narrow">
        <StatusMessage
          type="empty"
          title={`This page is for ${wanted} accounts`}
          action={<Link to={homeFor(profile.role)} className="button">Go to your page</Link>}
        >
          You're logged in as a {ROLE_NAMES[profile.role]}.
        </StatusMessage>
      </div>
    )
  }
  return children
}
