-- supabase/strompulse_v8_activity_text_moments.sql
-- 1) ACTIVITY NOTIFICATIONS: someone likes, comments on, reposts or saves my Stromreel or post,
--    or replies to my comment → a row in strom_activity for me (shown on the Notifications tab, live),
--    plus a push to their phone (sent straight to Expo, like chat messages).
-- 2) TEXT STROMOMENTS: a moment can be just text on a coloured background (like WhatsApp status).
-- Safe to run more than once.

-- =============================================================================================
-- 1) ACTIVITY
-- =============================================================================================
create table if not exists public.strom_activity (
  id           uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id     uuid not null references auth.users(id) on delete cascade,
  kind         text not null check (kind in ('like', 'comment', 'reply', 'repost', 'save')),
  target       text not null check (target in ('reel', 'post', 'news')),
  reel_id      uuid,
  post_id      uuid,
  news_id      uuid,
  comment_id   uuid,
  preview      text,
  created_at   timestamptz not null default now()
);
create index if not exists strom_activity_recipient_idx on public.strom_activity (recipient_id, created_at desc);

alter table public.strom_activity enable row level security;
drop policy if exists "activity: read mine" on public.strom_activity;
create policy "activity: read mine" on public.strom_activity for select using (recipient_id = auth.uid());
drop policy if exists "activity: delete mine" on public.strom_activity;
create policy "activity: delete mine" on public.strom_activity for delete using (recipient_id = auth.uid());
-- No insert/update policy: only the triggers below (security definer) write here.

