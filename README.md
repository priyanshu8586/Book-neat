# BookNest

A full-stack online e-book library: readers browse, search and read PDF and EPUB books in the browser; authors upload books; administrators review them before anything goes public; subscriptions unlock premium titles.

| Layer | Technology |
|---|---|
| Website (`client/`) | React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Lucide icons, `pdfjs-dist`, `epubjs` |
| API (`server/`) | Node.js 20+, Express 5, TypeScript, zod, helmet, express-rate-limit, multer, Stripe SDK |
| Data (`supabase/`) | Supabase: PostgreSQL with Row Level Security, Auth, Storage (private bucket + signed URLs) |
| Payments | Stripe Checkout + billing portal + signed webhooks, **test mode only** |
| Hosting | Vercel (website), Render (API), Supabase (data) |

## What it does

- **Readers:** home, explore with search/filters/suggestions, categories, authors, book details with reviews, favourites, reading lists, reading history, in-browser reader (PDF and EPUB) with saved progress and bookmarks, light and dark mode, account page, notifications.
- **Authors:** author profile, create/edit books (cover + PDF/EPUB), confirm publishing rights, submit for review, see rejection notes and fix and resubmit.
- **Admins:** review queue (approve / reject with a note), all books (feature, archive, restore, delete), categories, copyright reports (takedown), users (roles, suspend), authors (verify), subscriptions.
- **Subscriptions:** Free, Standard, Premium through Stripe Checkout; manage or cancel in the Stripe billing portal.
- **Safety:** uploaded books stay unpublished until an admin approves them and the author has confirmed they hold the rights; the database enforces who can see and change what; admin checks happen on the server, never only in the browser.

## Project layout

```
booknest/
  client/      React website            (deploy to Vercel)
  server/      Express API              (deploy to Render)
  supabase/    SQL: 01_schema, 02_policies, 03_storage, 04_seed, 05_plans
  e2e/         Browser tests (Playwright)
  docs/        Setup, deployment and testing guides
  ARCHITECTURE.md        How the pieces fit together
  DEVELOPMENT_STATUS.md  What is built, what was tested, known limits
  render.yaml            Render blueprint for the API
```

## Run it on your computer

You need Node.js 20 or newer, and a free [Supabase](https://supabase.com) project. Stripe keys are optional (without them the plans page says "Not available yet" and nothing is faked).

1. **Database:** follow [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) (run the four SQL files, create your first admin).
2. **API:**
   ```bash
   cd server
   cp .env.example .env        # fill in SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
   npm install
   npm run dev                 # http://localhost:4000  (check /api/health)
   ```
3. **Website:**
   ```bash
   cd client
   cp .env.example .env        # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
   npm install
   npm run dev                 # http://localhost:5173
   ```
4. **Payments (optional):** [docs/STRIPE_SETUP.md](docs/STRIPE_SETUP.md).

Never put the Supabase **service role** key, the Stripe secret key or the webhook secret in `client/` or in any `VITE_` variable. They belong only in `server/.env` (and in Render's environment settings).

## Put it online

[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Supabase, then Render (API), then Vercel (website), then the Stripe webhook, with the environment variables for each.

## Tests

| What | Command | Needs |
|---|---|---|
| API integration (file checks, admin, Stripe) | `cd server && npm test` | Node only |
| Database rules on a real PostgreSQL | `cd server && npm run test:db` | PostgreSQL 16 server binaries |
| Browser tests (176 checks) | `cd e2e && npm install && npm test` | Python 3, Chromium |
| Website type check, lint, build | `cd client && npx tsc -b && npm run lint && npm run build` | Node only |

What these tests do **not** cover (real Supabase, real Stripe, screen readers) is listed as a manual checklist in [docs/TESTING.md](docs/TESTING.md). Read [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) for the honest state of everything.

## Known limits

- Standard and Premium unlock the same books; "priority support" is not built.
- Authors cannot edit a book while it is pending or published; an admin can feature, archive, restore or delete but not rewrite a published book's text.
- EPUB has no table-of-contents panel; refunds are handled in Stripe and are not synced back.
- The SQL and the API have been tested against a stand-in for Supabase and a local PostgreSQL, **not** against a live Supabase project or a live Stripe account. Use the checklist in `docs/TESTING.md` the first time you deploy.
- Production use needs your own legal pages review (terms, privacy, copyright/DMCA process) and a decision about how you verify authors' rights.
