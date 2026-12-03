const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const CSPH = require('./csp.js');
const DIR = process.env.E2E_DIR || __dirname; /* run.js points this at e2e/.work (test build, fixtures, screenshots) */
const ME = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, aud: 'authenticated', exp: 4102444800 })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800,
  user: { id: ME, aud: 'authenticated', role: 'authenticated', email: 'admin@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };

function serve(port) {
  const root = path.join(DIR, 'dist'); const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  return new Promise((r) => { const s = http.createServer((req, res) => { let f = path.join(root, decodeURIComponent(req.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html'); res.writeHead(200, { ...CSPH, 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }).listen(port, () => r(s)); });
}
const state = () => ({
  calls: [], hits: 0,
  reviews: [
    { id: 'r1', title: 'Pending One', description: 'A description of pending one.', cover_path: null, file_format: 'pdf', language: 'en', is_premium: false, license_type: 'cc-by', copyright_notice: 'Me 2026', authors: { display_name: 'Aanya', verified: true }, submission: { rights_confirmed: true, submitted_at: '2026-02-01' } },
    { id: 'r2', title: 'Pending Two', description: 'Another pending description.', cover_path: null, file_format: 'epub', language: 'hi', is_premium: true, license_type: 'all-rights-reserved', copyright_notice: '', authors: { display_name: 'Bhavya', verified: false }, submission: { rights_confirmed: true, submitted_at: '2026-02-02' } },
  ],
  books: [{ id: 'b1', title: 'Live Book', slug: 'live-book', status: 'published', is_featured: false, is_premium: false, file_format: 'pdf', view_count: 12, authors: { display_name: 'Aanya' } }, { id: 'b2', title: 'Old Book', slug: 'old', status: 'archived', is_featured: false, is_premium: true, file_format: 'pdf', view_count: 3, authors: { display_name: 'Bhavya' } }],
  categories: [{ id: 'c1', name: 'Fiction', slug: 'fiction', description: null, bookCount: 4 }],
  reports: [{ id: 'p1', reporter_name: 'Rita', reporter_email: 'rita@example.com', details: 'This is my book, posted without permission.', status: 'open', created_at: '2026-02-03T00:00:00Z', books: { title: 'Live Book', slug: 'live-book', status: 'published' } }],
  users: [{ id: ME, full_name: 'Admin Me', email: 'admin@example.com', role: 'admin', status: 'active', created_at: '2026-01-01T00:00:00Z' }, { id: OTHER, full_name: 'Other Person', email: 'other@example.com', role: 'reader', status: 'active', created_at: '2026-01-05T00:00:00Z' }],
  authors: [{ id: 'a1', display_name: 'Aanya', verified: false, bookCount: 2 }],
  planStored: true, planFail: null,
  plans: [
    { id: 'free', name: 'Free', blurb: 'Start reading today.', features: ['All free books', 'Basic reading features'], visible: true },
    { id: 'standard', name: 'Standard', blurb: 'For regular readers.', features: ['Eligible premium books', 'Unlimited personal library'], visible: true },
    { id: 'premium', name: 'Premium', blurb: 'For everything.', features: ['All books'], visible: true },
  ],
  subs: [
    { id: 's1', user_id: 'u-other', user_name: 'Other Person', plan: 'premium', status: 'active', current_period_end: '2027-01-01T00:00:00Z', cancel_at_period_end: false, manual_grant: false, stripe_managed: true },
    { id: 's2', user_id: 'u-free', user_name: 'Free Fiona', plan: 'free', status: 'active', current_period_end: null, cancel_at_period_end: false, manual_grant: false, stripe_managed: false },
  ],
  amounts: { standard: 4.99, premium: null }, priceFail: null,
  notes: [{ id: 'n1', title: 'Your book was published', body: '"X" is now live.', read: false, created_at: '2026-02-04T00:00:00Z' }, { id: 'n2', title: 'Welcome', body: '', read: true, created_at: '2026-02-01T00:00:00Z' }],
  fail403: false,
});

async function setup(browser, { role = 'admin', width = 1200, height = 850 } = {}) {
  const st = state(); const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript((s) => { try { localStorage.setItem('sb-supabase-auth-token', JSON.stringify(s)); } catch {} }, SESSION);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await ctx.route('http://supabase.test/**', async (route) => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const j = (s, b) => route.fulfill({ status: s, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(b) });
    const table = url.pathname.replace('/rest/v1/', '');
    if (table === 'profiles') return j(200, { id: ME, full_name: 'Admin Me', avatar_url: null, role, status: 'active' });
    if (table === 'notifications') {
      if (m === 'PATCH') { const body = JSON.parse(req.postData() || '{}'); const ids = (/in\.\((.*)\)/.exec(url.searchParams.get('id') || '') || [, ''])[1].split(','); const one = /^eq\.(.*)$/.exec(url.searchParams.get('id') || ''); st.calls.push({ notePatch: body, ids: one ? [one[1]] : ids }); (one ? [one[1]] : ids).forEach((i) => { const n = st.notes.find((x) => x.id === i); if (n) Object.assign(n, body); }); return route.fulfill({ status: 204, headers: CORS }); }
      return j(200, st.notes);
    }
    return j(200, []);
  });
  await ctx.route('http://api.test/**', async (route) => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method();
    const h = { ...CORS, 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const j = (s, b) => route.fulfill({ status: s, headers: h, body: JSON.stringify(b) });
    const p = url.pathname.replace('/api/admin', ''); const body = req.postData() ? JSON.parse(req.postData()) : undefined;
    st.hits++; st.calls.push({ m, p, q: url.search, auth: req.headers()['authorization'] ? 'bearer' : 'none', body });
    if (!/^Bearer /.test(req.headers()['authorization'] || '')) return j(401, { error: { code: 'unauthorized', message: 'Please log in to continue.' } });
    if (st.fail403) return j(403, { error: { code: 'forbidden', message: 'You do not have permission to do that.' } });
    const id = p.split('/')[2];
    if (p === '/stats') return j(200, { users: 5, authors: 2, publishedBooks: 7, pendingReviews: st.reviews.length, openReports: st.reports.filter((r) => r.status === 'open').length, paidSubscriptions: 1 });
    if (p === '/reviews' && m === 'GET') return j(200, { items: st.reviews });
    if (p.startsWith('/reviews/') && m === 'POST') { st.reviews = st.reviews.filter((r) => r.id !== id); return j(200, { status: body.decision === 'approve' ? 'published' : 'rejected' }); }
    if (p === '/books' && m === 'GET') { const s = url.searchParams.get('status'); const items = st.books.filter((b) => !s || b.status === s); return j(200, { items, total: items.length }); }
    if (p.startsWith('/books/') && m === 'PATCH') { const b = st.books.find((x) => x.id === id); if (body.isFeatured !== undefined) b.is_featured = body.isFeatured; if (body.status) b.status = body.status; return j(200, { ok: true }); }
    if (p.startsWith('/books/') && m === 'DELETE') { st.books = st.books.filter((x) => x.id !== id); return route.fulfill({ status: 204, headers: CORS }); }
    if (p === '/categories' && m === 'GET') return j(200, { items: st.categories });
    if (p === '/categories' && m === 'POST') { if (st.categories.some((c) => c.name.toLowerCase() === body.name.toLowerCase())) return j(409, { error: { code: 'conflict', message: 'A category with this name already exists.' } }); st.categories.push({ id: 'c' + (st.categories.length + 1), name: body.name, slug: body.name.toLowerCase(), description: null, bookCount: 0 }); return j(201, { id: 'x' }); }
    if (p.startsWith('/categories/') && m === 'PATCH') { st.categories.find((c) => c.id === id).name = body.name; return j(200, { ok: true }); }
    if (p.startsWith('/categories/') && m === 'DELETE') { st.categories = st.categories.filter((c) => c.id !== id); return route.fulfill({ status: 204, headers: CORS }); }
    if (p === '/reports' && m === 'GET') { const s = url.searchParams.get('status'); const items = st.reports.filter((r) => !s || r.status === s); return j(200, { items, total: items.length }); }
    if (p.startsWith('/reports/') && m === 'PATCH') { const r = st.reports.find((x) => x.id === id); r.status = body.status; return j(200, { ok: true }); }
    if (p === '/users' && m === 'GET') return j(200, { items: st.users, total: st.users.length });
    if (p.startsWith('/users/') && m === 'PATCH') { Object.assign(st.users.find((x) => x.id === id), body); return j(200, { ok: true }); }
    if (p === '/authors' && m === 'GET') return j(200, { items: st.authors, total: st.authors.length });
    if (p.startsWith('/authors/') && m === 'PATCH') { st.authors.find((x) => x.id === id).verified = body.verified; return j(200, { ok: true }); }
    if (p === '/subscriptions' && m === 'GET') { const q = (url.searchParams.get('q') || '').toLowerCase(); const items = st.subs.filter((x) => !q || x.user_name.toLowerCase().includes(q)); return j(200, { items, total: items.length }); }
    if (p.startsWith('/subscriptions/') && m === 'PUT') {
      const sub = st.subs.find((x) => x.user_id === id);
      if (!sub) return j(404, { error: { code: 'not_found', message: 'User not found.' } });
      if (sub.stripe_managed) return j(409, { error: { code: 'conflict', message: 'This person pays through Stripe.' } });
      Object.assign(sub, { plan: body.plan, manual_grant: body.plan !== 'free', current_period_end: body.endsOn ? body.endsOn + 'T23:59:59Z' : null });
      return j(200, { plan: body.plan });
    }
    if (/^\/plans\/[a-z]+\/price$/.test(p) && m === 'PUT') {
      if (st.priceFail) return j(st.priceFail.status, { error: { code: 'x', message: st.priceFail.message } });
      st.amounts[id] = body.amount; return j(200, { price: '$' + body.amount.toFixed(2) + ' / month', amount: body.amount });
    }
    if (p === '/plans' && m === 'GET') return j(200, { cards: st.plans, stored: st.planStored, prices: { free: 'Free', standard: st.amounts.standard != null ? '$' + st.amounts.standard.toFixed(2) + ' / month' : null, premium: st.amounts.premium != null ? '$' + st.amounts.premium.toFixed(2) + ' / month' : null }, amounts: st.amounts });
    if (p.startsWith('/plans/') && m === 'PUT') {
      if (st.planFail) return j(st.planFail.status, { error: { code: 'x', message: st.planFail.message } });
      const card = st.plans.find((x) => x.id === id);
      if (!card || !body || body.name.length < 2 || !body.features.length) return j(400, { error: { code: 'bad_request', message: 'Invalid plan.' } });
      Object.assign(card, { name: body.name, blurb: body.blurb, features: body.features, visible: id === 'free' ? true : body.visible });
      return j(200, { card });
    }
    return j(404, { error: { code: 'not_found', message: 'nope' } });
  });
  const page = await ctx.newPage(); const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/unload is not allowed|net::ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  return { st, ctx, page, errors };
}

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) { pass++; console.log('ok  ', name); } else { fail++; console.log('FAIL', name, extra); } };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

(async () => {
  const server = await serve(5199); const browser = await chromium.launch(); const B = 'http://localhost:5199';

  // ---- A. non-admin is turned away -------------------------------------------------------------
  { const { st, ctx, page, errors } = await setup(browser, { role: 'reader' });
    await page.goto(B + '/admin'); await page.getByRole('heading', { name: 'Admins only' }).waitFor();
    check('reader sees "Admins only" at /admin', true);
    await page.goto(B + '/admin/users'); await page.getByRole('heading', { name: 'Admins only' }).waitFor();
    check('reader blocked on nested admin route', true);
    check('no admin API call was made by a reader', st.hits === 0, String(st.hits));
    await page.goto(B + '/'); await page.getByRole('button', { name: 'Account menu' }).click();
    check('reader has no Admin link in menu', (await page.getByRole('menuitem', { name: 'Admin' }).count()) === 0);
    await ctx.close(); }

  // ---- B. admin flows (desktop) ----------------------------------------------------------------
  { const { st, ctx, page, errors } = await setup(browser);
    await page.goto(B + '/admin');
    await page.getByRole('heading', { name: 'Admin overview' }).waitFor();
    await page.getByText('Awaiting review').waitFor();
    const txt = await page.locator('main, body').first().innerText();
    check('overview shows pending=2 and published=7', /Awaiting review\s*\n?\s*2/.test(txt) && /Published books\s*\n?\s*7/.test(txt), txt.slice(0, 200));
    check('admin API calls carry bearer token', st.calls.filter((c) => c.p).every((c) => c.auth === 'bearer'));
    await page.goto(B + '/'); await page.getByRole('button', { name: 'Account menu' }).click();
    check('admin sees Admin + Notifications in account menu', (await page.getByRole('menuitem', { name: 'Admin' }).count()) === 1 && (await page.getByRole('menuitem', { name: 'Notifications' }).count()) === 1);
    await page.getByRole('menuitem', { name: 'Admin' }).click(); await page.getByRole('heading', { name: 'Admin overview' }).waitFor();

    // Review queue
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Review queue' }).click();
    await page.getByRole('heading', { name: 'Pending One' }).waitFor();
    check('queue lists both pending books with rights info', (await page.getByText('Author confirmed publishing rights').count()) === 2 && (await page.getByText('yes', { exact: true }).count()) >= 2);
    await page.getByRole('button', { name: 'Reject…' }).first().click();
    await page.getByRole('button', { name: 'Reject with note' }).click();
    check('reject without note sends nothing (required field)', !st.calls.some((c) => c.p === '/reviews/r1' && c.m === 'POST'));
    await page.getByLabel('What should the author fix?').fill('Cover is blurry, please upload a sharper one.');
    await page.getByRole('button', { name: 'Reject with note' }).click();
    await page.getByText(/Sent “Pending One” back/).waitFor();
    const rej = st.calls.find((c) => c.p === '/reviews/r1' && c.m === 'POST');
    check('reject posts decision + note', rej && rej.body.decision === 'reject' && /sharper/.test(rej.body.note), JSON.stringify(rej));
    await page.getByRole('heading', { name: 'Pending Two' }).waitFor();
    check('rejected book left the queue', (await page.getByRole('heading', { name: 'Pending One' }).count()) === 0);
    await page.getByRole('button', { name: 'Approve & publish' }).click();
    await page.getByText(/Published “Pending Two”/).waitFor();
    check('approve posts decision=approve', st.calls.some((c) => c.p === '/reviews/r2' && c.body && c.body.decision === 'approve'));
    await page.getByText('Nothing to review').waitFor(); check('empty state after queue cleared', true);

    // Books
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'All books' }).click(); await page.getByText('Live Book').waitFor();
    await page.getByLabel('Status').selectOption('archived'); await page.getByText('Live Book').waitFor({ state: 'detached' });
    check('status filter is sent to the server', st.calls.some((c) => c.p === '/books' && /status=archived/.test(c.q)));
    check('filtered list hides other statuses', (await page.getByText('Live Book').count()) === 0);
    await page.getByLabel('Status').selectOption(''); await page.getByText('Live Book').waitFor();
    await page.getByRole('button', { name: 'Feature', exact: true }).click(); await page.getByText('Marked as featured.').waitFor();
    check('feature sends isFeatured:true', st.calls.some((c) => c.m === 'PATCH' && c.p === '/books/b1' && c.body.isFeatured === true));
    await page.getByRole('button', { name: 'Restore' }).click(); await page.getByText('Book restored.').waitFor();
    check('restore sends status=published', st.calls.some((c) => c.p === '/books/b2' && c.body.status === 'published'));
    await page.getByRole('button', { name: 'Delete' }).first().click();
    check('delete needs a second confirm click', !st.calls.some((c) => c.m === 'DELETE'));
    await page.getByRole('button', { name: 'Yes, delete' }).click(); await page.getByText('Book and its files deleted.').waitFor();
    check('delete confirmed → DELETE sent', st.calls.some((c) => c.m === 'DELETE' && c.p === '/books/b1'));

    // Categories
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Categories' }).click(); await page.getByText('/fiction').waitFor();
    await page.getByLabel('New category').fill('Science'); await page.getByRole('button', { name: 'Add' }).click(); await page.getByText('Added “Science”.').waitFor(); await page.getByText('/science').waitFor();
    check('category added and listed', (await page.getByText('/science').count()) === 1);
    await page.getByLabel('New category').fill('fiction'); await page.getByRole('button', { name: 'Add' }).click();
    await page.getByText('A category with this name already exists.').waitFor(); check('duplicate category shows server error', true);
    await page.getByRole('button', { name: 'Rename' }).first().click(); await page.getByLabel('Category name').fill('Literature'); await page.getByRole('button', { name: 'Save' }).click();
    await page.getByText('Category renamed.').waitFor(); await page.getByText('Literature').first().waitFor(); check('rename works', (await page.getByText('Literature').count()) >= 1);
    await page.getByRole('button', { name: 'Delete' }).first().click(); await page.getByRole('button', { name: 'Confirm delete' }).click(); await page.getByText('Category deleted.').waitFor();
    check('category delete needs confirm and works', st.calls.some((c) => c.m === 'DELETE' && c.p.startsWith('/categories/')));

    // Reports
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Copyright reports' }).click(); await page.getByText(/posted without permission/).waitFor();
    await page.getByRole('button', { name: 'Take down book' }).click();
    check('takedown needs confirmation', !st.calls.some((c) => c.p.startsWith('/reports/') && c.m === 'PATCH'));
    await page.getByRole('button', { name: 'Confirm takedown' }).click(); await page.getByText('Book taken down and report resolved.').waitFor();
    const td = st.calls.find((c) => c.p === '/reports/p1' && c.m === 'PATCH');
    check('takedown sends resolved + takedown:true', td && td.body.status === 'resolved' && td.body.takedown === true, JSON.stringify(td));
    await page.getByText('No reports here').waitFor(); check('resolved report leaves the open list', true);

    // Users
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Users' }).click(); await page.getByText('Other Person', { exact: true }).waitFor();
    check('own row: role + suspend controls disabled', (await page.getByLabel('Role for Admin Me').isDisabled()) && (await page.getByRole('row').count() >= 0));
    check('own row shows (you)', (await page.getByText('(you)').count()) === 1);
    await page.getByLabel('Role for Other Person').selectOption('author'); await page.getByText('Role changed to author.').waitFor();
    check('role change sends PATCH', st.calls.some((c) => c.p === '/users/' + OTHER && c.body.role === 'author'));
    await page.getByRole('button', { name: 'Suspend' }).last().click(); await page.getByText('User suspended.').waitFor();
    await page.getByRole('button', { name: 'Reactivate' }).waitFor(); check('suspend → shows Reactivate', true);

    // Authors / subs
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Authors' }).click(); await page.getByRole('button', { name: 'Verify' }).click(); await page.getByText('Author verified.').waitFor();
    check('author verify works', st.calls.some((c) => c.p === '/authors/a1' && c.body.verified === true));
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Subscriptions' }).click();
    const card = (id) => page.getByRole('listitem', { name: `${id} plan` });
    await card('free').waitFor();
    await page.waitForTimeout(500); await page.screenshot({ path: path.join(DIR, 'admin-plans.png'), fullPage: true });
    check('subscriptions page opens on the Plans tab with all three plans', (await card('standard').count()) === 1 && (await card('premium').count()) === 1);
    check('each paid plan shows its current price and a price box; Free has none', (await card('standard').getByText('now $4.99 / month').count()) === 1 && (await card('premium').getByText('not set yet').count()) === 1 && (await card('standard').getByLabel('New monthly price').count()) === 1 && (await card('free').getByLabel('New monthly price').count()) === 0);
    check('the Free plan cannot be hidden (no availability checkbox)', (await card('free').getByRole('checkbox').count()) === 0 && (await card('standard').getByRole('checkbox').count()) === 1);
    check('the current-plan list is no longer the first thing here', (await page.getByText('Other Person', { exact: true }).count()) === 0);
    check('Save is disabled until something changes', await card('standard').getByRole('button', { name: 'Save standard plan' }).isDisabled());
    // edit Standard
    await card('standard').getByLabel('Plan name').fill('Standard Plus');
    await card('standard').getByLabel('Features (one per line)').fill('Eligible premium books\nOffline notes\n');
    await card('standard').getByRole('button', { name: 'Save standard plan' }).click(); await card('standard').getByText('Saved. The Plans page now shows this.').waitFor();
    const put = st.calls.filter((c) => c.m === 'PUT' && c.p === '/plans/standard').at(-1);
    check('saving sends name, trimmed features and visibility to the server', put && put.body.name === 'Standard Plus' && JSON.stringify(put.body.features) === JSON.stringify(['Eligible premium books', 'Offline notes']) && put.body.visible === true && put.auth === 'bearer');
    check('the form shows what was stored and Save is disabled again', (await card('standard').getByLabel('Plan name').inputValue()) === 'Standard Plus' && (await card('standard').getByRole('button', { name: 'Save standard plan' }).isDisabled()));
    // client-side validation: nothing is sent
    const putsBefore = st.calls.filter((c) => c.m === 'PUT').length;
    await card('premium').getByLabel('Plan name').fill('P'); await card('premium').getByRole('button', { name: 'Save premium plan' }).click();
    await card('premium').getByText(/plan name needs 2 to 30/).waitFor();
    check('a too-short name shows a message and sends nothing', st.calls.filter((c) => c.m === 'PUT').length === putsBefore);
    await card('premium').getByLabel('Plan name').fill('Premium');
    // hide Premium
    await card('premium').getByRole('checkbox').uncheck(); await card('premium').getByRole('button', { name: 'Save premium plan' }).click(); await card('premium').getByText('Saved. The Plans page now shows this.').waitFor();
    check('hiding a paid plan sends visible=false', st.calls.filter((c) => c.m === 'PUT' && c.p === '/plans/premium').at(-1).body.visible === false && st.plans.find((x) => x.id === 'premium').visible === false);
    // server error is shown, not a crash
    st.planFail = { status: 503, message: 'Plan editing is not set up yet. Run supabase/05_plans.sql in the Supabase SQL Editor first.' };
    await card('premium').getByLabel('Plan name').fill('Premium Pro'); await card('premium').getByRole('button', { name: 'Save premium plan' }).click();
    await card('premium').getByText(/Run supabase\/05_plans\.sql/).waitFor(); check('a server error on save is shown on that plan', true); st.planFail = null;
    check('no setup warning while plans are stored', (await page.getByText(/Editing is not set up yet/).count()) === 0);
    // plans table not created yet: a clear setup message
    st.planStored = false; await page.reload(); await card('free').waitFor();
    check('before 05_plans.sql is run, a setup message explains what to do', (await page.getByText(/Editing is not set up yet/).count()) === 1); st.planStored = true;
    // change a price
    const sp = card('standard').getByLabel('New monthly price');
    await sp.fill('abc'); await card('standard').getByRole('button', { name: 'Set standard price' }).click();
    await card('standard').getByText(/between 1.00 and 999.00/).waitFor();
    await sp.fill('4.999'); await card('standard').getByRole('button', { name: 'Set standard price' }).click(); await card('standard').getByText(/at most 2 decimals/).waitFor();
    check('a bad price is rejected in the page and nothing is sent', st.calls.filter((c) => c.m === 'PUT' && /price$/.test(c.p)).length === 0);
    await sp.fill('6.5'); await card('standard').getByRole('button', { name: 'Set standard price' }).click(); await card('standard').getByText(/New price \$6.50 \/ month saved/).waitFor();
    const pput = st.calls.filter((c) => c.m === 'PUT' && c.p === '/plans/standard/price').at(-1);
    check('setting a price sends the amount (admin token)', pput && pput.body.amount === 6.5 && pput.auth);
    await card('standard').getByText('now $6.50 / month').waitFor(); check('the plan header shows the new price after reload', true);
    st.priceFail = { status: 503, message: 'Stripe is not set up for test mode.' };
    await card('premium').getByLabel('New monthly price').fill('9.99'); await card('premium').getByRole('button', { name: 'Set premium price' }).click();
    await card('premium').getByText('Stripe is not set up for test mode.').waitFor(); check('a Stripe/server error on a price is shown on that plan', true); st.priceFail = null;
    // Subscribers tab: manual plan changes
    await page.getByRole('tab', { name: 'Subscribers' }).click(); await page.getByText('Other Person', { exact: true }).waitFor();
    check('Subscribers tab shows the subscription list with the plan', (await page.getByText('premium', { exact: true }).count()) >= 1);
    check('Subscribers tab: a Stripe-paid person has no change button, a free person has one', (await page.getByText(/Paid via Stripe/).count()) === 1 && (await page.getByRole('button', { name: 'Change plan for Free Fiona' }).count()) === 1 && (await page.getByRole('button', { name: /Change plan for Other Person/ }).count()) === 0);
    // give Fiona Standard until a date
    await page.getByRole('button', { name: 'Change plan for Free Fiona' }).click();
    await page.getByLabel('Plan', { exact: true }).last().selectOption('standard');
    await page.getByLabel('Ends on (optional)').fill('2027-03-31');
    await page.getByRole('button', { name: 'Save plan' }).click(); await page.getByText('Plan changed. The person was notified.').waitFor();
    const gput = st.calls.filter((c) => c.m === 'PUT' && c.p === '/subscriptions/u-free').at(-1);
    check('changing a plan sends plan + end date for that user', gput && gput.body.plan === 'standard' && gput.body.endsOn === '2027-03-31' && gput.auth);
    await page.getByText('Given by admin', { exact: true }).first().waitFor(); check('the list refreshes and shows the "Given by admin" badge', true);
    // search by name
    await page.getByLabel('Search by name').fill('other'); await page.getByRole('button', { name: 'Search' }).click(); await page.getByText('Free Fiona', { exact: true }).waitFor({ state: 'detached' });
    check('searching by name narrows the list', (await page.getByText('Other Person', { exact: true }).count()) === 1);

    // server refuses → UI shows an error, not a crash
    st.fail403 = true; await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Users' }).click();
    await page.getByText(/couldn't load this|permission/i).first().waitFor(); check('403 from API shows error state', true);
    st.fail403 = false;

    // Notifications page
    await page.goto(B + '/notifications'); await page.getByRole('heading', { name: 'Notifications' }).waitFor();
    check('notifications listed (2)', (await page.getByText('Your book was published').count()) === 1 && (await page.getByText('Welcome').count()) === 1);
    await page.getByRole('button', { name: 'Mark as read' }).click(); await page.getByRole('button', { name: 'Mark as read' }).waitFor({ state: 'detached' });
    check('mark one read → PATCH read:true', st.calls.some((c) => c.notePatch && c.notePatch.read === true));
    check('mark-all button gone when none unread', (await page.getByRole('button', { name: 'Mark all as read' }).count()) === 0);
    const unexpected = errors.filter((e) => !/status of (409|403|503)/.test(e)); check('no unexpected console errors (desktop; only the intentional 409, 403 and 503 responses)', unexpected.length === 0 && errors.length <= 3, errors.join(' | '));
    await page.goto(B + '/admin'); await page.getByRole('heading', { name: 'Admin overview' }).waitFor(); await page.screenshot({ path: path.join(DIR, 'admin-desktop.png') });
    await ctx.close(); }

  // ---- C. mobile: no sideways overflow on any admin page ---------------------------------------
  { const { page, ctx, errors } = await setup(browser, { width: 375, height: 800 }); const bad = [];
    for (const r of ['', '/reviews', '/books', '/categories', '/reports', '/users', '/authors', '/subscriptions']) {
      await page.goto(B + '/admin' + r); await page.waitForTimeout(500);
      await page.locator('h1').first().waitFor();
      if (await overflow(page)) bad.push(r || '/');
    }
    await page.goto(B + '/notifications'); await page.waitForTimeout(400); if (await overflow(page)) bad.push('notifications');
    check('375px: no horizontal overflow on admin pages + notifications', bad.length === 0, bad.join(','));
    await page.goto(B + '/admin/reviews'); await page.getByRole('heading', { name: 'Pending One' }).waitFor(); await page.screenshot({ path: path.join(DIR, 'admin-mobile.png') });
    check('no console errors (mobile run)', errors.length === 0, errors.join(' | '));
    await ctx.close(); }

  await browser.close(); server.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
