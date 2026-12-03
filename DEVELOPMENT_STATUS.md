# BookNest: Development Status

_Last updated: 2026-11-30_

## Completed
- [x] Phase 1: Architecture, folder structure, env vars, API plan (`ARCHITECTURE.md`)
- [x] Phase 2: Design direction and palette tokens (editorial bookshelf look, light + dark)
- [x] Database SQL: 15 tables, indexes, constraints, triggers, RLS, storage buckets/policies, sample categories (`supabase/01..04`)
- [x] Phase 3: Vite + React 19 + TypeScript + Tailwind v4 client, router with lazy-loaded pages, theme toggle, floating pill navbar, mobile menu, footer, skeletons, empty/error states
- [x] Public pages built: Home, Explore, Free Books, Premium Books, Categories, Authors, Book details, About, 404
- [x] Phase 4 (read side): Supabase client, book queries, real-time search (debounced, title + author), search suggestions (RPC `suggest_books`), category/language/sort filters, pagination
- [x] `.env.example` for client and server, root `.gitignore`
- [x] Phase 5: Auth: `AuthProvider` (session + profile), register with email verification and resend, login, logout, forgot/reset password, `RequireAuth` / `RedirectIfAuthed` guards, account page (name, profile photo upload to `avatars` bucket, change password), navbar account menu, suspended accounts signed out

- [x] Phase 4 (write side): favourites and reading-list toggles (free-plan 20-book limit message surfaces from the DB trigger), star ratings + reviews (create/update/delete, public list via `book_review_list` SQL function, first name only), recently-viewed logging into `book_views`. Files: `src/lib/library.ts`, `src/components/books/{BookActions,Reviews}.tsx`

- [x] Phase 6 (server half): Express 5 + TypeScript API in `server/`. Env validated with zod (fails fast, never prints values). Helmet, strict CORS, rate limits (general, forms, uploads, reads, submissions), safe error handler (no stack traces; 400/401/403/404/413/500 shapes).
  - Auth middleware verifies the Supabase JWT and loads the role from `profiles` (never from the client); suspended users blocked.
  - `POST /api/books/:id/cover` and `/file`: author-only, draft/rejected books only, size limits (2 MB / 50 MB), real file-type check by magic bytes (JPG/PNG/WebP, PDF, EPUB), random file names in `<uid>/` folder.
  - `GET /api/books/:id/read-url`: signed URL (1 h) after checking published status, ownership/admin, and plan for premium books.
  - `POST /api/books/:id/view`: records view, popularity counted once per reader per 6 h.
  - `POST /api/submissions`: requires ownership, rights confirmation, an uploaded file and description; atomic draft to pending; notifies admins.
  - `POST /api/contact`, `/newsletter`, `/copyright-report`: zod-validated, rate limited, honeypot field.
  - Files: `server/src/{app,index}.ts`, `config/env.ts`, `lib/{errors,fileSignature}.ts`, `middleware/{auth,rateLimit,upload,errorHandler}.ts`, `services/{supabase,entitlements}.ts`, `routes/{books,public,submissions}.ts`

- [x] Phase 6 (client half): `src/lib/api.ts` (Express API client with Supabase token, safe error messages), Contact page + route, newsletter section on Home, "Report a copyright concern" form on the book page (links the report to the account when signed in), hidden honeypot field on all three forms, Contact link in navbar and footer. Files: `src/lib/api.ts`, `src/components/{NewsletterSection.tsx,ui/Honeypot.tsx,books/ReportCopyright.tsx}`, `src/pages/Contact.tsx`
- [x] First-run fix: with no `client/.env`, requests now fail instantly so the "Connect Supabase" notice shows in ~0.4 s (it took ~7 s because the library retried a bogus address)

