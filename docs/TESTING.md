# Testing

## Automated tests

| Suite | Command | What it proves |
|---|---|---|
| File checks, admin API, Stripe | `cd server && npm test` | The real Express app against an in-memory fake of Supabase: sign-in and role checks (401/403), review flow, file-type detection by real bytes, signed webhook handling, replay safety |
| Database rules | `cd server && npm run test:db` | Our SQL (`supabase/01..04`) on a real PostgreSQL 16 started just for the test: Row Level Security, guard triggers, free-plan limit, storage rules, acting as anon / reader / author / admin / suspended admin / server |
| Browser | `cd e2e && npm install && npm test` | Chromium running the built website against mocked Supabase, API and file responses, **under the production Content-Security-Policy**: reader (PDF and EPUB), author dashboard and upload, admin area, plans and billing, notifications, 375 px mobile layouts, no console errors |
| Website | `cd client && npx tsc -b && npm run lint && npm run build` | Types, lint, production build |

All of these pass in the repository's current state (see `DEVELOPMENT_STATUS.md` for counts).

### What they cannot prove

They run against stand-ins, so they do **not** cover: a live Supabase project (real sign-in emails, the Storage API, signed URLs, upload size limits), a live Stripe account (real checkout, portal, webhook delivery), real phones and browsers other than Chromium, and screen readers. The checklists below cover that. Tick every box the first time you deploy and after any change to SQL, auth, storage or payments.

## First deployment checklist (real Supabase)

Use two throwaway accounts: **A** (will be admin and author) and **B** (a plain reader).

**Sign-in**
- [ ] A signs up and receives the confirmation email; the link brings A to the login page; A can log in.
- [ ] Wrong password shows a clear error and does not reveal whether the email exists.
- [ ] "Forgot password" sends an email; the link opens `/reset-password`; the new password works.
- [ ] Log out, then open `/dashboard`: you are sent to login and returned afterwards.

**Roles and protection**
- [ ] After running the admin SQL for A, A sees **Admin** in the menu; B does not.
- [ ] B opens `/admin` directly: "Admins only". In the browser developer tools Network tab, B's calls to `/api/admin/...` answer 403.
- [ ] In Supabase, Table Editor: every table shows RLS enabled.
- [ ] As B, ask the database directly (B's token is in the browser's Local Storage under the key `sb-<project>-auth-token`): `curl "$SUPABASE_URL/rest/v1/profiles?select=*" -H "apikey: $ANON_KEY" -H "Authorization: Bearer $B_TOKEN"` returns only B's own row. The same call on `favourites`, `subscriptions` and `notifications` returns only B's rows.

**Author to admin to reader (the main journey)**
- [ ] A creates an author profile, then a new book with a title, description and category.
- [ ] A uploads a cover (JPG/PNG/WebP, max 2 MB) and a real PDF. Renaming a `.txt` file to `.pdf` is **rejected**.
- [ ] A uploads an EPUB on a second book: accepted. A file over 50 MB is refused with a clear message.
- [ ] A submits without ticking the rights confirmation: blocked. With it ticked: status becomes "Awaiting review" and the book is not visible to B or when logged out.
- [ ] A (as admin) opens **Admin, Review queue**, rejects with a note. The author sees the note and a notification; fixes and resubmits.
- [ ] Admin approves. The book appears on Explore and on its detail page for B.
- [ ] B opens the reader: pages render, progress is saved, closing and reopening resumes at the same place, a bookmark persists, dark mode works.
- [ ] Storage, `book-files`: the object is not publicly reachable by URL (only through the signed link the reader uses).
- [ ] B reports the book for copyright; admin sees it under **Copyright reports** and can take it down; the book disappears for B.

**Library and limits**
- [ ] B adds favourites and reading-list items; the 21st on the free plan is refused with the upgrade message.
- [ ] B leaves a review; it shows B's first name only.

**Suspension**
- [ ] A suspends B in **Admin, Users**. B's next action is refused and B is signed out of protected pages; reactivating restores access.

## Stripe checklist (test mode)

- [ ] With no Stripe variables set, the plans page says "Not available yet" and nothing breaks.
- [ ] With keys set: Subscribe to Standard opens Stripe Checkout; the card `4242 4242 4242 4242` succeeds; you return to Account, which shows the plan within a few seconds.
- [ ] A premium book that was locked now opens.
- [ ] Stripe dashboard, Webhooks (or the CLI window): the events show `200`.
- [ ] A declined card (`4000 0000 0000 0002`) leaves you on the free plan.
- [ ] Manage billing opens the portal; cancelling shows "Ends on ..." and the plan stays until that date.
- [ ] Trying to subscribe again while subscribed is refused (use Manage billing).
- [ ] Send the same webhook twice (Stripe CLI `stripe events resend`): no duplicate payment row.
- [ ] A forged request to `/api/stripe/webhook` without a valid signature answers 400.
- [ ] In `server/.env` put a **live** key (`sk_live_...`): the API refuses to take payments.

## Accessibility (manual)

- [ ] Keyboard only: you can reach and use the menu, search, forms, reader controls and admin lists; the focus ring is always visible.
- [ ] A screen reader (NVDA, VoiceOver or TalkBack) reads form errors, the notice banners after admin actions, and buttons by name.
- [ ] 200% zoom and a 375 px wide window: no sideways scrolling, nothing cut off.
- [ ] "Reduce motion" in the operating system turns animations down.

## Security spot checks

- [ ] Search the website bundle for your secrets: `grep -r "service_role\|sk_test\|whsec_" client/dist` finds nothing.
- [ ] `npm audit` in `client/` and `server/` reports 0 problems.
- [ ] Response headers on the live site include `Content-Security-Policy`, `Strict-Transport-Security` and `X-Content-Type-Options`.
- [ ] The API answers a request from another website's origin without an `Access-Control-Allow-Origin` header.
