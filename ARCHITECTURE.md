# BookNest: Architecture

## Assumptions
- **Payments:** Stripe in test mode (Checkout + Billing Portal + signed webhooks). No payment is ever marked successful by the client.
- **Reader:** PDF via `pdfjs-dist`, EPUB via `epubjs`. Files are served only through short-lived signed URLs.
- **Plans:** Free (free books, 20-book library), Standard (premium books marked "standard-eligible", larger library, advanced reader), Premium (all subscription books, priority support).
- **Admin:** first admin is promoted manually in SQL (see `supabase/04_seed.sql`). Roles are never settable from the client.
- **Data access:** the React app talks to Supabase directly for user-owned data (protected by RLS) and to the Express API for anything privileged: signed file URLs, payments, admin actions, public forms.

## Design direction
Editorial "bookshelf" layout: asymmetric split hero with stacked book-spine cards, floating pill navigation, soft paper-style surfaces, rounded spine-shaped book cards.
Fonts: Fraunces (display serif) + Inter (UI). Palette from the brief: primary `#6C63FF`, secondary `#8B5CF6`, background `#F8FAFC`, surface `#FFFFFF`, text `#172033`, muted `#64748B`; dark mode derives tokens from the same hues.

## Folder structure
```
booknest/
├── client/                     Vite + React + TypeScript + Tailwind v4        (Vercel)
│   ├── vercel.json             SPA rewrite + security headers (CSP)
│   └── src/
│       ├── app/                providers (auth, theme), route guards (RequireAuth, RequireAdmin)
│       ├── components/         ui/, layout/, books/, reader/, dashboard/, admin/
│       ├── pages/              public pages, auth/, dashboard/ (author), admin/
│       └── lib/                supabase client, api client, books/library/progress/authoring/admin/billing data code
├── server/                     Express 5 + TypeScript                         (Render)
│   ├── src/
│   │   ├── config/             env validation (zod)
│   │   ├── middleware/         auth (requireAuth, requireRole), rateLimit, upload, errorHandler
│   │   ├── routes/             books, submissions, public, admin, billing, stripeWebhook
│   │   ├── services/           supabase (service role), stripe, entitlements
│   │   └── lib/                errors, fileSignature, slug
│   └── test/                   API integration tests + db/rls.test.mjs (real PostgreSQL)
├── supabase/                   01_schema, 02_policies, 03_storage, 04_seed
├── e2e/                        Playwright browser tests
├── docs/                       SUPABASE_SETUP, STRIPE_SETUP, DEPLOYMENT, TESTING
├── render.yaml                 Render blueprint for the API
├── DEVELOPMENT_STATUS.md
└── README.md
```

## Environment variables
**server/.env**
`PORT`, `NODE_ENV`, `CLIENT_ORIGIN` (one or more origins, comma separated), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
and for payments (optional, test mode only) `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STANDARD`, `STRIPE_PRICE_PREMIUM`

**client/.env**
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL`

The service-role and Stripe secret keys exist only on the server.

## How data moves
- **Reading public data** (books, categories, authors, reviews): the browser talks to Supabase directly with the anon key; Row Level Security decides what is visible (published books only, for visitors).
- **Personal data** (library, progress, notifications, own subscription): also direct, restricted by RLS to the signed-in user's rows.
- **Anything that needs trust** goes through the Express API with the user's access token: file uploads (real file type is checked), submitting a book for review, signed reading links, admin actions, billing, contact/newsletter/copyright forms.
- **Money:** Stripe tells the API through a signed webhook; only the API (service role) writes `subscriptions` and `payments`.

## API (Express)
| Route | Who | Purpose |
|---|---|---|
| `GET /api/health` | anyone | liveness check |
| `POST /api/contact`, `/api/newsletter`, `/api/copyright-report` | anyone, rate limited, honeypot | form intake |
| `POST /api/books/:id/cover`, `/api/books/:id/file` | book owner (draft/rejected) or admin | validates size and real file bytes, stores under `<author user id>/` |
| `GET /api/books/:id/read-url` | signed in | checks published + plan (owner/admin always), returns a 1-hour signed URL |
| `POST /api/books/:id/view` | signed in | records a view (server-only counter) |
| `POST /api/submissions` | book owner | needs rights confirmation, file and description; moves the book to `pending`; notifies admins |
| `GET /api/billing/plans` | anyone | which plans can be bought and their real prices |
| `POST /api/billing/checkout`, `/api/billing/portal` | signed in | Stripe Checkout / billing portal sessions |
| `POST /api/stripe/webhook` | Stripe signature | syncs subscriptions and payments (idempotent) |
| `/api/admin/stats`, `reviews`, `books`, `categories`, `reports`, `users`, `authors`, `subscriptions`, `payments` | admin | role read from the database on every request |

## Security model
- RLS on every table; helper `is_admin()` reads the role from the database, never from the client.
- Guard triggers stop clients changing `role`, `status`, `verified`, a book's status (only draft/rejected -> draft), files, covers, `view_count`, `is_featured` or ownership.
- Pending and published books are frozen for authors, so what an admin reviews is what gets published; approving needs a recorded rights confirmation.
- Subscriptions and payments are read-only for users; written only by the webhook with the service role.
- `book-files` bucket is private (signed URLs only); covers and book files are written only by the server after a magic-byte check; avatars are the only direct client upload.
- Rate limiting, Helmet, CORS limited to `CLIENT_ORIGIN`, zod validation on every body, safe error responses, Content-Security-Policy on the website.
- Stripe is test-mode only: live keys are refused.

## Phases
All twelve phases are built. See `DEVELOPMENT_STATUS.md` for what was tested, what was not, and the known limits.
