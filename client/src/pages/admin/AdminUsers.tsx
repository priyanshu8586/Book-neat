import { useState } from 'react'
import { useAuth } from '../../app/auth-context'
import { ListBody, Notice, PageTitle, Row, selectCls, smallBtn, useAction, useAdminList } from '../../components/admin/parts'
import { adminSend, type AdminUser } from '../../lib/admin'

export default function AdminUsers() {
  const { user } = useAuth()
  const [role, setRole] = useState('')
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const list = useAdminList<AdminUser>('/users', { role: role || undefined, q: term || undefined })
  const act = useAction()
  const patch = (u: AdminUser, body: object, msg: string) => act.run(u.id, () => adminSend('PATCH', `/users/${u.id}`, body), msg, list.reload)
  return (
    <div>
      <PageTitle title="Users" intro="Change roles or suspend accounts. Suspended users are signed out and blocked." />
      <form className="mt-5 flex flex-wrap gap-2" role="search" onSubmit={(e) => { e.preventDefault(); list.setPage(1); setTerm(q.trim()) }}>
        <label className="sr-only" htmlFor="uq">Search by name</label>
        <input id="uq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" className={`${selectCls} min-w-0 flex-1 basis-48`} />
        <label className="sr-only" htmlFor="ur">Role</label>
        <select id="ur" value={role} onChange={(e) => { list.setPage(1); setRole(e.target.value) }} className={selectCls}>
          <option value="">All roles</option>
          {['reader', 'author', 'admin'].map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <button className={smallBtn}>Search</button>
      </form>
      <Notice error={act.error} ok={act.ok} />
      <ListBody list={list} empty="No users match">
        {(items) => items.map((u) => {
          const self = u.id === user?.id
          return (
            <Row key={u.id}>
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate font-semibold text-ink">{u.full_name || '(no name)'} {self && <span className="text-xs font-normal text-muted">(you)</span>}</p>
                <p className="truncate text-xs text-muted">{u.email ?? '—'} · joined {new Date(u.created_at).toLocaleDateString()}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`role-${u.id}`}>Role for {u.full_name || u.email}</label>
                <select id={`role-${u.id}`} value={u.role} disabled={self || act.busy === u.id} className={selectCls}
                  onChange={(e) => void patch(u, { role: e.target.value }, `Role changed to ${e.target.value}.`)}>
                  {['reader', 'author', 'admin'].map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                <button className={u.status === 'active' ? 'rounded-full px-3 py-1.5 text-sm font-medium text-red-500 hover:bg-red-500/10 disabled:opacity-40' : smallBtn}
                  disabled={self || act.busy === u.id}
                  onClick={() => void patch(u, { status: u.status === 'active' ? 'suspended' : 'active' }, u.status === 'active' ? 'User suspended.' : 'User reactivated.')}>
                  {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                </button>
              </div>
            </Row>
          )
        })}
      </ListBody>
    </div>
  )
}
