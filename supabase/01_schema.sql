-- BookNest schema. Run files 01 -> 02 -> 03 in the Supabase SQL editor, in order.
-- 01_schema.sql: extensions, tables, indexes, triggers.

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '' check (char_length(full_name) <= 120),
  avatar_url  text,
  role        text not null default 'reader' check (role in ('reader', 'author', 'admin')),
  status      text not null default 'active' check (status in ('active', 'suspended')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- authors
create table public.authors (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique references public.profiles (id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 2 and 120),
  bio           text check (char_length(bio) <= 2000),
  photo_url     text,
  verified      boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ------------------------------------------------------------- categories
create table public.categories (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique check (char_length(name) between 2 and 60),
  slug         text not null unique check (slug ~ '^[a-z0-9-]+$'),
  description  text check (char_length(description) <= 500),
  created_at   timestamptz not null default now()
);

-- ------------------------------------------------------------------ books
create table public.books (
  id                uuid primary key default gen_random_uuid(),
  title             text not null check (char_length(title) between 1 and 200),
  slug              text not null unique check (slug ~ '^[a-z0-9-]+$'),
  author_id         uuid not null references public.authors (id) on delete restrict,
  category_id       uuid references public.categories (id) on delete set null,
  description       text not null default '' check (char_length(description) <= 5000),
  cover_path        text,                       -- path in the public "covers" bucket
  file_path         text,                       -- path in the private "book-files" bucket
  file_format       text check (file_format in ('pdf', 'epub')),
  language          text not null default 'en' check (char_length(language) between 2 and 10),
  published_on      date,
  pages             integer check (pages is null or pages > 0),
  is_premium        boolean not null default false,
  price_cents       integer not null default 0 check (price_cents >= 0),
  currency          text not null default 'usd' check (char_length(currency) = 3),
  license_type      text not null default 'all-rights-reserved',
  copyright_notice  text not null default '' check (char_length(copyright_notice) <= 1000),
  status            text not null default 'draft'
                      check (status in ('draft', 'pending', 'published', 'rejected', 'archived')),
  view_count        integer not null default 0,
  is_featured       boolean not null default false,   -- set by admins only
  search           tsvector generated always as (
                      to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, ''))
                    ) stored,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- A published book must have a readable file.
  constraint published_has_file check (status <> 'published' or (file_path is not null and file_format is not null))
);
create index books_status_idx        on public.books (status, created_at desc);
create index books_author_idx        on public.books (author_id);
create index books_category_idx      on public.books (category_id);
create index books_language_idx      on public.books (language);
create index books_popularity_idx    on public.books (view_count desc) where status = 'published';
create index books_search_idx        on public.books using gin (search);
create index books_title_trgm_idx    on public.books using gin (title gin_trgm_ops);
create index authors_name_trgm_idx   on public.authors using gin (display_name gin_trgm_ops);

-- ------------------------------------------------------- user <-> book data
create table public.favourites (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  book_id     uuid not null references public.books (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, book_id)
);

create table public.reading_lists (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  book_id     uuid not null references public.books (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, book_id)
);

create table public.reading_progress (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  book_id       uuid not null references public.books (id) on delete cascade,
  location      text not null default '',           -- page number (PDF) or EPUB CFI
  percent       numeric(5, 2) not null default 0 check (percent between 0 and 100),
  bookmarks     jsonb not null default '[]'::jsonb,
  finished      boolean not null default false,
  last_read_at  timestamptz not null default now(),
  primary key (user_id, book_id)
);
create index reading_progress_recent_idx on public.reading_progress (user_id, last_read_at desc);

create table public.book_views (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  book_id    uuid not null references public.books (id) on delete cascade,
  viewed_at  timestamptz not null default now(),
  primary key (user_id, book_id)
);
create index book_views_recent_idx on public.book_views (user_id, viewed_at desc);

create table public.book_reviews (
  id          uuid primary key default gen_random_uuid(),
  book_id     uuid not null references public.books (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  rating      smallint not null check (rating between 1 and 5),
  body        text not null default '' check (char_length(body) <= 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (book_id, user_id)
);
create index book_reviews_book_idx on public.book_reviews (book_id, created_at desc);

-- ------------------------------------------------- subscriptions / payments
create table public.subscriptions (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null unique references public.profiles (id) on delete cascade,
  plan                     text not null default 'free' check (plan in ('free', 'standard', 'premium')),
  status                   text not null default 'active'
                             check (status in ('active', 'trialing', 'past_due', 'canceled', 'incomplete')),
  stripe_customer_id       text unique,
  stripe_subscription_id   text unique,
  current_period_end       timestamptz,
  cancel_at_period_end     boolean not null default false,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create table public.payments (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles (id) on delete restrict,
  subscription_id     uuid references public.subscriptions (id) on delete set null,
  stripe_invoice_id   text not null unique,         -- unique => webhook retries are idempotent
  amount_cents        integer not null check (amount_cents >= 0),
  currency            text not null check (char_length(currency) = 3),
  status              text not null check (status in ('paid', 'failed', 'refunded', 'open')),
  created_at          timestamptz not null default now()
);
create index payments_user_idx on public.payments (user_id, created_at desc);

-- ------------------------------------------------------- author submissions
create table public.book_submissions (
  id                uuid primary key default gen_random_uuid(),
  book_id           uuid not null references public.books (id) on delete cascade,
  author_id         uuid not null references public.authors (id) on delete cascade,
  rights_confirmed  boolean not null check (rights_confirmed = true),  -- authors must confirm rights
  status            text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewer_id       uuid references public.profiles (id) on delete set null,
  review_note       text check (char_length(review_note) <= 2000),
  submitted_at      timestamptz not null default now(),
  reviewed_at       timestamptz
);
create index book_submissions_status_idx on public.book_submissions (status, submitted_at);
create index book_submissions_book_idx   on public.book_submissions (book_id);

-- ------------------------------------------------------- supporting tables
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  title       text not null check (char_length(title) <= 200),
  body        text not null default '' check (char_length(body) <= 1000),
  read        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, read, created_at desc);

create table public.copyright_reports (
  id             uuid primary key default gen_random_uuid(),
  book_id        uuid not null references public.books (id) on delete cascade,
  reporter_id    uuid references public.profiles (id) on delete set null,
  reporter_name  text not null check (char_length(reporter_name) between 2 and 120),
  reporter_email text not null check (reporter_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  details        text not null check (char_length(details) between 20 and 4000),
  status         text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at     timestamptz not null default now()
);
create index copyright_reports_status_idx on public.copyright_reports (status, created_at);

create table public.contact_messages (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 120),
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  message     text not null check (char_length(message) between 10 and 4000),
  handled     boolean not null default false,
  created_at  timestamptz not null default now()
);

create table public.newsletter_subscribers (
  email       text primary key check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at  timestamptz not null default now()
);

-- ----------------------------------------------------------------- triggers
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_updated      before update on public.profiles      for each row execute function public.set_updated_at();
create trigger authors_updated       before update on public.authors       for each row execute function public.set_updated_at();
create trigger books_updated         before update on public.books         for each row execute function public.set_updated_at();
create trigger reviews_updated       before update on public.book_reviews  for each row execute function public.set_updated_at();
create trigger subscriptions_updated before update on public.subscriptions for each row execute function public.set_updated_at();

-- Every new auth user gets a profile and a free subscription row.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  insert into public.subscriptions (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
