// Integration test: runs the REAL Express app against an in-memory fake of the Supabase HTTP API (auth + PostgREST + storage).
// Run with: npm test
import http from 'node:http'
import assert from 'node:assert/strict'

const U = '00000000-0000-4000-8000-0000000000aa'
const U2 = '00000000-0000-4000-8000-0000000000bb'
const tokens: Record<string, string> = { tu: U, tu2: U2 }
const db: Record<string, any[]> = {
  profiles: [{ id: U, role: 'reader', status: 'active' }, { id: U2, role: 'reader', status: 'active' }],
  subscriptions: [{ id: 'sub-row-2', user_id: U2, plan: 'standard', status: 'active', stripe_customer_id: 'cus_2', stripe_subscription_id: 'sub_2' }],
  payments: [],
  plan_settings: [],
}
const conflictKey: Record<string, string> = { subscriptions: 'user_id', payments: 'stripe_invoice_id' }
function match(row: any, q: URLSearchParams) {
  for (const [k, v] of q) {
    if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue
    const i = v.indexOf('.'); const op = v.slice(0, i), val = v.slice(i + 1)
    if (op === 'eq' && String(row[k]) !== val) return false
  }
  return true
}
const sb = http.createServer((req, res) => {
  const u = new URL(req.url!, 'http://x'); let body = ''
  req.on('data', (c) => (body += c)); req.on('end', () => {
    const send = (c: number, o?: unknown) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(o === undefined ? '' : JSON.stringify(o)) }
    if (u.pathname === '/auth/v1/user') { const t = (req.headers.authorization ?? '').replace('Bearer ', ''); return tokens[t] ? send(200, { id: tokens[t], email: `${t}@x.test`, aud: 'authenticated' }) : send(401, {}) }
    const m = /^\/rest\/v1\/(\w+)$/.exec(u.pathname); if (!m) return send(404, {})
    const t = m[1]; const rows = (db[t] ??= []); const accept = String(req.headers.accept ?? '')
    if (req.method === 'GET') { const hit = rows.filter((r) => match(r, u.searchParams)); return accept.includes('pgrst.object') ? (hit.length === 1 ? send(200, hit[0]) : send(406, { code: 'PGRST116', message: 'x' })) : send(200, hit) }
    const data = body ? JSON.parse(body) : {}
    if (req.method === 'POST') {
      for (const d of Array.isArray(data) ? data : [data]) {
        const k = conflictKey[t]; const ex = k && rows.find((r) => r[k] === d[k])
        if (ex) Object.assign(ex, d); else rows.push({ id: `id-${rows.length}`, ...d })
      }
      return send(201)
    }
    send(200, [])
  })
})
await new Promise<void>((r) => sb.listen(54398, r))
Object.assign(process.env, { SUPABASE_URL: 'http://127.0.0.1:54398', SUPABASE_SERVICE_ROLE_KEY: 'svc', CLIENT_ORIGIN: 'http://localhost:5173', NODE_ENV: 'test',
  STRIPE_SECRET_KEY: 'sk_test_dummy', STRIPE_WEBHOOK_SECRET: 'whsec_testsecret', STRIPE_PRICE_STANDARD: 'price_std', STRIPE_PRICE_PREMIUM: 'price_prem' })
const { createApp } = await import('../src/app.ts')
const { getStripe } = await import('../src/services/stripe.ts')
const stripe = getStripe()
// Replace the network calls on the SDK instance, capturing what our code sends to Stripe.
const sent: any = { sessions: [], customers: [], portals: [] }
;(stripe.customers as any).create = async (p: any) => { sent.customers.push(p); return { id: 'cus_new' } }
;(stripe.checkout.sessions as any).create = async (p: any) => { sent.sessions.push(p); return { url: 'https://checkout.stripe.test/session' } }
;(stripe.billingPortal.sessions as any).create = async (p: any) => { sent.portals.push(p); return { url: 'https://billing.stripe.test/portal' } }
;(stripe.prices as any).retrieve = async (id: string) => ({ unit_amount: id === 'price_std' ? 499 : 999, currency: 'usd', recurring: { interval: 'month' } })
;(stripe.subscriptions as any).retrieve = async (id: string) => subObj(id === 'sub_chk' ? 'price_prem' : 'price_std', 'active', U)

