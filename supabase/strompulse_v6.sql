-- supabase/strompulse_v6.sql — Stromreels reposts reach the people you've interacted with, and everything updates live.
-- "Interacted with" (either direction): a direct or group chat together, emergency contacts, an SOS / alert sent,
-- or a journey (location) shared. No followers.
-- Safe to run more than once. Needs strompulse_v3.sql + v4.sql first.

-- =============================================================================================
-- 1. Emergency contacts live on the phone; the app copies just their numbers here (last 10 digits)
-- =============================================================================================
create table if not exists public.strom_contact_links (
  user_id   uuid not null references auth.users (id) on delete cascade,
  phone_key text not null check (char_length(phone_key) = 10),
  primary key (user_id, phone_key)
);
create index if not exists strom_contact_links_phone_idx on public.strom_contact_links (phone_key);
alter table public.strom_contact_links enable row level security;
drop policy if exists "contact links mine" on public.strom_contact_links;
create policy "contact links mine" on public.strom_contact_links for select to authenticated using (user_id = auth.uid());

-- Replace my list with the numbers I have now
create or replace function public.sync_emergency_contacts(p_phones text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  delete from public.strom_contact_links where user_id = auth.uid();
  insert into public.strom_contact_links (user_id, phone_key)
  select distinct auth.uid(), public.phone_key(p)
    from unnest((coalesce(p_phones, '{}'::text[]))[1:200]) as p
   where length(public.phone_key(p)) = 10
  on conflict do nothing;
end $$;
revoke all on function public.sync_emergency_contacts(text[]) from public;
grant execute on function public.sync_emergency_contacts(text[]) to authenticated;

-- =============================================================================================
-- 2. My circle: everyone I've interacted with
-- =============================================================================================
create or replace function public.strom_circle()
returns table (user_id uuid)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  me uuid := auth.uid();
  my_key text := public.my_phone_key();
begin
  if me is null then return; end if;
  return query
  with people as (
    select * from (select u.id, public.phone_key(coalesce(nullif(u.phone, ''), u.raw_user_meta_data ->> 'phone')) as k from auth.users u) x
     where length(x.k) = 10
  ),
  ids as (
    -- chats together (not whole city communities)
    select b.user_id as id
      from public.chat_members a
      join public.chat_members b on b.conversation_id = a.conversation_id
      join public.chat_conversations c on c.id = a.conversation_id
     where a.user_id = me and c.kind in ('direct', 'group')
    union
    -- my emergency contacts / I'm in theirs
    select p.id from public.strom_contact_links l join people p on p.k = l.phone_key where l.user_id = me
    union
    select l.user_id from public.strom_contact_links l where length(coalesce(my_key, '')) = 10 and l.phone_key = my_key
    union
    -- SOS / alerts: they sent me one, or I sent them one
    select al.user_id from public.alerts al
     where length(coalesce(my_key, '')) = 10
       and (public.phone_key(al.recipient_phone) = my_key
            or exists (select 1 from unnest(coalesce(al.recipient_phones, '{}')) rp where public.phone_key(rp) = my_key))
    union
    select p.id from public.alerts al
      cross join lateral unnest(array_append(coalesce(al.recipient_phones, '{}'), al.recipient_phone)) rp
      join people p on p.k = public.phone_key(rp)
     where al.user_id = me
    union
    -- journeys / live location shared with me, or by me
    select j.user_id from public.journey_locations j
     where length(coalesce(my_key, '')) = 10
       and exists (select 1 from unnest(coalesce(j.journey_phones, '{}') || coalesce(j.sos_phones, '{}')) jp where public.phone_key(jp) = my_key)
    union
    select p.id from public.journey_locations j
      cross join lateral unnest(coalesce(j.journey_phones, '{}') || coalesce(j.sos_phones, '{}')) jp
      join people p on p.k = public.phone_key(jp)
     where j.user_id = me
  )
  select distinct ids.id from ids where ids.id is not null and ids.id <> me;
end $$;
revoke all on function public.strom_circle() from public;
grant execute on function public.strom_circle() to authenticated;

-- For the app's live updates: who's in my circle (ids only)
create or replace function public.my_reel_circle()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$ select coalesce(array_agg(user_id), '{}') from public.strom_circle(); $$;
revoke all on function public.my_reel_circle() from public;
grant execute on function public.my_reel_circle() to authenticated;

-- =============================================================================================
-- 3. The feed: a reel someone in my circle reposted comes up again at the time of their repost,
--    with "<name> reposted". Profile tabs work as before.
-- =============================================================================================
drop function if exists public.reel_list(text, uuid, text, integer, timestamptz);
create function public.reel_list(
  p_kind text default 'all', p_user uuid default null, p_author text default null,
  p_limit integer default 12, p_before timestamptz default null
)
returns table (
  id uuid, user_id uuid, author_name text, caption text, video_url text, thumb_url text, place text, topic text,
  duration real, is_sample boolean, share_count integer, created_at timestamptz, sort_at timestamptz,
  like_count bigint, comment_count bigint, repost_count bigint, liked_by_me boolean, reposted_by_me boolean, saved_by_me boolean,
  reposter_id uuid, reposter_name text
)
language sql
stable
security definer
set search_path = public
as $$
  with circle as (
    select c.user_id from public.strom_circle() c where p_kind = 'all'
  ),
  circle_reposts as (
    select distinct on (x.reel_id) x.reel_id, x.user_id, x.created_at
      from public.strom_reel_reposts x
     where x.user_id in (select user_id from circle)
     order by x.reel_id, x.created_at desc
  ),
  picked as (
    select r.*, greatest(r.created_at, coalesce(cr.created_at, r.created_at)) as sort_at,
           case when cr.created_at > r.created_at and cr.user_id <> r.user_id then cr.user_id end as rp_user
      from public.strom_reels r left join circle_reposts cr on cr.reel_id = r.id
     where p_kind = 'all'
    union all
    select r.*, r.created_at, null::uuid from public.strom_reels r
     where p_kind = 'posted' and ((p_user is not null and r.user_id = p_user) or (p_user is null and r.user_id is null and r.author_name = p_author))
    union all
    select r.*, x.created_at, null::uuid from public.strom_reels r join public.strom_reel_reposts x on x.reel_id = r.id
     where p_kind = 'reposted' and p_user is not null and x.user_id = p_user
    union all
    select r.*, x.created_at, null::uuid from public.strom_reels r join public.strom_reel_likes x on x.reel_id = r.id
     where p_kind = 'liked' and x.user_id = auth.uid()
    union all
    select r.*, x.created_at, null::uuid from public.strom_reels r join public.strom_reel_saves x on x.reel_id = r.id
     where p_kind = 'saved' and x.user_id = auth.uid()
  )
  select r.id, r.user_id, r.author_name, r.caption, r.video_url, r.thumb_url, r.place, r.topic,
         r.duration, r.is_sample, r.share_count, r.created_at, r.sort_at,
         (select count(*) from public.strom_reel_likes l where l.reel_id = r.id),
         (select count(*) from public.strom_reel_comments c where c.reel_id = r.id),
         (select count(*) from public.strom_reel_reposts p where p.reel_id = r.id),
         exists (select 1 from public.strom_reel_likes l where l.reel_id = r.id and l.user_id = auth.uid()),
         exists (select 1 from public.strom_reel_reposts p where p.reel_id = r.id and p.user_id = auth.uid()),
         exists (select 1 from public.strom_reel_saves s where s.reel_id = r.id and s.user_id = auth.uid()),
         r.rp_user,
         case when r.rp_user is not null then coalesce(public.chat_display_name(r.rp_user), 'Someone') end
  from picked r
  where auth.uid() is not null and (p_before is null or r.sort_at < p_before)
  order by r.sort_at desc
  limit least(greatest(coalesce(p_limit, 12), 1), 60);
$$;
revoke all on function public.reel_list(text, uuid, text, integer, timestamptz) from public;
grant execute on function public.reel_list(text, uuid, text, integer, timestamptz) to authenticated;

-- =============================================================================================
-- 4. Live updates (like WhatsApp / TikTok): new reels, likes, reposts and comments arrive instantly
-- =============================================================================================
alter table public.strom_reels replica identity full;
alter table public.strom_reel_likes replica identity full;
alter table public.strom_reel_reposts replica identity full;
alter table public.strom_reel_comments replica identity full;
do $$
declare t text;
begin
  foreach t in array array['strom_reels', 'strom_reel_likes', 'strom_reel_reposts', 'strom_reel_comments'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; when undefined_object then null;
    end;
  end loop;
end $$;
