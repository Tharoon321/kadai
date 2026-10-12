import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import StatusMessage from './StatusMessage'

// Sends people to /login (and back here afterwards) if they aren't logged in.
export default function RequireLogin({ children }) {
  const { ready, session } = useAuth()
  const location = useLocation()

  if (!ready) return <StatusMessage type="loading" title="Checking your login…" />
  if (!session) {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} replace />
  }
  return children
}