const app = createApp(); const srv = await new Promise<http.Server>((r) => { const s = app.listen(0, () => r(s)) })
const base = `http://127.0.0.1:${(srv.address() as any).port}/api`
const post = (p: string, o: { t?: string; json?: unknown } = {}) => fetch(base + p, { method: 'POST', headers: { ...(o.t ? { authorization: `Bearer ${o.t}` } : {}), 'content-type': 'application/json' }, body: JSON.stringify(o.json ?? {}) })
function subObj(price: string, status: string, user: string | null, extra: any = {}) {
  return { id: 'sub_1', object: 'subscription', customer: 'cus_1', status, cancel_at_period_end: false, metadata: user ? { user_id: user } : {}, items: { data: [{ price: { id: price }, current_period_end: 1893456000 }] }, ...extra }
}
const evt = (type: string, object: any, id = 'evt_' + Math.random().toString(36).slice(2)) => ({ id, object: 'event', type, data: { object } })
const hook = (e: any, o: { secret?: string; tamper?: boolean; noSig?: boolean } = {}) => {
  const payload = JSON.stringify(e)
  const sig = stripe.webhooks.generateTestHeaderString({ payload, secret: o.secret ?? 'whsec_testsecret' })
  return fetch(base + '/stripe/webhook', { method: 'POST', headers: { 'content-type': 'application/json', ...(o.noSig ? {} : { 'stripe-signature': sig }) }, body: o.tamper ? payload.replace('active', 'actiVe') : payload })
}
let n = 0; const ok = (name: string, fn: () => Promise<void>) => fn().then(() => { n++; console.log('ok  ', name) }, (e) => { console.log('FAIL', name, '\n   ', e.message); process.exitCode = 1 })
const subOf = (u: string) => db.subscriptions.find((s) => s.user_id === u)

await ok('plans: real prices shown, both available', async () => { const j: any = await (await fetch(base + '/billing/plans')).json(); assert.equal(j.prices.standard, '$4.99 / month'); assert.equal(j.prices.premium, '$9.99 / month'); assert.equal(j.testMode, true) })
await ok('plans: default cards are returned when nothing is stored, all visible', async () => { const j: any = await (await fetch(base + '/billing/plans')).json(); assert.deepEqual(j.cards.map((c: any) => c.id), ['free', 'standard', 'premium']); assert.ok(j.cards.every((c: any) => c.visible)); assert.equal(j.cards[0].name, 'Free') })
await ok('plans: a hidden plan is not available and checkout refuses it (503)', async () => {
  db.plan_settings.push({ plan: 'premium', name: 'Premium', blurb: '', features: ['x y z'], is_visible: false })
  const j: any = await (await fetch(base + '/billing/plans')).json(); assert.equal(j.available.premium, false); assert.equal(j.available.standard, true); assert.equal(j.cards.find((c: any) => c.id === 'premium').visible, false)
  const r = await post('/billing/checkout', { t: 'tu', json: { plan: 'premium' } }); assert.equal(r.status, 503)
  db.plan_settings.length = 0
})
await ok('checkout requires login (401)', async () => assert.equal((await post('/billing/checkout', { json: { plan: 'standard' } })).status, 401))
await ok('checkout rejects unknown plan / client-chosen price (400)', async () => { assert.equal((await post('/billing/checkout', { t: 'tu', json: { plan: 'enterprise' } })).status, 400); assert.equal((await post('/billing/checkout', { t: 'tu', json: { plan: 'standard', price: 'price_free' } })).status, 200) /* extra field ignored */ ; assert.equal(sent.sessions.at(-1).line_items[0].price, 'price_std') })
await ok('checkout: creates customer, saves id, sends our price + user metadata + return urls', async () => {
  const s = sent.sessions.at(-1); assert.equal(s.mode, 'subscription'); assert.equal(s.client_reference_id, U); assert.equal(s.metadata.user_id, U); assert.equal(s.subscription_data.metadata.plan, 'standard')
  assert.equal(s.success_url, 'http://localhost:5173/account?billing=success'); assert.equal(s.cancel_url, 'http://localhost:5173/plans?billing=cancelled')
  assert.equal(subOf(U).stripe_customer_id, 'cus_new'); assert.equal(sent.customers.at(-1).metadata.user_id, U)
  const r = await post('/billing/checkout', { t: 'tu', json: { plan: 'premium' } }); const j: any = await r.json(); assert.match(j.url, /^https:\/\/checkout\.stripe\.test/); assert.equal(sent.customers.length, 1, 'customer reused, not recreated')
})
await ok('already subscribed → 409, no new Stripe session', async () => { const before = sent.sessions.length; assert.equal((await post('/billing/checkout', { t: 'tu2', json: { plan: 'premium' } })).status, 409); assert.equal(sent.sessions.length, before) })
await ok('portal: 400 without billing account, works with one', async () => {
  db.profiles.push({ id: '00000000-0000-4000-8000-0000000000cc', role: 'reader', status: 'active' }); tokens.tnone = '00000000-0000-4000-8000-0000000000cc'
  assert.equal((await post('/billing/portal', { t: 'tnone' })).status, 400); assert.equal((await post('/billing/portal')).status, 401)
  const j: any = await (await post('/billing/portal', { t: 'tu2' })).json(); assert.match(j.url, /billing\.stripe\.test/); assert.equal(sent.portals.at(-1).customer, 'cus_2'); assert.equal(sent.portals.at(-1).return_url, 'http://localhost:5173/account')
})

