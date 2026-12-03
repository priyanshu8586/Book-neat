# Supabase setup

Supabase gives BookNest its database, sign-in and file storage. The free plan is enough to start (uploads are limited to 50 MB per file, which matches the app's limit).

## 1. Create the project

1. Sign in at <https://supabase.com> and click **New project**. Choose a region close to your readers and save the database password somewhere safe.
2. Open **Project Settings, API**. You will need three values:

| Value | Where it goes | Secret? |
|---|---|---|
| Project URL | `server/.env` `SUPABASE_URL` and `client/.env` `VITE_SUPABASE_URL` | No |
| `anon` public key | `client/.env` `VITE_SUPABASE_ANON_KEY` | No (it is designed for browsers; Row Level Security protects the data) |
| `service_role` key | `server/.env` `SUPABASE_SERVICE_ROLE_KEY` **only** | **Yes. It bypasses all security. Never put it in the website, in Git or in a screenshot.** |

## 2. Run the SQL (in this order)

Open **SQL Editor, New query**, paste the contents of each file, and run it. Run them once each, in this order:

1. `supabase/01_schema.sql`: tables, indexes, triggers (a profile and a free subscription are created for every new user).
2. `supabase/02_policies.sql`: guard triggers, helper functions, Row Level Security policies, search functions.
3. `supabase/03_storage.sql`: the three buckets (`covers` public, `avatars` public, `book-files` **private**) and their rules. Book files and covers can only be written by the API server, never directly by browsers.
4. `supabase/04_seed.sql`: sample categories (optional, safe to skip).
5. `supabase/05_plans.sql`: the editable plan cards (Free, Standard, Premium) used by the admin **Subscriptions** page and the public Plans page. It also stores changed prices and manual plan grants. Safe to run more than once, and run it again after updates to this project. If your project already ran 01 to 04, run only this file. Until it is run, the Plans page shows built-in text and the admin cannot save changes (the page tells you so).

If a file fails halfway, fix the error and run only that file again after dropping what it created, or reset the project's `public` schema and start over. Do not skip `02` or `03`: without them the data is not protected.

## 3. Authentication settings

In **Authentication, URL Configuration**:

- **Site URL:** your website address (`http://localhost:5173` while developing, your Vercel address in production).
- **Redirect URLs:** add `http://localhost:5173/login`, `http://localhost:5173/reset-password` and the same two paths on your production address.

In **Authentication, Providers, Email**: leave "Confirm email" on for production (people must click the link in the email before they can log in). Turn it off only for quick local testing.

Supabase's built-in email sender is rate limited and meant for testing. Before real launch, set up your own SMTP in **Authentication, Emails**.

## 4. Create your first administrator

1. Run the website, click **Sign up** and create your own account (confirm the email if asked).
2. In the SQL Editor run, replacing the email:

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'you@example.com');
```

3. Reload the website. You now see **Admin** in your account menu. Other people become authors by creating an author profile in their dashboard; you can change roles under **Admin, Users**.

The role is stored in the database and checked by the API and by Row Level Security on every request. Changing something in the browser cannot make anyone an admin.

## 5. Check that it worked

- Table Editor shows 15 tables, each marked "RLS enabled".
- Storage shows `covers`, `avatars` and `book-files`; only `book-files` is private.
- Sign up a second test account and confirm it cannot open `/admin` and sees no one else's data.

The full manual checklist is in [TESTING.md](TESTING.md).
