-- supabase/strompulse_news_v2.sql — run ONCE in Supabase → SQL Editor (after strompulse_news.sql).
-- Adds what the in-app news story page needs:
--   • the full article text and all its photos
--   • likes and saves on automated updates
-- Safe to run again.

alter table public.strompulse_news add column if not exists body   text;              -- full article text (paragraphs)
alter table public.strompulse_news add column if not exists images jsonb not null default '[]'::jsonb;  -- every photo URL

-- ---------- likes ----------
create table if not exists public.strompulse_news_likes (
  news_id    uuid not null references public.strompulse_news (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (news_id, user_id)
);
alter table public.strompulse_news_likes enable row level security;
-- Like counts are public to signed-in users (like post likes); you can only add / remove your own
drop policy if exists "news likes readable" on public.strompulse_news_likes;
create policy "news likes readable" on public.strompulse_news_likes for select to authenticated using (true);
drop policy if exists "news likes own insert" on public.strompulse_news_likes;
create policy "news likes own insert" on public.strompulse_news_likes for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "news likes own delete" on public.strompulse_news_likes;
create policy "news likes own delete" on public.strompulse_news_likes for delete to authenticated using (auth.uid() = user_id);

-- ---------- saves (private) ----------
create table if not exists public.strompulse_news_saves (
  news_id    uuid not null references public.strompulse_news (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (news_id, user_id)
);
alter table public.strompulse_news_saves enable row level security;
drop policy if exists "news saves own" on public.strompulse_news_saves;
create policy "news saves own" on public.strompulse_news_saves for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Saved stories are kept even when the 14-day clean-up runs
create or replace function public.keep_saved_news() returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.strompulse_news_saves s where s.news_id = old.id) then
    return null;  -- skip the delete
  end if;
  return old;
end $$;
drop trigger if exists keep_saved_news on public.strompulse_news;
create trigger keep_saved_news before delete on public.strompulse_news for each row execute function public.keep_saved_news();