await ok('webhook: missing / wrong signature / tampered body → 400, nothing written', async () => {
  const e = evt('customer.subscription.updated', subObj('price_prem', 'active', U))
  assert.equal((await hook(e, { noSig: true })).status, 400); assert.equal((await hook(e, { secret: 'whsec_wrong' })).status, 400); assert.equal((await hook(e, { tamper: true })).status, 400)
  assert.equal(subOf(U).plan ?? 'free', subOf(U).plan ?? 'free'); assert.notEqual(subOf(U).plan, 'premium')
})
await ok('webhook: subscription.updated (premium) → plan, status, period end, user from metadata', async () => {
  assert.equal((await hook(evt('customer.subscription.updated', subObj('price_prem', 'active', U)))).status, 200)
  const s = subOf(U); assert.equal(s.plan, 'premium'); assert.equal(s.status, 'active'); assert.equal(s.stripe_subscription_id, 'sub_1'); assert.equal(s.current_period_end, '2030-01-01T00:00:00.000Z'); assert.equal(s.cancel_at_period_end, false)
})
await ok('webhook: replaying the same event is harmless (idempotent, still 1 row)', async () => { const e = evt('customer.subscription.updated', subObj('price_prem', 'active', U)); await hook(e); await hook(e); assert.equal(db.subscriptions.filter((s) => s.user_id === U).length, 1) })
await ok('webhook: unknown price never grants a paid plan', async () => { await hook(evt('customer.subscription.updated', subObj('price_hacked', 'active', U))); assert.equal(subOf(U).plan, 'free') ; await hook(evt('customer.subscription.updated', subObj('price_std', 'active', U))); assert.equal(subOf(U).plan, 'standard') })
await ok('webhook: cancel_at_period_end flag stored; unpaid → past_due', async () => { await hook(evt('customer.subscription.updated', subObj('price_std', 'active', U, { cancel_at_period_end: true }))); assert.equal(subOf(U).cancel_at_period_end, true); await hook(evt('customer.subscription.updated', subObj('price_std', 'unpaid', U))); assert.equal(subOf(U).status, 'past_due') })
await ok('webhook: subscription.deleted → canceled and plan back to free', async () => { await hook(evt('customer.subscription.deleted', subObj('price_std', 'canceled', U))); assert.equal(subOf(U).status, 'canceled'); assert.equal(subOf(U).plan, 'free') })
await ok('webhook: user found by customer id when metadata is missing', async () => { await hook(evt('customer.subscription.updated', subObj('price_prem', 'active', null))); assert.equal(subOf(U).plan, 'premium') })
await ok('webhook: subscription for an unknown customer is ignored (200, no new row)', async () => { const before = db.subscriptions.length; assert.equal((await hook(evt('customer.subscription.updated', subObj('price_prem', 'active', null, { customer: 'cus_stranger' })))).status, 200); assert.equal(db.subscriptions.length, before) })
await ok('webhook: checkout.session.completed fetches + syncs the subscription', async () => { await hook(evt('customer.subscription.deleted', subObj('price_std', 'canceled', U))); assert.equal(subOf(U).plan, 'free'); await hook(evt('checkout.session.completed', { id: 'cs_1', customer: 'cus_1', subscription: 'sub_chk' })); assert.equal(subOf(U).plan, 'premium') })
await ok('webhook: invoice.paid recorded once even if Stripe retries (unique invoice id)', async () => {
  const inv = { id: 'in_1', customer: 'cus_1', amount_paid: 999, amount_due: 999, currency: 'usd' }
  await hook(evt('invoice.paid', inv)); await hook(evt('invoice.paid', inv)); const p = db.payments.filter((x) => x.stripe_invoice_id === 'in_1'); assert.equal(p.length, 1); assert.equal(p[0].amount_cents, 999); assert.equal(p[0].status, 'paid'); assert.equal(p[0].user_id, U)
})
await ok('webhook: invoice.payment_failed recorded as failed', async () => { await hook(evt('invoice.payment_failed', { id: 'in_2', customer: 'cus_1', amount_paid: 0, amount_due: 999, currency: 'usd' })); assert.equal(db.payments.find((x) => x.stripe_invoice_id === 'in_2').status, 'failed') })
await ok('webhook: unrelated event types acknowledged', async () => assert.equal((await hook(evt('customer.created', { id: 'cus_x' }))).status, 200))
await ok('access: paid plan now unlocks premium reading (entitlements uses synced row)', async () => { const { activePlan } = await import('../src/services/entitlements.ts'); assert.equal(await activePlan(U), 'premium'); subOf(U).current_period_end = '2020-01-01T00:00:00Z'; assert.equal(await activePlan(U), 'free', 'expired period → free') })

