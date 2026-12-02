import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase, supabaseConfigured } from '../lib/supabase'
import { AuthContext, type Profile } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [sessionReady, setSessionReady] = useState(!supabaseConfigured)
  const [profileReady, setProfileReady] = useState(true)

  // 1. Track the Supabase session. The callback only stores it; no queries inside (avoids auth deadlocks).
  useEffect(() => {
    if (!supabaseConfigured) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setSessionReady(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id ?? null

  const loadProfile = useCallback(async (id: string) => {
    const { data } = await supabase
      .from('profiles')
      .select('id,full_name,avatar_url,role,status')
      .eq('id', id)
      .maybeSingle()
    setProfile((data as Profile | null) ?? null)
  }, [])

  // 2. Load the profile row whenever the signed-in user changes.
  useEffect(() => {
    if (!userId) {
      setProfile(null)
      setProfileReady(true)
      return
    }
    let active = true
    setProfileReady(false)
    loadProfile(userId).finally(() => active && setProfileReady(true))
    return () => {
      active = false
    }
  }, [userId, loadProfile])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  const refreshProfile = useCallback(async () => {
    if (userId) await loadProfile(userId)
  }, [userId, loadProfile])

  // 3. Suspended accounts are signed out immediately (the database also blocks their writes via RLS).
  useEffect(() => {
    if (profile?.status === 'suspended') void supabase.auth.signOut()
  }, [profile?.status])

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      loading: !sessionReady || !profileReady,
      signOut,
      refreshProfile,
    }),
    [session, profile, sessionReady, profileReady, signOut, refreshProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
