-- supabase/strompulse_v4.sql — Stromreels profiles, saving and editing reels, and video news.
-- Safe to run more than once. Needs strompulse_v3.sql first.

-- =============================================================================================
-- 1. Video news: Nigerian TV news shorts (YouTube) collected by the strompulse-news function
-- =============================================================================================
alter table public.strompulse_news add column if not exists video_id text;   -- YouTube video id
create index if not exists strompulse_news_video_idx on public.strompulse_news (published_at desc) where video_id is not null;

-- =============================================================================================
-- 2. Reels: topic, saving, editing
-- =============================================================================================
alter table public.strom_reels add column if not exists topic text;

create table if not exists public.strom_reel_saves (
  reel_id    uuid not null references public.strom_reels (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
alter table public.strom_reel_saves enable row level security;
drop policy if exists "reel saves mine" on public.strom_reel_saves;
create policy "reel saves mine" on public.strom_reel_saves for select to authenticated using (user_id = auth.uid());
drop policy if exists "reel saves add" on public.strom_reel_saves;
create policy "reel saves add" on public.strom_reel_saves for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "reel saves undo" on public.strom_reel_saves;
create policy "reel saves undo" on public.strom_reel_saves for delete to authenticated using (user_id = auth.uid());

-- Only the words around my own reel can change, never the video
create or replace function public.edit_reel(p_reel uuid, p_caption text, p_place text, p_topic text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.strom_reels
     set caption = left(coalesce(p_caption, ''), 500),
         place   = nullif(left(trim(coalesce(p_place, '')), 60), ''),
         topic   = nullif(left(trim(coalesce(p_topic, '')), 30), '')
   where id = p_reel and user_id = auth.uid();
  if not found then raise exception 'not_your_reel'; end if;
end $$;
revoke all on function public.edit_reel(uuid, text, text, text) from public;
grant execute on function public.edit_reel(uuid, text, text, text) to authenticated;

-- Thumbnail picture of my own reel (set after upload)
create or replace function public.set_reel_thumb(p_reel uuid, p_thumb text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.strom_reels set thumb_url = p_thumb where id = p_reel and user_id = auth.uid();
$$;
revoke all on function public.set_reel_thumb(uuid, text) from public;
grant execute on function public.set_reel_thumb(uuid, text) to authenticated;

-- =============================================================================================
-- 3. One list function for the feed and the reel profile tabs
--    p_kind: all | posted | reposted | liked | saved
--    posted / reposted: p_user (or p_author for sample reels with no account)
--    liked / saved: only my own
-- =============================================================================================
create or replace function public.reel_list(
  p_kind text default 'all', p_user uuid default null, p_author text default null,
  p_limit integer default 12, p_before timestamptz default null
)
returns table (
  id uuid, user_id uuid, author_name text, caption text, video_url text, thumb_url text, place text, topic text,
  duration real, is_sample boolean, share_count integer, created_at timestamptz, sort_at timestamptz,
  like_count bigint, comment_count bigint, repost_count bigint, liked_by_me boolean, reposted_by_me boolean, saved_by_me boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with picked as (
    select r.*, r.created_at as sort_at from public.strom_reels r
     where p_kind = 'all'
        or (p_kind = 'posted' and ((p_user is not null and r.user_id = p_user) or (p_user is null and r.user_id is null and r.author_name = p_author)))
    union all
    select r.*, x.created_at from public.strom_reels r join public.strom_reel_reposts x on x.reel_id = r.id
     where p_kind = 'reposted' and p_user is not null and x.user_id = p_user
    union all
    select r.*, x.created_at from public.strom_reels r join public.strom_reel_likes x on x.reel_id = r.id
     where p_kind = 'liked' and x.user_id = auth.uid()
    union all
    select r.*, x.created_at from public.strom_reels r join public.strom_reel_saves x on x.reel_id = r.id
     where p_kind = 'saved' and x.user_id = auth.uid()
  )
  select r.id, r.user_id, r.author_name, r.caption, r.video_url, r.thumb_url, r.place, r.topic,
         r.duration, r.is_sample, r.share_count, r.created_at, r.sort_at,
         (select count(*) from public.strom_reel_likes l where l.reel_id = r.id),
         (select count(*) from public.strom_reel_comments c where c.reel_id = r.id),
         (select count(*) from public.strom_reel_reposts p where p.reel_id = r.id),
         exists (select 1 from public.strom_reel_likes l where l.reel_id = r.id and l.user_id = auth.uid()),
         exists (select 1 from public.strom_reel_reposts p where p.reel_id = r.id and p.user_id = auth.uid()),
         exists (select 1 from public.strom_reel_saves s where s.reel_id = r.id and s.user_id = auth.uid())
  from picked r
  where auth.uid() is not null and (p_before is null or r.sort_at < p_before)
  order by r.sort_at desc
  limit least(greatest(coalesce(p_limit, 12), 1), 60);
$$;
revoke all on function public.reel_list(text, uuid, text, integer, timestamptz) from public;
grant execute on function public.reel_list(text, uuid, text, integer, timestamptz) to authenticated;

-- Totals for the reel profile header
create or replace function public.reel_profile_stats(p_user uuid default null, p_author text default null)
returns table (posts bigint, likes bigint, reposts bigint)
language sql
stable
security definer
set search_path = public
as $$
  with mine as (
    select r.id from public.strom_reels r
     where (p_user is not null and r.user_id = p_user) or (p_user is null and r.user_id is null and r.author_name = p_author)
  )
  select (select count(*) from mine),
         (select count(*) from public.strom_reel_likes l where l.reel_id in (select id from mine)),
         (select count(*) from public.strom_reel_reposts x where p_user is not null and x.user_id = p_user)
  where auth.uid() is not null;
$$;
revoke all on function public.reel_profile_stats(uuid, text) from public;
grant execute on function public.reel_profile_stats(uuid, text) to authenticated;
