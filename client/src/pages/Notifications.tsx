import { useState } from 'react'
import { useAuth } from '../app/auth-context'
import { Button } from '../components/ui/Form'
import { EmptyState, ErrorState, PageFallback } from '../components/ui/States'
import { supabase } from '../lib/supabase'
import { useAsync } from '../lib/useAsync'

interface Note {
  id: string
  title: string
  body: string
  read: boolean
  created_at: string
}

export default function Notifications() {
  const { user } = useAuth()
  const [version, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const { data, loading, error: loadError } = useAsync(async () => {
    // RLS limits this to the signed-in user's own rows; the filter just keeps the query explicit.
    const { data, error } = await supabase.from('notifications').select('id,title,body,read,created_at').eq('user_id', user!.id).order('created_at', { ascending: false }).limit(100)
    if (error) throw new Error(error.message)
    return data as Note[]
  }, `notes:${user?.id}:${version}`)

  async function markRead(ids: string[]) {
    setError(null)
    const { error } = await supabase.from('notifications').update({ read: true }).in('id', ids)
    if (error) setError(error.message)
    else setVersion((v) => v + 1)
  }

  if (loading && !data) return <PageFallback />
  const unread = data?.filter((n) => !n.read) ?? []
  return (
    <div className="mx-auto max-w-3xl px-4 pb-16 pt-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">Notifications</h1>
        {unread.length > 0 && <Button type="button" variant="ghost" onClick={() => void markRead(unread.map((n) => n.id))}>Mark all as read</Button>}
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-red-500">{error}</p>}
      <div className="mt-6">
        {loadError ? <ErrorState message={loadError} /> : data && data.length === 0 ? <EmptyState title="You're all caught up">Updates about your books and account will appear here.</EmptyState> : (
          <ul className="grid gap-3">
            {data?.map((n) => (
              <li key={n.id} className={`rounded-2xl border p-4 shadow-card ${n.read ? 'border-line bg-surface' : 'border-primary/50 bg-primary/5'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-semibold text-ink">{n.title}</p>
                  <time className="text-xs text-muted" dateTime={n.created_at}>{new Date(n.created_at).toLocaleString()}</time>
                </div>
                {n.body && <p className="mt-1 break-words text-sm text-muted">{n.body}</p>}
                {!n.read && <button className="mt-2 text-sm font-semibold text-link hover:underline" onClick={() => void markRead([n.id])}>Mark as read</button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
