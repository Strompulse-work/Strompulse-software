-- supabase/home_power_alerts.sql
-- Which StromPulse device covers each user's home address (pinned on the Electricity tab).
-- The power-watcher Edge Function uses it to push "Power outage at home" / "Power is back at home"
-- to exactly those users. Run ONCE in Supabase → SQL Editor. Safe to run again.

create table if not exists public.home_power_subscriptions (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  device_id  text not null,          -- e.g. STROM003, CARLTONGATE
  area_name  text,                   -- e.g. Bodija Estate (shown in the notification)
  home_name  text,                   -- the address the user pinned
  updated_at timestamptz not null default now()
);

create index if not exists home_power_subscriptions_device_idx on public.home_power_subscriptions (device_id);

alter table public.home_power_subscriptions enable row level security;

-- Each user can only see / set / remove their own row. The watcher uses the service role.
drop policy if exists "own home subscription - read" on public.home_power_subscriptions;
create policy "own home subscription - read" on public.home_power_subscriptions
  for select using (auth.uid() = user_id);

drop policy if exists "own home subscription - insert" on public.home_power_subscriptions;
create policy "own home subscription - insert" on public.home_power_subscriptions
  for insert with check (auth.uid() = user_id);

drop policy if exists "own home subscription - update" on public.home_power_subscriptions;
create policy "own home subscription - update" on public.home_power_subscriptions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own home subscription - delete" on public.home_power_subscriptions;
create policy "own home subscription - delete" on public.home_power_subscriptions
  for delete using (auth.uid() = user_id);
