-- supabase/sos_sms.sql
-- Counts the SOS texts sent through Termii (Edge Function sos-sms), so each person gets 5 SOS sends a month.
-- Only the server can read or write it. Safe to run again.

create table if not exists public.sos_sms_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  texts integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists sos_sms_log_user_time on public.sos_sms_log (user_id, created_at);
alter table public.sos_sms_log enable row level security;
revoke all on public.sos_sms_log from anon, authenticated;
grant select, insert, update, delete on public.sos_sms_log to service_role;

-- Takes one of this month's sends (Nigerian time). Returns its id, or null when they're used up.
create or replace function public.claim_sos_sms(p_user uuid, p_limit integer default 5)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('sos_sms:' || p_user::text)); -- two taps at once can't both take the last one
  if (select count(*) from public.sos_sms_log
      where user_id = p_user
        and created_at >= date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos') >= p_limit then
    return null;
  end if;
  insert into public.sos_sms_log (user_id) values (p_user) returning id into v_id;
  return v_id;
end $$;

revoke all on function public.claim_sos_sms(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_sos_sms(uuid, integer) to service_role;
