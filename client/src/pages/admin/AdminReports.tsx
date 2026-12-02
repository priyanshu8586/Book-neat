import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ListBody, Notice, PageTitle, Row, selectCls, smallBtn, useAction, useAdminList } from '../../components/admin/parts'
import { adminSend, type AdminReport } from '../../lib/admin'

const TONE: Record<string, string> = {
  open: 'bg-red-500/15 text-red-600 dark:text-red-300',
  reviewing: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  resolved: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  dismissed: 'bg-surface-2 text-muted',
}

export default function AdminReports() {
  const [status, setStatus] = useState('open')
  const list = useAdminList<AdminReport>('/reports', { status: status || undefined })
  const act = useAction()
  const [confirm, setConfirm] = useState<string | null>(null)
  const set = (r: AdminReport, body: { status: string; takedown?: boolean }, msg: string) =>
    act.run(r.id, () => adminSend('PATCH', `/reports/${r.id}`, body), msg, list.reload)
  return (
    <div>
      <PageTitle title="Copyright reports" intro="A takedown archives the book immediately and tells the author. Files are kept as evidence." />
      <div className="mt-5">
        <label className="sr-only" htmlFor="rs">Status</label>
        <select id="rs" value={status} onChange={(e) => { list.setPage(1); setStatus(e.target.value) }} className={selectCls}>
          <option value="">All reports</option>
          {['open', 'reviewing', 'resolved', 'dismissed'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <Notice error={act.error} ok={act.ok} />
      <ListBody list={list} empty="No reports here">
        {(items) => items.map((r) => (
          <Row key={r.id}>
            <div className="min-w-0 flex-1 basis-64">
              <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                {r.books?.title ?? 'Deleted book'}
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[r.status]}`}>{r.status}</span>
              </p>
              <p className="mt-1 whitespace-pre-line break-words text-sm text-ink">{r.details}</p>
              <p className="mt-1 text-xs text-muted">From {r.reporter_name} ({r.reporter_email}) · {new Date(r.created_at).toLocaleDateString()}</p>
            </div>
            {(r.status === 'open' || r.status === 'reviewing') && (
              <div className="flex flex-wrap gap-2">
                {r.books?.status === 'published' && <Link to={`/books/${r.books.slug}`} className={smallBtn}>View book</Link>}
                {r.status === 'open' && <button className={smallBtn} disabled={act.busy === r.id} onClick={() => void set(r, { status: 'reviewing' }, 'Marked as under review.')}>Start review</button>}
                {confirm === r.id ? (
                  <button className="rounded-full bg-red-600 px-3.5 py-1.5 text-sm font-semibold text-white" onClick={() => { setConfirm(null); void set(r, { status: 'resolved', takedown: true }, 'Book taken down and report resolved.') }}>Confirm takedown</button>
                ) : (
                  <button className="rounded-full px-3 py-1.5 text-sm font-medium text-red-500 hover:bg-red-500/10" onClick={() => setConfirm(r.id)}>Take down book</button>
                )}
                <button className={smallBtn} disabled={act.busy === r.id} onClick={() => void set(r, { status: 'resolved' }, 'Report resolved.')}>Resolve</button>
                <button className={smallBtn} disabled={act.busy === r.id} onClick={() => void set(r, { status: 'dismissed' }, 'Report dismissed.')}>Dismiss</button>
              </div>
            )}
          </Row>
        ))}
      </ListBody>
    </div>
  )
}
