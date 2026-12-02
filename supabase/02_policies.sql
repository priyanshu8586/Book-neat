-- 02_policies.sql: helper functions, guard triggers, Row Level Security.
-- Run after 01_schema.sql.
--
-- Principles
--  * Admin role lives in public.profiles.role and is only changeable with the service role
--    (the Express server) -- a guard trigger blocks every client-side attempt.
--  * Clients can never publish a book, change a subscription or write a payment.
--  * Private book files are never exposed directly; the server issues short-lived signed URLs
--    after checking entitlement.

-- ---------------------------------------------------------------- helpers
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'active'
  );
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and status = 'active'
  );
$$;

create or replace function public.owns_author(p_author_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.authors where id = p_author_id and user_id = auth.uid()
  );
$$;

-- ------------------------------------------------------------ guard triggers
-- Block role/status changes made through the client API. The service role has auth.uid() = null.
create or replace function public.protect_profile_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.role   := old.role;
    new.status := old.status;
  end if;
  return new;
end;
$$;
create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- Authors cannot verify themselves.
create or replace function public.protect_author_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.is_admin() then new.verified := false; end if;
  elsif auth.uid() is not null and not public.is_admin() then
    new.verified := old.verified;
    new.user_id  := old.user_id;
  end if;
  return new;
end;
$$;
create trigger authors_protect before insert or update on public.authors
  for each row execute function public.protect_author_columns();

-- Non-admins cannot publish, change view counts or reassign ownership of a book.
create or replace function public.protect_book_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- The Express server uses the service role (auth.uid() is null) and is trusted; admins are trusted.
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.view_count := 0;
      new.is_featured := false;
      new.status := 'draft';           -- only the server moves a book to 'pending' (rights + file checks)
      new.file_path := null;           -- files are attached by the server after validation
      new.file_format := null;
      new.cover_path := null;
    else
      new.view_count := old.view_count;
      new.is_featured := old.is_featured;
      new.author_id  := old.author_id;
      -- Authors can only send a rejected book back to draft. Submitting (-> pending) is server-only,
      -- otherwise the rights confirmation and file checks could be skipped with a direct API call.
      if new.status is distinct from old.status
         and not (old.status = 'rejected' and new.status = 'draft') then
        new.status := old.status;
      end if;
      -- Stored files are written by the server only (it validates the real file type).
      new.file_path   := old.file_path;
      new.file_format := old.file_format;
      new.cover_path  := old.cover_path;
    end if;
  end if;
  return new;
end;
$$;
create trigger books_protect before insert or update on public.books
  for each row execute function public.protect_book_columns();

-- Free plan: limited personal library (20 saved books across favourites + reading list).
create or replace function public.enforce_library_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan  text;
  v_count integer;
begin
  select plan into v_plan from public.subscriptions
   where user_id = new.user_id and status in ('active', 'trialing');
  if coalesce(v_plan, 'free') = 'free' then
    select (select count(*) from public.favourites   where user_id = new.user_id)
         + (select count(*) from public.reading_lists where user_id = new.user_id)
      into v_count;
    if v_count >= 20 then
      raise exception 'Free plan library limit reached (20 books). Upgrade to save more.'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger favourites_limit    before insert on public.favourites    for each row execute function public.enforce_library_limit();
create trigger reading_lists_limit before insert on public.reading_lists for each row execute function public.enforce_library_limit();

-- A user may only submit/update reviews for books that are published.
create or replace function public.check_review_target()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.books where id = new.book_id and status = 'published') then
    raise exception 'Reviews are only allowed on published books.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger reviews_target before insert on public.book_reviews
  for each row execute function public.check_review_target();

-- ------------------------------------------------------------- enable RLS
alter table public.profiles               enable row level security;
alter table public.authors                enable row level security;
alter table public.categories             enable row level security;
alter table public.books                  enable row level security;
alter table public.favourites             enable row level security;
alter table public.reading_lists          enable row level security;
alter table public.reading_progress       enable row level security;
alter table public.book_views             enable row level security;
alter table public.book_reviews           enable row level security;
alter table public.subscriptions          enable row level security;
alter table public.payments               enable row level security;
alter table public.book_submissions       enable row level security;
alter table public.notifications          enable row level security;
alter table public.copyright_reports      enable row level security;
alter table public.contact_messages       enable row level security;
alter table public.newsletter_subscribers enable row level security;

-- ---------------------------------------------------------------- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid() and public.is_active_user())
  with check (id = auth.uid());
create policy profiles_admin_all on public.profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ----------------------------------------------------------------- authors
-- Author names/bios are public (shown on book pages).
create policy authors_select_public on public.authors for select to anon, authenticated using (true);
create policy authors_insert_own on public.authors for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_user());
create policy authors_update_own on public.authors for update to authenticated
  using (user_id = auth.uid() and public.is_active_user())
  with check (user_id = auth.uid());