- [x] Phase 7: E-book reader at `/read/:slug` (signed-in only). Fetches a 1-hour signed URL from `GET /api/books/:id/read-url` (server checks published status, ownership/admin, plan for premium books); a premium book without a plan shows a "plan needed" page instead of the reader.
  - PDF (`pdfjs-dist`): canvas rendering fit-to-width, prev/next, go-to-page box, arrow/PageUp/PageDown keys, zoom 60-300%, sharp on high-DPI screens
  - EPUB (`epubjs`): paginated two-page spread on wide screens, next/prev, text size 80-220%, light/dark colours inside the book, chapter name and real % progress. Book scripts never run
  - Both: bookmarks (add/remove/jump, shown in a side panel), full screen, progress bar, resume from last place, progress + bookmarks saved to `reading_progress` (debounced 1.5 s, also saved when the tab is hidden or the reader closes; opening without reading does not rewrite it), "Read now" button on book page
  - Each reader is a separate lazy chunk, so the main bundle did not grow
  - Files: `src/lib/progress.ts`, `src/components/reader/{ReaderChrome,PdfReader,EpubReader}.tsx`, `src/components/reader/types.ts`, `src/pages/Reader.tsx`
- [x] Security: `epubjs` pulled in a vulnerable `@xmldom/xmldom` (high severity). Pinned to the patched 0.8.15 with an npm `overrides` entry in `client/package.json`. `npm audit` now reports 0 vulnerabilities, and EPUB parsing was re-tested after the change
- [x] Removed console noise: "not favourited yet" / "no saved place yet" lookups no longer produce failed (406) requests

- [x] Phase 8: Author tools + user dashboard (sidebar layout on desktop, scrolling pills on phones), all under `/dashboard` and sign-in only:
  - Overview: welcome, stats (books read, in progress, saved, uploaded), Continue reading with progress bars, Recently viewed
  - My library (reading list), Favourites (remove buttons), Reading history (progress, "Finished" label)
  - Author profile: create/edit name and bio, verified badge status; creating it jumps straight to "New book"
  - My books: Uploaded (draft / awaiting review / needs changes) and Published sections, status badges, reviewer's rejection note, delete with confirmation (also removes the stored files), "Fix & resubmit" for rejected books
  - Book form: title, description, category, language, date, pages, free/premium + optional price, license + copyright notice; cover upload and PDF/EPUB upload (type and size checked in the browser first, then by the server), submit-for-approval checklist with the required rights-confirmation checkbox; latest edits are saved before submitting; pending/published books are read-only
  - Navbar: Dashboard link in account menu and mobile menu; login now lands on the dashboard
  - Files: `src/lib/{dashboard,authoring}.ts`, `src/components/dashboard/{DashboardLayout,Shelf}.tsx`, `src/components/books/StatusBadge.tsx`, `src/pages/dashboard/{Overview,ShelfPage,MyBooks,AuthorProfilePage,BookForm}.tsx` (App, Navbar, RequireAuth, BookCard, books.ts updated)
- [x] Layout bugs found by the mobile tests and fixed: dashboard page scrolled sideways on phones (grid column grew to fit the pill row), My books rows and the book form overflowed (long text, long select options), placeholder cover title was clipped in small covers

- [x] Phase 9: Admin dashboard. Server: `server/src/routes/admin.ts` mounted at `/api/admin`, every route behind `requireAuth` + `requireRole('admin')` (role read from the `profiles` table on each request). Client: `/admin/*` (sidebar layout, `RequireAdmin` is a UI-only gate), `/notifications` page.
  - Overview stats (pending reviews, open reports, published books, users, authors, paid subscriptions)
  - Review queue: approve (needs a file, sets published date, notifies author) or reject (note of at least 5 characters required, notifies author); compare-and-set so two admins cannot both decide; shows whether the author confirmed publishing rights
  - All books: search + status filter, feature/unfeature, archive/restore, delete with confirmation (also removes cover and book file from storage); admins can upload a cover/file to any book through the existing upload endpoints
  - Categories: add, rename, delete (books stay, become uncategorised); duplicate name gives a clear error
  - Copyright reports: start review, resolve, dismiss, take down (archives the book at once and notifies the author; files kept as evidence)
  - Users: search, role change, suspend/reactivate; an admin cannot change or suspend their own account (server enforces it)
  - Authors: verify / remove verification. Subscriptions: read-only list (plans change only via Stripe in Phase 10)
  - Notifications page for every signed-in user (mark one / all as read); Navbar gets Admin (admins only) + Notifications links
  - Files: `server/src/lib/slug.ts`, `server/src/routes/admin.ts`, `client/src/lib/admin.ts`, `client/src/app/RequireAdmin.tsx`, `client/src/components/admin/{AdminLayout,parts}.tsx`, `client/src/pages/admin/*.tsx`, `client/src/pages/Notifications.tsx` (App, Navbar, server app.ts and routes/books.ts updated)

