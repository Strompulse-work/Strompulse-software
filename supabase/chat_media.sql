-- supabase/chat_media.sql — run ONCE in Supabase → SQL Editor. Safe to run again.
-- Storage for photos, videos and voice notes sent in chats.
-- Files are saved as  chat-media/<conversation id>/<sender id>/<random name>  and only members of
-- that conversation can upload into it. Messages themselves are normal text messages that carry the
-- file's address in `meta` (so no change to chat_messages is needed).
--
-- Files can be opened by anyone who has the exact link; the links are long and random and are only
-- ever shown inside that chat.

insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-media', 'chat-media', true, 52428800)   -- 50 MB per file
on conflict (id) do update set public = true, file_size_limit = 52428800;

drop policy if exists "chat media read" on storage.objects;
create policy "chat media read" on storage.objects for select using (bucket_id = 'chat-media');

drop policy if exists "chat media upload by members" on storage.objects;
create policy "chat media upload by members" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1 from public.chat_members cm
      where cm.conversation_id::text = (storage.foldername(name))[1]
        and cm.user_id = auth.uid()
    )
  );

drop policy if exists "chat media delete own" on storage.objects;
create policy "chat media delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'chat-media' and (storage.foldername(name))[2] = auth.uid()::text);
