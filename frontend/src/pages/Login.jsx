import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import StatusMessage from '../components/StatusMessage'
import { homeFor, useAuth } from '../context/AuthContext'

// Only allow going back to a page on this site after login.
export const safeNext = (value) => (value && value.startsWith('/') && !value.startsWith('//') ? value : null)

function friendly(error) {
  const text = error?.message || ''
  if (/invalid login credentials/i.test(text)) return 'Wrong email or password.'
  if (/email not confirmed/i.test(text)) return 'Please confirm your email first. Check your inbox for the link.'
  return text || 'Could not log in. Please try again.'
}

export default function Login() {
  const { configured, ready, session, profile, signIn } = useAuth()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Logged in: go where they were heading, or to their role's home page.
  if (session) {
    if (!ready) return <div className="page narrow"><StatusMessage type="loading" title="Logging you in…" /></div>
    return <Navigate to={next || homeFor(profile?.role)} replace />
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await signIn(email.trim(), password)
    } catch (err) {
      setError(friendly(err))
      setBusy(false)
    }
  }

  return (
    <div className="page narrow">
      <h1>Log in</h1>
      {!configured ? (
        <StatusMessage type="error" title="Login isn't set up yet">
          Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env and restart the dev server.
        </StatusMessage>
      ) : (
        <form className="card form" onSubmit={submit}>
          <label>
            Email
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            Password
            <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <StatusMessage type="error">{error}</StatusMessage>}
          <button type="submit" className="button primary wide" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
          <p className="muted small">
            New to Kadai? <Link to={next ? `/signup?next=${encodeURIComponent(next)}` : '/signup'}>Create an account</Link>
          </p>
        </form>
      )}
    </div>
  )
}
