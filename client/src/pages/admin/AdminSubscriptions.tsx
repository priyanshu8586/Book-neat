import { useState } from 'react'
import { ListBody, PageTitle, Row, selectCls, useAdminList } from '../../components/admin/parts'
import { Alert, Button, Field } from '../../components/ui/Form'
import { adminGet, adminSend, type AdminPlans, type AdminSub } from '../../lib/admin'
import { errorText } from '../../lib/api'
import type { PlanCardData } from '../../lib/billing'
import { useAsync } from '../../lib/useAsync'

type Tab = 'plans' | 'subscribers'

const NAME_MAX = 30
const BLURB_MAX = 120
const FEATURE_MIN = 3
const FEATURE_MAX = 90
const FEATURES_MAX_COUNT = 8

const toLines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean)

/** Same rules as the server (which is the real check); this only gives faster feedback. */
function validate(name: string, blurb: string, featuresText: string): string | null {
  if (name.trim().length < 2 || name.trim().length > NAME_MAX) return `The plan name needs 2 to ${NAME_MAX} characters.`
  if (blurb.trim().length > BLURB_MAX) return `The short line can be at most ${BLURB_MAX} characters.`
  const lines = toLines(featuresText)
  if (lines.length < 1) return 'Add at least one feature.'
  if (lines.length > FEATURES_MAX_COUNT) return `At most ${FEATURES_MAX_COUNT} features.`
  if (lines.some((l) => l.length < FEATURE_MIN || l.length > FEATURE_MAX)) return `Each feature needs ${FEATURE_MIN} to ${FEATURE_MAX} characters.`
  return null
}

