-- supabase/stromer_push_webhooks.sql
-- Sends Stromers push notifications through the `stromer-push` Edge Function whenever someone
-- posts in a community, comments / replies on a post, or likes a post.
--
-- Run ONCE in Supabase → SQL Editor, after:
--   1. npx supabase functions deploy stromer-push --no-verify-jwt
--   2. npx supabase secrets set STROMER_PUSH_SECRET=<long random string>
--   3. Replacing REPLACE_WITH_STROMER_PUSH_SECRET below with that same string
--      (keep the real secret out of git — paste it only in the SQL editor).
--
-- These are the same kind of triggers the Dashboard creates under Database → Webhooks,
-- so they also show up (and can be edited) there. Running this file again is safe.
--
-- If you already get a push for new posts or comments from an older setup, remove that one first,
-- otherwise people get two notifications for the same thing.

create extension if not exists pg_net;

drop trigger if exists stromer_push_on_post on public.strom_posts;
create trigger stromer_push_on_post
  after insert on public.strom_posts
  for each row execute function supabase_functions.http_request(
    'https://evfstgmzwdhtwqogaknp.supabase.co/functions/v1/stromer-push',
    'POST',
    '{"Content-Type":"application/json","x-webhook-secret":"REPLACE_WITH_STROMER_PUSH_SECRET"}',
    '{}',
    '5000'
  );

drop trigger if exists stromer_push_on_comment on public.strom_comments;
create trigger stromer_push_on_comment
  after insert on public.strom_comments
  for each row execute function supabase_functions.http_request(
    'https://evfstgmzwdhtwqogaknp.supabase.co/functions/v1/stromer-push',
    'POST',
    '{"Content-Type":"application/json","x-webhook-secret":"REPLACE_WITH_STROMER_PUSH_SECRET"}',
    '{}',
    '5000'
  );

-- Likes: delete this block if "Ada liked your post" notifications feel like too much.
drop trigger if exists stromer_push_on_like on public.strom_post_likes;
create trigger stromer_push_on_like
  after insert on public.strom_post_likes
  for each row execute function supabase_functions.http_request(
    'https://evfstgmzwdhtwqogaknp.supabase.co/functions/v1/stromer-push',
    'POST',
    '{"Content-Type":"application/json","x-webhook-secret":"REPLACE_WITH_STROMER_PUSH_SECRET"}',
    '{}',
    '5000'
  );
