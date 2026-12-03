import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { endRecovery, isRecovering, RECOVERY_KEY, startRecovery } from '../lib/recovery'
import { supabase, supabaseConfigured } from '../lib/supabase'
import { AuthContext, type Profile } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [sessionReady, setSessionReady] = useState(!supabaseConfigured)
  const [profileReady, setProfileReady] = useState(true)
  const [recovery, setRecovery] = useState(isRecovering)

  // 1. Track the Supabase session. The callback only stores it; no queries inside (avoids auth deadlocks).
  useEffect(() => {
    if (!supabaseConfigured) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') {
        startRecovery()
        setRecovery(true)
      } else if (event === 'SIGNED_OUT') {
        endRecovery()
        setRecovery(false)
      }
      setSession(next)
      setSessionReady(true)
    })
    // Other tabs: keep the reset-link state in step.
    const onStorage = (e: StorageEvent) => {
      if (e.key === RECOVERY_KEY || e.key === null) setRecovery(isRecovering())
    }
    window.addEventListener('storage', onStorage)
    return () => {
      sub.subscription.unsubscribe()
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const finishRecovery = useCallback(() => {
    endRecovery()
    setRecovery(false)
  }, [])

  // While a reset link is half-used, nobody is "signed in" as far as the app is concerned.
  const activeSession = recovery ? null : session
  const userId = activeSession?.user.id ?? null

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
      session: activeSession,
      user: activeSession?.user ?? null,
      profile,
      loading: !sessionReady || !profileReady,
      recovery,
      finishRecovery,
      signOut,
      refreshProfile,
    }),
    [activeSession, profile, sessionReady, profileReady, recovery, finishRecovery, signOut, refreshProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