- [x] Phase 10: Stripe payments, TEST MODE ONLY (the server refuses any key that is not `sk_test_`/`rk_test_`). Nothing is faked: without keys, checkout answers "Payments are not configured yet" and the plans page shows "Not available yet".
  - Server: `services/stripe.ts`, `routes/billing.ts` (`GET /api/billing/plans` real prices read from Stripe, `POST /checkout`, `POST /portal`), `routes/stripeWebhook.ts` (`POST /api/stripe/webhook`, mounted with `express.raw()` BEFORE `express.json()`, signature verified)
  - The plan is chosen by the server from the plan NAME (the client never sends a price id); a user who already pays gets 409 and is sent to the billing portal (change / cancel / card / invoices there)
  - Webhook events handled: `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.paid`, `invoice.payment_failed`. Subscriptions are upserted on `user_id`, payments on the unique `stripe_invoice_id`, so Stripe retries are safe. An unknown price id never grants a paid plan. Our DB errors return 500 so Stripe retries
  - Access: `entitlements.ts` already reads the synced row (canceled, unpaid or expired period = free)
  - Client: `/plans` page (Free / Standard / Premium, test-mode banner with the Stripe test card), "Plan and billing" card in Account (current plan, renew/end date, failed-payment warning, Manage billing, auto-refresh after returning from checkout while the webhook lands), "View plans" button when a premium book is denied, footer link
  - Files: `server/src/services/stripe.ts`, `server/src/routes/{billing,stripeWebhook}.ts`, `client/src/lib/billing.ts`, `client/src/pages/Plans.tsx` (Account, Reader, Footer, App, server app.ts updated; `stripe` package added, 0 audit vulnerabilities)

