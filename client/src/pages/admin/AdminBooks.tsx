import { useState } from 'react'
import { Link } from 'react-router-dom'
import { StatusBadge } from '../../components/books/StatusBadge'
import { ListBody, Notice, PageTitle, Row, selectCls, smallBtn, useAction, useAdminList } from '../../components/admin/parts'
import { adminSend, type AdminBook } from '../../lib/admin'

export default function AdminBooks() {
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const list = useAdminList<AdminBook>('/books', { status: status || undefined, q: term || undefined })
  const act = useAction()
  const [confirm, setConfirm] = useState<string | null>(null)
  const patch = (b: AdminBook, body: object, msg: string) => act.run(b.id, () => adminSend('PATCH', `/books/${b.id}`, body), msg, list.reload)

  return (
    <div>
      <PageTitle title="All books" intro="Feature, archive, restore or delete any book." />
      <form className="mt-5 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); list.setPage(1); setTerm(q.trim()) }} role="search">
        <label className="sr-only" htmlFor="bq">Search by title</label>
        <input id="bq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by title" className={`${selectCls} min-w-0 flex-1 basis-48`} />
        <label className="sr-only" htmlFor="bs">Status</label>
        <select id="bs" value={status} onChange={(e) => { list.setPage(1); setStatus(e.target.value) }} className={selectCls}>
          <option value="">All statuses</option>
          {['draft', 'pending', 'published', 'rejected', 'archived'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className={smallBtn}>Search</button>
      </form>
      <Notice error={act.error} ok={act.ok} />
      <ListBody list={list} empty="No books match">
        {(items) => items.map((b) => (
          <Row key={b.id}>
            <div className="min-w-0 flex-1 basis-48">
              <p className="truncate font-display font-semibold text-ink">{b.title}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                <StatusBadge status={b.status} /> {b.authors?.display_name ?? '—'} · {b.is_premium ? 'Premium' : 'Free'} · {b.view_count} views
                {b.is_featured && <strong className="text-secondary">★ Featured</strong>}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {b.status === 'published' && <Link to={`/books/${b.slug}`} className={smallBtn}>View</Link>}
              {b.status === 'published' && (
                <button className={smallBtn} disabled={act.busy === b.id} onClick={() => void patch(b, { isFeatured: !b.is_featured }, b.is_featured ? 'Removed from featured.' : 'Marked as featured.')}>
                  {b.is_featured ? 'Unfeature' : 'Feature'}
                </button>
              )}
              {b.status === 'published' && <button className={smallBtn} disabled={act.busy === b.id} onClick={() => void patch(b, { status: 'archived' }, 'Book archived (hidden from readers).')}>Archive</button>}
              {b.status === 'archived' && <button className={smallBtn} disabled={act.busy === b.id || !b.file_format} onClick={() => void patch(b, { status: 'published' }, 'Book restored.')}>Restore</button>}
              {confirm === b.id ? (
                <>
                  <button className="rounded-full bg-red-600 px-3.5 py-1.5 text-sm font-semibold text-white" onClick={() => { setConfirm(null); void act.run(b.id, () => adminSend('DELETE', `/books/${b.id}`), 'Book and its files deleted.', list.reload) }}>Yes, delete</button>
                  <button className={smallBtn} onClick={() => setConfirm(null)}>Keep</button>
                </>
              ) : (
                <button className="rounded-full px-3 py-1.5 text-sm font-medium text-red-500 hover:bg-red-500/10" onClick={() => setConfirm(b.id)}>Delete</button>
              )}
            </div>
          </Row>
        ))}
      </ListBody>
    </div>
  )
}
