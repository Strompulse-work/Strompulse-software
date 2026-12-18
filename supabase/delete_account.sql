-- supabase/delete_account.sql
-- "Delete my account" in Profile calls  rpc('delete_my_account').
-- It removes the signed-in user's own rows from every table that points at their account,
-- then deletes the login itself (auth.users). Only ever acts on auth.uid() — the caller.
-- Run ONCE in Supabase → SQL Editor.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
  fk record;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;

  -- Every column (in public) with a foreign key to auth.users(id): delete this user's rows
  for fk in
    select cl.relname as tbl, att.attname as col
      from pg_constraint con
      join pg_class cl on cl.oid = con.conrelid
      join pg_namespace ns on ns.oid = cl.relnamespace
      join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
     where con.contype = 'f'
       and con.confrelid = 'auth.users'::regclass
       and ns.nspname = 'public'
  loop
    begin
      execute format('delete from public.%I where %I = $1', fk.tbl, fk.col) using uid;
    exception when others then
      raise notice 'Could not clean %.%: %', fk.tbl, fk.col, sqlerrm;
    end;
  end loop;

  -- Common tables keyed by user id without a foreign key
  begin delete from public.profiles where id = uid; exception when others then null; end;
  begin delete from public.chat_profiles where user_id = uid; exception when others then null; end;
  begin delete from public.chat_members where user_id = uid; exception when others then null; end;

  -- Profile photos
  begin delete from storage.objects where bucket_id = 'avatars' and owner = uid; exception when others then null; end;

  delete from auth.users where id = uid;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
