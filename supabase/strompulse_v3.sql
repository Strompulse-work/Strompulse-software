-- supabase/strompulse_v3.sql — run ONCE in Supabase → SQL Editor. Safe to run again.
--   1. "online" / "last seen" in chats       (chat_profiles.last_seen_at, touch_last_seen, last_seen_of)
--   2. Emergency contacts "On Strompulse"   (strompulse_users_by_phone)
--   3. Strompulse News covers ALL Nigerian news (sports, music, politics, entertainment, business, tech,
--      education, faith, general) — widens the category check
--   4. Reels: short videos about what is happening in Nigeria (likes, comments, reposts, shares) + samples

-- =============================================================================================
-- 1. Last seen
-- =============================================================================================
alter table public.chat_profiles add column if not exists last_seen_at timestamptz;

create or replace function public.touch_last_seen()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  update public.chat_profiles set last_seen_at = now() where user_id = auth.uid();
end;
$$;
revoke all on function public.touch_last_seen() from public;
grant execute on function public.touch_last_seen() to authenticated;

create or replace function public.last_seen_of(p_ids uuid[])
returns table (user_id uuid, last_seen_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select cp.user_id, cp.last_seen_at
  from public.chat_profiles cp
  where cp.user_id = any (p_ids) and cp.last_seen_at is not null
  limit 200;
$$;
revoke all on function public.last_seen_of(uuid[]) from public;
grant execute on function public.last_seen_of(uuid[]) to authenticated;

-- =============================================================================================
-- 2. Which of my contacts' numbers are on Strompulse (only the numbers I ask about; returns the id only)
-- =============================================================================================
create or replace function public.strompulse_users_by_phone(p_phones text[])
returns table (phone text, user_id uuid)
language sql
stable
security definer
set search_path = public, auth
as $$
  -- Same matching as open_direct_chat_by_phone: the last 10 digits of the account's phone number
  select distinct on (k.ph) k.ph, u.id
  from unnest(p_phones[1:400]) as k(ph)
  join auth.users u
    on public.phone_key(coalesce(nullif(u.phone, ''), u.raw_user_meta_data ->> 'phone')) = public.phone_key(k.ph)
  where auth.uid() is not null and length(public.phone_key(k.ph)) = 10
  order by k.ph, u.created_at
$$;
revoke all on function public.strompulse_users_by_phone(text[]) from public;
grant execute on function public.strompulse_users_by_phone(text[]) to authenticated;

-- =============================================================================================
-- 3. News topics
-- =============================================================================================
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.strompulse_news'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%category%'
  loop
    execute format('alter table public.strompulse_news drop constraint %I', c);
  end loop;
end $$;
alter table public.strompulse_news add constraint strompulse_news_category_check check (category in (
  'electricity', 'security', 'safety', 'sports', 'music', 'politics', 'entertainment',
  'business', 'tech', 'education', 'religion', 'general'
));

-- =============================================================================================
-- 4. Reels
-- =============================================================================================
create table if not exists public.strom_reels (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users (id) on delete cascade,
  author_name  text not null,
  caption      text not null default '' check (char_length(caption) <= 500),
  video_url    text not null,
  thumb_url    text,
  place        text,
  duration     real,
  is_sample    boolean not null default false,
  share_count  integer not null default 0,
  view_count   integer not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists strom_reels_created_idx on public.strom_reels (created_at desc);

create table if not exists public.strom_reel_likes (
  reel_id    uuid not null references public.strom_reels (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
create table if not exists public.strom_reel_reposts (
  reel_id    uuid not null references public.strom_reels (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
create table if not exists public.strom_reel_comments (
  id          uuid primary key default gen_random_uuid(),
  reel_id     uuid not null references public.strom_reels (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  author_name text not null,
  body        text not null check (char_length(body) between 1 and 500),
  created_at  timestamptz not null default now()
);
create index if not exists strom_reel_comments_idx on public.strom_reel_comments (reel_id, created_at);

alter table public.strom_reels enable row level security;
alter table public.strom_reel_likes enable row level security;
alter table public.strom_reel_reposts enable row level security;
alter table public.strom_reel_comments enable row level security;

drop policy if exists "reels read" on public.strom_reels;
create policy "reels read" on public.strom_reels for select to authenticated using (true);
drop policy if exists "reels add own" on public.strom_reels;
create policy "reels add own" on public.strom_reels for insert to authenticated with check (user_id = auth.uid() and is_sample = false);
drop policy if exists "reels delete own" on public.strom_reels;
create policy "reels delete own" on public.strom_reels for delete to authenticated using (user_id = auth.uid());

drop policy if exists "reel likes read" on public.strom_reel_likes;
create policy "reel likes read" on public.strom_reel_likes for select to authenticated using (true);
drop policy if exists "reel likes own" on public.strom_reel_likes;
create policy "reel likes own" on public.strom_reel_likes for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "reel likes undo" on public.strom_reel_likes;
create policy "reel likes undo" on public.strom_reel_likes for delete to authenticated using (user_id = auth.uid());

drop policy if exists "reel reposts read" on public.strom_reel_reposts;
create policy "reel reposts read" on public.strom_reel_reposts for select to authenticated using (true);
drop policy if exists "reel reposts own" on public.strom_reel_reposts;
create policy "reel reposts own" on public.strom_reel_reposts for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "reel reposts undo" on public.strom_reel_reposts;
create policy "reel reposts undo" on public.strom_reel_reposts for delete to authenticated using (user_id = auth.uid());

drop policy if exists "reel comments read" on public.strom_reel_comments;
create policy "reel comments read" on public.strom_reel_comments for select to authenticated using (true);
drop policy if exists "reel comments own" on public.strom_reel_comments;
create policy "reel comments own" on public.strom_reel_comments for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "reel comments delete own" on public.strom_reel_comments;
create policy "reel comments delete own" on public.strom_reel_comments for delete to authenticated using (user_id = auth.uid());

-- Feed with counts and what I did, newest first
create or replace function public.reel_feed(p_limit integer default 20, p_before timestamptz default null)
returns table (
  id uuid, user_id uuid, author_name text, caption text, video_url text, thumb_url text, place text, duration real,
  is_sample boolean, share_count integer, created_at timestamptz,
  like_count bigint, comment_count bigint, repost_count bigint, liked_by_me boolean, reposted_by_me boolean
)
language sql
stable
set search_path = public
as $$
  select r.id, r.user_id, r.author_name, r.caption, r.video_url, r.thumb_url, r.place, r.duration,
         r.is_sample, r.share_count, r.created_at,
         (select count(*) from public.strom_reel_likes l where l.reel_id = r.id),
         (select count(*) from public.strom_reel_comments c where c.reel_id = r.id),
         (select count(*) from public.strom_reel_reposts p where p.reel_id = r.id),
         exists (select 1 from public.strom_reel_likes l where l.reel_id = r.id and l.user_id = auth.uid()),
         exists (select 1 from public.strom_reel_reposts p where p.reel_id = r.id and p.user_id = auth.uid())
  from public.strom_reels r
  where p_before is null or r.created_at < p_before
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;
grant execute on function public.reel_feed(integer, timestamptz) to authenticated;

create or replace function public.reel_shared(p_reel uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.strom_reels set share_count = share_count + 1 where id = p_reel and auth.uid() is not null;
$$;
revoke all on function public.reel_shared(uuid) from public;
grant execute on function public.reel_shared(uuid) to authenticated;

-- Where uploaded videos are kept (each person can only write in their own folder)
insert into storage.buckets (id, name, public, file_size_limit)
values ('reels', 'reels', true, 104857600)
on conflict (id) do update set public = true, file_size_limit = 104857600;

drop policy if exists "reels public read" on storage.objects;
create policy "reels public read" on storage.objects for select using (bucket_id = 'reels');
drop policy if exists "reels own upload" on storage.objects;
create policy "reels own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'reels' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "reels own delete" on storage.objects;
create policy "reels own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'reels' and (storage.foldername(name))[1] = auth.uid()::text);

-- Sample reels so the section isn't empty (free Pexels videos). Remove later with:
--   delete from public.strom_reels where is_sample;
insert into public.strom_reels (id, user_id, author_name, caption, video_url, thumb_url, place, is_sample, created_at)
values
  ('5a0e0001-0000-4000-8000-000000000001', null, 'Taiwo Afolabi',
   'Evening rush on the road right now 🚗 Leave early if you are heading out, the traffic is building up fast.',
   'https://videos.pexels.com/video-files/39877238/17004968_720_1280_30fps.mp4',
   'https://images.pexels.com/videos/39877238/pexels-photo-39877238.jpeg?auto=compress&w=720', 'Lagos', true, now() - interval '25 minutes'),
  ('5a0e0001-0000-4000-8000-000000000002', null, 'Kehinde Afolabi',
   'Market is very busy today 🛍️ Prices of tomatoes and pepper have gone up again. What are you seeing in your area?',
   'https://videos.pexels.com/video-files/38967229/16575816_720_1280_30fps.mp4',
   'https://images.pexels.com/videos/38967229/pexels-photo-38967229.jpeg?auto=compress&w=720', 'Ibadan', true, now() - interval '1 hour 10 minutes'),
  ('5a0e0001-0000-4000-8000-000000000003', null, 'Taiwo Afolabi',
   'Abuja City Gate this evening ✨ Calm and beautiful. Security is everywhere, so movement is smooth.',
   'https://videos.pexels.com/video-files/35236841/14927996_720_1280_30fps.mp4',
   'https://images.pexels.com/videos/35236841/pexels-photo-35236841.jpeg?auto=compress&w=720', 'Abuja', true, now() - interval '3 hours'),
  ('5a0e0001-0000-4000-8000-000000000004', null, 'Kehinde Afolabi',
   'Jumu''ah prayers at the National Mosque, Abuja 🕌 May God bless Nigeria.',
   'https://videos.pexels.com/video-files/39596977/16878571_720_1280_30fps.mp4',
   'https://images.pexels.com/videos/39596977/pexels-photo-39596977.jpeg?auto=compress&w=720', 'Abuja', true, now() - interval '6 hours'),
  ('5a0e0001-0000-4000-8000-000000000005', null, 'Taiwo Afolabi',
   'Sunset over the water in Lagos 🌅 After a long day without light, this view made it better.',
   'https://videos.pexels.com/video-files/38774417/16475134_720_1280_60fps.mp4',
   'https://images.pexels.com/videos/38774417/pexels-photo-38774417.jpeg?auto=compress&w=720', 'Lagos', true, now() - interval '9 hours'),
  ('5a0e0001-0000-4000-8000-000000000006', null, 'Kehinde Afolabi',
   'Harmattan haze is heavy this morning 🌫️ Drive carefully and keep your headlights on.',
   'https://videos.pexels.com/video-files/39310828/16727006_720_1280_30fps.mp4',
   'https://images.pexels.com/videos/39310828/pexels-photo-39310828.jpeg?auto=compress&w=720', 'Lagos', true, now() - interval '20 hours')
on conflict (id) do nothing;
