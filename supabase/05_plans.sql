-- BookNest: editable plan cards (name, short line, feature list, shown/hidden) for the Free, Standard and Premium plans.
-- Run this in the Supabase SQL Editor AFTER 01 to 04. Safe to run more than once.
--
-- What this file adds:
--   * plan_settings: the TEXT on the Plans page, whether a paid plan can be bought, and the Stripe price ids
--     the admin created from the Subscriptions page (so the admin can change a price without touching Render).
--   * subscriptions.manual_grant: marks a plan an admin gave by hand (no Stripe payment behind it).
-- The real limits (20 free books, which books need a plan) are still enforced by the server, not by this text.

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

-- Price ids the admin created from the Subscriptions page, oldest first; the LAST one is the price new subscribers pay.
-- Older ids stay in the list so people who subscribed earlier keep their plan (they keep paying their old price).
alter table public.plan_settings add column if not exists stripe_price_ids text[] not null default '{}';

-- A plan given by an admin by hand (for example a free month). Stripe webhooks reset this to false.
alter table public.subscriptions add column if not exists manual_grant boolean not null default false;