create policy authors_admin_all on public.authors for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- -------------------------------------------------------------- categories
create policy categories_select_public on public.categories for select to anon, authenticated using (true);
create policy categories_admin_write on public.categories for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------------------- books
create policy books_select_published on public.books for select to anon, authenticated
  using (status = 'published');
create policy books_select_own on public.books for select to authenticated
  using (public.owns_author(author_id));
create policy books_insert_own on public.books for insert to authenticated
  with check (public.owns_author(author_id) and public.is_active_user() and status = 'draft');
-- Only draft / rejected books are editable. A pending book is frozen so what an admin reviews is what gets published.
create policy books_update_own on public.books for update to authenticated
  using (public.owns_author(author_id) and public.is_active_user() and status in ('draft', 'rejected'))
  with check (public.owns_author(author_id) and status in ('draft', 'rejected'));
create policy books_delete_own_draft on public.books for delete to authenticated
  using (public.owns_author(author_id) and status in ('draft', 'rejected'));
create policy books_admin_all on public.books for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ----------------------------------------------- per-user reading data
create policy favourites_own on public.favourites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_active_user());
create policy reading_lists_own on public.reading_lists for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_active_user());
create policy reading_progress_own on public.reading_progress for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_active_user());
create policy book_views_own on public.book_views for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ------------------------------------------------------------------ reviews
create policy reviews_select_public on public.book_reviews for select to anon, authenticated using (true);
create policy reviews_insert_own on public.book_reviews for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_user());
create policy reviews_update_own on public.book_reviews for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reviews_delete_own on public.book_reviews for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- ------------------------------------------- subscriptions and payments
-- Read-only for the owner. Only the server (service role, which bypasses RLS) writes them,
-- driven by verified Stripe webhooks -- payments can never be faked from the client.
create policy subscriptions_select_own on public.subscriptions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy payments_select_own on public.payments for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- ------------------------------------------------------------- submissions
create policy submissions_select_own on public.book_submissions for select to authenticated
  using (public.owns_author(author_id) or public.is_admin());
create policy submissions_insert_own on public.book_submissions for insert to authenticated
  with check (public.owns_author(author_id) and rights_confirmed = true and status = 'pending'
              and exists (select 1 from public.books b where b.id = book_id and b.author_id = book_submissions.author_id));
create policy submissions_admin_update on public.book_submissions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ----------------------------------------------------------- notifications
create policy notifications_select_own on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete_own on public.notifications for delete to authenticated
  using (user_id = auth.uid());
create policy notifications_admin_insert on public.notifications for insert to authenticated
  with check (public.is_admin());

-- ------------------------------------------ public forms (server-validated)
-- Visitors submit through the Express API (rate limited). Direct table access is admin-only.
create policy copyright_reports_admin on public.copyright_reports for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy contact_messages_admin on public.contact_messages for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy newsletter_admin on public.newsletter_subscribers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- -------------------------------------------------------------- RPC helpers
-- Search suggestions for the search bar: title / author prefix and trigram matches.
create or replace function public.suggest_books(q text)
returns table (id uuid, title text, slug text, author_name text)
language sql stable security invoker as $$
  select b.id, b.title, b.slug, a.display_name
  from public.books b
  join public.authors a on a.id = b.author_id
  where b.status = 'published'
    and char_length(q) >= 2
    and (b.title ilike '%' || q || '%' or a.display_name ilike '%' || q || '%')
  order by similarity(b.title, q) desc, b.view_count desc
  limit 8;
$$;

-- Public review list. profiles are private under RLS, so reviewer names come from this
-- security-definer function, which exposes only the first name and never the user id.
create or replace function public.book_review_list(p_book_id uuid)
returns table (id uuid, rating smallint, body text, created_at timestamptz, reviewer_name text, is_mine boolean)
language sql stable security definer set search_path = public as $$
  select r.id, r.rating, r.body, r.created_at,
         coalesce(nullif(split_part(p.full_name, ' ', 1), ''), 'Reader') as reviewer_name,
         (r.user_id = auth.uid()) as is_mine
  from public.book_reviews r
  join public.profiles p on p.id = r.user_id
  join public.books b on b.id = r.book_id and b.status = 'published'
  where r.book_id = p_book_id
  order by r.created_at desc
  limit 100;
$$;
grant execute on function public.book_review_list(uuid) to anon, authenticated;

-- Atomic view counter, callable only by the server.
create or replace function public.increment_book_views(p_book_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.books set view_count = view_count + 1 where id = p_book_id and status = 'published';
$$;
revoke all on function public.increment_book_views(uuid) from public, anon, authenticated;
grant execute on function public.increment_book_views(uuid) to service_role;