- [x] Phase 11: Security review, committed tests, bundle splitting.
  - Findings that were FIXED (all found by reading the SQL and then proven with the real-database test):
    1. HIGH: an author could call the database API directly and set a book to `pending`, skipping the rights confirmation and file checks. Now only the server can submit; authors may only send a rejected book back to `draft`, and inserts are always forced to `draft`
    2. HIGH: an author could set `file_path` / `cover_path` to any path (e.g. someone else's private file, which the server would then sign). Files and covers are now written by the server only; the guard trigger resets those columns for clients
    3. HIGH: clients could upload files straight into the `covers` / `book-files` buckets, skipping the server's real-file-type check. The client insert/update storage policies were removed (avatars stay direct, own folder only, 1 MB images)
    4. MEDIUM: a pending book could still be edited by its author, so what an admin reviewed might differ from what they approved. Pending and published books are now frozen for authors
    5. MEDIUM: the admin could approve a book with no recorded rights confirmation, or publish any book through the books PATCH route. Approve now needs a `rights_confirmed` submission; PATCH `published` only restores an ARCHIVED book
    6. LOW: `increment_book_views` relied on platform default privileges for `service_role`; the grant is now explicit
    7. LOW: the Stripe webhook sat behind the general rate limiter; it is now mounted before it (signature check is its protection)
  - Reviewed and found fine: secrets (no service key / Stripe key / webhook secret in client code or `.env.example` values), `.env` ignored, no `innerHTML`/`eval`, search text is stripped of filter characters (client and admin), CORS limited to `CLIENT_ORIGIN`, helmet, JSON limit 20 kB, per-route rate limits, role read from the database on every request, `npm audit` 0 for client and server
  - Tests now in the project (run them with the commands below): `server/test/*.mts` (file signatures 5, admin API 32, Stripe 21), `server/test/db/rls.test.mjs` (31, REAL PostgreSQL), `e2e/` (browser, 176)
  - Client bundle split: app code ~36 kB, `vendor-react` 314 kB, `vendor-supabase` 217 kB; the PDF (448 kB) and EPUB (352 kB) readers stay lazy; the over-500 kB warning is gone

- [x] Phase 12: Documentation and deployment files. `README.md`, `docs/SUPABASE_SETUP.md`, `docs/STRIPE_SETUP.md`, `docs/DEPLOYMENT.md`, `docs/TESTING.md` (automated suites + manual checklists for what stand-ins cannot prove), `render.yaml`, `client/vercel.json` (SPA rewrite, caching, security headers with a Content-Security-Policy), `ARCHITECTURE.md` refreshed to the real routes and folders
  - Small fixes found while documenting: the inline theme script moved to `client/public/theme-init.js` (a strict CSP forbids inline scripts); `CLIENT_ORIGIN` validation now accepts several comma-separated origins like the CORS code already did; unused `SUPABASE_ANON_KEY` removed from `server/.env.example`
  - The browser tests now run under the SAME CSP as production (`e2e/tests/csp.js` reads `client/vercel.json`); the reader (PDF worker, EPUB iframe), fonts, images and API calls all work under it. Production server build (`npm run build`, `node dist/index.js`) was started and `/api/health`, CORS (unknown origin gets no header) and Helmet headers were checked by hand

## Pending
- [ ] Not built: EPUB table-of-contents list; admin editing of a published book's full text (only feature/archive/restore/delete in the UI); "priority support" for Premium; Premium differing from Standard; refunds (`charge.refunded` is not handled)

## Verification status (Phase 11, real PostgreSQL)
- 31 of 31 PASSED in `server/test/db/rls.test.mjs` (27 core + 4 for the plan cards). It starts a throw-away PostgreSQL 16, creates minimal stand-ins for Supabase's `auth` and `storage` schemas, loads `supabase/01..05` EXACTLY as written, then acts as anon, reader, author, other author, admin, suspended admin, paid user and the service role. Covered: signup trigger, role/status guard, private profiles, author self-verification, draft/pending/published visibility, forced draft on insert, file/cover/status/counter/ownership guards, frozen pending books, rejected -> draft only, delete rules, admin vs suspended admin, categories, own-rows-only library tables, 20-book free limit (and paid is unlimited), suspended users, reviews (first-name-only RPC), subscriptions and payments read-only for users, submissions (rights flag, own book, status), notifications, contact/newsletter/copyright tables closed to clients, server-only view counter, storage rules (private `book-files`, no client uploads to covers or book files, avatars own folder, owner/admin read)
- This is real SQL behaviour, so it closes the biggest earlier gap. It is still NOT Supabase itself: real GoTrue auth, the real Storage API (signed URLs, MIME limits, upload size limits), `supabase-js` against a live project and Supabase's own default privileges are not covered. Run the SQL files in a real project and repeat the manual checks in the testing checklist (Phase 12)
- Server integration tests (admin 24, Stripe 19, file signatures 5) and browser tests (reader 33, author 43, admin 40, billing 22) all pass from the committed files

## Verification status (Phase 10 payments, server + browser)
- Server: 19 of 19 checks PASSED against the real Express app. Webhook events are signed with the real Stripe SDK helper (`generateTestHeaderString`), so signature checking is exercised for real: missing / wrong secret / tampered body are all 400 and write nothing. Also: checkout needs login, unknown plan 400, a client-supplied price is ignored (our price id is sent), customer created once and reused, user id + plan sent as metadata, return URLs correct, already-subscribed 409 with no new Stripe session, portal 400 without a billing account; plan/status/period end synced, replays harmless, unknown price stays free, cancel-at-period-end and unpaid -> past_due, deleted -> free, customer-id fallback, strangers ignored, checkout.session.completed syncs, invoices recorded once (retry-safe) and failed ones marked failed, expired period -> free access
- Browser: 22 of 22 checks PASSED (prices from the API, test banner, login prompt, checkout call body and token, redirect to checkout, cancelled notice, unconfigured plan disabled, server error shown, subscriber sees Manage billing not a second checkout, portal redirect, renew / ends / canceled / expired / past_due states, auto-update after payment, 375 px no overflow, no console errors). Phase 8 (43), Phase 9 (40) and reader (33) harnesses re-run: all pass
- NOT verified: NO real Stripe call has been made. Stripe's network calls are replaced inside the tests, so these have never run against Stripe: customer / checkout / portal creation, price lookup, the real webhook delivery, and the real shape of events in your API version. To check: add test keys, run `stripe listen --forward-to localhost:4000/api/stripe/webhook`, subscribe with card 4242 4242 4242 4242
- Known limits: Standard and Premium unlock the same books (the schema has no per-book tier), and "priority support" for Premium is NOT implemented, so the plans page does not promise it; the Stripe billing portal must be enabled in the Stripe dashboard (Settings -> Billing -> Customer portal) and allowed to change plans if you want upgrades there; no refunds UI (refund in Stripe; `payments.status = 'refunded'` is not synced yet because `charge.refunded` is not handled)

## Verification status (Phase 9 admin, server + browser)
- Server: 22 of 22 integration checks PASSED. They run the REAL Express app (`createApp()`) against a small in-memory mock of the Supabase HTTP API: no token / bad token 401; reader, author and suspended admin 403 on every admin route; stats counts; review queue; reject without a note 400; bad ids 400; approve without a file 400 and the book stays pending; approve sets status, published date, submission status, reviewer and notifies the author; second decision 409; reject stores the note; admin cannot demote or suspend self; role change, invalid role, empty body, unknown user; page size over 100 rejected; search text cannot inject extra filters; category create / invalid name; takedown archives the book, notifies the author and resolves the report; book delete removes cover and file from storage; new books get unique slugs; unknown routes do not leak internals
- Browser (Chromium, mocked Supabase + API): 40 of 40 checks PASSED. A reader gets "Admins only" and makes zero admin API calls; admin flows for the queue (reject requires a note, nothing is sent when empty, approve), books (filter is sent to the server, feature, restore, delete needs a second click), categories (add, duplicate error, rename, delete), reports (takedown needs confirmation and sends `takedown: true`), users (own row locked, role change, suspend), authors, subscriptions, a 403 from the API shows an error state, notifications (mark read); every admin request carries the bearer token; no unexpected console errors; no sideways scrolling at 375 px on any admin page
- NOT verified: against a real Supabase project (RLS, triggers and storage are mocked; the real `auth.admin.getUserById` email lookup is mocked); screen readers
- Known limits: admins cannot edit the text of a published book except title, description and category through the API (the UI only offers feature / archive / restore / delete); no admin UI to create a book on behalf of an author (the API route exists); users list does an email lookup per row (fine for 15 rows per page)

## Verification status (Phase 8 dashboard + author flow, Chromium with mocked Supabase + API)
- 43 of 43 automated browser checks PASSED (ran twice): signed-out redirect; stats numbers; continue reading; favourites remove sends the right DELETE; history; My books statuses and rejection note; delete confirmation; new-book validation (nothing is sent when invalid); draft insert has the right fields (status draft, author id, price in cents, URL-safe slug); cover and PDF uploads are multipart + authenticated and send the real file (checked inside the page: field `file` only, original name, full size); wrong type and over-50 MB files are stopped before upload; submit disabled until a file exists AND the rights box is ticked; edits saved BEFORE the submission call; submission body is `{bookId, rightsConfirmed: true}`; pending/published books are read-only; unknown id shows not-found; author profile creation; no console errors; no sideways scrolling at 390 px on the dashboard, history, My books and edit pages
- The reader harness (33 checks) was re-run afterwards: still 33/33, so nothing regressed
- NOT verified: against a real Supabase project (all of RLS, the guard triggers, the free-plan library limit, storage policies and the real server are mocked in these browser tests); the server-side submission checks were only tested with dummy env earlier; screen readers
- Known limits: authors cannot edit a book's details once it is pending or published (needs a server route plus a re-review rule, planned with the admin work); the author profile has no photo upload; "Reading progress" stat is shown as an in-progress count

## Verification status (reader, Chromium with mocked Supabase + API)
- 33 of 33 automated browser checks PASSED, using a real 6-page PDF and a real 3-chapter EPUB: opening, page counts, real text on the PDF canvas, next/prev/keyboard/go-to-page, zoom, text size, bookmarks (add, list, jump, restore), saved progress payload (location, percent, bookmarks, user id), debounced saving, resume for both formats, no rewrite when nothing was read, plan-needed screen, mobile (390 px) with no overflow and all controls on screen, dark mode inside the EPUB frame, full screen enter/exit, no console errors
- The server file-type checker also accepts those same real files
- Known harmless message: Chromium logs "unload is not allowed" from inside epubjs (library internals). Not filtered in the app
- NOT verified: against a real Supabase project (the signed URL, RLS on `reading_progress`, and the plan check on the server were mocked in these browser tests); very large books (50 MB) and scanned/image-only PDFs; screen-reader behaviour. These browser tests are now committed in `e2e/`

## Verification status (server)
- `npm run typecheck` in `server/`: PASSED
- Run for real against dummy env (no database): health OK; unknown route 404; protected routes without token 401; contact validation 400 with field messages; bad JSON 400; oversized body 413 (a 500 bug found here and fixed); CORS allows only `CLIENT_ORIGIN`; Helmet and rate-limit headers present
- File-signature checks (JPG/PNG/WebP/PDF/EPUB accepted; exe, HTML, mismatched types rejected): 11 assertions PASSED
- NOT tested: anything touching Supabase (uploads, signed URLs, submissions, form inserts, role checks), because there is no Supabase project connected yet

## Verification status (browser smoke test, Chromium, desktop 1280 and mobile 390 wide)
- Home, Contact, Login, Explore and the 404 page all open, show the right heading, and have NO horizontal overflow on mobile
- Dark mode toggle applies the dark theme
- Screenshots of Home and Contact looked correct (layout, pill nav, forms)
- With no Supabase configured the pages show the "Connect Supabase" notice
- Not checked: pages with real data (no database), form submissions end to end, keyboard and screen-reader behaviour. Web fonts could not load in the test sandbox, so the fallback serif was shown

## Verification status (client)
- `npm run build` (tsc + vite build) in `client/`: PASSED
- `npm run lint` in `client/`: 0 errors, 5 minor React-compiler style warnings (setState inside effects, `Date` in Footer). Not blocking
- NOT done: SQL has not been run against a real Supabase project; pages have not been opened in a browser; no automated tests yet
- Main JS is now split into app (~36 kB) + `vendor-react` + `vendor-supabase` chunks (done in Phase 11)

## Current errors
None known. Without `client/.env` the app shows a "Connect Supabase" notice instead of data.

## Files created
- Docs: `ARCHITECTURE.md`, `DEVELOPMENT_STATUS.md`, `.gitignore`
- SQL: `supabase/01_schema.sql`, `02_policies.sql`, `03_storage.sql`, `04_seed.sql`
- Client config: `client/vite.config.ts`, `client/index.html`, `client/.env.example`, `client/public/favicon.svg`
- Auth files: `src/app/{auth-context.ts,AuthProvider.tsx,RequireAuth.tsx}`, `src/lib/{validators,authErrors}.ts`, `src/components/ui/Form.tsx`, `src/components/layout/AuthShell.tsx`, `src/pages/auth/{Login,Register,ForgotPassword,ResetPassword}.tsx`, `src/pages/Account.tsx` (Navbar and App updated)
- Client source: `src/main.tsx`, `src/App.tsx`, `src/index.css`, `src/app/ThemeProvider.tsx`, `src/lib/{supabase,types,books,useAsync}.ts`,
  `src/components/layout/{Navbar,Footer,Layout}.tsx`, `src/components/ui/{States,Pagination}.tsx`, `src/components/books/{BookCard,SearchBar}.tsx`,
  `src/pages/{Home,Explore,Categories,Authors,BookDetails,About,NotFound}.tsx`
- Server: `server/.env.example` only (server code starts in Phase 6)

## How to run what exists
1. Create a Supabase project, run `supabase/01..04` in the SQL editor in order
2. In Supabase -> Authentication -> URL Configuration: set Site URL to `http://localhost:5173` and add `http://localhost:5173/login` and `http://localhost:5173/reset-password` to Redirect URLs. Keep "Confirm email" enabled (Authentication -> Providers -> Email)
3. `cd client && cp .env.example .env`, fill in the URL and anon key
4. `npm install && npm run dev`

## How to run the tests
- Server: `cd server && npm test` (file signatures, admin API, Stripe; no database or network needed)
- Real database: `cd server && npm run test:db` (needs PostgreSQL 16 server binaries; set `PG_BIN` if not in `/usr/lib/postgresql/16/bin`; it uses a temporary data directory and port 54400)
- Browser: `cd e2e && npm install && npm test` (needs Python 3 and a Chromium that Playwright can launch; it builds the client with fake backend URLs itself)
- Client: `cd client && npx tsc -b && npm run lint && npm run build`

## Next step
The project is feature-complete for the 12 phases. Before real users: follow `docs/DEPLOYMENT.md`, then tick every box in `docs/TESTING.md` against a REAL Supabase project and a REAL Stripe test account (nothing in this repository has run against either yet), and have the legal pages (terms, privacy, copyright/DMCA process) reviewed. Optional improvements: Premium differing from Standard, EPUB table of contents, admin editing of published books, refund sync (`charge.refunded`), automatic CI running the test commands above.

## After the 12 phases (changes made while going live)

Each item below is covered by automated tests (server, real PostgreSQL, browser). Nothing here was tried against live Supabase email or live Stripe.

- **Hosting:** `render.yaml` now holds two services: `booknest-api` (Node web service) and `booknest-web` (static site with the same security headers as `client/vercel.json`). Vercel still works too.
- **Account menu and pages:** plan and billing moved from `/account` to its own `/subscription` page, linked in the account menu under Account. Stripe still returns to `/account?billing=...`, which redirects to `/subscription`. The "Change password" card was removed from Account (people use Forgot password).
- **Phone navigation:** logged-in visitors have no 3-line button; the site pages are inside the avatar menu. Logged-out visitors keep the 3-line menu. Clickable things show the pointer cursor, with small hover animations (reduced-motion respected).
- **Password reset safety:** opening the emailed reset link no longer counts as a normal login. Until a new password is saved (or a normal password login happens) every tab treats the visitor as signed out, and only "Choose a new password" works (`client/src/lib/recovery.ts`).
- **Editable plans (needs `supabase/05_plans.sql`):** admin, Subscriptions, Plans tab edits the name, short line and features of Free, Standard and Premium, and can hide a paid plan from new subscribers (existing subscribers keep it; hidden plans cannot be checked out, the server refuses). The Plans tab also sets a plan's price (creates a NEW Stripe price; new subscribers pay it, current subscribers keep their old one; Stripe TEST keys only). The Subscribers tab searches people by name and gives them a plan by hand (optional end date, or back to Free), shown as "Given by admin"; people Stripe is billing cannot be changed there (409). Both are notified. API: `GET /api/admin/plans`, `PUT /api/admin/plans/:plan`, `PUT /api/admin/plans/:plan/price`, `GET|PUT /api/admin/subscriptions[/:userId]`; public `GET /api/billing/plans` now also returns `cards`.
  - Re-run `supabase/05_plans.sql` once after this update (adds `plan_settings.stripe_price_ids` and `subscriptions.manual_grant`; safe to repeat).
  - Known limits: changing a price needs Stripe test keys in the server; old prices stay in Stripe for existing subscribers (the webhook maps them back to the plan). A manual plan with an end date falls back to Free after that date (checked when the plan is read). The words are only text: the 20-book free limit and which books each plan unlocks are enforced in code, so editing a feature line does not change them.
