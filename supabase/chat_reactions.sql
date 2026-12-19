-- supabase/chat_reactions.sql — react to a chat message with an emoji (press and hold a message)
--
--   • chat_messages.reactions = { "<user id>": "❤️", … }  one reaction per person, like WhatsApp
--   • react_to_message(message, emoji) adds or changes my reaction; emoji = null takes it back
--   • everyone in the chat sees it straight away (chat_messages is already in realtime)
--
-- Safe to run again.
begin;

alter table public.chat_messages add column if not exists reactions jsonb not null default '{}'::jsonb;

-- A new message always starts without reactions (nobody can send one with made-up reactions)
create or replace function public.chat_clear_new_reactions() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  new.reactions := '{}'::jsonb;
  return new;
end $$;
drop trigger if exists trg_chat_clear_new_reactions on public.chat_messages;
create trigger trg_chat_clear_new_reactions before insert on public.chat_messages
  for each row execute function public.chat_clear_new_reactions();

create or replace function public.react_to_message(p_message uuid, p_emoji text default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  me uuid := auth.uid();
  m record;
  result jsonb;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select conversation_id, kind into m from public.chat_messages where id = p_message;
  if not found or m.kind = 'system' or not public.is_chat_member(m.conversation_id) then
    raise exception 'message_not_found';
  end if;
  if public.chat_is_blocked(m.conversation_id) then raise exception 'blocked'; end if;
  -- an emoji only: short, no letters, numbers or spaces
  if p_emoji is not null and (char_length(p_emoji) not between 1 and 12 or p_emoji ~ '[\u0001-\u007f]') then
    raise exception 'invalid_emoji';
  end if;

  update public.chat_messages
     set reactions = case when p_emoji is null then reactions - me::text
                          else reactions || jsonb_build_object(me::text, p_emoji) end
   where id = p_message
   returning reactions into result;
  return result;
end $$;
revoke all on function public.react_to_message(uuid, text) from public, anon;
grant execute on function public.react_to_message(uuid, text) to authenticated;

notify pgrst, 'reload schema';
commit;
