import { BadgeCheck } from 'lucide-react'
import { ListBody, Notice, PageTitle, Row, smallBtn, useAction, useAdminList } from '../../components/admin/parts'
import { adminSend, type AdminAuthor } from '../../lib/admin'

export default function AdminAuthors() {
  const list = useAdminList<AdminAuthor>('/authors')
  const act = useAction()
  return (
    <div>
      <PageTitle title="Authors" intro="Verify authors whose identity or publishing rights you have confirmed." />
      <Notice error={act.error} ok={act.ok} />
      <ListBody list={list} empty="No authors yet">
        {(items) => items.map((a) => (
          <Row key={a.id}>
            <div className="min-w-0 flex-1 basis-48">
              <p className="flex items-center gap-1.5 truncate font-semibold text-ink">{a.display_name}{a.verified && <BadgeCheck size={16} className="text-secondary" aria-label="Verified" />}</p>
              <p className="text-xs text-muted">{a.bookCount} books</p>
            </div>
            <button className={smallBtn} disabled={act.busy === a.id}
              onClick={() => void act.run(a.id, () => adminSend('PATCH', `/authors/${a.id}`, { verified: !a.verified }), a.verified ? 'Verification removed.' : 'Author verified.', list.reload)}>
              {a.verified ? 'Remove verification' : 'Verify'}
            </button>
          </Row>
        ))}
      </ListBody>
    </div>
  )
}
