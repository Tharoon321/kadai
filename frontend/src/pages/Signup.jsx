import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import StatusMessage from '../components/StatusMessage'
import { homeFor, useAuth } from '../context/AuthContext'
import { safeNext } from '../safeNext'

// Admin accounts are never offered here; they are set up in SQL.
const ROLES = [
  ['customer', 'Customer', 'Find products and order from nearby shops.'],
  ['shopkeeper', 'Shopkeeper', 'List your shop and products, take orders.'],
  ['delivery', 'Delivery partner', 'Pick up and deliver Kadai orders.'],
]

export default function Signup() {
  const { configured, ready, session, profile, signUp } = useAuth()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [form, setForm] = useState({ role: 'customer', fullName: '', phone: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [checkEmail, setCheckEmail] = useState(false)

  if (session) {
    if (!ready) return <div className="page narrow"><StatusMessage type="loading" title="Setting up your account…" /></div>
    return <Navigate to={next || homeFor(profile?.role)} replace />
  }

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value })

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { needsConfirmation } = await signUp({ ...form, email: form.email.trim(), fullName: form.fullName.trim() })
      if (needsConfirmation) setCheckEmail(true)
    } catch (err) {
      setError(err.message || 'Could not create the account. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (checkEmail) {
    return (
      <div className="page narrow">
        <StatusMessage type="success" title="Check your email" action={<Link to="/login" className="button">Go to log in</Link>}>
          We sent a confirmation link to {form.email}. Open it, then log in.
        </StatusMessage>
      </div>
    )
  }

  return (
    <div className="page narrow">
      <h1>Create an account</h1>
      {!configured ? (
        <StatusMessage type="error" title="Signup isn't set up yet">
          Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env and restart the dev server.
        </StatusMessage>
      ) : (
        <form className="card form" onSubmit={submit}>
          <fieldset className="mode-picker">
            <legend>I am a…</legend>
            {ROLES.map(([value, label, hint]) => (
              <label key={value} className={`mode-option ${form.role === value ? 'selected' : ''}`}>
                <input type="radio" name="role" value={value} checked={form.role === value} onChange={set('role')} />
                <span>
                  <strong>{label}</strong>
                  <small>{hint}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <label>
            Your name
            <input autoComplete="name" required maxLength={80} value={form.fullName} onChange={set('fullName')} />
          </label>
          <label>
            Mobile number {form.role === 'customer' ? '(optional)' : ''}
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              pattern="[0-9]{10}"
              title="10 digits"
              required={form.role !== 'customer'}
              value={form.phone}
              onChange={set('phone')}
            />
          </label>
          <label>
            Email
            <input type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
          </label>
          <label>
            Password
            <input type="password" autoComplete="new-password" required minLength={6} value={form.password} onChange={set('password')} />
          </label>
          {error && <StatusMessage type="error">{error}</StatusMessage>}
          <button type="submit" className="button primary wide" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
          <p className="muted small">
            Already have an account? <Link to="/login">Log in</Link>
          </p>
        </form>
      )}
    </div>
  )
}
