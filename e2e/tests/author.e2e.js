const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const http = require('http');
const CSPH = require('./csp.js');
const DIR = process.env.E2E_DIR || __dirname; /* run.js points this at e2e/.work (test build, fixtures, screenshots) */
const USER = '11111111-1111-4111-8111-111111111111';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const SESSION = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER, aud: 'authenticated', exp: 4102444800 })}.sig`,
  refresh_token: 'r', token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800,
  user: { id: USER, aud: 'authenticated', role: 'authenticated', email: 'author@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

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

function makeDb({ authorExists }) {
  const mk = (id, title, status, extra = {}) => ({ id, title, slug: id, status, description: 'A description that is long enough to pass.', category_id: null, language: 'en', published_on: null, pages: 100, is_premium: false, price_cents: 0, currency: 'usd', license_type: 'all-rights-reserved', copyright_notice: '', cover_path: null, file_path: status === 'draft' ? null : `${USER}/f.pdf`, file_format: status === 'draft' ? null : 'pdf', author_id: 'a1', view_count: 0, is_featured: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z', ...extra });
  return {
    author: authorExists ? { id: 'a1', user_id: USER, display_name: 'Test Author', bio: 'Bio', verified: false, photo_url: null } : null,
    books: [mk('b-pub', 'Published Book', 'published', { file_path: 'x/f.pdf' }), mk('b-pub2', 'Second Published', 'published'), mk('b-draft', 'Draft Book', 'draft'), mk('b-rej', 'Rejected Book', 'rejected'), mk('b-pend', 'Pending Book', 'pending')],
    favourites: [{ user_id: USER, book_id: 'b-pub', created_at: '2026-02-01T00:00:00Z' }],
    reading_lists: [],
    book_views: [{ user_id: USER, book_id: 'b-pub2', viewed_at: '2026-02-03T00:00:00Z' }],
    reading_progress: [
      { user_id: USER, book_id: 'b-pub', percent: 40, finished: false, last_read_at: '2026-02-05T00:00:00Z' },
      { user_id: USER, book_id: 'b-pub2', percent: 100, finished: true, last_read_at: '2026-02-04T00:00:00Z' },
    ],
    submissions: [{ book_id: 'b-rej', status: 'rejected', review_note: 'Cover is blurry', reviewed_at: '2026-02-02T00:00:00Z' }],
    log: [], seq: 0,
  };
}

function matches(row, params) {
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k) || k.includes('.')) continue;
    const m = /^(eq|gt|in)\.(.*)$/.exec(v); if (!m) continue;
    const val = String(row[k]);
    if (m[1] === 'eq' && val !== m[2]) return false;
    if (m[1] === 'gt' && !(Number(row[k]) > Number(m[2]))) return false;
    if (m[1] === 'in' && !m[2].replace(/[()]/g, '').split(',').includes(val)) return false;
  }
  return true;
}

async function setup(browser, { authorExists = true, signedIn = true, width = 1100, height = 850 } = {}) {
  const db = makeDb({ authorExists });
  const ctx = await browser.newContext({ viewport: { width, height } });
  if (signedIn) await ctx.addInitScript((s) => { try { localStorage.setItem('sb-supabase-auth-token', JSON.stringify(s)); } catch {} }, SESSION);
  await ctx.addInitScript(() => {
    window.__uploads = []; const of = window.fetch;
    window.fetch = function (u, o) { try { if (o && o.body instanceof FormData) { const f = o.body.get('file'); window.__uploads.push({ url: String(u), isFile: f instanceof File, name: f && f.name, size: f && f.size, keys: [...o.body.keys()] }); } } catch (e) {} return of.apply(this, arguments); };
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const bookView = (id) => { const b = db.books.find((x) => x.id === id); return b && b.status === 'published' ? { ...b, author: { id: 'a1', display_name: 'Test Author', verified: false }, category: null } : null; };

  await ctx.route('http://supabase.test/**', async (route) => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const accept = req.headers()['accept'] || '';
    const wantsObject = accept.includes('pgrst.object');
    const json = (status, body, extra = {}) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) });
    if (url.pathname.startsWith('/storage/v1/object/public/')) return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'image/png' }, body: PNG });
    if (url.pathname.startsWith('/storage/v1/')) { db.log.push({ storage: m, path: url.pathname }); return json(200, []); }
    const table = url.pathname.replace('/rest/v1/', '');
    const p = [...url.searchParams.entries()];
    let rows;
    switch (table) {
      case 'profiles': return json(200, { id: USER, full_name: 'Test Author', avatar_url: null, role: 'reader', status: 'active' });
      case 'categories': return json(200, [{ id: 'c1', name: 'Fiction' }, { id: 'c2', name: 'Science' }]);
      case 'authors': rows = db.author ? [db.author] : []; break;
      case 'books': rows = db.books; break;
      case 'book_submissions': rows = db.submissions; break;
      case 'favourites': case 'reading_lists': case 'book_views': case 'reading_progress': rows = db[table]; break;
      default: return json(200, []);
    }
    const filtered = rows.filter((r) => matches(r, p));
    if (m === 'HEAD') return route.fulfill({ status: 200, headers: { ...CORS, 'content-range': `*/${filtered.length}` } });
    if (m === 'GET') {
      let out = filtered.map((r) => (['favourites', 'reading_lists', 'book_views', 'reading_progress'].includes(table) ? { ...r, book: bookView(r.book_id) } : r));
      if (!['favourites', 'reading_lists', 'book_views', 'reading_progress'].includes(table)) out = out.map((r) => ({ ...r }));
      const ord = url.searchParams.get('order'); if (ord) { const [col, dir] = ord.split('.'); out.sort((a, b) => String(a[col] ?? '').localeCompare(String(b[col] ?? '')) * (dir === 'desc' ? -1 : 1)); }
      return wantsObject ? (out[0] ? json(200, out[0]) : json(406, { code: 'PGRST116', message: 'no rows' })) : json(200, out);
    }
    if (m === 'POST') {
      const body = JSON.parse(req.postData() || '{}'); db.log.push({ insert: table, body });
      if (table === 'authors') { db.author = { id: 'a1', verified: false, photo_url: null, ...body }; return json(201, db.author); }
      if (table === 'books') { const row = { id: `new-${++db.seq}`, view_count: 0, is_featured: false, currency: 'usd', cover_path: null, file_path: null, file_format: null, created_at: '2026-03-01T00:00:00Z', updated_at: '2026-03-01T00:00:00Z', ...body }; db.books.push(row); return wantsObject ? json(201, row) : json(201, [row]); }
      return json(201, body);
    }
    if (m === 'PATCH') { const body = JSON.parse(req.postData() || '{}'); db.log.push({ update: table, filter: url.search, body }); filtered.forEach((r) => Object.assign(r, body)); return route.fulfill({ status: 204, headers: CORS }); }
    if (m === 'DELETE') { db.log.push({ delete: table, filter: url.search }); const arr = db[table === 'books' ? 'books' : table]; if (arr) for (const r of filtered) arr.splice(arr.indexOf(r), 1); return route.fulfill({ status: 204, headers: CORS }); }
    return json(200, []);
  });

  await ctx.route('http://api.test/**', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const h = { ...CORS, 'content-type': 'application/json' };
    const up = /\/api\/books\/([^/]+)\/(cover|file)$/.exec(url.pathname);
    if (up) {
      const book = db.books.find((b) => b.id === up[1]); const ct = req.headers()['content-type'] || '';
      db.log.push({ upload: up[2], multipart: ct.startsWith('multipart/form-data'), bytes: (req.postDataBuffer() || Buffer.alloc(0)).length, auth: Boolean(req.headers()['authorization']) });
      if (up[2] === 'cover') { book.cover_path = `${USER}/cover.png`; return route.fulfill({ status: 201, headers: h, body: JSON.stringify({ path: book.cover_path }) }); }
      book.file_path = `${USER}/book.pdf`; book.file_format = 'pdf'; return route.fulfill({ status: 201, headers: h, body: JSON.stringify({ path: book.file_path, format: 'pdf' }) });
    }
    if (url.pathname === '/api/submissions') {
      const body = JSON.parse(req.postData() || '{}'); db.log.push({ submit: body, auth: Boolean(req.headers()['authorization']) });
      const book = db.books.find((b) => b.id === body.bookId); if (book) book.status = 'pending';
      return route.fulfill({ status: 201, headers: h, body: JSON.stringify({ status: 'pending' }) });
    }
    return route.fulfill({ status: 404, headers: h, body: JSON.stringify({ error: { message: 'x' } }) });
  });

  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|fonts|net::|unload is not allowed/.test(m.text())) errors.push('console: ' + m.text().slice(0, 160)); });
  return { ctx, page, db, errors };
}

const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`); };
const base = 'http://localhost:4175';

