-- supabase/chat_48_hours.sql
-- Chats now keep messages for 48 hours instead of 24 (the app already uses 48 — see DISAPPEAR_HOURS
-- in src/utils/chat.ts). The database side was set up outside this repo, so this script finds the
-- pieces that still say 24 hours and switches them to 48:
--   • scheduled cleanup jobs (pg_cron) that delete old chat messages
--   • database functions that work with chat messages (e.g. the chat list / message loading)
-- It prints every change it makes. Run ONCE in Supabase → SQL Editor and read the NOTICE output.

do $$
declare
  j record;
  f record;
  def text;
  newdef text;
begin
  -- 1) Cleanup jobs
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    for j in select jobid, jobname, command from cron.job where command ilike '%chat_message%' loop
      newdef := regexp_replace(j.command, '''24 hours''|''24 hour''|''1 day''', '''48 hours''', 'gi');
      newdef := regexp_replace(newdef, 'interval ''24h''', 'interval ''48h''', 'gi');
      if newdef <> j.command then
        update cron.job set command = newdef where jobid = j.jobid;
        raise notice 'Updated cron job % (%)', j.jobid, coalesce(j.jobname, '');
      end if;
    end loop;
  end if;

  -- 2) Functions that read or clean chat messages
  for f in
    select p.oid, n.nspname, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
  loop
    def := pg_get_functiondef(f.oid);
    if def ilike '%chat_message%' and def ~* '''(24 hours|24 hour|1 day)''' then
      newdef := regexp_replace(def, '''24 hours''|''24 hour''|''1 day''', '''48 hours''', 'gi');
      execute newdef;
      raise notice 'Updated function %.%', f.nspname, f.proname;
    end if;
  end loop;
end $$;
