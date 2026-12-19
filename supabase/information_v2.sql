-- supabase/information_v2.sql — run ONCE in Supabase → SQL Editor (after open_posting.sql).
--   1. Communities are Nigerian cities only. Sub-area memberships are removed (a copy is kept in
--      strom_removed_memberships, so this can be undone).
--   2. Comments on Strompulse News, like on a normal post
--   3. Reposts of posts and news
--   4. Numbers for "my community profile"
--   5. Live emergencies on news (filled by the strompulse-news Edge Function)
-- Safe to run again.

begin;

-- =============================================================================================
-- 1. CITIES ONLY
-- =============================================================================================
alter table public.strom_communities add column if not exists is_official boolean not null default false;
alter table public.strom_communities add column if not exists aliases text;   -- other spellings, for search

insert into public.strom_communities (key, name, tier, city, region, country, country_code, lat, lng, aliases, is_official)
select v.key, v.name, 'city', v.name, v.region, 'Nigeria', 'NG', v.lat, v.lng, v.aliases, true
from (values
  ('ng:lagos:lagos', 'Lagos', 'Lagos', 6.5244, 3.3792, 'Eko'),
  ('ng:fct:abuja', 'Abuja', 'FCT', 9.0765, 7.3986, 'FCT'),
  ('ng:oyo:ibadan', 'Ibadan', 'Oyo', 7.3775, 3.9470, null),
  ('ng:oyo:ogbomoso', 'Ogbomoso', 'Oyo', 8.1335, 4.2407, 'Ogbomosho'),
  ('ng:oyo:oyo', 'Oyo', 'Oyo', 7.8500, 3.9333, null),
  ('ng:oyo:iseyin', 'Iseyin', 'Oyo', 7.9667, 3.6000, null),
  ('ng:oyo:saki', 'Saki', 'Oyo', 8.6667, 3.3833, 'Shaki'),
  ('ng:osun:ife', 'Ife', 'Osun', 7.4905, 4.5521, 'Ile-Ife, Ile Ife'),
  ('ng:osun:osogbo', 'Osogbo', 'Osun', 7.7827, 4.5418, 'Oshogbo'),
  ('ng:osun:ilesa', 'Ilesa', 'Osun', 7.6279, 4.7416, 'Ilesha'),
  ('ng:osun:ede', 'Ede', 'Osun', 7.7333, 4.4333, null),
  ('ng:osun:iwo', 'Iwo', 'Osun', 7.6292, 4.1872, null),
  ('ng:osun:ikirun', 'Ikirun', 'Osun', 7.9167, 4.6667, null),
  ('ng:ogun:abeokuta', 'Abeokuta', 'Ogun', 7.1475, 3.3619, null),
  ('ng:ogun:ijebu-ode', 'Ijebu Ode', 'Ogun', 6.8206, 3.9208, 'Ijebu-Ode'),
  ('ng:ogun:sagamu', 'Sagamu', 'Ogun', 6.8485, 3.6463, 'Shagamu'),
  ('ng:ogun:ota', 'Ota', 'Ogun', 6.6833, 3.2333, 'Sango Ota, Otta'),
  ('ng:ogun:ilaro', 'Ilaro', 'Ogun', 6.8890, 3.0142, null),
  ('ng:ondo:akure', 'Akure', 'Ondo', 7.2571, 5.2058, null),
  ('ng:ondo:ondo', 'Ondo', 'Ondo', 7.0932, 4.8353, null),
  ('ng:ondo:owo', 'Owo', 'Ondo', 7.1962, 5.5868, null),
  ('ng:ondo:ikare', 'Ikare', 'Ondo', 7.5167, 5.7500, 'Ikare-Akoko'),
  ('ng:ondo:okitipupa', 'Okitipupa', 'Ondo', 6.5025, 4.7797, null),
  ('ng:ekiti:ado-ekiti', 'Ado Ekiti', 'Ekiti', 7.6211, 5.2214, 'Ado-Ekiti'),
  ('ng:ekiti:ikere-ekiti', 'Ikere Ekiti', 'Ekiti', 7.4975, 5.2306, 'Ikere-Ekiti'),
  ('ng:kwara:ilorin', 'Ilorin', 'Kwara', 8.4966, 4.5426, null),
  ('ng:kwara:offa', 'Offa', 'Kwara', 8.1491, 4.7207, null),
  ('ng:kogi:lokoja', 'Lokoja', 'Kogi', 7.8023, 6.7333, null),
  ('ng:kogi:okene', 'Okene', 'Kogi', 7.5512, 6.2359, null),
  ('ng:kogi:kabba', 'Kabba', 'Kogi', 7.8280, 6.0730, null),
  ('ng:kogi:idah', 'Idah', 'Kogi', 7.1136, 6.7343, null),
  ('ng:niger:minna', 'Minna', 'Niger', 9.6139, 6.5569, null),
  ('ng:niger:suleja', 'Suleja', 'Niger', 9.1806, 7.1794, null),
  ('ng:niger:bida', 'Bida', 'Niger', 9.0804, 6.0100, null),
  ('ng:niger:kontagora', 'Kontagora', 'Niger', 10.3999, 5.4695, null),
  ('ng:benue:makurdi', 'Makurdi', 'Benue', 7.7337, 8.5214, null),
  ('ng:benue:otukpo', 'Otukpo', 'Benue', 7.1905, 8.1300, null),
  ('ng:benue:gboko', 'Gboko', 'Benue', 7.3251, 9.0050, null),
  ('ng:plateau:jos', 'Jos', 'Plateau', 9.8965, 8.8583, null),
  ('ng:plateau:pankshin', 'Pankshin', 'Plateau', 9.3254, 9.4352, null),
  ('ng:nasarawa:lafia', 'Lafia', 'Nasarawa', 8.4966, 8.5157, null),
  ('ng:nasarawa:keffi', 'Keffi', 'Nasarawa', 8.8464, 7.8734, null),
  ('ng:kaduna:kaduna', 'Kaduna', 'Kaduna', 10.5105, 7.4165, null),
  ('ng:kaduna:zaria', 'Zaria', 'Kaduna', 11.0855, 7.7199, null),
  ('ng:kaduna:kafanchan', 'Kafanchan', 'Kaduna', 9.5811, 8.2926, null),
  ('ng:kano:kano', 'Kano', 'Kano', 12.0022, 8.5920, null),
  ('ng:kano:wudil', 'Wudil', 'Kano', 11.8094, 8.8390, null),
  ('ng:katsina:katsina', 'Katsina', 'Katsina', 12.9908, 7.6018, null),
  ('ng:katsina:funtua', 'Funtua', 'Katsina', 11.5233, 7.3081, null),
  ('ng:katsina:daura', 'Daura', 'Katsina', 13.0330, 8.3177, null),
  ('ng:sokoto:sokoto', 'Sokoto', 'Sokoto', 13.0059, 5.2476, null),
  ('ng:zamfara:gusau', 'Gusau', 'Zamfara', 12.1704, 6.6641, null),
  ('ng:kebbi:birnin-kebbi', 'Birnin Kebbi', 'Kebbi', 12.4539, 4.1975, null),
  ('ng:kebbi:argungu', 'Argungu', 'Kebbi', 12.7448, 4.5251, null),
  ('ng:jigawa:dutse', 'Dutse', 'Jigawa', 11.7594, 9.3392, null),
  ('ng:jigawa:hadejia', 'Hadejia', 'Jigawa', 12.4498, 10.0444, null),
  ('ng:bauchi:bauchi', 'Bauchi', 'Bauchi', 10.3158, 9.8442, null),
  ('ng:bauchi:azare', 'Azare', 'Bauchi', 11.6765, 10.1948, null),
  ('ng:gombe:gombe', 'Gombe', 'Gombe', 10.2897, 11.1673, null),
  ('ng:borno:maiduguri', 'Maiduguri', 'Borno', 11.8333, 13.1500, null),
  ('ng:borno:biu', 'Biu', 'Borno', 10.6111, 12.1950, null),
  ('ng:yobe:damaturu', 'Damaturu', 'Yobe', 11.7470, 11.9608, null),
  ('ng:yobe:potiskum', 'Potiskum', 'Yobe', 11.7128, 11.0781, null),
  ('ng:adamawa:yola', 'Yola', 'Adamawa', 9.2035, 12.4954, 'Jimeta'),
  ('ng:adamawa:mubi', 'Mubi', 'Adamawa', 10.2686, 13.2670, null),
  ('ng:taraba:jalingo', 'Jalingo', 'Taraba', 8.8937, 11.3596, null),
  ('ng:taraba:wukari', 'Wukari', 'Taraba', 7.8704, 9.7780, null),
  ('ng:rivers:port-harcourt', 'Port Harcourt', 'Rivers', 4.8156, 7.0498, 'PH, Portharcourt'),
  ('ng:rivers:bonny', 'Bonny', 'Rivers', 4.4514, 7.1707, null),
  ('ng:bayelsa:yenagoa', 'Yenagoa', 'Bayelsa', 4.9267, 6.2676, null),
  ('ng:delta:asaba', 'Asaba', 'Delta', 6.1980, 6.7285, null),
  ('ng:delta:warri', 'Warri', 'Delta', 5.5167, 5.7500, null),
  ('ng:delta:sapele', 'Sapele', 'Delta', 5.8941, 5.6767, null),
  ('ng:delta:ughelli', 'Ughelli', 'Delta', 5.4896, 6.0041, null),
  ('ng:delta:agbor', 'Agbor', 'Delta', 6.2538, 6.1942, null),
  ('ng:edo:benin-city', 'Benin City', 'Edo', 6.3350, 5.6037, 'Benin'),
  ('ng:edo:auchi', 'Auchi', 'Edo', 7.0676, 6.2636, null),
  ('ng:edo:ekpoma', 'Ekpoma', 'Edo', 6.7431, 6.1392, null),
  ('ng:anambra:awka', 'Awka', 'Anambra', 6.2101, 7.0741, null),
  ('ng:anambra:onitsha', 'Onitsha', 'Anambra', 6.1498, 6.7857, null),
  ('ng:anambra:nnewi', 'Nnewi', 'Anambra', 6.0105, 6.9103, null),
  ('ng:enugu:enugu', 'Enugu', 'Enugu', 6.4584, 7.5464, null),
  ('ng:enugu:nsukka', 'Nsukka', 'Enugu', 6.8578, 7.3958, null),
  ('ng:ebonyi:abakaliki', 'Abakaliki', 'Ebonyi', 6.3249, 8.1137, null),
  ('ng:ebonyi:afikpo', 'Afikpo', 'Ebonyi', 5.8926, 7.9353, null),
  ('ng:imo:owerri', 'Owerri', 'Imo', 5.4836, 7.0333, null),
  ('ng:imo:orlu', 'Orlu', 'Imo', 5.7957, 7.0351, null),
  ('ng:imo:okigwe', 'Okigwe', 'Imo', 5.8292, 7.3506, null),
  ('ng:abia:umuahia', 'Umuahia', 'Abia', 5.5249, 7.4946, null),
  ('ng:abia:aba', 'Aba', 'Abia', 5.1066, 7.3667, null),
  ('ng:cross-river:calabar', 'Calabar', 'Cross River', 4.9757, 8.3417, null),
  ('ng:cross-river:ikom', 'Ikom', 'Cross River', 5.9617, 8.7206, null),
  ('ng:cross-river:ogoja', 'Ogoja', 'Cross River', 6.6548, 8.7977, null),
  ('ng:akwa-ibom:uyo', 'Uyo', 'Akwa Ibom', 5.0377, 7.9128, null),
  ('ng:akwa-ibom:eket', 'Eket', 'Akwa Ibom', 4.6423, 7.9244, null),
  ('ng:akwa-ibom:ikot-ekpene', 'Ikot Ekpene', 'Akwa Ibom', 5.1819, 7.7148, null)
) as v(key, name, region, lat, lng, aliases)
on conflict (key) do update
  set name = excluded.name, tier = 'city', city = excluded.city, region = excluded.region, country = 'Nigeria',
      country_code = 'NG', lat = excluded.lat, lng = excluded.lng, aliases = excluded.aliases, is_official = true;