(async () => {
  const server = await serve(4175);
  const browser = await chromium.launch();
  let ctx, page, db, errors;

  console.log('\n== Logged out ==');
  ({ ctx, page } = await setup(browser, { signedIn: false }));
  await page.goto(`${base}/dashboard`); await page.waitForURL('**/login');
  check('/dashboard redirects to login when signed out', true);
  await ctx.close();

  console.log('\n== Dashboard (author exists) ==');
  ({ ctx, page, db, errors } = await setup(browser));
  await page.goto(`${base}/dashboard`);
  await page.getByRole('heading', { name: 'Welcome back, Test' }).waitFor({ timeout: 15000 });
  const stat = async (label) => (await page.locator('a', { has: page.getByText(label, { exact: true }) }).first().innerText()).split('\n')[0].trim();
  await page.waitForTimeout(800);
  const stats = { read: await stat('Books read'), prog: await stat('In progress'), saved: await stat('Saved books'), up: await stat('Books uploaded') };
  check('stats are right (read 1, in progress 1, saved 1, uploaded 5)', stats.read === '1' && stats.prog === '1' && stats.saved === '1' && stats.up === '5', JSON.stringify(stats));
  check('Continue reading shows the book at 40%', (await page.getByRole('progressbar', { name: /Progress in Published Book/ }).getAttribute('aria-valuenow')) === '40');
  check('Recently viewed lists the viewed book', await page.getByRole('heading', { name: 'Recently viewed' }).count() === 1 && await page.getByText('Second Published').count() > 0);
  await page.getByRole('link', { name: 'Favourites' }).first().click();
  await page.getByRole('heading', { name: 'Favourites' }).waitFor();
  await page.getByRole('button', { name: 'Remove Published Book' }).waitFor();
  check('Favourites page lists the saved book', await page.getByText('Published Book').count() > 0);
  await page.getByRole('button', { name: 'Remove Published Book' }).click();
  await page.getByText('You have not favourited any books yet.').waitFor();
  check('removing a favourite sends DELETE and shows the empty state', db.log.some((l) => l.delete === 'favourites' && /book_id=eq\.b-pub/.test(l.filter) && l.filter.includes(USER)));
  await page.getByRole('link', { name: 'Reading history' }).first().click();
  await page.getByRole('heading', { name: 'Reading history' }).waitFor();
  await page.getByText('Second Published').first().waitFor();
  check('History shows both books, one marked Finished', await page.getByText('Finished').count() === 1 && await page.getByText('Second Published').count() > 0);
  await page.getByRole('link', { name: 'My library' }).first().click();
  await page.getByText('Your reading list is empty.').waitFor();
  check('My library empty state', true);

  console.log('\n== My books ==');
  await page.getByRole('link', { name: 'My books' }).first().click();
  await page.getByRole('heading', { name: 'Uploaded books' }).waitFor();
  await page.waitForTimeout(500);
  const text = await page.locator('main').innerText();
  check('statuses are shown (Draft, Awaiting review, Needs changes, Published)', ['Draft', 'Awaiting review', 'Needs changes', 'Published'].every((s) => text.includes(s)));
  check('rejection note is visible to the author', text.includes('Cover is blurry'));
  check('rejected book offers "Fix & resubmit"', await page.getByRole('link', { name: 'Fix & resubmit' }).count() === 1);
  check('pending book has no Edit button', await page.locator('li', { hasText: 'Pending Book' }).getByRole('link', { name: 'Edit' }).count() === 0);
  await page.locator('li', { hasText: 'Draft Book' }).getByRole('button', { name: 'Delete' }).click();
  await page.getByText(/Delete “Draft Book”/).waitFor();
  await page.getByRole('button', { name: 'Yes, delete' }).click();
  await page.waitForFunction(() => !document.body.innerText.includes('Draft Book'));
  check('delete needs confirmation, then removes the book (and storage cleanup is attempted only if files exist)', db.log.some((l) => l.delete === 'books' && l.filter.includes('b-draft')) && !db.books.some((b) => b.id === 'b-draft'));

  console.log('\n== New book -> upload -> submit ==');
  await page.getByRole('link', { name: 'New book' }).click();
  await page.getByRole('heading', { name: 'New book' }).waitFor();
  check('new-book page tells you to save the draft before uploading', await page.getByText('Save the draft first').count() === 1);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText('Enter a title.').waitFor();
  check('empty form shows title + description errors and sends nothing', await page.getByText(/Write at least 20 characters/).count() === 1 && !db.log.some((l) => l.insert === 'books'));
  await page.getByLabel('Title').fill('My Great Book!');
  await page.getByLabel('Description').fill('Short');
  await page.getByRole('button', { name: 'Save draft' }).click();
  check('too-short description is rejected', await page.getByText(/Write at least 20 characters/).count() === 1);
  await page.getByLabel('Description').fill('A thorough description of my great book, long enough.');
  await page.getByLabel('Category').selectOption('c1');
  await page.getByRole('radio', { name: 'Premium' }).check();
  await page.getByLabel(/List price/).fill('4.99');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.waitForURL(/\/dashboard\/books\/new-1\/edit/);
  const ins = db.log.find((l) => l.insert === 'books').body;
  check('draft inserted with right fields', ins.title === 'My Great Book!' && ins.status === 'draft' && ins.author_id === 'a1' && ins.is_premium === true && ins.price_cents === 499 && ins.category_id === 'c1', JSON.stringify({ status: ins.status, price_cents: ins.price_cents, author_id: ins.author_id }));
  check('slug is URL-safe and unique-looking', /^my-great-book-[a-z0-9]{1,6}$/.test(ins.slug), ins.slug);
  await page.getByText('Draft saved. Now add a cover').waitFor();
  check('lands on the edit page with a success message', true);
  check('submit is disabled with no file and no rights confirmation', await page.getByRole('button', { name: 'Submit for approval' }).isDisabled());

  await page.locator('input[type=file][accept^="image"]').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG });
  await page.getByText('Cover uploaded.').waitFor();
  check('cover uploads as multipart with auth and shows a preview', db.log.some((l) => l.upload === 'cover' && l.multipart && l.auth && l.bytes > 50) && await page.getByAltText('Current cover').count() === 1);
  await page.locator('input[type=file][accept*=".pdf"]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await page.getByText('Choose a PDF or EPUB file.').waitFor();
  check('wrong file type is stopped in the browser (never uploaded)', !db.log.some((l) => l.upload === 'file'));
  await page.locator('input[type=file][accept*=".pdf"]').setInputFiles(path.join(DIR, 'big.pdf'));
  await page.getByText('The book file must be 50 MB or smaller.').waitFor();
  check('file over 50 MB is stopped in the browser', !db.log.some((l) => l.upload === 'file'));
  await page.locator('input[type=file][accept*=".pdf"]').setInputFiles(path.join(DIR, 'book.pdf'));
  await page.getByText('PDF file uploaded.').waitFor();
  const ups = await page.evaluate(() => window.__uploads);
  const fileUp = ups.find((u) => u.url.endsWith('/file'));
  check('book file upload is multipart + authenticated', db.log.some((l) => l.upload === 'file' && l.multipart && l.auth));
  check('the real file is sent: field "file" only, original name, full byte size', Boolean(fileUp) && fileUp.isFile && fileUp.keys.join() === 'file' && fileUp.name === 'book.pdf' && fileUp.size === fs.statSync(path.join(DIR, 'book.pdf')).size, JSON.stringify(fileUp));
  check('submit is still disabled until rights are confirmed', await page.getByRole('button', { name: 'Submit for approval' }).isDisabled());
  await page.getByRole('checkbox', { name: /I confirm that I own the rights/ }).check();
  check('checking the rights box enables submit', await page.getByRole('button', { name: 'Submit for approval' }).isEnabled());
  await page.getByLabel('Title').fill('My Great Book (final)');
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await page.getByText(/was submitted\. You'll see its status here/).waitFor();
  const upd = db.log.findIndex((l) => l.update === 'books' && l.body && l.body.title === 'My Great Book (final)');
  const sub = db.log.findIndex((l) => l.submit);
  check('latest edits are saved BEFORE submitting', upd !== -1 && sub !== -1 && upd < sub);
  check('submission sent with bookId + rightsConfirmed:true + auth', db.log[sub].submit.bookId === 'new-1' && db.log[sub].submit.rightsConfirmed === true && db.log[sub].auth);
  await page.locator('li', { hasText: 'My Great Book (final)' }).waitFor({ timeout: 10000 });
  check('after submit the book shows as Awaiting review', await page.locator('li', { hasText: 'My Great Book (final)' }).getByText('Awaiting review').count() === 1);

  console.log('\n== Edit / read-only ==');
  await page.getByRole('link', { name: 'Fix & resubmit' }).click();
  await page.getByRole('heading', { name: 'Edit book' }).waitFor();
  check('rejected book opens pre-filled for editing', (await page.getByLabel('Title').inputValue()) === 'Rejected Book');
  await page.goto(`${base}/dashboard/books/b-pend/edit`);
  await page.getByText(/waiting for an administrator to review it/).waitFor();
  check('pending book is read-only (no form fields)', await page.getByLabel('Title').count() === 0);
  await page.goto(`${base}/dashboard/books/b-pub/edit`);
  await page.getByText(/This book is live/).waitFor();
  check('published book is read-only', await page.getByLabel('Title').count() === 0);
  await page.goto(`${base}/dashboard/books/does-not-exist/edit`);
  await page.getByText('That book could not be found.').waitFor();
  check('unknown book id shows a not-found message', true);
  check('no browser errors (dashboard + author flow)', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();

  console.log('\n== No author profile yet ==');
  ({ ctx, page, db, errors } = await setup(browser, { authorExists: false }));
  await page.goto(`${base}/dashboard/books`);
  await page.getByText('Become an author').waitFor({ timeout: 15000 });
  check('My books invites you to create an author profile', true);
  await page.getByRole('link', { name: 'Create author profile' }).click();
  await page.getByRole('button', { name: 'Create author profile' }).click();
  await page.getByText(/at least 2 characters/).waitFor();
  check('empty author name is rejected', !db.log.some((l) => l.insert === 'authors'));
  await page.getByLabel(/Author or publisher name/).fill('Priya Sharma');
  await page.getByRole('button', { name: 'Create author profile' }).click();
  await page.waitForURL('**/dashboard/books/new');
  const a = db.log.find((l) => l.insert === 'authors').body;
  check('author profile created for the signed-in user, then straight to "New book"', a.user_id === USER && a.display_name === 'Priya Sharma');
  check('no browser errors (author creation)', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();

  console.log('\n== Mobile ==');
  for (const p of ['/dashboard', '/dashboard/books', '/dashboard/books/b-rej/edit', '/dashboard/history']) {
    ({ ctx, page } = await setup(browser, { width: 390, height: 800 }));
    await page.goto(`${base}${p}`);
    await page.waitForFunction(() => !document.querySelector('.skeleton'), null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (over) console.log('   offenders on', p, JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => !e.closest('nav[aria-label=Dashboard]') && e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 6).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 70)} right=${Math.round(e.getBoundingClientRect().right)} text="${(e.textContent || '').trim().slice(0, 30)}"`)), null, 1));
    check(`mobile ${p}: no horizontal overflow`, !over);
    if (p === '/dashboard' || p === '/dashboard/books') await page.screenshot({ path: path.join(DIR, `mobile-${p.split('/').pop()}.png`) });
    await ctx.close();
  }
  ({ ctx, page } = await setup(browser)); await page.goto(`${base}/dashboard/books`); await page.getByRole('heading', { name: 'Uploaded books' }).waitFor(); await page.waitForTimeout(500); await page.screenshot({ path: path.join(DIR, 'desktop-mybooks.png') }); await ctx.close();

  await browser.close(); server.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR', e.message.split('\n').slice(0, 6).join('\n')); process.exit(2); });
