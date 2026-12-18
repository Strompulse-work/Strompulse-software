-- supabase/chat_seen_1_hour.sql
-- Chat messages now disappear ONE HOUR AFTER THEY ARE SEEN (double blue tick), like WhatsApp's
-- "view once"-style chats. Messages nobody has read yet still go after 48 hours.
--
--   • chat_messages.seen_at  = when every other member of the chat had read the message
--   • a trigger on chat_members fills seen_at whenever someone's last_read_at moves forward
--   • a pg_cron job deletes seen messages after 1 hour (every 5 minutes)
--
-- Run ONCE in Supabase → SQL Editor. Safe to run again.

alter table public.chat_messages add column if not exists seen_at timestamptz;
create index if not exists chat_messages_seen_at_idx on public.chat_messages (seen_at) where seen_at is not null;

create or replace function public.chat_mark_seen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.last_read_at is null then
    return new;
  end if;

  update public.chat_messages m
     set seen_at = now()
   where m.conversation_id = new.conversation_id
     and m.seen_at is null
     and m.created_at <= new.last_read_at
     -- every member except the sender has read it
     and not exists (
       select 1
         from public.chat_members cm
        where cm.conversation_id = m.conversation_id
          and cm.user_id <> m.sender_id
          and (cm.last_read_at is null or cm.last_read_at < m.created_at)
     );
  return new;
end $$;

drop trigger if exists chat_members_mark_seen on public.chat_members;
create trigger chat_members_mark_seen
after update of last_read_at on public.chat_members
for each row execute function public.chat_mark_seen();

-- Messages already read before this script ran start their 1-hour countdown now
update public.chat_messages m
   set seen_at = now()
 where m.seen_at is null
   and not exists (
     select 1
       from public.chat_members cm
      where cm.conversation_id = m.conversation_id
        and cm.user_id <> m.sender_id
        and (cm.last_read_at is null or cm.last_read_at < m.created_at)
   );

-- Cleanup every 5 minutes
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'chat-seen-1-hour';
select cron.schedule(
  'chat-seen-1-hour',
  '*/5 * * * *',
  $$ delete from public.chat_messages where seen_at < now() - interval '1 hour' $$
);