-- Posts for everyone go to this one; it is never listed as a city
insert into public.strom_communities (key, name, tier, country, country_code, lat, lng, is_official)
values ('country-ng', 'Nigeria', 'region', 'Nigeria', 'NG', 9.082, 8.6753, true)
on conflict (key) do update set is_official = true;

-- Areas that were saved as cities by mistake (Opa, Ife Central…)
update public.strom_communities set tier = 'neighbourhood' where not is_official and tier = 'city' and country_code = 'NG';

-- Keep a private copy, then remove everyone from sub-areas
create table if not exists public.strom_removed_memberships (
  community_id uuid not null, user_id uuid not null references auth.users (id) on delete cascade, joined_at timestamptz, notify_alerts boolean,
  removed_at timestamptz not null default now(), primary key (community_id, user_id)
);
alter table public.strom_removed_memberships enable row level security;  -- no policies: nobody but the owner
revoke all on public.strom_removed_memberships from anon, authenticated;

insert into public.strom_removed_memberships (community_id, user_id, joined_at, notify_alerts)
select m.community_id, m.user_id, m.joined_at, m.notify_alerts
  from public.strom_community_members m join public.strom_communities c on c.id = m.community_id
 where not c.is_official
on conflict do nothing;

delete from public.strom_community_members m
 using public.strom_communities c
 where c.id = m.community_id and not c.is_official;

