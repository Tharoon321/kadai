// Who is logged in: the Supabase session plus our profile (with role) from GET /me.
import { createContext, useContext, useEffect, useState } from 'react'
import { getMe } from '../api'
import { supabase } from '../supabase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [sessionReady, setSessionReady] = useState(!supabase)
  const [profileReady, setProfileReady] = useState(true)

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
    setProfileReady(false)
    getMe()
      .then((me) => !cancelled && setProfile(me))
      .catch(() => !cancelled && setProfile(null))
      .finally(() => !cancelled && setProfileReady(true))
    return () => {
      cancelled = true
    }
  }, [userId])

  async function signIn(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  // Returns { needsConfirmation } when Supabase wants the email confirmed first.
  async function signUp({ fullName, phone, email, password }) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, phone: phone || null, role: 'customer' } },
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
