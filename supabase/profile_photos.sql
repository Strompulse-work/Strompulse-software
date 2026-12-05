-- supabase/profile_photos.sql — run ONCE in Supabase → SQL Editor. Safe to run again.
-- Lets other people see your profile photo (on your posts, comments and profile):
--   • a public "avatars" storage bucket where each user can only write inside their own folder
--   • chat_profiles.avatar_url — the photo's public address
--   • profile_photos(ids) — looks up the photos of many users at once (only user id + photo)

-- ---------- storage ----------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

drop policy if exists "avatars public read" on storage.objects;
create policy "avatars public read" on storage.objects for select using (bucket_id = 'avatars');

drop policy if exists "avatars own upload" on storage.objects;
create policy "avatars own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars own update" on storage.objects;
create policy "avatars own update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars own delete" on storage.objects;
create policy "avatars own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- where the photo address is kept ----------
alter table public.chat_profiles add column if not exists avatar_url text;

-- ---------- lookup ----------
create or replace function public.profile_photos(p_ids uuid[])
returns table (user_id uuid, avatar_url text)
language sql
stable
security definer
set search_path = public
as $$
  select cp.user_id, cp.avatar_url
  from public.chat_profiles cp
  where cp.user_id = any (p_ids) and cp.avatar_url is not null
  limit 500;
$$;

revoke all on function public.profile_photos(uuid[]) from public;
grant execute on function public.profile_photos(uuid[]) to authenticated;
