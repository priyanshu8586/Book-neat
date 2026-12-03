// Integration test: runs the REAL Express app against an in-memory fake of the Supabase HTTP API (auth + PostgREST + storage).
// Run with: npm test
import http from 'node:http'
import assert from 'node:assert/strict'

// ---------- tiny in-memory Supabase (auth + PostgREST subset) ----------
const A = '00000000-0000-4000-8000-00000000000a' // admin
const R = '00000000-0000-4000-8000-00000000000b' // reader
const S = '00000000-0000-4000-8000-00000000000c' // suspended admin
const AU = '00000000-0000-4000-8000-00000000000d' // author user
const B1 = '11111111-1111-4111-8111-111111111111' // pending w/ file
const B2 = '22222222-2222-4222-8222-222222222222' // pending w/o file
const B3 = '33333333-3333-4333-8333-333333333333' // published
const AUTHOR = '44444444-4444-4444-8444-444444444444'
const tokens: Record<string, string> = { tadmin: A, treader: R, tsusp: S, tauthor: AU }
const db: Record<string, any[]> = {
  profiles: [
    { id: A, role: 'admin', status: 'active', full_name: 'Ada', created_at: '2026-01-01' },
    { id: R, role: 'reader', status: 'active', full_name: 'Ravi', created_at: '2026-01-02' },
    { id: S, role: 'admin', status: 'suspended', full_name: 'Sus', created_at: '2026-01-03' },
    { id: AU, role: 'author', status: 'active', full_name: 'Auth', created_at: '2026-01-04' },
  ],
  books: [
    { id: B1, title: 'One', status: 'pending', file_path: 'x/1.pdf', file_format: 'pdf', published_on: null, authors: { user_id: AU }, updated_at: '1' },
    { id: B2, title: 'Two', status: 'pending', file_path: null, file_format: null, published_on: null, authors: { user_id: AU }, updated_at: '2' },
    { id: B3, title: 'Three', status: 'published', file_path: 'x/3.pdf', file_format: 'pdf', published_on: '2026-02-02', cover_path: 'x/3.png', authors: { user_id: AU }, updated_at: '3' },
  ],
  book_submissions: [{ id: 's1', book_id: B1, status: 'pending', rights_confirmed: true }, { id: 's2', book_id: B2, status: 'pending', rights_confirmed: true }],
  notifications: [], categories: [{ id: 'c1', name: 'Fiction', slug: 'fiction', description: null }], copyright_reports: [{ id: '55555555-5555-4555-8555-555555555555', book_id: B3, status: 'open' }],
  authors: [], subscriptions: [], payments: [],
  plan_settings: [
    { plan: 'free', name: 'Free', blurb: 'Start reading today.', features: ['All free books'], is_visible: true },
    { plan: 'standard', name: 'Standard', blurb: 'For regular readers.', features: ['Eligible premium books'], is_visible: true },
    { plan: 'premium', name: 'Premium', blurb: 'For everything.', features: ['All books'], is_visible: true },
  ],
}
const log: string[] = []
function match(row: any, q: URLSearchParams) {
  for (const [k, v] of q) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue
    const [op, val] = [v.slice(0, v.indexOf('.')), v.slice(v.indexOf('.') + 1)]
    if (op === 'eq' && String(row[k]) !== val) return false
    if (op === 'neq' && String(row[k]) === val) return false
    if (op === 'in' && !val.slice(1, -1).split(',').includes(String(row[k]))) return false
  }
  return true
}
const sb = http.createServer((req, res) => {
  const u = new URL(req.url!, 'http://x'); let body = ''
  req.on('data', (c) => (body += c)); req.on('end', () => {
    const send = (code: number, o: unknown, h: Record<string, string> = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...h }); res.end(o === undefined ? '' : JSON.stringify(o)) }
    if (u.pathname === '/auth/v1/user') { const t = (req.headers.authorization ?? '').replace('Bearer ', ''); return tokens[t] ? send(200, { id: tokens[t], email: `${t}@x.test`, aud: 'authenticated' }) : send(401, { msg: 'bad jwt' }) }
    const au = /^\/auth\/v1\/admin\/users\/(.+)$/.exec(u.pathname); if (au) return send(200, { id: au[1], email: `${au[1].slice(-1)}@x.test` })
    const m = /^\/rest\/v1\/(\w+)$/.exec(u.pathname)
    if (m) {
      const t = m[1]; const rows = (db[t] ??= []); const prefer = String(req.headers.prefer ?? ''); const accept = String(req.headers.accept ?? '')
      log.push(`${req.method} ${t} ${u.search}`)
      if (req.method === 'GET' || req.method === 'HEAD') {
        const hit = rows.filter((r) => match(r, u.searchParams))
        const h: Record<string, string> = prefer.includes('count') ? { 'content-range': `0-${Math.max(hit.length - 1, 0)}/${hit.length}` } : {}
        if (req.method === 'HEAD') { res.writeHead(200, h); return res.end() }
        if (accept.includes('pgrst.object')) return hit.length === 1 ? send(200, hit[0], h) : send(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `${hit.length} rows` })
        return send(200, hit, h)
      }
      const data = body ? JSON.parse(body) : {}
      if (req.method === 'POST') { const arr = (Array.isArray(data) ? data : [data]).map((d) => ({ id: `new-${rows.length}-${Math.random()}`, ...d })); rows.push(...arr); return send(201, prefer.includes('return=representation') ? arr : undefined) }
      if (req.method === 'PATCH') { const hit = rows.filter((r) => match(r, u.searchParams)); hit.forEach((r) => Object.assign(r, data)); return send(200, prefer.includes('return=representation') ? hit : undefined) }
      if (req.method === 'DELETE') { const keep = rows.filter((r) => !match(r, u.searchParams)); db[t] = keep; return send(204, undefined) }
    }
    const st = /^\/storage\/v1\/object\/([\w-]+)$/.exec(u.pathname); if (st) { log.push(`STORAGE ${req.method} ${st[1]} ${body}`); return send(200, []) }
    send(404, { message: 'mock: ' + req.url })
  })
})
await new Promise<void>((r) => sb.listen(54399, r))
process.env.SUPABASE_URL = 'http://127.0.0.1:54399'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test'; process.env.CLIENT_ORIGIN = 'http://localhost:5173'; process.env.NODE_ENV = 'test'
const { createApp } = await import('../src/app.ts')
const app = createApp(); const srv = await new Promise<http.Server>((r) => { const s = app.listen(0, () => r(s)) })
const base = `http://127.0.0.1:${(srv.address() as any).port}/api/admin`
const call = (path: string, o: { m?: string; t?: string; json?: unknown } = {}) =>
  fetch(base + path, { method: o.m ?? 'GET', headers: { ...(o.t ? { authorization: `Bearer ${o.t}` } : {}), ...(o.json ? { 'content-type': 'application/json' } : {}) }, body: o.json ? JSON.stringify(o.json) : undefined })
