import { useState } from 'react'
import { Button, Field } from '../../components/ui/Form'
import { ListBody, Notice, PageTitle, Row, smallBtn, useAction, useAdminList } from '../../components/admin/parts'
import { adminSend, type AdminCategory } from '../../lib/admin'

export default function AdminCategories() {
  const list = useAdminList<AdminCategory>('/categories')
  const act = useAction()
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  return (
    <div>
      <PageTitle title="Categories" intro="Deleting a category keeps its books; they just become uncategorised." />
      <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void act.run('new', () => adminSend('POST', '/categories', { name }), `Added “${name}”.`, () => { setName(''); list.reload() }) }}>
        <div className="min-w-0 flex-1 basis-56"><Field label="New category" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required /></div>
        <Button type="submit" loading={act.busy === 'new'}>Add</Button>
      </form>
      <Notice error={act.error} ok={act.ok} />
      <ListBody list={list} empty="No categories yet">
        {(items) => items.map((c) => (
          <Row key={c.id}>
            {editing?.id === c.id ? (
              <form className="flex min-w-0 flex-1 basis-56 flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void act.run(c.id, () => adminSend('PATCH', `/categories/${c.id}`, { name: editing.name }), 'Category renamed.', () => { setEditing(null); list.reload() }) }}>
                <label className="sr-only" htmlFor={`cn-${c.id}`}>Category name</label>
                <input id={`cn-${c.id}`} value={editing.name} onChange={(e) => setEditing({ id: c.id, name: e.target.value })} className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink" />
                <button className={smallBtn}>Save</button>
                <button type="button" className={smallBtn} onClick={() => setEditing(null)}>Cancel</button>
              </form>
            ) : (
              <>
                <div className="min-w-0 flex-1 basis-48"><p className="font-semibold text-ink">{c.name}</p><p className="text-xs text-muted">/{c.slug} · {c.bookCount} books</p></div>
                <div className="flex gap-2">
                  <button className={smallBtn} onClick={() => setEditing({ id: c.id, name: c.name })}>Rename</button>
                  {confirm === c.id ? (
                    <button className="rounded-full bg-red-600 px-3.5 py-1.5 text-sm font-semibold text-white" onClick={() => { setConfirm(null); void act.run(c.id, () => adminSend('DELETE', `/categories/${c.id}`), 'Category deleted.', list.reload) }}>Confirm delete</button>
                  ) : (
                    <button className="rounded-full px-3 py-1.5 text-sm font-medium text-red-500 hover:bg-red-500/10" onClick={() => setConfirm(c.id)}>Delete</button>
                  )}
                </div>
              </>
            )}
          </Row>
        ))}
      </ListBody>
    </div>
  )
}