-- The app can no longer create communities or join anything that isn't a city
create or replace function public.ensure_community(p_key text, p_name text, p_tier text, p_lat double precision, p_lng double precision, p_place_id text default null, p_address text default null, p_city text default null, p_region text default null, p_country text default null, p_country_code text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select id into cid from public.strom_communities where key = lower(trim(coalesce(p_key, '')));
  if cid is null then raise exception 'cities_only'; end if;
  return cid;
end $$;

create or replace function public.join_community(p_id uuid)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare n int; ok boolean;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select is_official into ok from public.strom_communities where id = p_id;
  if ok is null then raise exception 'not_found'; end if;
  if not ok then raise exception 'cities_only'; end if;
  if (select count(*) from public.strom_community_members where user_id = auth.uid()) >= 50 then raise exception 'too_many_communities'; end if;
  insert into public.strom_community_members (community_id, user_id) values (p_id, auth.uid())
  on conflict do nothing;
  select member_count into n from public.strom_communities where id = p_id;
  return n;
end $$;

-- Every city, with my membership and distance
create or replace function public.city_communities(p_lat double precision default null, p_lng double precision default null)
returns table(id uuid, key text, name text, tier text, address text, city text, region text, country text, country_code text, lat double precision, lng double precision, member_count integer, post_count integer, last_post_at timestamptz, is_member boolean, distance_km double precision, aliases text)
language sql stable security definer set search_path to 'public' as $$
  select c.id, c.key, c.name, c.tier, c.address, c.city, c.region, c.country, c.country_code, c.lat, c.lng,
         c.member_count, c.post_count, c.last_post_at,
         exists (select 1 from public.strom_community_members m where m.community_id = c.id and m.user_id = auth.uid()),
         case when p_lat is null or p_lng is null then null else public.strom_km(p_lat, p_lng, c.lat, c.lng) end,
         c.aliases
  from public.strom_communities c
  where c.is_official and c.tier = 'city'
  order by c.name
$$;
revoke execute on function public.city_communities(double precision, double precision) from public, anon;
grant execute on function public.city_communities(double precision, double precision) to authenticated;

-- Phones that haven't updated yet use these two: cities only there as well
create or replace function public.communities_near(p_lat double precision, p_lng double precision, p_radius_km double precision default 30, p_limit integer default 40)
returns table(id uuid, key text, name text, tier text, address text, city text, region text, country text, country_code text, lat double precision, lng double precision, member_count integer, post_count integer, last_post_at timestamptz, is_member boolean, distance_km double precision)
language sql stable security definer set search_path to 'public' as $$
  select c.id, c.key, c.name, c.tier, c.address, c.city, c.region, c.country, c.country_code, c.lat, c.lng,
         c.member_count, c.post_count, c.last_post_at,
         exists (select 1 from public.strom_community_members m where m.community_id = c.id and m.user_id = auth.uid()),
         public.strom_km(p_lat, p_lng, c.lat, c.lng)
  from public.strom_communities c
  where c.is_official and c.tier = 'city'
    and public.strom_km(p_lat, p_lng, c.lat, c.lng) <= least(p_radius_km, 200)
  order by public.strom_km(p_lat, p_lng, c.lat, c.lng)
  limit least(coalesce(p_limit, 40), 100)
$$;

create or replace function public.search_communities(p_q text, p_lat double precision default null, p_lng double precision default null)
returns table(id uuid, key text, name text, tier text, address text, city text, region text, country text, country_code text, lat double precision, lng double precision, member_count integer, post_count integer, last_post_at timestamptz, is_member boolean, distance_km double precision)
language sql stable security definer set search_path to 'public' as $$
  select c.id, c.key, c.name, c.tier, c.address, c.city, c.region, c.country, c.country_code, c.lat, c.lng,
         c.member_count, c.post_count, c.last_post_at,
         exists (select 1 from public.strom_community_members m where m.community_id = c.id and m.user_id = auth.uid()),
         case when p_lat is null or p_lng is null then null else public.strom_km(p_lat, p_lng, c.lat, c.lng) end
  from public.strom_communities c
  where c.is_official and c.tier = 'city' and char_length(trim(coalesce(p_q, ''))) >= 2
    and (c.name ilike '%' || trim(p_q) || '%' or c.aliases ilike '%' || trim(p_q) || '%' or c.region ilike '%' || trim(p_q) || '%')
  order by (lower(c.name) = lower(trim(p_q))) desc, c.member_count desc, c.name
  limit 25
$$;

-- =============================================================================================
-- 2. COMMENTS ON STROMPULSE NEWS
-- =============================================================================================
alter table public.strompulse_news add column if not exists comment_count integer not null default 0;
alter table public.strompulse_news add column if not exists repost_count  integer not null default 0;

create table if not exists public.strompulse_news_comments (
  id           uuid primary key default gen_random_uuid(),
  news_id      uuid not null references public.strompulse_news (id) on delete cascade,
  parent_id    uuid references public.strompulse_news_comments (id) on delete cascade,
  author_id    uuid not null references auth.users (id) on delete cascade,
  body         text not null check (char_length(body) between 1 and 1500),
  report_count integer not null default 0,
  is_removed   boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists strompulse_news_comments_news_idx on public.strompulse_news_comments (news_id, created_at);
create index if not exists strompulse_news_comments_author_idx on public.strompulse_news_comments (author_id, created_at);
alter table public.strompulse_news_comments enable row level security;
-- Reading is for live updates; writing only through the functions below
drop policy if exists "news comments readable" on public.strompulse_news_comments;
create policy "news comments readable" on public.strompulse_news_comments for select to authenticated using (not is_removed);

create table if not exists public.strompulse_news_comment_reports (
  comment_id  uuid not null references public.strompulse_news_comments (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason      text not null default 'other',
  details     text check (char_length(details) <= 500),
  created_at  timestamptz not null default now(),
  primary key (comment_id, reporter_id)
);
alter table public.strompulse_news_comment_reports enable row level security;

-- Counted from the rows themselves, so replies removed together with their comment are right too
create or replace function public.count_news_comments() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare nid uuid := coalesce(new.news_id, old.news_id);
begin
  update public.strompulse_news n
     set comment_count = (select count(*) from public.strompulse_news_comments x where x.news_id = nid and not x.is_removed)
   where n.id = nid;
  return null;
end $$;
drop trigger if exists count_news_comments on public.strompulse_news_comments;
create trigger count_news_comments after insert or delete or update of is_removed on public.strompulse_news_comments
  for each row execute function public.count_news_comments();

create or replace function public.news_comments(p_news uuid)
returns table(id uuid, post_id uuid, parent_id uuid, author_id uuid, author_name text, body text, created_at timestamptz, edited_at timestamptz, is_mine boolean, can_delete boolean)
language sql stable security definer set search_path to 'public' as $$
  select c.id, c.news_id, c.parent_id, c.author_id, public.chat_display_name(c.author_id), c.body,
         c.created_at, null::timestamptz, c.author_id = auth.uid(), c.author_id = auth.uid()
  from public.strompulse_news_comments c
  where c.news_id = p_news and not c.is_removed and not public.strom_blocked_between(auth.uid(), c.author_id)
  order by c.created_at
  limit 500
$$;

create or replace function public.add_news_comment(p_news uuid, p_body text, p_parent uuid default null)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  me uuid := auth.uid();
  b  text := trim(coalesce(p_body, ''));
  cid uuid;
  parent_author uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.strompulse_news where id = p_news) then raise exception 'not_found'; end if;
  if char_length(b) < 1 or char_length(b) > 1500 then raise exception 'invalid_comment'; end if;
  if public.strom_is_abusive(b) then raise exception 'inappropriate_content'; end if;
  if (select count(*) from public.strompulse_news_comments where author_id = me and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'slow_down';
  end if;
  if p_parent is not null then
    select author_id into parent_author from public.strompulse_news_comments where id = p_parent and news_id = p_news and not is_removed;
    if parent_author is null then raise exception 'not_found'; end if;
    if public.strom_blocked_between(me, parent_author) then raise exception 'blocked'; end if;
  end if;

  insert into public.strompulse_news_comments (news_id, parent_id, author_id, body) values (p_news, p_parent, me, b) returning id into cid;

  if parent_author is not null and parent_author <> me then
    perform public.strom_push(array[parent_author], '↩️ ' || public.chat_display_name(me) || ' replied to your comment', left(b, 140),
      jsonb_build_object('type', 'news_comment', 'newsId', p_news, 'commentId', cid));
  end if;
  return cid;
end $$;

create or replace function public.delete_news_comment(p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  delete from public.strompulse_news_comments where id = p_id and author_id = auth.uid();
  if not found then raise exception 'not_allowed'; end if;
end $$;

-- Hidden automatically after 3 different people report it, like post comments
create or replace function public.report_news_comment(p_comment uuid, p_reason text default 'other', p_details text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  insert into public.strompulse_news_comment_reports (comment_id, reporter_id, reason, details)
  values (p_comment, auth.uid(), left(coalesce(p_reason, 'other'), 40), nullif(left(trim(coalesce(p_details, '')), 500), ''))
  on conflict do nothing;
  if not found then return; end if;
  update public.strompulse_news_comments set report_count = report_count + 1, is_removed = (report_count + 1) >= 3 where id = p_comment;
end $$;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'strompulse_news_comments') then
    alter publication supabase_realtime add table public.strompulse_news_comments;
  end if;
end $$;

-- =============================================================================================
-- 3. REPOSTS
-- =============================================================================================
alter table public.strom_posts add column if not exists repost_count integer not null default 0;

create table if not exists public.strom_reposts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  post_id    uuid references public.strom_posts (id) on delete cascade,
  news_id    uuid references public.strompulse_news (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (num_nonnulls(post_id, news_id) = 1)
);
create unique index if not exists strom_reposts_post_idx on public.strom_reposts (post_id, user_id) where post_id is not null;
create unique index if not exists strom_reposts_news_idx on public.strom_reposts (news_id, user_id) where news_id is not null;
create index if not exists strom_reposts_recent_idx on public.strom_reposts (created_at desc);
create index if not exists strom_reposts_user_idx on public.strom_reposts (user_id, created_at desc);
alter table public.strom_reposts enable row level security;
drop policy if exists "reposts own" on public.strom_reposts;
create policy "reposts own" on public.strom_reposts for select to authenticated using (auth.uid() = user_id);

create or replace function public.count_reposts() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare r public.strom_reposts%rowtype;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if r.post_id is not null then
    update public.strom_posts p set repost_count = (select count(*) from public.strom_reposts x where x.post_id = r.post_id) where p.id = r.post_id;
  else
    update public.strompulse_news n set repost_count = (select count(*) from public.strom_reposts x where x.news_id = r.news_id) where n.id = r.news_id;
  end if;
  return null;
end $$;
drop trigger if exists count_reposts on public.strom_reposts;
create trigger count_reposts after insert or delete on public.strom_reposts for each row execute function public.count_reposts();

-- Same card as before plus the two repost columns at the end
create or replace view public.strom_post_cards as
 select p.id, p.community_id, c.name as community_name, c.tier as community_tier, c.city as community_city,
    p.author_id, public.chat_display_name(p.author_id) as author_name, p.category, p.tag, p.title, p.body, p.media,
    p.comments_enabled, p.like_count, p.comment_count, p.share_count, p.created_at, p.edited_at,
    (exists (select 1 from public.strom_post_likes l where l.post_id = p.id and l.user_id = auth.uid())) as liked_by_me,
    (exists (select 1 from public.strom_saved_posts s where s.post_id = p.id and s.user_id = auth.uid())) as saved_by_me,
    (exists (select 1 from public.strom_community_members m where m.community_id = p.community_id and m.user_id = auth.uid())) as is_member,
    (p.author_id = auth.uid()) as is_mine,
    c.lat as community_lat, c.lng as community_lng,
    p.repost_count,
    (exists (select 1 from public.strom_reposts r where r.post_id = p.id and r.user_id = auth.uid())) as reposted_by_me
   from public.strom_posts p
     join public.strom_communities c on c.id = p.community_id
  where not p.is_removed and not public.strom_blocked_between(auth.uid(), p.author_id);

create or replace function public.toggle_repost(p_post uuid default null, p_news uuid default null)
returns table(reposted boolean, repost_count integer) language plpgsql security definer set search_path to 'public' as $$
declare
  me uuid := auth.uid();
  author uuid;
  now_on boolean;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if num_nonnulls(p_post, p_news) <> 1 then raise exception 'not_found'; end if;

  delete from public.strom_reposts r where r.user_id = me and (r.post_id = p_post or r.news_id = p_news);
  if found then
    now_on := false;
  else
    if p_post is not null then
      select p.author_id into author from public.strom_posts p where p.id = p_post and not p.is_removed;
      if author is null then raise exception 'not_found'; end if;
      if public.strom_blocked_between(me, author) then raise exception 'blocked'; end if;
    elsif not exists (select 1 from public.strompulse_news n where n.id = p_news) then
      raise exception 'not_found';
    end if;
    if (select count(*) from public.strom_reposts r where r.user_id = me and r.created_at > now() - interval '10 minutes') >= 30 then
      raise exception 'slow_down';
    end if;
    insert into public.strom_reposts (user_id, post_id, news_id) values (me, p_post, p_news) on conflict do nothing;
    now_on := true;
  end if;

  if p_post is not null then
    return query select now_on, p.repost_count from public.strom_posts p where p.id = p_post;
  else
    return query select now_on, n.repost_count from public.strompulse_news n where n.id = p_news;
  end if;
end $$;

-- Newest reposts, from everyone or from one person
create or replace function public.repost_feed(p_user uuid default null, p_limit integer default 30)
returns table(id uuid, user_id uuid, user_name text, post_id uuid, news_id uuid, created_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  select r.id, r.user_id, public.chat_display_name(r.user_id), r.post_id, r.news_id, r.created_at
  from public.strom_reposts r
  left join public.strom_posts p on p.id = r.post_id
  where auth.uid() is not null
    and (p_user is null or r.user_id = p_user)
    and not public.strom_blocked_between(auth.uid(), r.user_id)
    and (r.post_id is null or (not p.is_removed and not public.strom_blocked_between(auth.uid(), p.author_id)))
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100)
$$;

create or replace function public.posts_by_ids(p_ids uuid[])
returns setof public.strom_post_cards language sql stable security definer set search_path to 'public' as $$
  select v.* from public.strom_post_cards v where auth.uid() is not null and v.id = any (p_ids[1:100])
$$;

-- =============================================================================================
-- 4. COMMUNITY PROFILE NUMBERS
-- =============================================================================================
create or replace function public.strom_user_stats(p_user uuid)
returns table(posts integer, likes integer, comments integer, reposts integer, cities integer)
language sql stable security definer set search_path to 'public' as $$
  select
    (select count(*)::int from public.strom_posts p where p.author_id = p_user and not p.is_removed),
    (select coalesce(sum(p.like_count), 0)::int from public.strom_posts p where p.author_id = p_user and not p.is_removed),
    (select count(*)::int from public.strom_comments c where c.author_id = p_user and not c.is_removed)
      + (select count(*)::int from public.strompulse_news_comments n where n.author_id = p_user and not n.is_removed),
    (select count(*)::int from public.strom_reposts r where r.user_id = p_user),
    (select count(*)::int from public.strom_community_members m join public.strom_communities c on c.id = m.community_id
      where m.user_id = p_user and c.is_official and c.tier = 'city')
  where auth.uid() is not null
$$;

-- News people saved, commented on or reposted stays when the 14-day clean-up runs
create or replace function public.keep_saved_news() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from public.strompulse_news_saves s where s.news_id = old.id)
     or exists (select 1 from public.strompulse_news_comments c where c.news_id = old.id)
     or exists (select 1 from public.strom_reposts r where r.news_id = old.id) then
    return null;
  end if;
  return old;
end $$;

-- =============================================================================================
-- 5. LIVE EMERGENCIES
-- =============================================================================================
alter table public.strompulse_news add column if not exists emergency_kind  text;         -- fire, explosion, flood…
alter table public.strompulse_news add column if not exists emergency_place text;         -- Lagos, Osun…
alter table public.strompulse_news add column if not exists emergency_at    timestamptz;  -- when the alert went out
create index if not exists strompulse_news_emergency_idx on public.strompulse_news (emergency_at desc) where emergency_at is not null;

-- Only people who are signed in may call these
do $$
declare f text;
begin
  foreach f in array array['news_comments(uuid)', 'add_news_comment(uuid, text, uuid)', 'delete_news_comment(uuid)', 'report_news_comment(uuid, text, text)',
                           'toggle_repost(uuid, uuid)', 'repost_feed(uuid, integer)', 'posts_by_ids(uuid[])', 'strom_user_stats(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
-- The name is spelled Strompulse everywhere, also in texts the database writes itself
do $$
declare f record;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f' and p.prosrc like '%StromPulse%' loop
    execute replace(pg_get_functiondef(f.oid), 'StromPulse', 'Strompulse');
  end loop;
end $$;

-- Look for news (and emergencies) every 15 minutes
select cron.alter_job(jobid, schedule := '*/15 * * * *') from cron.job where jobname = 'strompulse-news';

commit;
