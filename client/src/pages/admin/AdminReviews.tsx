import { useState } from 'react'
import { BookCover } from '../../components/books/BookCard'
import { Button } from '../../components/ui/Form'
import { adminGet, adminSend, type ReviewItem } from '../../lib/admin'
import { Notice, PageTitle, useAction } from '../../components/admin/parts'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { useAsync } from '../../lib/useAsync'
import type { Book } from '../../lib/types'

function Item({ b, act, onDone }: { b: ReviewItem; act: ReturnType<typeof useAction>; onDone: () => void }) {
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const busy = act.busy === b.id
  return (
    <li className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap gap-4">
        <div className="h-28 w-20 shrink-0 overflow-hidden rounded-lg bg-surface-2">
          <BookCover book={{ id: b.id, title: b.title, cover_path: b.cover_path } as Book} />
        </div>
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="font-display text-lg font-semibold text-ink">{b.title}</h2>
          <p className="text-sm text-muted">
            by {b.authors?.display_name ?? 'Unknown'}
            {b.authors?.verified ? ' (verified)' : ''} · {b.file_format?.toUpperCase() ?? 'no file'} · {b.language} ·{' '}
            {b.is_premium ? 'Premium' : 'Free'} · {b.license_type}
          </p>
          <p className="mt-2 line-clamp-4 text-sm text-ink">{b.description}</p>
          {b.copyright_notice && <p className="mt-1 text-xs text-muted">© {b.copyright_notice}</p>}
          <p className="mt-1 text-xs text-muted">
            Author confirmed publishing rights: <strong>{b.submission?.rights_confirmed ? 'yes' : 'no record'}</strong>
          </p>
        </div>
      </div>
      {rejecting ? (
        <form
          className="mt-4 grid gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void act.run(b.id, () => adminSend('POST', `/reviews/${b.id}`, { decision: 'reject', note }), `Sent “${b.title}” back to the author.`, onDone)
          }}
        >
          <label htmlFor={`note-${b.id}`} className="text-sm font-medium text-ink">What should the author fix?</label>
          <textarea id={`note-${b.id}`} required minLength={5} maxLength={2000} rows={3} value={note} onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-ink focus:border-primary focus:outline-none" />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy} className="!bg-red-600 !px-5 !py-2">Reject with note</Button>
            <Button type="button" variant="ghost" className="!px-5 !py-2" onClick={() => setRejecting(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" loading={busy} className="!px-5 !py-2"
            onClick={() => void act.run(b.id, () => adminSend('POST', `/reviews/${b.id}`, { decision: 'approve' }), `Published “${b.title}”.`, onDone)}>
            Approve &amp; publish
          </Button>
          <Button type="button" variant="ghost" className="!px-5 !py-2" disabled={busy} onClick={() => setRejecting(true)}>Reject…</Button>
        </div>
      )}
    </li>
  )
}

export default function AdminReviews() {
  const [version, setVersion] = useState(0)
  const act = useAction()
  const { data, loading, error } = useAsync(() => adminGet<{ items: ReviewItem[] }>('/reviews'), `reviews:${version}`)
  return (
    <div>
      <PageTitle title="Review queue" intro="Books are hidden from readers until you approve them. Oldest submissions first." />
      <Notice error={act.error} ok={act.ok} />
      <div className="mt-6">
        {loading && !data ? <div className="skeleton h-40 rounded-2xl" aria-hidden /> : error ? <ErrorState message={error} /> :
          !data || data.items.length === 0 ? <EmptyState title="Nothing to review">New submissions will appear here.</EmptyState> : (
          <ul className="grid gap-4">
            {data.items.map((b) => <Item key={b.id} b={b} act={act} onDone={() => setVersion((v) => v + 1)} />)}
          </ul>
        )}
      </div>
    </div>
  )
}