await ok('prices: the current price is the newest one the admin created; the environment price is the fallback', async () => {
  const { currentPriceId } = await import('../src/services/plans.ts')
  assert.equal(await currentPriceId('standard'), 'price_std', 'no admin price yet: environment price')
  db.plan_settings.push({ plan: 'standard', name: 'Standard', blurb: '', features: ['a b c'], is_visible: true, stripe_price_ids: ['price_old1', 'price_old2'] })
  assert.equal(await currentPriceId('standard'), 'price_old2', 'the last stored id is the current price')
  assert.equal(await currentPriceId('premium'), 'price_prem', 'plans without an admin price still use the environment price')
})
await ok('prices: checkout charges the current price (the one new subscribers see)', async () => {
  const U3 = '00000000-0000-4000-8000-0000000000cc'; tokens.tu3 = U3; if (!db.profiles.some((p) => p.id === U3)) db.profiles.push({ id: U3, role: 'reader', status: 'active' }); sent.sessions.length = 0
  const r = await post('/billing/checkout', { t: 'tu3', json: { plan: 'standard' } }); assert.equal(r.status, 200, `status ${r.status}`)
  assert.equal(sent.sessions.at(-1).line_items[0].price, 'price_old2')
})
await ok('prices: someone who subscribed at an OLD admin-created price keeps their plan; unknown prices still grant nothing', async () => {
  await hook(evt('customer.subscription.updated', subObj('price_old1', 'active', U))); assert.equal(subOf(U).plan, 'standard', 'older price id still maps to Standard')
  await hook(evt('customer.subscription.updated', subObj('price_unknown', 'active', U))); assert.equal(subOf(U).plan, 'free', 'unknown price grants nothing')
  db.plan_settings.length = 0
})
await ok('webhook: a real Stripe subscription replaces a plan an admin gave by hand', async () => {
  Object.assign(subOf(U), { plan: 'premium', manual_grant: true, stripe_subscription_id: null })
  await hook(evt('customer.subscription.updated', subObj('price_std', 'active', U))); assert.equal(subOf(U).plan, 'standard'); assert.equal(subOf(U).manual_grant, false)
})

console.log(`\n${n} passed`); srv.close(); sb.close()