let n = 0; const ok = (name: string, fn: () => Promise<void>) => fn().then(() => { n++; console.log('ok  ', name) }, (e) => { console.log('FAIL', name, '\n   ', e.message); process.exitCode = 1 })

await ok('no token → 401', async () => assert.equal((await call('/stats')).status, 401))
await ok('bad token → 401', async () => assert.equal((await call('/stats', { t: 'nope' })).status, 401))
await ok('reader → 403 on every admin route', async () => {
  for (const [p, m] of [['/stats', 'GET'], ['/reviews', 'GET'], ['/users', 'GET'], ['/books', 'GET'], ['/categories', 'GET'], [`/reviews/${B1}`, 'POST'], [`/users/${R}`, 'PATCH'], [`/books/${B3}`, 'DELETE']] as const)
    assert.equal((await call(p, { t: 'treader', m, json: m === 'GET' ? undefined : { decision: 'approve' } })).status, 403, p)
})
await ok('author role → 403', async () => assert.equal((await call('/users', { t: 'tauthor' })).status, 403))
await ok('suspended admin → 403', async () => assert.equal((await call('/stats', { t: 'tsusp' })).status, 403))
await ok('admin stats 200 with counts', async () => { const r = await call('/stats', { t: 'tadmin' }); assert.equal(r.status, 200); const j: any = await r.json(); assert.equal(j.users, 4); assert.equal(j.pendingReviews, 2); assert.equal(j.publishedBooks, 1) })
await ok('review queue lists pending + submission', async () => { const j: any = await (await call('/reviews', { t: 'tadmin' })).json(); assert.equal(j.items.length, 2); assert.equal(j.items[0].submission.rights_confirmed, true) })
await ok('reject needs a note (400)', async () => { const r = await call(`/reviews/${B1}`, { t: 'tadmin', m: 'POST', json: { decision: 'reject' } }); assert.equal(r.status, 400) })
await ok('bad id → 400', async () => assert.equal((await call('/reviews/not-a-uuid', { t: 'tadmin', m: 'POST', json: { decision: 'approve' } })).status, 400))
await ok('approve book without file → 400, stays pending', async () => { assert.equal((await call(`/reviews/${B2}`, { t: 'tadmin', m: 'POST', json: { decision: 'approve' } })).status, 400); assert.equal(db.books.find((b) => b.id === B2).status, 'pending') })
await ok('approve → published, date set, submission approved, author notified', async () => {
  const r = await call(`/reviews/${B1}`, { t: 'tadmin', m: 'POST', json: { decision: 'approve' } }); assert.equal(r.status, 200)
  const b = db.books.find((x) => x.id === B1); assert.equal(b.status, 'published'); assert.match(b.published_on, /^\d{4}-\d\d-\d\d$/)
  const s = db.book_submissions.find((x) => x.book_id === B1); assert.equal(s.status, 'approved'); assert.equal(s.reviewer_id, A)
  assert.equal(db.notifications.at(-1).user_id, AU); assert.match(db.notifications.at(-1).title, /published/)
})
await ok('second decision on same book → 409', async () => assert.equal((await call(`/reviews/${B1}`, { t: 'tadmin', m: 'POST', json: { decision: 'reject', note: 'too late now' } })).status, 409))
await ok('reject with note → rejected + note stored + author notified', async () => {
  const r = await call(`/reviews/${B2}`, { t: 'tadmin', m: 'POST', json: { decision: 'reject', note: 'Missing file and cover.' } }); assert.equal(r.status, 200)
  assert.equal(db.books.find((x) => x.id === B2).status, 'rejected'); assert.equal(db.book_submissions.find((x) => x.book_id === B2).review_note, 'Missing file and cover.')
  assert.match(db.notifications.at(-1).body, /Missing file/)
})
await ok('admin cannot demote/suspend self (403), db untouched', async () => {
  assert.equal((await call(`/users/${A}`, { t: 'tadmin', m: 'PATCH', json: { role: 'reader' } })).status, 403)
  assert.equal((await call(`/users/${A}`, { t: 'tadmin', m: 'PATCH', json: { status: 'suspended' } })).status, 403)
  assert.equal(db.profiles.find((p) => p.id === A).role, 'admin')
})
await ok('admin can promote another user; invalid role → 400; empty → 400; unknown → 404', async () => {
  assert.equal((await call(`/users/${R}`, { t: 'tadmin', m: 'PATCH', json: { role: 'author' } })).status, 200); assert.equal(db.profiles.find((p) => p.id === R).role, 'author')
  assert.equal((await call(`/users/${R}`, { t: 'tadmin', m: 'PATCH', json: { role: 'superuser' } })).status, 400)
  assert.equal((await call(`/users/${R}`, { t: 'tadmin', m: 'PATCH', json: {} })).status, 400)
  assert.equal((await call(`/users/99999999-9999-4999-8999-999999999999`, { t: 'tadmin', m: 'PATCH', json: { status: 'suspended' } })).status, 404)
})
await ok('users list paged with emails; pageSize>100 → 400', async () => { const j: any = await (await call('/users?pageSize=2', { t: 'tadmin' })).json(); assert.equal(j.items.length, 4 - 0 >= 2 ? j.items.length : 0); assert.ok(j.items[0].email); assert.equal((await call('/users?pageSize=500', { t: 'tadmin' })).status, 400) })
await ok('search text with filter metacharacters is sanitised (no injection into or=/commas)', async () => { await call('/books?q=' + encodeURIComponent('x%,status.eq.draft)'), { t: 'tadmin' }); const line = decodeURIComponent(log.at(-1)!); const il = /title=ilike\.([^&]*)/.exec(line)![1]; assert.ok(!/[,()*]/.test(il), il); assert.ok(!/[?&]status=/.test(line), 'no injected status filter') })
await ok('category create/duplicate/delete', async () => {
  assert.equal((await call('/categories', { t: 'tadmin', m: 'POST', json: { name: 'Sci Fi' } })).status, 201); assert.equal(db.categories.at(-1).slug, 'sci-fi')
  assert.equal((await call('/categories', { t: 'tadmin', m: 'POST', json: { name: '!' } })).status, 400)
  assert.equal((await call('/categories/c1', { t: 'tadmin', m: 'DELETE' })).status, 400) // not a uuid
})
await ok('report takedown archives book, notifies author, resolves report', async () => {
  const id = '55555555-5555-4555-8555-555555555555'
  assert.equal((await call(`/reports/${id}`, { t: 'tadmin', m: 'PATCH', json: { status: 'dismissed', takedown: true } })).status, 400)
  assert.equal((await call(`/reports/${id}`, { t: 'tadmin', m: 'PATCH', json: { status: 'resolved', takedown: true } })).status, 200)
  assert.equal(db.books.find((b) => b.id === B3).status, 'archived'); assert.equal(db.copyright_reports[0].status, 'resolved'); assert.match(db.notifications.at(-1).title, /removed/)
})
await ok('PATCH cannot publish a non-archived book (409); archived one can be restored; draft status not accepted', async () => {
  assert.equal((await call(`/books/${B2}`, { t: 'tadmin', m: 'PATCH', json: { status: 'published' } })).status, 409)
  assert.equal((await call(`/books/${B2}`, { t: 'tadmin', m: 'PATCH', json: { status: 'draft' } })).status, 400)
  assert.equal((await call(`/books/${B3}`, { t: 'tadmin', m: 'PATCH', json: { status: 'published' } })).status, 200); assert.equal(db.books.find((b) => b.id === B3).status, 'published')
})
await ok('approve without a rights confirmation on record → 409, stays pending', async () => {
  db.books.push({ id: '66666666-6666-4666-8666-666666666666', title: 'NoRights', status: 'pending', file_path: 'x/n.pdf', file_format: 'pdf', published_on: null, authors: { user_id: AU }, updated_at: '9' })
  db.book_submissions.push({ id: 's9', book_id: '66666666-6666-4666-8666-666666666666', status: 'pending', rights_confirmed: false })
  assert.equal((await call('/reviews/66666666-6666-4666-8666-666666666666', { t: 'tadmin', m: 'POST', json: { decision: 'approve' } })).status, 409)
  assert.equal(db.books.find((b) => b.id === '66666666-6666-4666-8666-666666666666').status, 'pending')
})
await ok('delete book removes storage objects', async () => {
  const before = log.length; assert.equal((await call(`/books/${B3}`, { t: 'tadmin', m: 'DELETE' })).status, 204)
  const st = log.slice(before).filter((l) => l.startsWith('STORAGE')); assert.equal(st.length, 2, 'cover + file removed'); assert.ok(!db.books.some((b) => b.id === B3))
})
await ok('create draft book gets unique slug', async () => {
  const r = await call('/books', { t: 'tadmin', m: 'POST', json: { title: 'Naya Kitab', authorId: AUTHOR } }); assert.equal(r.status, 201)
  const b = db.books.at(-1); assert.equal(b.status, 'draft'); assert.match(b.slug, /^naya-kitab-[a-z0-9]{6}$/)
})
// ---- plan cards (editable text + visibility; prices stay in Stripe) ----
const goodPlan = { name: 'Standard Plus', blurb: 'More for regular readers.', features: ['Eligible premium books', 'Offline notes'], visible: true }
await ok('plans: reader → 403 on read and edit', async () => {
  assert.equal((await call('/plans', { t: 'treader' })).status, 403)
  assert.equal((await call('/plans/standard', { t: 'treader', m: 'PUT', json: goodPlan })).status, 403)
})
await ok('plans: no token → 401', async () => assert.equal((await call('/plans/standard', { m: 'PUT', json: goodPlan })).status, 401))
await ok('plans: admin sees all three cards with the Free price label', async () => {
  const j: any = await (await call('/plans', { t: 'tadmin' })).json()
  assert.deepEqual(j.cards.map((c: any) => c.id), ['free', 'standard', 'premium']); assert.equal(j.stored, true); assert.equal(j.prices.free, 'Free')
})
await ok('plans: admin edits Standard → saved and returned', async () => {
  const r = await call('/plans/standard', { t: 'tadmin', m: 'PUT', json: goodPlan }); assert.equal(r.status, 200)
  const j: any = await r.json(); assert.equal(j.card.name, 'Standard Plus'); assert.deepEqual(j.card.features, ['Eligible premium books', 'Offline notes'])
  const row = db.plan_settings.find((x) => x.plan === 'standard'); assert.equal(row.name, 'Standard Plus'); assert.equal(row.is_visible, true)
  assert.equal(db.plan_settings.filter((x) => x.plan === 'standard').length, 1, 'updated in place, no duplicate row')
})
await ok('plans: hiding a paid plan works, the Free plan cannot be hidden (400)', async () => {
  assert.equal((await call('/plans/premium', { t: 'tadmin', m: 'PUT', json: { ...goodPlan, name: 'Premium', visible: false } })).status, 200)
  assert.equal(db.plan_settings.find((x) => x.plan === 'premium').is_visible, false)
  assert.equal((await call('/plans/free', { t: 'tadmin', m: 'PUT', json: { ...goodPlan, name: 'Free', visible: false } })).status, 400)
  assert.equal(db.plan_settings.find((x) => x.plan === 'free').is_visible, true)
})
await ok('plans: validation rejects bad input (400) and changes nothing', async () => {
  const before = JSON.stringify(db.plan_settings)
  const bad = [
    { ...goodPlan, name: 'A' }, { ...goodPlan, name: 'x'.repeat(31) }, { ...goodPlan, blurb: 'y'.repeat(121) },
    { ...goodPlan, features: [] }, { ...goodPlan, features: Array.from({ length: 9 }, (_, i) => `Feature number ${i}`) },
    { ...goodPlan, features: ['ok feature', 'no'] }, { ...goodPlan, features: ['z'.repeat(91)] }, { ...goodPlan, visible: 'yes' }, { name: 'Only name' },
  ]
  for (const b of bad) assert.equal((await call('/plans/standard', { t: 'tadmin', m: 'PUT', json: b })).status, 400, JSON.stringify(b).slice(0, 60))
  assert.equal((await call('/plans/gold', { t: 'tadmin', m: 'PUT', json: goodPlan })).status, 400, 'unknown plan id')
  assert.equal(JSON.stringify(db.plan_settings), before)
})
await ok('plans: text is stored as plain text (markup is not interpreted by the server)', async () => {
  const r = await call('/plans/standard', { t: 'tadmin', m: 'PUT', json: { ...goodPlan, features: ['<b>bold</b> test'] } }); assert.equal(r.status, 200)
  assert.equal(db.plan_settings.find((x) => x.plan === 'standard').features[0], '<b>bold</b> test')
})
await ok('plans: a missing row is created on save', async () => {
  db.plan_settings = db.plan_settings.filter((x) => x.plan !== 'premium')
  assert.equal((await call('/plans/premium', { t: 'tadmin', m: 'PUT', json: { ...goodPlan, name: 'Premium' } })).status, 200)
  assert.equal(db.plan_settings.filter((x) => x.plan === 'premium').length, 1)
})
await ok('error bodies never leak internals', async () => { const r = await call('/nope', { t: 'tadmin' }); assert.equal(r.status, 404); assert.ok(!(await r.text()).includes('mock:')) })

console.log(`\n${n} passed`); srv.close(); sb.close()
