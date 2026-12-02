import { AlertTriangle, DatabaseZap, SearchX } from 'lucide-react'
import type { ReactNode } from 'react'
import { supabaseConfigured } from '../../lib/supabase'

export function PageFallback() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6" role="status" aria-label="Loading">
      <div className="skeleton h-10 w-64 rounded-xl" />
      <div className="skeleton mt-6 h-64 w-full rounded-3xl" />
    </div>
  )
}

export function BookCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface" aria-hidden>
      <div className="skeleton aspect-[3/4] w-full" />
      <div className="grid gap-2 p-4">
        <div className="skeleton h-4 w-3/4 rounded" />
        <div className="skeleton h-3 w-1/2 rounded" />
      </div>
    </div>
  )
}

export function BookGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" role="status" aria-label="Loading books">
      {Array.from({ length: count }, (_, i) => (
        <BookCardSkeleton key={i} />
      ))}
    </div>
  )
}

interface MessageProps {
  icon: ReactNode
  title: string
  children?: ReactNode
  tone?: 'neutral' | 'error'
}

function Message({ icon, title, children, tone = 'neutral' }: MessageProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className="mx-auto grid max-w-md place-items-center gap-2 rounded-3xl border border-dashed border-line bg-surface px-6 py-12 text-center"
    >
      <div className={tone === 'error' ? 'text-red-500' : 'text-primary'}>{icon}</div>
      <h3 className="font-display text-lg font-semibold text-ink">{title}</h3>
      {children && <div className="text-sm leading-relaxed text-muted">{children}</div>}
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Message icon={<SearchX size={30} />} title={title}>
      {children}
    </Message>
  )
}

/** Shown for any failed request. If env vars are missing it says so, which is the usual first-run problem. */
export function ErrorState({ message }: { message: string }) {
  if (!supabaseConfigured) {
    return (
      <Message icon={<DatabaseZap size={30} />} title="Connect Supabase to see books">
        Copy <code className="rounded bg-surface-2 px-1">client/.env.example</code> to{' '}
        <code className="rounded bg-surface-2 px-1">client/.env</code> and fill in your project URL and anon key.
      </Message>
    )
  }
  return (
    <Message icon={<AlertTriangle size={30} />} title="We couldn't load this" tone="error">
      {message}
    </Message>
  )
}
