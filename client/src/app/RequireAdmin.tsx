import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PageFallback } from '../components/ui/States'
import { useAuth } from './auth-context'

/**
 * UI-only gate for admin pages. The real checks are on the server (requireRole('admin') reads the
 * role from the database) and in RLS, so a user who edits this in devtools still gets 403 from every API call.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { profile, loading } = useAuth()
  if (loading) return <PageFallback />
  if (profile?.role !== 'admin') {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="font-display text-2xl font-semibold text-ink">Admins only</h1>
        <p className="mt-2 text-muted">You do not have access to this area.</p>
        <Link to="/dashboard" className="mt-6 inline-block rounded-full bg-primary px-6 py-2.5 font-semibold text-white">
          Back to dashboard
        </Link>
      </div>
    )
  }
  return <>{children}</>
}
