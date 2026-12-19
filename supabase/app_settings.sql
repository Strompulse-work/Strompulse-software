-- supabase/app_settings.sql
-- Settings the app reads when it opens, so they can change WITHOUT a new build.
--   sms_codes = 'on'  → Nigerians sign up with their phone number and an SMS code
--   sms_codes = 'off' → everyone gets email codes (use this if SMS stops working)
-- Change it in Supabase → Table Editor → app_settings.

create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;

drop policy if exists "Anyone can read app settings" on public.app_settings;
create policy "Anyone can read app settings" on public.app_settings for select using (true);

grant select on public.app_settings to anon, authenticated;

insert into public.app_settings (key, value) values ('sms_codes', 'off') on conflict (key) do nothing;
