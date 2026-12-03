-- BookNest: editable plan cards (name, short line, feature list, shown/hidden) for the Free, Standard and Premium plans.
-- Run this in the Supabase SQL Editor AFTER 01 to 04. Safe to run more than once.
--
-- What this controls: the TEXT on the Plans page and whether a paid plan can be bought.
-- What it does NOT control: prices (they come from Stripe) and the real limits (they are enforced by the server).

create table if not exists public.plan_settings (
  plan        text primary key check (plan in ('free', 'standard', 'premium')),
  name        text not null check (char_length(name) between 2 and 30),
  blurb       text not null default '' check (char_length(blurb) <= 120),
  features    text[] not null default '{}' check (cardinality(features) <= 8),
  -- false = new people cannot buy this plan (existing subscribers keep it). The free plan is always visible.
  is_visible  boolean not null default true check (plan <> 'free' or is_visible),
  updated_at  timestamptz not null default now()
);

alter table public.plan_settings enable row level security;

-- Everyone may read the plan cards (they are public marketing text). Nobody can write from the browser:
-- there is no insert/update/delete policy, so only the server (service role) can change them.
drop policy if exists plan_settings_read on public.plan_settings;
create policy plan_settings_read on public.plan_settings for select using (true);

grant select on public.plan_settings to anon, authenticated;
revoke insert, update, delete on public.plan_settings from anon, authenticated;

insert into public.plan_settings (plan, name, blurb, features) values
  ('free', 'Free', 'Start reading today.',
    array['All free books', 'Personal library of up to 20 books', 'Basic reading features']),
  ('standard', 'Standard', 'For regular readers.',
    array['Eligible premium books', 'Unlimited personal library', 'Reading progress and bookmarks on every device']),
  ('premium', 'Premium', 'For readers who want it all.',
    array['All eligible subscription books', 'Unlimited personal library', 'Reading progress and bookmarks on every device'])
on conflict (plan) do nothing;
