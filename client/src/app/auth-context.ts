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
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
