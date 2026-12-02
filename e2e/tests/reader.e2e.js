const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const http = require('http');

const CSPH = require('./csp.js');
const DIR = process.env.E2E_DIR || __dirname; /* run.js points this at e2e/.work (test build, fixtures, screenshots) */
const USER = '11111111-1111-4111-8111-111111111111';
const BOOK = (fmt) => ({
  id: '22222222-2222-4222-8222-222222222222', title: fmt === 'pdf' ? 'Test PDF Book' : 'Test EPUB Book', slug: 'test-' + fmt,
  description: 'A test book used for reader checks.', cover_path: null, file_format: fmt, language: 'en', pages: 6, is_premium: false,
  price_cents: 0, currency: 'usd', view_count: 0, is_featured: false, license_type: 'public-domain', copyright_notice: '',
  created_at: '2026-01-01T00:00:00Z', published_on: null, author: { id: 'a1', display_name: 'Test Author', verified: true }, category: null,
});
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const SESSION = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER, aud: 'authenticated', exp: 4102444800, role: 'authenticated' })}.sig`,
  refresh_token: 'r', token_type: 'bearer', expires_in: 3600 * 24 * 365, expires_at: 4102444800,
  user: { id: USER, aud: 'authenticated', role: 'authenticated', email: 'reader@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };

// tiny static server for the built app (with SPA fallback)
function serve(port) {
  const root = path.join(DIR, 'dist');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  return new Promise((r) => {
    const s = http.createServer((req, res) => {
      let f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html');
      res.writeHead(200, { ...CSPH, 'content-type': types[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    }).listen(port, () => r(s));
  });
}

async function setup(browser, { fmt, progress, readUrlStatus = 200 }) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 } });
  await ctx.addInitScript((s) => { try { localStorage.setItem('sb-supabase-auth-token', JSON.stringify(s)); } catch {} }, SESSION);
  const saves = [];
  const log = { errors: [] };
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await ctx.route('http://supabase.test/**', async (route) => {
    const req = route.request(); const url = req.url(); const m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const json = (status, body) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (url.includes('/rest/v1/profiles')) return json(200, { id: USER, full_name: 'Test Reader', avatar_url: null, role: 'reader', status: 'active' });
    if (url.includes('/rest/v1/books')) return json(200, BOOK(fmt));
    if (url.includes('/rest/v1/reading_progress')) {
      if (m === 'POST') { saves.push(JSON.parse(req.postData())); return route.fulfill({ status: 201, headers: CORS, body: '' }); }
      return json(200, progress ? [progress] : []);
    }
    return json(200, []);
  });
  await ctx.route('http://api.test/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const headers = { ...CORS, 'content-type': 'application/json' };
    if (readUrlStatus === 403) return route.fulfill({ status: 403, headers, body: JSON.stringify({ error: { code: 'subscription_required', message: 'This is a premium book. Choose a plan to read it.' } }) });
    return route.fulfill({ status: 200, headers, body: JSON.stringify({ url: `http://files.test/book.${fmt}`, format: fmt, expiresIn: 3600 }) });
  });
  await ctx.route('http://files.test/**', async (route) => {
    const f = route.request().url().endsWith('.epub') ? 'book.epub' : 'book.pdf';
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': f.endsWith('epub') ? 'application/epub+zip' : 'application/pdf' }, body: fs.readFileSync(path.join(DIR, f)) });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log.errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|fonts|net::|unload is not allowed/.test(m.text())) log.errors.push('console: ' + m.text().slice(0, 160)); });
  return { ctx, page, saves, log };
}

const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`); };
const status = (page) => page.locator('footer span.tabular-nums').innerText();

(async () => {
  const server = await serve(4174);
  const browser = await chromium.launch();
  const base = 'http://localhost:4174';

  // ---------------- PDF ----------------
  console.log('\n== PDF ==');
  let { ctx, page, saves, log } = await setup(browser, { fmt: 'pdf' });
  await page.goto(`${base}/read/test-pdf`);
  await page.getByText('Page 1 of 6').waitFor({ timeout: 15000 });
  check('opens and shows page count', true, await status(page));
  await page.waitForFunction(() => { const c = document.querySelector('canvas'); return c && c.width > 100; });
  await page.waitForTimeout(800);
  const ink = await page.evaluate(() => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++; return n; });
  check('page 1 canvas actually has rendered text', ink > 500, `${ink} dark pixels`);
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByText('Page 2 of 6').waitFor();
  check('next page works', true);
  await page.keyboard.press('ArrowRight');
  await page.getByText('Page 3 of 6').waitFor();
  check('keyboard arrow turns page', true);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  check('zoom in shows 120%', (await page.getByRole('button', { name: 'Reset zoom' }).innerText()).trim() === '120%');
  await page.getByRole('button', { name: 'Bookmark this page' }).click();
  await page.getByRole('button', { name: 'Show bookmarks' }).click();
  check('bookmark listed in panel', await page.getByRole('button', { name: /^Page 3/ }).count() > 0);
  await page.getByRole('button', { name: 'Close bookmarks' }).click();
  await page.getByRole('textbox', { name: 'Go to page' }).fill('5');
  await page.keyboard.press('Enter');
  await page.getByText('Page 5 of 6').waitFor();
  check('go-to-page works', true);
  await page.getByRole('button', { name: 'Show bookmarks' }).click();
  await page.getByRole('button', { name: /^Page 3/ }).click();
  await page.getByText('Page 3 of 6').waitFor();
  check('clicking a bookmark jumps back to it', true);
  await page.screenshot({ path: path.join(DIR, 'pdf-reader.png') });
  await page.waitForTimeout(2200);
  const last = saves[saves.length - 1];
  check('progress was saved to reading_progress', Boolean(last), JSON.stringify(last && { location: last.location, percent: last.percent, bookmarks: last.bookmarks.length, user: last.user_id === USER }));
  check('saved location/percent are right', last && last.location === '3' && Math.abs(last.percent - 50) < 0.01);
  check('saved bookmarks include page 3', last && last.bookmarks.some((b) => b.location === '3'));
  check('saves were debounced (not one per click)', saves.length <= 3, `${saves.length} saves for ~6 actions`);
  check('no browser errors (PDF)', log.errors.length === 0, log.errors.slice(0, 3).join(' | '));
  await ctx.close();

  // resume
  ({ ctx, page, saves, log } = await setup(browser, { fmt: 'pdf', progress: { location: '4', percent: 66.67, bookmarks: [{ id: 'b1', location: '2', label: 'Page 2', createdAt: '2026-01-01T00:00:00Z' }], finished: false } }));
  await page.goto(`${base}/read/test-pdf`);
  await page.getByText('Page 4 of 6').waitFor({ timeout: 15000 });
  check('resumes from the last saved page (4)', true);
  await page.getByRole('button', { name: 'Show bookmarks' }).click();
  check('saved bookmarks are restored', await page.getByRole('button', { name: /^Page 2/ }).count() > 0);
  await page.waitForTimeout(2000);
  check('opening without reading does not rewrite progress', saves.length === 0, `${saves.length} saves`);
  await ctx.close();

  // ---------------- EPUB ----------------
  console.log('\n== EPUB ==');
  ({ ctx, page, saves, log } = await setup(browser, { fmt: 'epub' }));
  await page.goto(`${base}/read/test-epub`);
  await page.getByRole('button', { name: 'Next page' }).waitFor({ timeout: 15000 });
  await page.waitForFunction(() => !document.body.innerText.includes('Opening book'), null, { timeout: 15000 });
  const frame = page.frameLocator('iframe').first();
  const text1 = await frame.locator('body').innerText({ timeout: 15000 });
  check('EPUB opens and renders chapter text in the frame', /Chapter 1/.test(text1), text1.slice(0, 40).replace(/\n/g, ' '));
  await page.waitForTimeout(2500); // locations generation
  const s1 = await status(page);
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.waitForTimeout(1200);
  const s2 = await status(page);
  check('next page advances progress', s1 !== s2, `${s1}  ->  ${s2}`);
  await page.getByRole('button', { name: 'Larger text' }).click();
  check('font size control works (110%)', (await page.getByRole('button', { name: 'Reset text size' }).innerText()).trim() === '110%');
  await page.getByRole('button', { name: 'Bookmark this page' }).click();
  await page.getByRole('button', { name: 'Show bookmarks' }).click();
  check('EPUB bookmark listed', await page.locator('aside[aria-label="Bookmarks"] li').count() === 1);
  await page.getByRole('button', { name: 'Close bookmarks' }).click();
  await page.screenshot({ path: path.join(DIR, 'epub-reader.png') });
  await page.waitForTimeout(2200);
  const el = saves[saves.length - 1];
  check('EPUB progress saved with a CFI location', Boolean(el) && /^epubcfi\(/.test(el.location), el && el.location.slice(0, 40));
  check('EPUB percent saved > 0', el && el.percent > 0, el && String(el.percent));
  const savedCfi = el && el.location;
  check('no browser errors (EPUB)', log.errors.length === 0, log.errors.slice(0, 3).join(' | '));
  await ctx.close();

  if (savedCfi) {
    ({ ctx, page, saves, log } = await setup(browser, { fmt: 'epub', progress: { location: savedCfi, percent: el.percent, bookmarks: el.bookmarks, finished: false } }));
    await page.goto(`${base}/read/test-epub`);
    await page.waitForFunction(() => !document.body.innerText.includes('Opening book'), null, { timeout: 15000 });
    await page.waitForTimeout(3000);
    check('EPUB resumes at the saved place (not the start)', (await status(page)) !== '0%' && !/^\s*0%/.test(await status(page)), await status(page));
    await ctx.close();
  }

  // ---------------- denied ----------------
  console.log('\n== Access denied ==');
  ({ ctx, page } = await setup(browser, { fmt: 'pdf', readUrlStatus: 403 }));
  await page.goto(`${base}/read/test-pdf`);
  await page.getByText('A plan is needed for this book').waitFor({ timeout: 10000 });
  check('premium book without a plan shows the plan message (no reader)', await page.locator('canvas').count() === 0);
  await ctx.close();

  // ---------------- mobile + dark + fullscreen ----------------
  console.log('\n== Mobile, dark mode, fullscreen ==');
  for (const fmt of ['pdf', 'epub']) {
    ({ ctx, page, log } = await setup(browser, { fmt }));
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(`${base}/read/test-${fmt}`);
    await page.getByRole('button', { name: 'Next page' }).waitFor({ timeout: 15000 });
    await page.waitForFunction(() => !document.body.innerText.includes('Opening book') && !document.body.innerText.includes('Rendering page'), null, { timeout: 15000 });
    await page.waitForTimeout(800);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check(`${fmt.toUpperCase()} mobile: no horizontal page overflow`, !overflow);
    const names = ['Next page', 'Bookmark this page', 'Show bookmarks', 'Full screen'];
    const visible = [];
    for (const n of names) { const b = page.getByRole('button', { name: n }).first(); const box = await b.boundingBox(); visible.push(Boolean(box) && box.x >= 0 && box.x + box.width <= 391); }
    check(`${fmt.toUpperCase()} mobile: key controls are on screen`, visible.every(Boolean), visible.join(','));
    await page.screenshot({ path: path.join(DIR, `${fmt}-mobile.png`) });
    await ctx.close();
  }
  ({ ctx, page, log } = await setup(browser, { fmt: 'epub' }));
  await page.goto(`${base}/read/test-epub`);
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await page.waitForFunction(() => !document.body.innerText.includes('Opening book'), null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const bg = await page.frameLocator('iframe').first().locator('body').evaluate((el) => getComputedStyle(el).backgroundColor);
  check('EPUB follows dark mode inside the book frame', bg !== 'rgb(255, 255, 255)' && bg !== 'rgba(0, 0, 0, 0)', bg);
  await page.screenshot({ path: path.join(DIR, 'epub-dark.png') });
  await page.getByRole('button', { name: 'Full screen' }).click();
  await page.waitForTimeout(500);
  const fs1 = await page.evaluate(() => Boolean(document.fullscreenElement));
  check('full screen button enters full screen', fs1);
  if (fs1) { await page.getByRole('button', { name: 'Exit full screen' }).click(); await page.waitForTimeout(400); check('and exits it again', !(await page.evaluate(() => Boolean(document.fullscreenElement)))); }
  check('no browser errors (dark/fullscreen)', log.errors.length === 0, log.errors.slice(0, 3).join(' | '));
  await ctx.close();

  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