-- What the app shows: the activity plus the actor's current name
create or replace function public.my_activity(p_days int default 14)
returns table (id uuid, actor_id uuid, actor_name text, kind text, target text, reel_id uuid, post_id uuid, news_id uuid, comment_id uuid, preview text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.actor_id, coalesce(p.display_name, 'A Stromer'), a.kind, a.target, a.reel_id, a.post_id, a.news_id, a.comment_id, a.preview, a.created_at
    from public.strom_activity a
    left join public.chat_profiles p on p.user_id = a.actor_id
   where a.recipient_id = auth.uid()
     and a.created_at > now() - make_interval(days => least(greatest(p_days, 1), 14))
     and not exists (select 1 from public.strom_blocks b
                      where (b.blocker_id = a.recipient_id and b.blocked_id = a.actor_id)
                         or (b.blocker_id = a.actor_id and b.blocked_id = a.recipient_id))
   order by a.created_at desc
   limit 200;
$$;
grant execute on function public.my_activity(int) to authenticated;

-- One place that decides whether to record it
create or replace function public.strom_activity_add(
  p_recipient uuid, p_actor uuid, p_kind text, p_target text,
  p_reel uuid, p_post uuid, p_news uuid, p_comment uuid, p_preview text
) returns void language plpgsql security definer set search_path = public, auth as $$
declare
  repeated int := 0;
  new_id   uuid;
  who      text;
  what     text;
  t        text;
  b        text;
  payload  jsonb;
  pv       text := left(nullif(trim(regexp_replace(coalesce(p_preview, ''), '\s+', ' ', 'g')), ''), 160);
begin
  if p_recipient is null or p_actor is null or p_recipient = p_actor then return; end if;
  if exists (select 1 from public.strom_blocks
              where (blocker_id = p_recipient and blocked_id = p_actor) or (blocker_id = p_actor and blocked_id = p_recipient)) then
    return;
  end if;
  -- Liking, saving or reposting again (after undoing it) is still one notification, and no second push
  if p_kind in ('like', 'save', 'repost') then
    delete from public.strom_activity
     where recipient_id = p_recipient and actor_id = p_actor and kind = p_kind and target = p_target
       and reel_id is not distinct from p_reel and post_id is not distinct from p_post and news_id is not distinct from p_news;
    get diagnostics repeated = row_count;
  end if;
  insert into public.strom_activity (recipient_id, actor_id, kind, target, reel_id, post_id, news_id, comment_id, preview)
  values (p_recipient, p_actor, p_kind, p_target, p_reel, p_post, p_news, p_comment, pv)
  returning id into new_id;
  if repeated > 0 then return; end if;

  -- Push to the person's phones (straight to Expo, like chat messages)
  begin
    who  := coalesce(public.chat_display_name(p_actor), 'A Stromer');
    what := case p_target when 'reel' then 'your Stromreel' when 'news' then 'your comment' else 'your post' end;
    t := case p_kind
           when 'like'    then who || ' liked ' || what
           when 'comment' then who || ' commented on ' || what
           when 'reply'   then who || ' replied to you'
           when 'repost'  then who || ' reposted ' || what
           when 'save'    then who || ' saved ' || what
         end;
    b := case when p_kind in ('comment', 'reply') then coalesce('"' || pv || '"', 'Tap to see it')
              else coalesce(pv, 'Tap to see it') end;
    select jsonb_agg(jsonb_build_object(
             'to', tk.push_token, 'title', t, 'body', b,
             'sound', 'default', 'channelId', 'default', 'priority', 'high',
             'data', jsonb_build_object('type', 'activity_' || p_target || '_' || p_kind, 'activityId', new_id,
                                        'reelId', p_reel, 'postId', p_post, 'newsId', p_news,
                                        'senderId', p_actor, 'senderName', who, 'createdAt', now())))
      into payload
      from (select distinct ut.push_token from public.user_tokens ut
             where ut.user_id = p_recipient and ut.push_token is not null limit 20) tk;
    if payload is not null then
      perform net.http_post(
        url     := 'https://exp.host/--/api/v2/push/send',
        body    := payload,
        headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
      );
    end if;
  exception when others then
    raise warning 'activity push failed: %', sqlerrm;
  end;
end $$;
revoke all on function public.strom_activity_add(uuid, uuid, text, text, uuid, uuid, uuid, uuid, text) from public, anon, authenticated;

-- ---------- Stromreels ----------
create or replace function public.strom_activity_on_reel() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner uuid; cap text;
begin
  select user_id, caption into owner, cap from public.strom_reels where id = new.reel_id;
  if TG_TABLE_NAME = 'strom_reel_likes' then
    perform public.strom_activity_add(owner, new.user_id, 'like', 'reel', new.reel_id, null, null, null, cap);
  elsif TG_TABLE_NAME = 'strom_reel_comments' then
    perform public.strom_activity_add(owner, new.user_id, 'comment', 'reel', new.reel_id, null, null, new.id, new.body);
  elsif TG_TABLE_NAME = 'strom_reel_reposts' then
    perform public.strom_activity_add(owner, new.user_id, 'repost', 'reel', new.reel_id, null, null, null, cap);
  elsif TG_TABLE_NAME = 'strom_reel_saves' then
    perform public.strom_activity_add(owner, new.user_id, 'save', 'reel', new.reel_id, null, null, null, cap);
  end if;
  return new;
exception when others then
  return new; -- a notification must never stop the like / comment itself
end $$;

drop trigger if exists strom_activity_reel_like on public.strom_reel_likes;
create trigger strom_activity_reel_like after insert on public.strom_reel_likes for each row execute function public.strom_activity_on_reel();
drop trigger if exists strom_activity_reel_comment on public.strom_reel_comments;
create trigger strom_activity_reel_comment after insert on public.strom_reel_comments for each row execute function public.strom_activity_on_reel();
drop trigger if exists strom_activity_reel_repost on public.strom_reel_reposts;
create trigger strom_activity_reel_repost after insert on public.strom_reel_reposts for each row execute function public.strom_activity_on_reel();
drop trigger if exists strom_activity_reel_save on public.strom_reel_saves;
create trigger strom_activity_reel_save after insert on public.strom_reel_saves for each row execute function public.strom_activity_on_reel();

-- ---------- Community posts ----------
create or replace function public.strom_activity_on_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner uuid; ttl text; parent_author uuid;
begin
  if TG_TABLE_NAME = 'strom_reposts' and new.post_id is null then return new; end if; -- a news repost: no author to tell
  select author_id, title into owner, ttl from public.strom_posts where id = new.post_id and not is_removed;
  if owner is null then return new; end if;
  if TG_TABLE_NAME = 'strom_post_likes' then
    perform public.strom_activity_add(owner, new.user_id, 'like', 'post', null, new.post_id, null, null, ttl);
  elsif TG_TABLE_NAME = 'strom_saved_posts' then
    perform public.strom_activity_add(owner, new.user_id, 'save', 'post', null, new.post_id, null, null, ttl);
  elsif TG_TABLE_NAME = 'strom_reposts' then
    perform public.strom_activity_add(owner, new.user_id, 'repost', 'post', null, new.post_id, null, null, ttl);
  elsif TG_TABLE_NAME = 'strom_comments' then
    if new.parent_id is not null then
      select author_id into parent_author from public.strom_comments where id = new.parent_id;
      perform public.strom_activity_add(parent_author, new.author_id, 'reply', 'post', null, new.post_id, null, new.id, new.body);
    end if;
    if parent_author is distinct from owner then
      perform public.strom_activity_add(owner, new.author_id, 'comment', 'post', null, new.post_id, null, new.id, new.body);
    end if;
  end if;
  return new;
exception when others then
  return new;
end $$;

drop trigger if exists strom_activity_post_like on public.strom_post_likes;
create trigger strom_activity_post_like after insert on public.strom_post_likes for each row execute function public.strom_activity_on_post();
drop trigger if exists strom_activity_post_save on public.strom_saved_posts;
create trigger strom_activity_post_save after insert on public.strom_saved_posts for each row execute function public.strom_activity_on_post();
drop trigger if exists strom_activity_post_repost on public.strom_reposts;
create trigger strom_activity_post_repost after insert on public.strom_reposts for each row execute function public.strom_activity_on_post();
drop trigger if exists strom_activity_post_comment on public.strom_comments;
create trigger strom_activity_post_comment after insert on public.strom_comments for each row execute function public.strom_activity_on_post();

-- ---------- Replies to my comment on a Strompulse News story ----------
create or replace function public.strom_activity_on_news_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare parent_author uuid;
begin
  if new.parent_id is null then return new; end if;
  select author_id into parent_author from public.strompulse_news_comments where id = new.parent_id;
  perform public.strom_activity_add(parent_author, new.author_id, 'reply', 'news', null, null, new.news_id, new.id, new.body);
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists strom_activity_news_reply on public.strompulse_news_comments;
create trigger strom_activity_news_reply after insert on public.strompulse_news_comments for each row execute function public.strom_activity_on_news_comment();

-- Live updates on the Notifications tab
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'strom_activity') then
    alter publication supabase_realtime add table public.strom_activity;
  end if;
