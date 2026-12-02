import { useState } from 'react'
import { ListBody, PageTitle, Row, selectCls, useAdminList } from '../../components/admin/parts'
import type { AdminSub } from '../../lib/admin'

export default function AdminSubscriptions() {
  const [plan, setPlan] = useState('')
  const list = useAdminList<AdminSub>('/subscriptions', { plan: plan || undefined })
  return (
    <div>
      <PageTitle title="Subscriptions" intro="Read-only. Plans change only through Stripe, never by hand." />
      <div className="mt-5">
        <label className="sr-only" htmlFor="sp">Plan</label>
        <select id="sp" value={plan} onChange={(e) => { list.setPage(1); setPlan(e.target.value) }} className={selectCls}>
          <option value="">All plans</option>
          {['free', 'standard', 'premium'].map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>
      <ListBody list={list} empty="No subscriptions yet">
        {(items) => items.map((s) => (
          <Row key={s.id}>
            <div className="min-w-0 flex-1 basis-48">
              <p className="truncate font-semibold text-ink">{s.user_name || '(no name)'}</p>
              <p className="text-xs text-muted">
                {s.current_period_end ? `${s.cancel_at_period_end ? 'Ends' : 'Renews'} ${new Date(s.current_period_end).toLocaleDateString()}` : 'No billing period'}
              </p>
            </div>
            <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold capitalize text-link">{s.plan}</span>
            <span className="text-xs capitalize text-muted">{s.status.replace('_', ' ')}</span>
          </Row>
        ))}
      </ListBody>
    </div>
  )
}
