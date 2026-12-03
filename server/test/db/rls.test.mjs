// Real-database test of supabase/01..04 SQL: schema, guard triggers, Row Level Security and storage policies.
// It starts a throw-away PostgreSQL (needs the server binaries: set PG_BIN, default /usr/lib/postgresql/16/bin),
// creates tiny stand-ins for Supabase's `auth` and `storage` schemas, loads OUR SQL files, then acts as each role.
// It cannot prove Supabase-hosted behaviour (real GoTrue / Storage API) but it does exercise every policy and trigger.
import { execFileSync, spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const here = path.dirname(fileURLToPath(import.meta.url))
const SQL = path.resolve(here, '../../../supabase')
const BIN = process.env.PG_BIN || '/usr/lib/postgresql/16/bin'
const PORT = Number(process.env.PG_TEST_PORT || 54400)
const root = process.getuid?.() === 0
const asPg = (cmd, args) => (root ? ['runuser', ['-u', 'postgres', '--', cmd, ...args]] : [cmd, args])

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'booknest-pg-'))
if (root) execFileSync('chown', ['postgres:postgres', dir])
const data = path.join(dir, 'data')
{ const [c, a] = asPg(`${BIN}/initdb`, ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-sync', '-E', 'UTF8']); execFileSync(c, a, { stdio: 'ignore' }) }
const [c, a] = asPg(`${BIN}/postgres`, ['-D', data, '-p', String(PORT), '-c', 'listen_addresses=127.0.0.1', '-c', `unix_socket_directories=${dir}`, '-c', 'fsync=off'])
const server = spawn(c, a, { stdio: 'ignore' })
// `runuser` is only a wrapper, so killing it would leave postgres running: stop it by data directory instead.
const cleanup = () => { try { execFileSync('pkill', ['-f', `-D ${data}`], { stdio: 'ignore' }) } catch {} try { server.kill('SIGTERM') } catch {} try { fs.rmSync(dir, { recursive: true, force: true }) } catch {} }
process.on('exit', cleanup)

// A pg.Client cannot be reused after a failed connect(), so every attempt uses a fresh one.
let db
for (let i = 0; i < 80 && !db; i++) {
  const c = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', database: 'postgres' })
  try { await c.connect(); db = c } catch { await new Promise((r) => setTimeout(r, 250)) }
}
if (!db) { console.error('PostgreSQL did not start (is PG_BIN right?)'); process.exit(2) }

const run = (sql, p) => db.query(sql, p)
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [ADMIN, SUSP, READER, AUTHOR, AUTHOR2, PAID] = [1, 2, 3, 4, 5, 6].map(id)

// ---- Supabase stand-ins ------------------------------------------------------------------------
await run(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb not null default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  grant all on all tables in schema storage to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role; -- Supabase does this too
`)
for (const f of ['01_schema.sql', '02_policies.sql', '03_storage.sql', '04_seed.sql', '05_plans.sql']) await run(fs.readFileSync(path.join(SQL, f), 'utf8'))

// ---- fixtures (made as superuser, like the server's service role) ------------------------------
for (const [uid, name] of [[ADMIN, 'Ada Admin'], [SUSP, 'Sam Suspended'], [READER, 'Rita Reader'], [AUTHOR, 'Arun Author'], [AUTHOR2, 'Asha Author'], [PAID, 'Paul Paid']])
  await run(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [uid, `${name.split(' ')[0].toLowerCase()}@x.test`, { full_name: name }])
await run(`update public.profiles set role='admin' where id=$1`, [ADMIN])
await run(`update public.profiles set role='admin', status='suspended' where id=$1`, [SUSP])
await run(`update public.profiles set role='author' where id = any($1)`, [[AUTHOR, AUTHOR2]])
await run(`update public.subscriptions set plan='standard', status='active' where user_id=$1`, [PAID])
const A1 = (await run(`insert into public.authors (user_id, display_name) values ($1,'Arun A') returning id`, [AUTHOR])).rows[0].id
const A2 = (await run(`insert into public.authors (user_id, display_name) values ($1,'Asha B') returning id`, [AUTHOR2])).rows[0].id
const book = async (slug, author, status, extra = '') => (await run(`insert into public.books (title, slug, author_id, status, file_path, file_format ${extra ? ',' + extra.split('=')[0] : ''}) values ($1,$2,$3,$4,$5,$6 ${extra ? ',' + extra.split('=')[1] : ''}) returning id`, [slug, slug, author, status, `${AUTHOR}/${slug}.pdf`, 'pdf'])).rows[0].id
const PUB = await book('published-one', A1, 'published')
const DRAFT = await book('draft-one', A1, 'draft')
const PEND = await book('pending-one', A1, 'pending')
const REJ = await book('rejected-one', A1, 'rejected')
const OTHERS_DRAFT = await book('others-draft', A2, 'draft')
const PREMIUM = await book('premium-one', A1, 'published', 'is_premium=true')

// ---- helpers: act as a role inside a transaction that is always rolled back --------------------
async function as(who, fn) {
  const role = who === 'anon' ? 'anon' : who === 'service' ? 'service_role' : 'authenticated'
  await db.query('begin')
  try {
    await db.query(`set local role ${role}`)
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [['anon', 'service'].includes(who) ? '' : who])
    return await fn((sql, p) => db.query(sql, p))
  } finally { await db.query('rollback') }
}
const denied = async (promise, code = '42501') => { try { await promise } catch (e) { assert.equal(e.code, code, `expected SQLSTATE ${code}, got ${e.code}: ${e.message}`); return } assert.fail(`expected SQLSTATE ${code} but the statement succeeded`) }
let passed = 0
async function t(name, fn) { try { await fn(); passed++; console.log('ok  ', name) } catch (e) { process.exitCode = 1; console.log('FAIL', name, '\n    ', e.message.split('\n')[0]) } }

// ---- accounts ------------------------------------------------------------------------------------
await t('signing up creates a profile and a free subscription row', async () => {
  const p = (await run(`select p.role, p.status, s.plan, s.status as sub from public.profiles p join public.subscriptions s on s.user_id=p.id where p.id=$1`, [READER])).rows[0]
  assert.deepEqual(p, { role: 'reader', status: 'active', plan: 'free', sub: 'active' })
})
await t('a user cannot promote themselves or un-suspend (role/status guard)', async () => {
  await as(READER, async (q) => { await q(`update public.profiles set role='admin', status='active', full_name='Renamed' where id=$1`, [READER]); const r = (await q(`select role, status, full_name from public.profiles where id=$1`, [READER])).rows[0]; assert.deepEqual(r, { role: 'reader', status: 'active', full_name: 'Renamed' }) })
  await as(SUSP, async (q) => { await q(`update public.profiles set status='active' where id=$1`, [SUSP]); assert.equal((await q(`select status from public.profiles where id=$1`, [SUSP])).rows[0].status, 'suspended') })
})
await t('profiles are private: a reader sees only their own, an admin sees all', async () => {
  await as(READER, async (q) => assert.equal((await q(`select id from public.profiles`)).rowCount, 1))
  await as(ADMIN, async (q) => assert.equal((await q(`select id from public.profiles`)).rowCount, 6))
  await as(SUSP, async (q) => assert.equal((await q(`select id from public.profiles`)).rowCount, 1), 'a suspended admin is no admin')
  await as('anon', async (q) => assert.equal((await q(`select id from public.profiles`)).rowCount, 0))
})
await t('a user cannot update someone else\'s profile', async () => { await as(READER, async (q) => assert.equal((await q(`update public.profiles set full_name='x' where id=$1`, [AUTHOR])).rowCount, 0)) })

// ---- authors ---------------------------------------------------------------------------------------
await t('author rows are public, but verified/user_id cannot be self-set', async () => {
  await as('anon', async (q) => assert.equal((await q(`select id from public.authors`)).rowCount, 2))
  await as(READER, async (q) => { await q(`insert into public.authors (user_id, display_name, verified) values ($1,'Rita R', true)`, [READER]); assert.equal((await q(`select verified from public.authors where user_id=$1`, [READER])).rows[0].verified, false) })
  await as(AUTHOR, async (q) => { await q(`update public.authors set verified=true, user_id=$2 where user_id=$1`, [AUTHOR, READER]); const r = (await q(`select verified, user_id from public.authors where id=$1`, [A1])).rows[0]; assert.deepEqual(r, { verified: false, user_id: AUTHOR }) })
  await as(READER, async (q) => denied(q(`insert into public.authors (user_id, display_name) values ($1,'Imposter')`, [AUTHOR])))
})
await t('admin can verify an author', async () => { await as(ADMIN, async (q) => { await q(`update public.authors set verified=true where id=$1`, [A1]); assert.equal((await q(`select verified from public.authors where id=$1`, [A1])).rows[0].verified, true) }) })

// ---- books -----------------------------------------------------------------------------------------
await t('visibility: anon sees published only; other users cannot see drafts; owner sees own', async () => {
  await as('anon', async (q) => { const r = await q(`select slug from public.books order by slug`); assert.deepEqual(r.rows.map((x) => x.slug), ['premium-one', 'published-one']) })
  await as(AUTHOR2, async (q) => assert.equal((await q(`select id from public.books where id = any($1)`, [[DRAFT, PEND, REJ]])).rowCount, 0))
  await as(AUTHOR, async (q) => assert.equal((await q(`select id from public.books where id = any($1)`, [[DRAFT, PEND, REJ]])).rowCount, 3))
  await as(ADMIN, async (q) => assert.equal((await q(`select id from public.books`)).rowCount, 6))
})
await t('author cannot create a book as published/pending: it is forced to draft; files and counters are stripped', async () => {
  for (const st of ['published', 'pending']) await as(AUTHOR, async (q) => { await q(`insert into public.books (title, slug, author_id, status) values ('T','t-x',$1,$2)`, [A1, st]); assert.equal((await q(`select status from public.books where slug='t-x'`)).rows[0].status, 'draft') })
  await as(AUTHOR, async (q) => { await q(`insert into public.books (title, slug, author_id, status, file_path, file_format, cover_path, is_featured, view_count) values ('T','t-ok',$1,'draft','someone/else.pdf','pdf','x/y.png', true, 999)`, [A1]); const r = (await q(`select status, file_path, file_format, cover_path, is_featured, view_count from public.books where slug='t-ok'`)).rows[0]; assert.deepEqual(r, { status: 'draft', file_path: null, file_format: null, cover_path: null, is_featured: false, view_count: 0 }) })
  await as(AUTHOR, async (q) => denied(q(`insert into public.books (title, slug, author_id) values ('T','t-other',$1)`, [A2])))
})
await t('author can edit text of a draft, but not files, status, counters or ownership', async () => {
  await as(AUTHOR, async (q) => {
    await q(`update public.books set title='New title', file_path='victim/secret.pdf', cover_path='victim/c.png', file_format='epub', status='pending', is_featured=true, view_count=500, author_id=$2 where id=$1`, [DRAFT, A2])
    const r = (await q(`select title, file_path, cover_path, file_format, status, is_featured, view_count, author_id from public.books where id=$1`, [DRAFT])).rows[0]
    assert.deepEqual(r, { title: 'New title', file_path: `${AUTHOR}/draft-one.pdf`, cover_path: null, file_format: 'pdf', status: 'draft', is_featured: false, view_count: 0, author_id: A1 })
  })
})
await t('pending and published books are frozen for the author', async () => {
  await as(AUTHOR, async (q) => { assert.equal((await q(`update public.books set title='hack' where id=$1`, [PEND])).rowCount, 0); assert.equal((await q(`update public.books set title='hack' where id=$1`, [PUB])).rowCount, 0); assert.equal((await q(`update public.books set status='published' where id=$1`, [PEND])).rowCount, 0) })
})
await t('rejected book: author may fix it and send it back to draft, but not jump to pending/published', async () => {
  await as(AUTHOR, async (q) => { await q(`update public.books set status='pending' where id=$1`, [REJ]); assert.equal((await q(`select status from public.books where id=$1`, [REJ])).rows[0].status, 'rejected') })
  await as(AUTHOR, async (q) => { await q(`update public.books set status='published' where id=$1`, [REJ]); assert.equal((await q(`select status from public.books where id=$1`, [REJ])).rows[0].status, 'rejected') })
  await as(AUTHOR, async (q) => { await q(`update public.books set status='draft', description='fixed' where id=$1`, [REJ]); assert.equal((await q(`select status from public.books where id=$1`, [REJ])).rows[0].status, 'draft') })
})
await t('another author cannot edit or delete my books; I can delete only draft/rejected', async () => {
  await as(AUTHOR2, async (q) => { assert.equal((await q(`update public.books set title='x' where id=$1`, [DRAFT])).rowCount, 0); assert.equal((await q(`delete from public.books where id=$1`, [DRAFT])).rowCount, 0) })
  await as(AUTHOR, async (q) => { assert.equal((await q(`delete from public.books where id=$1`, [PUB])).rowCount, 0); assert.equal((await q(`delete from public.books where id=$1`, [PEND])).rowCount, 0); assert.equal((await q(`delete from public.books where id=$1`, [DRAFT])).rowCount, 1) })
})
await t('admin can feature, publish and edit any book; a suspended admin cannot', async () => {
  await as(ADMIN, async (q) => { await q(`update public.books set status='published', is_featured=true where id=$1`, [OTHERS_DRAFT]); assert.deepEqual((await q(`select status, is_featured from public.books where id=$1`, [OTHERS_DRAFT])).rows[0], { status: 'published', is_featured: true }) })
  await as(SUSP, async (q) => assert.equal((await q(`update public.books set is_featured=true where id=$1`, [PUB])).rowCount, 0))
})
await t('categories: public read, admin-only write', async () => {
  await as('anon', async (q) => assert.ok((await q(`select id from public.categories`)).rowCount >= 8))
  await as(READER, async (q) => denied(q(`insert into public.categories (name, slug) values ('Xy','xy')`)))
  await as(ADMIN, async (q) => { await q(`insert into public.categories (name, slug) values ('Xy','xy')`) })
})

// ---- personal library --------------------------------------------------------------------------------
await t('favourites / reading lists / progress: strictly your own rows', async () => {
  await run(`insert into public.favourites (user_id, book_id) values ($1,$2)`, [AUTHOR, PUB])
  await as(READER, async (q) => {
    await q(`insert into public.favourites (user_id, book_id) values ($1,$2)`, [READER, PUB]); await q(`insert into public.reading_progress (user_id, book_id, percent) values ($1,$2,10)`, [READER, PUB])
    assert.equal((await q(`select user_id from public.favourites`)).rowCount, 1)
    assert.equal((await q(`delete from public.favourites where user_id=$1`, [AUTHOR])).rowCount, 0)
    await q('savepoint a'); await denied(q(`insert into public.favourites (user_id, book_id) values ($1,$2)`, [AUTHOR, PREMIUM])); await q('rollback to savepoint a')
    await denied(q(`insert into public.reading_progress (user_id, book_id) values ($1,$2)`, [AUTHOR, PUB]))
  })
  await run(`delete from public.favourites where user_id=$1`, [AUTHOR])
})
await t('suspended users cannot add to their library', async () => { await run(`update public.profiles set status='suspended' where id=$1`, [READER]); try { await as(READER, async (q) => denied(q(`insert into public.favourites (user_id, book_id) values ($1,$2)`, [READER, PUB]))) } finally { await run(`update public.profiles set status='active' where id=$1`, [READER]) } })
await t('free plan stops at 20 saved books (favourites + reading list); a paid plan does not', async () => {
  const ids = (await run(`insert into public.books (title, slug, author_id, status, file_path, file_format) select 'B'||g, 'bulk-'||g, $1, 'published', 'f/'||g||'.pdf', 'pdf' from generate_series(1,25) g returning id`, [A1])).rows.map((r) => r.id)
  await run(`delete from public.favourites where user_id=$1`, [READER])
  await as(READER, async (q) => { for (let i = 0; i < 10; i++) await q(`insert into public.favourites (user_id, book_id) values ($1,$2)`, [READER, ids[i]]); for (let i = 10; i < 20; i++) await q(`insert into public.reading_lists (user_id, book_id) values ($1,$2)`, [READER, ids[i]]); await q('savepoint s'); await denied(q(`insert into public.favourites (user_id, book_id) values ($1,$2)`, [READER, ids[20]]), 'P0001') })
  await as(PAID, async (q) => { for (let i = 0; i < 25; i++) await q(`insert into public.favourites (user_id, book_id) values ($1,$2)`, [PAID, ids[i]]); assert.equal((await q(`select count(*)::int n from public.favourites`)).rows[0].n, 25) })
})

// ---- reviews -----------------------------------------------------------------------------------------
await t('reviews: public list shows first name only; only the author of a review can write it', async () => {
  await as(READER, async (q) => { await q(`insert into public.book_reviews (book_id, user_id, rating, body) values ($1,$2,5,'Great')`, [PUB, READER]); await denied(q(`insert into public.book_reviews (book_id, user_id, rating) values ($1,$2,1)`, [PUB, AUTHOR])) })
  await run(`insert into public.book_reviews (book_id, user_id, rating, body) values ($1,$2,5,'Great'), ($1,$3,4,'Fine')`, [PUB, READER, AUTHOR2])
  await as('anon', async (q) => { const r = (await q(`select * from public.book_review_list($1)`, [PUB])).rows; assert.equal(r.length, 2); assert.ok(r.every((x) => ['Rita', 'Asha'].includes(x.reviewer_name) && !('user_id' in x))) })
  await as(AUTHOR2, async (q) => { assert.equal((await q(`update public.book_reviews set body='edited' where user_id=$1`, [READER])).rowCount, 0); assert.equal((await q(`delete from public.book_reviews where user_id=$1`, [READER])).rowCount, 0) })
  await as(ADMIN, async (q) => assert.equal((await q(`delete from public.book_reviews where user_id=$1`, [READER])).rowCount, 1))
})

// ---- money -------------------------------------------------------------------------------------------
await t('subscriptions and payments are read-only for users; no client can grant itself a plan', async () => {
  await as(READER, async (q) => { assert.equal((await q(`update public.subscriptions set plan='premium', status='active' where user_id=$1`, [READER])).rowCount, 0); assert.equal((await q(`delete from public.subscriptions where user_id=$1`, [READER])).rowCount, 0); await denied(q(`insert into public.payments (user_id, amount_cents, currency, status, stripe_invoice_id) values ($1,0,'usd','paid','in_fake')`, [READER])) })
  assert.equal((await run(`select plan from public.subscriptions where user_id=$1`, [READER])).rows[0].plan, 'free')
  await as(READER, async (q) => assert.equal((await q(`select user_id from public.subscriptions`)).rowCount, 1))
  await as(ADMIN, async (q) => assert.equal((await q(`select user_id from public.subscriptions`)).rowCount, 6))
})
await t('the service role (the Express server) can write subscriptions and payments', async () => {
  await as('service', async (q) => { await q(`update public.subscriptions set plan='premium' where user_id=$1`, [READER]); await q(`insert into public.payments (user_id, amount_cents, currency, status, stripe_invoice_id) values ($1,999,'usd','paid','in_real')`, [READER]) })
})

// ---- submissions -------------------------------------------------------------------------------------
await t('submissions: need rights_confirmed, own book, pending status; readable by owner and admin only', async () => {
  await as(AUTHOR, async (q) => { await q('savepoint a'); await denied(q(`insert into public.book_submissions (book_id, author_id, rights_confirmed) values ($1,$2,false)`, [PUB, A1])); await q('rollback to savepoint a'); await q('savepoint b'); await denied(q(`insert into public.book_submissions (book_id, author_id, rights_confirmed) values ($1,$2,true)`, [OTHERS_DRAFT, A2])); await q('rollback to savepoint b'); await denied(q(`insert into public.book_submissions (book_id, author_id, rights_confirmed, status) values ($1,$2,true,'approved')`, [PUB, A1])) })
  await run(`insert into public.book_submissions (book_id, author_id, rights_confirmed) values ($1,$2,true)`, [PEND, A1])
  await as(AUTHOR, async (q) => assert.equal((await q(`select id from public.book_submissions`)).rowCount, 1))
  await as(AUTHOR2, async (q) => assert.equal((await q(`select id from public.book_submissions`)).rowCount, 0))
  await as(AUTHOR, async (q) => assert.equal((await q(`update public.book_submissions set status='approved'`)).rowCount, 0))
  await as(ADMIN, async (q) => assert.equal((await q(`update public.book_submissions set status='approved' returning id`)).rowCount, 1))
})

// ---- notifications / forms / rpc -----------------------------------------------------------------------
await t('notifications: nobody but an admin can create them; users read and mark only their own', async () => {
  await as(READER, async (q) => denied(q(`insert into public.notifications (user_id, title) values ($1,'spoof')`, [READER])))
  await as(ADMIN, async (q) => { await q(`insert into public.notifications (user_id, title) values ($1,'hello')`, [READER]) })
  await run(`insert into public.notifications (user_id, title) values ($1,'x'), ($2,'hello')`, [READER, AUTHOR])
  await as(READER, async (q) => { assert.equal((await q(`select id from public.notifications`)).rowCount, 1); assert.equal((await q(`update public.notifications set read=true where user_id=$1`, [AUTHOR])).rowCount, 0); assert.equal((await q(`update public.notifications set read=true where user_id=$1`, [READER])).rowCount, 1) })
})
await t('contact, newsletter and copyright tables: no direct client access (server only); admin can read', async () => {
  for (const who of ['anon', READER]) await as(who, async (q) => { await q('savepoint a'); await denied(q(`insert into public.contact_messages (name,email,message) values ('Ann','ann@b.co','hello hello')`)); await q('rollback to savepoint a'); await q('savepoint b'); await denied(q(`insert into public.newsletter_subscribers (email) values ('ann@b.co')`)); await q('rollback to savepoint b'); await q('savepoint c'); await denied(q(`insert into public.copyright_reports (book_id, reporter_name, reporter_email, details) values ($1,'a','a@b.co','twenty characters long!!')`, [PUB])); await q('rollback to savepoint c') })
  await run(`insert into public.contact_messages (name,email,message) values ('Ann','ann@b.co','hello hello')`)
  await as(READER, async (q) => assert.equal((await q(`select id from public.contact_messages`)).rowCount, 0))
  await as(ADMIN, async (q) => assert.equal((await q(`select id from public.contact_messages`)).rowCount, 1))
})
await t('view counter RPC is server-only; search suggestions work for anon and show published only', async () => {
  await as('anon', async (q) => denied(q(`select public.increment_book_views($1)`, [PUB])))
  await as(READER, async (q) => denied(q(`select public.increment_book_views($1)`, [PUB])))
  await as('service', async (q) => { await q(`select public.increment_book_views($1)`, [PUB]); assert.equal((await q(`select view_count from public.books where id=$1`, [PUB])).rows[0].view_count, 1) })
  await as('anon', async (q) => { const r = (await q(`select slug from public.suggest_books('published')`)).rows; assert.deepEqual(r.map((x) => x.slug), ['published-one']) })
})

// ---- storage -------------------------------------------------------------------------------------------
await t('storage: private book-files bucket, and clients cannot upload covers or book files at all', async () => {
  assert.equal((await run(`select public from storage.buckets where id='book-files'`)).rows[0].public, false)
  assert.equal((await run(`select public from storage.buckets where id='covers'`)).rows[0].public, true)
  for (const b of ['covers', 'book-files']) await as(AUTHOR, async (q) => denied(q(`insert into storage.objects (bucket_id, name) values ($1, $2)`, [b, `${AUTHOR}/f.bin`])))
})
await t('storage: avatars only inside your own folder', async () => {
  await as(READER, async (q) => { await q(`insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [`${READER}/a.png`]); await q('savepoint s'); await denied(q(`insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [`${AUTHOR}/a.png`])) })
})
await t('storage: book-files readable by owner and admin only; covers and avatars public', async () => {
  await run(`insert into storage.objects (bucket_id, name) values ('book-files', $1), ('covers', $2), ('avatars', $3)`, [`${AUTHOR}/b.pdf`, `${AUTHOR}/c.png`, `${AUTHOR}/a.png`])
  await as(AUTHOR, async (q) => assert.equal((await q(`select 1 from storage.objects where bucket_id='book-files'`)).rowCount, 1))
  await as(READER, async (q) => assert.equal((await q(`select 1 from storage.objects where bucket_id='book-files'`)).rowCount, 0))
  await as('anon', async (q) => { assert.equal((await q(`select 1 from storage.objects where bucket_id='book-files'`)).rowCount, 0); assert.equal((await q(`select 1 from storage.objects where bucket_id in ('covers','avatars')`)).rowCount, 2) })
  await as(ADMIN, async (q) => assert.equal((await q(`select 1 from storage.objects where bucket_id='book-files'`)).rowCount, 1))
  await as(AUTHOR2, async (q) => assert.equal((await q(`delete from storage.objects where bucket_id='book-files'`)).rowCount, 0))
  await as(AUTHOR, async (q) => assert.equal((await q(`delete from storage.objects where bucket_id='book-files'`)).rowCount, 1))
})

// ---- plan cards (05_plans.sql) ------------------------------------------------------------------------
await t('plan cards: three seeded rows, and running 05_plans.sql again changes nothing', async () => {
  const before = (await run(`select plan, name, features from public.plan_settings order by plan`)).rows
  assert.deepEqual(before.map((r) => r.plan), ['free', 'premium', 'standard'])
  await run(fs.readFileSync(path.join(SQL, '05_plans.sql'), 'utf8'))
  assert.deepEqual((await run(`select plan, name, features from public.plan_settings order by plan`)).rows, before)
})
await t('plan cards: anyone can read them, nobody can write from the browser (admins included)', async () => {
  for (const who of ['anon', READER, AUTHOR, ADMIN]) await as(who, async (q) => assert.equal((await q(`select plan from public.plan_settings`)).rowCount, 3))
  for (const who of ['anon', READER, ADMIN]) {
    await as(who, async (q) => denied(q(`update public.plan_settings set name='Hacked' where plan='standard'`)))
    await as(who, async (q) => denied(q(`insert into public.plan_settings (plan, name) values ('standard','dup')`)))
    await as(who, async (q) => denied(q(`delete from public.plan_settings`)))
  }
})
await t('plan cards: the server (service role) can edit them', async () => {
  await as('service', async (q) => { await q(`update public.plan_settings set name='Standard Plus', features=array['One','Two','Three'], is_visible=false where plan='standard'`); const r = (await q(`select name, is_visible, cardinality(features) as n from public.plan_settings where plan='standard'`)).rows[0]; assert.deepEqual(r, { name: 'Standard Plus', is_visible: false, n: 3 }) })
})
await t('plan cards: the database refuses a hidden Free plan, bad plan ids and oversized text', async () => {
  await as('service', async (q) => denied(q(`update public.plan_settings set is_visible=false where plan='free'`), '23514'))
  await as('service', async (q) => denied(q(`insert into public.plan_settings (plan, name) values ('gold','Gold')`), '23514'))
  await as('service', async (q) => denied(q(`update public.plan_settings set name='x' where plan='free'`), '23514'))
  await as('service', async (q) => denied(q(`update public.plan_settings set blurb=$1 where plan='free'`, ['y'.repeat(121)]), '23514'))
  await as('service', async (q) => denied(q(`update public.plan_settings set features=$1 where plan='free'`, [Array.from({ length: 9 }, (_, i) => `f${i}`)]), '23514'))
})
await t('stored prices: the server can save price ids; browsers cannot change them', async () => {
  await as('service', async (q) => { await q(`update public.plan_settings set stripe_price_ids=array['price_a','price_b'] where plan='standard'`); assert.deepEqual((await q(`select stripe_price_ids from public.plan_settings where plan='standard'`)).rows[0].stripe_price_ids, ['price_a', 'price_b']) })
  for (const who of ['anon', READER, ADMIN]) await as(who, async (q) => denied(q(`update public.plan_settings set stripe_price_ids=array['x'] where plan='standard'`)))
})
await t('manual plans: manual_grant defaults to false; the server can set it; readers cannot change their own subscription', async () => {
  await as('service', async (q) => {
    await q(`update public.subscriptions set plan='premium', manual_grant=true, current_period_end=null where user_id=$1`, [READER])
    const r = (await q(`select plan, manual_grant from public.subscriptions where user_id=$1`, [READER])).rows[0]
    assert.equal(r.plan, 'premium'); assert.equal(r.manual_grant, true)
    await q(`update public.subscriptions set plan='free', manual_grant=false where user_id=$1`, [READER])
  })
  await as(READER, async (q) => { let n = 0; try { n = (await q(`update public.subscriptions set plan='premium', manual_grant=true where user_id=$1`, [READER])).rowCount } catch (e) { assert.equal(e.code, '42501') } assert.equal(n, 0) })
  assert.equal((await run(`select plan from public.subscriptions where user_id=$1`, [READER])).rows[0].plan, 'free')
})

console.log(`\n${passed} passed`)
await db.end(); cleanup()