function PriceEditor({ plan, label, amount, onChanged }: { plan: 'standard' | 'premium'; label: string | null; amount: number | null; onChanged: () => void }) {
  const [value, setValue] = useState(amount != null ? String(amount) : '')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const id = `price-${plan}`

  async function save() {
    if (busy) return
    const n = Number(value)
    if (!value.trim() || !Number.isFinite(n) || n < 1 || n > 999) return setStatus({ kind: 'error', text: 'Enter a price between 1.00 and 999.00.' })
    if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) return setStatus({ kind: 'error', text: 'Use at most 2 decimals, like 4.99.' })
    setBusy(true)
    setStatus(null)
    try {
      const res = await adminSend<{ price: string | null; amount: number }>('PUT', `/plans/${plan}/price`, { amount: n })
      setValue(String(res.amount))
      setStatus({ kind: 'success', text: `New price ${res.price ?? ''} saved. New subscribers pay it; current subscribers keep their old price.` })
      onChanged()
    } catch (e) {
      setStatus({ kind: 'error', text: errorText(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-2 rounded-2xl bg-surface-2 p-4">
      <p className="text-sm font-medium text-ink">Price {label ? <span className="text-muted">(now {label})</span> : <span className="text-muted">(not set yet)</span>}</p>
      {status && <Alert kind={status.kind}>{status.text}</Alert>}
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <label htmlFor={id} className="text-xs text-muted">New monthly price</label>
          <input id={id} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className="w-32 rounded-xl border border-line bg-surface px-3 py-2 text-ink focus:border-primary focus:outline-none" />
        </div>
        <Button type="button" onClick={() => void save()} loading={busy}>Set {plan} price</Button>
      </div>
    </div>
  )
}

function PlanEditor({ card, price, amount, onSaved, onPriceChanged }: { card: PlanCardData; price: string | null; amount: number | null; onSaved: (c: PlanCardData) => void; onPriceChanged: () => void }) {
  const [name, setName] = useState(card.name)
  const [blurb, setBlurb] = useState(card.blurb)
  const [featuresText, setFeaturesText] = useState(card.features.join('\n'))
  const [visible, setVisible] = useState(card.visible)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const isFree = card.id === 'free'
  const dirty = name !== card.name || blurb !== card.blurb || featuresText !== card.features.join('\n') || visible !== card.visible
  const textId = `features-${card.id}`

  async function save() {
    if (busy) return
    const problem = validate(name, blurb, featuresText)
    if (problem) return setStatus({ kind: 'error', text: problem })
    setBusy(true)
    setStatus(null)
    try {
      const res = await adminSend<{ card: PlanCardData }>('PUT', `/plans/${card.id}`, {
        name: name.trim(),
        blurb: blurb.trim(),
        features: toLines(featuresText),
        visible: isFree ? true : visible,
      })
      onSaved(res.card)
      setName(res.card.name)
      setBlurb(res.card.blurb)
      setFeaturesText(res.card.features.join('\n'))
      setVisible(res.card.visible)
      setStatus({ kind: 'success', text: 'Saved. The Plans page now shows this.' })
    } catch (e) {
      setStatus({ kind: 'error', text: errorText(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6" aria-label={`${card.id} plan`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl font-semibold capitalize text-ink">{card.id} plan</h2>
        <p className="rounded-full bg-surface-2 px-3 py-1 text-xs text-muted">
          Price: <strong className="text-ink">{price ?? 'not set in Stripe'}</strong>
        </p>
      </div>
      <div className="mt-4 grid gap-4">
        {status && <Alert kind={status.kind}>{status.text}</Alert>}
        <Field label="Plan name" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} />
        <Field label="Short line under the name" value={blurb} maxLength={BLURB_MAX} onChange={(e) => setBlurb(e.target.value)} />
        <div className="grid gap-1.5">
          <label htmlFor={textId} className="text-sm font-medium text-ink">Features (one per line)</label>
          <textarea
            id={textId}
            rows={5}
            value={featuresText}
            onChange={(e) => setFeaturesText(e.target.value)}
            className="w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-ink focus:border-primary focus:outline-none"
          />
          <p className="text-xs text-muted">{toLines(featuresText).length} of {FEATURES_MAX_COUNT} features</p>
        </div>
        {!isFree && <PriceEditor plan={card.id as 'standard' | 'premium'} label={price} amount={amount} onChanged={onPriceChanged} />}
        {isFree ? (
          <p className="text-xs text-muted">The Free plan is always shown.</p>
        ) : (
          <label className="flex items-start gap-3 text-sm text-ink">
            <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--primary)]" />
            <span>
              Available to new subscribers
              <span className="block text-xs text-muted">Untick to hide this plan and stop new sign-ups. People who already have it keep it.</span>
            </span>
          </label>
        )}
        <div>
          <Button type="button" onClick={() => void save()} loading={busy} disabled={!dirty}>Save {card.id} plan</Button>
        </div>
      </div>
    </li>
  )
}

function PlansTab() {
  const [version, setVersion] = useState(0)
  const plans = useAsync(() => adminGet<AdminPlans>('/plans'), `admin-plans-${version}`)
  const [saved, setSaved] = useState<Record<string, PlanCardData>>({})
  if (plans.loading && !plans.data) return <p className="mt-6 text-muted" role="status">Loading plans…</p>
  if (plans.error || !plans.data) return <div className="mt-6"><Alert kind="error">{plans.error ?? 'Could not load the plans.'}</Alert></div>
  const { cards, stored, prices, amounts } = plans.data
  return (
    <div className="mt-6 grid gap-5">
      <div className="grid gap-3">
        {!stored && (
          <Alert kind="error">
            Editing is not set up yet. Open the Supabase SQL Editor and run <strong>supabase/05_plans.sql</strong> once, then reload this page. Until then the Plans page shows the built-in text.
          </Alert>
        )}
        <p className="text-sm text-muted">
          You can change the words on the Plans page, hide a paid plan and set a new price. A new price applies to <strong className="text-ink">new subscribers</strong>; people who already pay keep their old price. What each plan really allows is built into the site, so changing the words does not change it.
        </p>
      </div>
      <ul className="grid gap-5 lg:grid-cols-3">
        {cards.map((c) => (
          <PlanEditor key={c.id} card={saved[c.id] ?? c} price={prices[c.id]} amount={c.id === 'free' ? null : amounts?.[c.id] ?? null} onSaved={(n) => setSaved((s) => ({ ...s, [c.id]: n }))} onPriceChanged={() => setVersion((v) => v + 1)} />
        ))}
      </ul>
    </div>
  )
}

function GrantEditor({ sub, onDone }: { sub: AdminSub; onDone: () => void }) {
  const [plan, setPlan] = useState(sub.plan)
  const [endsOn, setEndsOn] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const idp = `gp-${sub.user_id}`
  const ide = `ge-${sub.user_id}`

  async function save() {
    if (busy) return
    setBusy(true)
    setStatus(null)
    try {
      await adminSend('PUT', `/subscriptions/${sub.user_id}`, { plan, endsOn: plan !== 'free' && endsOn ? endsOn : null })
      setStatus({ kind: 'success', text: 'Plan changed. The person was notified.' })
      onDone()
    } catch (e) {
      setStatus({ kind: 'error', text: errorText(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 grid w-full gap-3 border-t border-line pt-3">
      {status && <Alert kind={status.kind}>{status.text}</Alert>}
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <label htmlFor={idp} className="text-xs text-muted">Plan</label>
          <select id={idp} value={plan} onChange={(e) => setPlan(e.target.value)} className={selectCls}>
            {['free', 'standard', 'premium'].map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        {plan !== 'free' && (
          <div className="grid gap-1">
            <label htmlFor={ide} className="text-xs text-muted">Ends on (optional)</label>
            <input id={ide} type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} className={selectCls} />
          </div>
        )}
        <Button type="button" onClick={() => void save()} loading={busy} disabled={plan === sub.plan && !endsOn}>Save plan</Button>
      </div>
      <p className="text-xs text-muted">Leave the date empty for no end. Free removes the plan right away.</p>
    </div>
  )
}

function SubscriberRow({ s, onChanged }: { s: AdminSub; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Row>
      <div className="min-w-0 flex-1 basis-48">
        <p className="truncate font-semibold text-ink">{s.user_name || '(no name)'}</p>
        <p className="text-xs text-muted">
          {s.current_period_end ? `${s.manual_grant ? 'Given until' : s.cancel_at_period_end ? 'Ends' : 'Renews'} ${new Date(s.current_period_end).toLocaleDateString()}` : s.manual_grant ? 'Given by admin, no end date' : 'No billing period'}
        </p>
      </div>
      <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold capitalize text-link">{s.plan}</span>
      {s.manual_grant && <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-700">Given by admin</span>}
      <span className="text-xs capitalize text-muted">{s.status.replace('_', ' ')}</span>
      {s.stripe_managed ? (
        <span className="text-xs text-muted">Paid via Stripe: change it in Stripe</span>
      ) : (
        <Button type="button" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Change plan for ${s.user_name || 'this person'}`}>
          {open ? 'Close' : 'Change plan'}
        </Button>
      )}
      {open && !s.stripe_managed && <GrantEditor sub={s} onDone={onChanged} />}
    </Row>
  )
}

function SubscribersTab() {
  const [plan, setPlan] = useState('')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const list = useAdminList<AdminSub>('/subscriptions', { plan: plan || undefined, q: q || undefined })
  return (
    <div>
      <p className="mt-6 text-sm text-muted">Search a person, then give them a plan by hand (for example a free month) or put them back on Free. People paying through Stripe are changed in Stripe.</p>
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); list.setPage(1); setQ(search.trim()) }}>
        <label className="sr-only" htmlFor="ss">Search by name</label>
        <input id="ss" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name" className="min-w-0 flex-1 basis-48 rounded-xl border border-line bg-surface px-4 py-2 text-ink focus:border-primary focus:outline-none" />
        <label className="sr-only" htmlFor="sp">Plan</label>
        <select id="sp" value={plan} onChange={(e) => { list.setPage(1); setPlan(e.target.value) }} className={selectCls}>
          <option value="">All plans</option>
          {['free', 'standard', 'premium'].map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <Button type="submit">Search</Button>
      </form>
      <ListBody list={list} empty="No subscriptions found">
        {(items) => items.map((s) => <SubscriberRow key={s.id} s={s} onChanged={() => list.reload()} />)}
      </ListBody>
    </div>
  )
}

export default function AdminSubscriptions() {
  const [tab, setTab] = useState<Tab>('plans')
  const tabCls = (t: Tab) =>
    `rounded-full px-4 py-1.5 text-sm font-semibold ${tab === t ? 'bg-primary text-white' : 'border border-line text-ink hover:bg-surface-2'}`
  return (
    <div>
      <PageTitle title="Subscriptions" intro="Manage the Free, Standard and Premium plans, and see who is subscribed." />
      <div role="tablist" aria-label="Subscriptions sections" className="mt-5 flex gap-2">
        <button type="button" role="tab" aria-selected={tab === 'plans'} onClick={() => setTab('plans')} className={tabCls('plans')}>Plans</button>
        <button type="button" role="tab" aria-selected={tab === 'subscribers'} onClick={() => setTab('subscribers')} className={tabCls('subscribers')}>Subscribers</button>
      </div>
      {tab === 'plans' ? <PlansTab /> : <SubscribersTab />}
    </div>
  )
}
