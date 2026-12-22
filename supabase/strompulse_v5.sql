-- supabase/strompulse_v5.sql — STROMOMENTS: pictures and short videos (up to 20 s) in Chats that disappear after 24 hours.
-- Who sees my moments: people I share a direct chat or a group chat with (not whole city communities).
-- Safe to run more than once.

create table if not exists public.strom_moments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  author_name text not null,
  media_type  text not null check (media_type in ('image', 'video')),
  media_url   text not null,
  caption     text check (char_length(caption) <= 300),
  duration    real check (duration is null or duration <= 21),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '24 hours'
);
create index if not exists strom_moments_live_idx on public.strom_moments (expires_at, user_id);

create table if not exists public.strom_moment_views (
  moment_id uuid not null references public.strom_moments (id) on delete cascade,
  viewer_id uuid not null references auth.users (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (moment_id, viewer_id)
);

-- Do I share a direct or group chat with this person? (or is it me)
create or replace function public.strom_moment_visible(p_author uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_author = auth.uid() or exists (
    select 1
      from public.chat_members a
      join public.chat_members b on b.conversation_id = a.conversation_id
      join public.chat_conversations c on c.id = a.conversation_id
     where a.user_id = auth.uid() and b.user_id = p_author and c.kind in ('direct', 'group')
  );
$$;
revoke all on function public.strom_moment_visible(uuid) from public;
grant execute on function public.strom_moment_visible(uuid) to authenticated;

alter table public.strom_moments enable row level security;
alter table public.strom_moment_views enable row level security;

drop policy if exists "moments read" on public.strom_moments;
create policy "moments read" on public.strom_moments for select to authenticated
  using (expires_at > now() and public.strom_moment_visible(user_id));
drop policy if exists "moments add own" on public.strom_moments;
create policy "moments add own" on public.strom_moments for insert to authenticated
  with check (user_id = auth.uid() and expires_at <= now() + interval '25 hours');
drop policy if exists "moments delete own" on public.strom_moments;
create policy "moments delete own" on public.strom_moments for delete to authenticated using (user_id = auth.uid());

-- Seen: I can mark what I saw; the owner sees who viewed (through moment_viewers below)
drop policy if exists "moment views add" on public.strom_moment_views;
create policy "moment views add" on public.strom_moment_views for insert to authenticated with check (viewer_id = auth.uid());
drop policy if exists "moment views mine" on public.strom_moment_views;
create policy "moment views mine" on public.strom_moment_views for select to authenticated using (viewer_id = auth.uid());

-- Everything I can see right now, oldest first per person, with names, photos and what I've seen
create or replace function public.moment_feed()
returns table (
  id uuid, user_id uuid, author_name text, avatar_url text, media_type text, media_url text, caption text,
  duration real, created_at timestamptz, expires_at timestamptz, seen_by_me boolean, view_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select m.id, m.user_id, coalesce(p.display_name, m.author_name), p.avatar_url, m.media_type, m.media_url, m.caption,
         m.duration, m.created_at, m.expires_at,
         exists (select 1 from public.strom_moment_views v where v.moment_id = m.id and v.viewer_id = auth.uid()),
         case when m.user_id = auth.uid() then (select count(*) from public.strom_moment_views v where v.moment_id = m.id and v.viewer_id <> m.user_id) else 0 end
    from public.strom_moments m
    left join public.chat_profiles p on p.user_id = m.user_id
   where auth.uid() is not null and m.expires_at > now() and public.strom_moment_visible(m.user_id)
   order by m.user_id, m.created_at;
$$;
revoke all on function public.moment_feed() from public;
grant execute on function public.moment_feed() to authenticated;

-- Who viewed my moment
create or replace function public.moment_viewers(p_moment uuid)
returns table (user_id uuid, name text, avatar_url text, viewed_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select v.viewer_id, coalesce(p.display_name, 'Stromer'), p.avatar_url, v.viewed_at
    from public.strom_moment_views v
    join public.strom_moments m on m.id = v.moment_id
    left join public.chat_profiles p on p.user_id = v.viewer_id
   where v.moment_id = p_moment and m.user_id = auth.uid() and v.viewer_id <> m.user_id
   order by v.viewed_at desc;
$$;
revoke all on function public.moment_viewers(uuid) from public;
grant execute on function public.moment_viewers(uuid) to authenticated;

-- Pictures and videos (each person writes only in their own folder; 30 MB each)
insert into storage.buckets (id, name, public, file_size_limit)
values ('moments', 'moments', true, 31457280)
on conflict (id) do update set public = true, file_size_limit = 31457280;

drop policy if exists "moments public read" on storage.objects;
create policy "moments public read" on storage.objects for select using (bucket_id = 'moments');
drop policy if exists "moments own upload" on storage.objects;
create policy "moments own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'moments' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "moments own delete" on storage.objects;
create policy "moments own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'moments' and (storage.foldername(name))[1] = auth.uid()::text);

-- Live updates in the Chats list when someone posts
do $$ begin
  alter publication supabase_realtime add table public.strom_moments;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- Tidy up every hour: expired moments are removed
create extension if not exists pg_cron;
select cron.unschedule('strom-moments-cleanup') where exists (select 1 from cron.job where jobname = 'strom-moments-cleanup');
select cron.schedule('strom-moments-cleanup', '7 * * * *', $$delete from public.strom_moments where expires_at < now() - interval '1 hour'$$);
