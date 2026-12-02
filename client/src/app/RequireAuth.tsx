import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { PageFallback } from '../components/ui/States'
import { useAuth } from './auth-context'

/**
 * Route guard for signed-in pages. This only controls what the UI shows;
 * real protection is Supabase RLS and server-side checks, never this component alone.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <PageFallback />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <>{children}</>
}

/** Keeps signed-in users away from the login / register pages. */
export function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <PageFallback />
  if (user) {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from.startsWith('/') ? from : '/dashboard'} replace />
  }
  return <>{children}</>
}
