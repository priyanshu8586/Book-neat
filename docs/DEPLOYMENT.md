# Deployment: Supabase + Render (API) + Vercel (website)

Do the steps in this order, because each one gives you a web address the next one needs.

## 0. Before you start

- Code in a GitHub repository (the folders `client/`, `server/`, `supabase/` at the top level).
- Supabase project set up as in [SUPABASE_SETUP.md](SUPABASE_SETUP.md) (SQL run, first admin created).
- `.env` files are **not** committed (they are in `.gitignore`).

## 1. API on Render

1. Render dashboard, **New, Blueprint**, pick the repository. Render reads `render.yaml` and proposes the service `booknest-api`. (Or create a **Web Service** by hand: Root Directory `server`, Build Command `npm install --include=dev && npm run build`, Start Command `npm start`, Health Check Path `/api/health`.)
2. Fill the environment variables when asked:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `CLIENT_ORIGIN` | your Vercel address, exactly, no trailing slash (you can set a placeholder now and fix it in step 3) |
| `SUPABASE_URL` | your Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | the `service_role` key (secret) |
| `STRIPE_SECRET_KEY` | `sk_test_...` (optional until you set up payments) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` of the production webhook (step 4) |
| `STRIPE_PRICE_STANDARD`, `STRIPE_PRICE_PREMIUM` | the `price_...` ids |

   Do not set `PORT`: Render provides it.
3. After the deploy, open `https://YOUR-API.onrender.com/api/health`. It must answer `{"ok":true}`.

Note: Render's free plan puts the service to sleep when idle, so the first request after a pause can take about a minute. Use a paid instance for a real launch.

## 2. Website on Vercel

1. Vercel, **Add New, Project**, pick the repository, and set **Root Directory** to `client`. The framework is detected as Vite (build `npm run build`, output `dist`).
2. Environment variables (these are public by design, never put secrets here):

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | the `anon` key |
| `VITE_API_URL` | `https://YOUR-API.onrender.com` (no trailing slash) |

3. Deploy. `client/vercel.json` already makes deep links like `/books/some-book` work, sets caching, and sends security headers including a Content-Security-Policy.
4. If your API address does not end in `.onrender.com` (custom domain), add it to `connect-src` in `client/vercel.json` and redeploy; otherwise the browser will block API calls.

## 3. Connect the three services

- **Render:** set `CLIENT_ORIGIN` to the final Vercel address (add your custom domain too, separated by a comma, if you have one). Redeploy.
- **Supabase, Authentication, URL Configuration:** Site URL = the Vercel address; add `https://YOUR-SITE/login` and `https://YOUR-SITE/reset-password` to Redirect URLs.

## 4. Stripe webhook

Follow "Production webhook" in [STRIPE_SETUP.md](STRIPE_SETUP.md) using `https://YOUR-API.onrender.com/api/stripe/webhook`, put its signing secret in Render, and redeploy.

## 5. Smoke test the live site

Run the "First deployment" part of [TESTING.md](TESTING.md). In short: sign up, confirm the email, make yourself admin, upload a book as an author, approve it as admin, read it, subscribe with the test card.

## Things to know

- **Costs and limits:** free plans are fine for a start but their limits change, so check the current numbers on each provider's pricing page (at the time of writing Supabase free had a 500 MB database, 1 GB storage and 50 MB per file; Render free services sleep when idle).
- **Backups:** Supabase free has no automatic restore; export your data regularly before real users arrive.
- **Secrets rotation:** if a secret ever leaks (a screenshot, a commit), rotate it at once in Supabase or Stripe and update Render.
- **Updating:** push to GitHub; Render and Vercel redeploy by themselves. SQL changes are run by hand in the Supabase SQL Editor; keep them in `supabase/` so the repository stays the source of truth.

## Option: host the website on Render too

`render.yaml` also defines `booknest-web`, a static site built from `client/` (build `npm install && npm run build`, publish `dist`). Its `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (the **publishable** key, public by design) and `VITE_API_URL` are written in the file. Never put the secret / service-role key there. After the site is live, set `CLIENT_ORIGIN` on `booknest-api` to the site's address (no trailing slash) and add that address, plus `/login` and `/reset-password`, in Supabase, Authentication, URL Configuration. Run `supabase/05_plans.sql` once to enable plan editing in the admin.
