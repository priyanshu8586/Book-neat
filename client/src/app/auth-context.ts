import type { Session, User } from '@supabase/supabase-js'
import { createContext, useContext } from 'react'

export interface Profile {
  id: string
  full_name: string
  avatar_url: string | null
  role: 'reader' | 'author' | 'admin'
  status: 'active' | 'suspended'
}

export interface AuthContextValue {
  session: Session | null
  user: User | null
  profile: Profile | null
  /** True until the first session check (and profile load) finishes. */
  loading: boolean
  /** True while someone opened a password-reset link but has not chosen a new password yet. They count as signed out. */
  recovery: boolean
  /** Call after the new password is saved (or after a normal password login) to end recovery mode. */
  finishRecovery: () => void
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
