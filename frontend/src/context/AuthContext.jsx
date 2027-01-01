// Who is logged in: the Supabase session plus our profile (with role) from GET /me.
import { createContext, useContext, useEffect, useState } from 'react'
import { getMe } from '../api'
import { supabase } from '../supabase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [sessionReady, setSessionReady] = useState(!supabase)
  // The user id whose profile load has finished (even if it failed).
  // Comparing it with the current user avoids a moment where the session
  // is new but the old (or no) profile is still showing.
  const [profileLoadedFor, setProfileLoadedFor] = useState(null)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => setSession(newSession))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user?.id
  useEffect(() => {
    if (!userId) {
      setProfile(null)
      return
    }
    let cancelled = false
    getMe()
      .then((me) => !cancelled && setProfile(me))
      .catch((err) => {
        if (cancelled) return
        setProfile(null)
        if (err.status === 401) supabase.auth.signOut({ scope: 'local' }) // login no longer valid: ask for a new one
      })
      .finally(() => !cancelled && setProfileLoadedFor(userId))
    return () => {
      cancelled = true
    }
  }, [userId])
  const profileReady = !userId || profileLoadedFor === userId

  async function signIn(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  // role: customer | shopkeeper | delivery. Admin can't be chosen; the database ignores it.
  // Returns { needsConfirmation } when Supabase wants the email confirmed first.
  async function signUp({ fullName, phone, email, password, role = 'customer' }) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, phone: phone || null, role } },
    })
    if (error) throw error
    return { needsConfirmation: !data.session }
  }

  async function signOut() {
    await supabase?.auth.signOut()
  }

  const value = {
    configured: Boolean(supabase),
    ready: sessionReady && profileReady,
    session,
    profile,
    signIn,
    signUp,
    signOut,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)

// Where each role lands after logging in.
export const ROLE_HOME = { customer: '/', shopkeeper: '/shop', admin: '/admin', delivery: '/delivery' }
export const ROLE_NAMES = { customer: 'customer', shopkeeper: 'shopkeeper', admin: 'admin', delivery: 'delivery partner' }
export const homeFor = (role) => ROLE_HOME[role] || '/'
