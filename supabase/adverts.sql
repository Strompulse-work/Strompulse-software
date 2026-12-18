-- supabase/adverts.sql
-- Strompulse adverts, shown to users WITHOUT an app update. Add a row in Supabase → Table editor →
-- app_adverts and it appears in the app (Information → All posts, as a "Sponsored" card) within a
-- few minutes. Turn it off with active = false, or let ends_at pass.
-- Run ONCE in Supabase → SQL Editor.

create table if not exists public.app_adverts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  image_url text,                 -- a public image link (e.g. uploaded to Storage)
  link_url text,                  -- where "Learn more" goes (website, WhatsApp link, etc.)
  cta text default 'Learn more',  -- button text
  advertiser text default 'Strompulse',
  placement text not null default 'feed',  -- 'feed' (Information tab) · 'electricity' · 'all'
  priority int not null default 0,         -- higher shows first
  active boolean not null default true,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.app_adverts enable row level security;

drop policy if exists "Anyone can read live adverts" on public.app_adverts;
create policy "Anyone can read live adverts" on public.app_adverts
  for select using (active and starts_at <= now() and (ends_at is null or ends_at > now()));

grant select on public.app_adverts to anon, authenticated;

-- Example (remove the leading dashes to add one):
-- insert into public.app_adverts (title, body, image_url, link_url, cta)
-- values ('Get a Strompulse sensor for your estate', 'Know when power goes off or comes back — live.',
--         null, 'https://wa.me/2348136334468', 'Message us');
