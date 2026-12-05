-- supabase/strompulse_news.sql
-- STROMPULSE NEWS: automated updates about electricity, security and safety, shown in the
-- Information tab ("For you") with the AUTOMATED UPDATE label.
-- The `strompulse-news` Edge Function fills this table; this file also schedules it every 30 min.
--
-- Run ONCE in Supabase → SQL Editor, after:
--   1. npx supabase functions deploy strompulse-news --no-verify-jwt
--   2. Replacing BOTH REPLACE_WITH_NEWS_SECRET below with a long random string (don't commit the real one).
-- The secret is stored in the private table public.watcher_config (the same one power-watcher uses),
-- so you don't need permission to set Edge Function secrets. (If you can set them, NEWS_SECRET there
-- works too.)

create table if not exists public.strompulse_news (
  id           uuid primary key default gen_random_uuid(),
  source_url   text not null unique,
  title        text not null,
  summary      text,
  image_url    text,
  source_name  text,
  category     text not null check (category in ('electricity', 'security', 'safety')),
  region       text,                 -- e.g. Oyo, Lagos, FCT, Nigeria
  published_at timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

create index if not exists strompulse_news_published_idx on public.strompulse_news (published_at desc);

alter table public.strompulse_news enable row level security;

-- Everyone signed in can read the news; only the Edge Function (service role) writes it.
drop policy if exists "news readable" on public.strompulse_news;
create policy "news readable" on public.strompulse_news for select to authenticated using (true);

-- The shared secret the scheduler sends and the function checks (only the service role can read this table)
create table if not exists public.watcher_config (key text primary key, value text not null);
alter table public.watcher_config enable row level security;
delete from public.watcher_config where key = 'NEWS_SECRET';
insert into public.watcher_config (key, value) values ('NEWS_SECRET', 'REPLACE_WITH_NEWS_SECRET');

-- Run the collector every 30 minutes
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('strompulse-news') where exists (select 1 from cron.job where jobname = 'strompulse-news');
select cron.schedule(
  'strompulse-news',
  '*/30 * * * *',
  $$
  select net.http_post(
    url := 'https://evfstgmzwdhtwqogaknp.supabase.co/functions/v1/strompulse-news',
    headers := '{"Content-Type":"application/json","x-news-secret":"REPLACE_WITH_NEWS_SECRET"}'::jsonb,
    body := '{}'::jsonb
  );
  $$
);
