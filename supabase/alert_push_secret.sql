-- supabase/alert_push_secret.sql
-- Locks send-alert-push (SOS / journey pushes) so only this database can call it.
-- A random password is made here and kept in the private table watcher_config; the trigger sends it
-- and the function checks it. Nobody needs to see or copy it. Safe to run again.

insert into public.watcher_config (key, value)
select 'ALERT_PUSH_SECRET', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
where not exists (select 1 from public.watcher_config where key = 'ALERT_PUSH_SECRET');

create or replace function public.notify_alert_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- A push problem must never stop the alert itself from being saved
  begin
    perform net.http_post(
      url := 'https://evfstgmzwdhtwqogaknp.supabase.co/functions/v1/send-alert-push',
      body := jsonb_build_object('type', 'INSERT', 'schema', 'public', 'table', 'alerts', 'record', to_jsonb(new), 'old_record', null),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-webhook-secret', (select value from public.watcher_config where key = 'ALERT_PUSH_SECRET')
      ),
      timeout_milliseconds := 5000
    );
  exception when others then
    raise warning 'alert push failed: %', sqlerrm;
  end;
  return new;
end $$;

revoke all on function public.notify_alert_push() from public, anon, authenticated;

drop trigger if exists "Trigger SOS Push" on public.alerts;
create trigger "Trigger SOS Push" after insert on public.alerts
  for each row execute function public.notify_alert_push();
