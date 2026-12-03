const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const CSPH = require('./csp.js');
const DIR = process.env.E2E_DIR || __dirname; /* run.js points this at e2e/.work (test build, fixtures, screenshots) */ const ME = '11111111-1111-4111-8111-111111111111';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, aud: 'authenticated', exp: 4102444800 })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800,
  user: { id: ME, aud: 'authenticated', role: 'authenticated', email: 'reader@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };
function serve(port) { const root = path.join(DIR, 'dist'); const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  return new Promise((r) => { const s = http.createServer((req, res) => { let f = path.join(root, decodeURIComponent(req.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html'); res.writeHead(200, { ...CSPH, 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }).listen(port, () => r(s)); }); }

async function setup(browser, { signedIn = true, sub = null, subSeq = null, available = { standard: true, premium: true }, apiFail = null, cards = undefined, width = 1100 } = {}) {
  const st = { calls: [], subFetches: 0 }; const ctx = await browser.newContext({ viewport: { width, height: 850 } });
  if (signedIn) await ctx.addInitScript((s) => { try { localStorage.setItem('sb-supabase-auth-token', JSON.stringify(s)); } catch {} }, SESSION);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await ctx.route('http://checkout.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>STRIPE CHECKOUT</h1>' }));
  await ctx.route('http://portal.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>STRIPE PORTAL</h1>' }));
  await ctx.route('http://supabase.test/**', async (route) => {
    const req = route.request(); const url = new URL(req.url()); if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const j = (s, b) => route.fulfill({ status: s, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(b) });
    const t = url.pathname.replace('/rest/v1/', '');
    if (t === 'profiles') return j(200, { id: ME, full_name: 'Reader One', avatar_url: null, role: 'reader', status: 'active' });
    if (t === 'subscriptions') { const row = subSeq ? subSeq[Math.min(st.subFetches, subSeq.length - 1)] : sub; st.subFetches++; return j(200, row ? [row] : []); }
    return j(200, []);
  });
  await ctx.route('http://api.test/**', async (route) => {
    const req = route.request(); const url = new URL(req.url()); if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const j = (s, b) => route.fulfill({ status: s, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(b) });
    const p = url.pathname.replace('/api', ''); const body = req.postData() ? JSON.parse(req.postData()) : undefined;
    st.calls.push({ m: req.method(), p, body, auth: /^Bearer /.test(req.headers()['authorization'] || '') });
    if (p === '/billing/plans') return j(200, { testMode: true, available, prices: { standard: available.standard ? '$4.99 / month' : null, premium: available.premium ? '$9.99 / month' : null }, ...(cards ? { cards } : {}) });
    if (apiFail && p.startsWith('/billing/') && p !== '/billing/plans') return j(apiFail.status, { error: { code: 'x', message: apiFail.message } });
    if (p === '/billing/checkout') return j(200, { url: 'http://checkout.test/session' });
    if (p === '/billing/portal') return j(200, { url: 'http://portal.test/portal' });
    return j(404, {});
  });
  const page = await ctx.newPage(); const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/unload is not allowed|net::ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  return { st, ctx, page, errors };
}
const future = '2031-01-01T00:00:00Z';
let pass = 0, fail = 0; const check = (n, c, x = '') => { c ? (pass++, console.log('ok  ', n)) : (fail++, console.log('FAIL', n, x)); };
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

(async () => {
  const server = await serve(5198); const browser = await chromium.launch(); const B = 'http://localhost:5198';

  { const { st, ctx, page, errors } = await setup(browser, { signedIn: false });
    await page.goto(B + '/plans'); await page.getByText('$4.99 / month').waitFor();
    check('anonymous: real prices from the API are shown', (await page.getByText('$9.99 / month').count()) === 1);
    check('test-mode banner mentions the Stripe test card', (await page.getByText(/4242 4242 4242 4242/).count()) === 1);
    check('anonymous: paid plans say "Log in to subscribe" (2), no checkout buttons', (await page.getByRole('link', { name: 'Log in to subscribe' }).count()) === 2 && (await page.getByRole('button', { name: /Subscribe/ }).count()) === 0);
    check('anonymous makes no billing calls except /plans', st.calls.every((c) => c.p === '/billing/plans'));
    check('no console errors', errors.length === 0, errors.join('|')); await ctx.close(); }

  { const { st, ctx, page } = await setup(browser, { sub: null });
    await page.goto(B + '/plans'); await page.getByRole('button', { name: 'Subscribe to Standard' }).waitFor();
    check('free user: "Your current plan" is on Free', (await page.getByText('Your current plan').count()) === 1);
    await page.getByRole('button', { name: 'Subscribe to Standard' }).click(); await page.getByRole('heading', { name: 'STRIPE CHECKOUT' }).waitFor();
    const c = st.calls.find((x) => x.p === '/billing/checkout');
    check('checkout sends only the plan name, with bearer token', c && c.auth && JSON.stringify(c.body) === '{"plan":"standard"}', JSON.stringify(c));
    check('browser was sent to the Stripe checkout URL', true);
    await page.goto(B + '/plans?billing=cancelled'); await page.getByText(/Checkout was cancelled/).waitFor(); check('cancelled return shows "not charged" notice', true);
    await ctx.close(); }

  { const { ctx, page } = await setup(browser, { available: { standard: true, premium: false } });
    await page.goto(B + '/plans'); await page.getByRole('button', { name: 'Subscribe to Standard' }).waitFor();
    check('plan without a configured price is disabled, not clickable', (await page.getByRole('button', { name: 'Not available yet' }).isDisabled()) && (await page.getByText('Not available yet').count()) >= 2);
    await ctx.close(); }

  { const { ctx, page } = await setup(browser, { apiFail: { status: 503, message: 'Payments are not configured yet. Add Stripe TEST keys to server/.env.' } });
    await page.goto(B + '/plans'); await page.getByRole('button', { name: 'Subscribe to Premium' }).click();
    await page.getByText(/Payments are not configured yet/).waitFor(); check('server error is shown to the user and the button recovers', !(await page.getByRole('button', { name: 'Subscribe to Premium' }).isDisabled())); await ctx.close(); }

  { const { st, ctx, page } = await setup(browser, { sub: { plan: 'standard', status: 'active', current_period_end: future, cancel_at_period_end: false, stripe_customer_id: 'cus_1' } });
    await page.goto(B + '/plans'); await page.getByRole('link', { name: 'Change in Manage billing' }).waitFor();
    check('standard subscriber: no second checkout offered, points to Manage billing', (await page.getByRole('button', { name: /Subscribe/ }).count()) === 0 && (await page.getByRole('link', { name: 'Change in Manage billing' }).count()) === 1);
    await page.goto(B + '/subscription'); await page.getByText(/Renews on/).waitFor();
    const t = await page.locator('main').innerText();
    check('account shows Standard + renewal date', /Standard/.test(t) && /Renews on/.test(t) && /2031/.test(t), t.slice(0, 300));
    await page.getByRole('button', { name: 'Manage billing' }).click(); await page.getByRole('heading', { name: 'STRIPE PORTAL' }).waitFor();
    check('Manage billing opens the Stripe portal via the API', st.calls.some((c) => c.p === '/billing/portal' && c.auth)); await ctx.close(); }

  { const { ctx, page } = await setup(browser, { sub: { plan: 'premium', status: 'active', current_period_end: future, cancel_at_period_end: true, stripe_customer_id: 'cus_1' } });
    await page.goto(B + '/subscription'); await page.getByText(/cancelled, no further charges/).waitFor(); check('cancel-at-period-end shows "Ends on … (cancelled)"', /Ends on/.test(await page.locator('main').innerText())); await ctx.close(); }
  { const { ctx, page } = await setup(browser, { sub: { plan: 'standard', status: 'canceled', current_period_end: future, cancel_at_period_end: false, stripe_customer_id: 'cus_1' } });
    await page.goto(B + '/subscription'); await page.getByText(/Current plan:\s*[A-Za-z]/).waitFor(); const t = await page.locator('main').innerText();
    check('canceled subscription counts as Free (and offers View plans + Manage billing)', /Current plan:\s*Free/.test(t) && (await page.getByRole('link', { name: 'View plans' }).count()) === 1 && (await page.getByRole('button', { name: 'Manage billing' }).count()) === 1, t.slice(0, 200)); await ctx.close(); }
  { const { ctx, page } = await setup(browser, { sub: { plan: 'standard', status: 'active', current_period_end: '2020-01-01T00:00:00Z', cancel_at_period_end: false, stripe_customer_id: 'cus_1' } });
    await page.goto(B + '/subscription'); await page.getByText(/Current plan:\s*[A-Za-z]/).waitFor(); check('expired period counts as Free', /Current plan:\s*Free/.test(await page.locator('main').innerText())); await ctx.close(); }
  { const { ctx, page } = await setup(browser, { sub: { plan: 'standard', status: 'past_due', current_period_end: future, cancel_at_period_end: false, stripe_customer_id: 'cus_1' } });
    await page.goto(B + '/subscription'); await page.getByText(/last payment failed/).waitFor(); check('past_due shows a failed-payment warning', true); await ctx.close(); }

  { const { st, ctx, page } = await setup(browser, { subSeq: [null, null, { plan: 'premium', status: 'active', current_period_end: future, cancel_at_period_end: false, stripe_customer_id: 'cus_1' }] });
    await page.goto(B + '/account?billing=success'); await page.getByText(/being activated/).waitFor(); check('after payment: "being activated" while webhook is pending', true);
    await page.getByText(/Your Premium plan is active/).waitFor({ timeout: 10000 }); check('then updates by itself once the webhook has landed (no manual refresh)', true); await ctx.close(); }

  { const { ctx, page, errors } = await setup(browser, { width: 375, sub: null }); const bad = [];
    for (const r of ['/plans', '/account', '/subscription']) { await page.goto(B + r); await page.waitForTimeout(600); if (await overflow(page)) bad.push(r); }
    check('375px: no sideways scrolling on /plans, /account and /subscription', bad.length === 0, bad.join()); await page.goto(B + '/plans'); await page.getByRole('button', { name: 'Subscribe to Standard' }).waitFor(); await page.screenshot({ path: path.join(DIR, 'plans-mobile.png') });
    check('no console errors (mobile)', errors.length === 0, errors.join('|')); await ctx.close(); }
  { const { ctx, page } = await setup(browser, { sub: null }); await page.goto(B + '/plans'); await page.getByRole('button', { name: 'Subscribe to Standard' }).waitFor(); await page.screenshot({ path: path.join(DIR, 'plans-desktop.png') }); await ctx.close(); }

  // Plan cards written by the admin
  { const cards = [
      { id: 'free', name: 'Free', blurb: 'Start reading today.', features: ['All free books'], visible: true },
      { id: 'standard', name: 'Standard Plus', blurb: 'Custom line from admin.', features: ['Eligible premium books', 'Offline notes'], visible: true },
      { id: 'premium', name: 'Premium', blurb: '', features: ['All books'], visible: false },
    ];
    const { ctx, page } = await setup(browser, { signedIn: false, cards }); await page.goto(B + '/plans'); await page.getByRole('heading', { name: 'Standard Plus' }).waitFor();
    check('admin-edited name, line and features are shown on the Plans page', (await page.getByText('Custom line from admin.').count()) === 1 && (await page.getByText('Offline notes').count()) === 1);
    check('a plan the admin hid is not shown (2 cards left)', (await page.getByRole('heading', { name: 'Premium', exact: true }).count()) === 0 && (await page.locator('main ul > li').filter({ has: page.locator('h2') }).count()) === 2);
    check('prices still come from Stripe', (await page.getByText('$4.99 / month').count()) === 1);
    await ctx.close(); }
  { const cards = [
      { id: 'free', name: 'Free', blurb: '', features: ['All free books'], visible: true },
      { id: 'standard', name: 'Standard', blurb: '', features: ['Eligible premium books'], visible: true },
      { id: 'premium', name: 'Premium', blurb: '', features: ['All books'], visible: false },
    ];
    const { ctx, page } = await setup(browser, { cards, sub: { plan: 'premium', status: 'active', current_period_end: future, cancel_at_period_end: false, stripe_customer_id: 'cus_1' } });
    await page.goto(B + '/plans'); await page.getByText('Your current plan').waitFor();
    check('someone already on a hidden plan still sees it, marked as their plan', (await page.getByRole('heading', { name: 'Premium', exact: true }).count()) === 1);
    const href = await page.getByRole('link', { name: 'Change in Manage billing' }).first().getAttribute('href');
    check('"Change in Manage billing" opens the Subscription page', href === '/subscription', String(href));
    await ctx.close(); }

  await browser.close(); server.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