end $$;

-- Old activity goes after 2 weeks, like every notification
do $$ begin
  perform cron.unschedule('strom-activity-cleanup') where exists (select 1 from cron.job where jobname = 'strom-activity-cleanup');
  perform cron.schedule('strom-activity-cleanup', '17 3 * * *', $c$delete from public.strom_activity where created_at < now() - interval '14 days'$c$);
end $$;

-- =============================================================================================
-- 2) TEXT STROMOMENTS
-- =============================================================================================
alter table public.strom_moments add column if not exists bg_color text;
alter table public.strom_moments add column if not exists font text;
alter table public.strom_moments drop constraint if exists strom_moments_media_type_check;
alter table public.strom_moments add constraint strom_moments_media_type_check check (media_type in ('image', 'video', 'text'));
alter table public.strom_moments drop constraint if exists strom_moments_text_check;
alter table public.strom_moments add constraint strom_moments_text_check
  check (media_type <> 'text' or (char_length(coalesce(caption, '')) between 1 and 300));

drop function if exists public.moment_feed();
create function public.moment_feed()
returns table (id uuid, user_id uuid, author_name text, avatar_url text, media_type text, media_url text, caption text, duration real,
               created_at timestamptz, expires_at timestamptz, seen_by_me boolean, view_count bigint, bg_color text, font text)
language sql stable security definer set search_path = public as $$
  select m.id, m.user_id, coalesce(p.display_name, m.author_name), p.avatar_url, m.media_type, m.media_url, m.caption,
         m.duration, m.created_at, m.expires_at,
         exists (select 1 from public.strom_moment_views v where v.moment_id = m.id and v.viewer_id = auth.uid()),
         case when m.user_id = auth.uid() then (select count(*) from public.strom_moment_views v where v.moment_id = m.id and v.viewer_id <> m.user_id) else 0 end,
         m.bg_color, m.font
    from public.strom_moments m
    left join public.chat_profiles p on p.user_id = m.user_id
   where auth.uid() is not null and m.expires_at > now() and public.strom_moment_visible(m.user_id)
   order by m.user_id, m.created_at;
$$;
grant execute on function public.moment_feed() to authenticated;
