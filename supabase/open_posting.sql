-- supabase/open_posting.sql
-- Information tab: people can now post about ANYTHING in Nigeria (sports, music, politics, business…),
-- not only Electricity / Security / Safety. This script lets the database accept the new topics:
--   general, electricity, security, safety, sports, music, politics, entertainment, business, tech,
--   education, religion
-- It handles whichever way the old 3-topic rule was written (enum type, CHECK constraint, or a list
-- inside the create_post / edit_post / community_feed functions) and prints every change it makes.
-- Posts that aren't for one city go to a nationwide "Nigeria" community the app creates by itself.
-- Run ONCE in Supabase → SQL Editor and read the NOTICE output.

do $$
declare
  new_list text := '''general'', ''electricity'', ''security'', ''safety'', ''sports'', ''music'', ''politics'', ''entertainment'', ''business'', ''tech'', ''education'', ''religion''';
  col_type text;
  enum_name text;
  v text;
  con record;
  f record;
  def text;
  newdef text;
begin
  -- 1) The category column of strom_posts
  select format_type(a.atttypid, a.atttypmod), t.typname into col_type, enum_name
    from pg_attribute a
    join pg_type t on t.oid = a.atttypid
   where a.attrelid = 'public.strom_posts'::regclass and a.attname = 'category' and not a.attisdropped;

  if enum_name is not null and exists (select 1 from pg_type where typname = enum_name and typtype = 'e') then
    -- enum → add the new values
    foreach v in array array['general','sports','music','politics','entertainment','business','tech','education','religion'] loop
      execute format('alter type %I add value if not exists %L', enum_name, v);
    end loop;
    raise notice 'Added new topics to enum %', enum_name;
  end if;

  -- CHECK constraints that mention category → replace with the new list
  for con in
    select conname, pg_get_constraintdef(oid) as def
      from pg_constraint
     where conrelid = 'public.strom_posts'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%category%'
  loop
    execute format('alter table public.strom_posts drop constraint %I', con.conname);
    raise notice 'Dropped old check % (%)', con.conname, con.def;
  end loop;
  if enum_name is null or not exists (select 1 from pg_type where typname = enum_name and typtype = 'e') then
    execute 'alter table public.strom_posts add constraint strom_posts_category_check check (category in (' || new_list || '))';
    raise notice 'Added strom_posts_category_check with the new topics';
  end if;

  -- 2) Functions that hard-code the 3 old topics
  for f in
    select p.oid, n.nspname, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f'
  loop
    def := pg_get_functiondef(f.oid);
    if def ~* '''electricity''\s*(::\w+)?\s*,\s*''security''\s*(::\w+)?\s*,\s*''safety''' then
      newdef := regexp_replace(def,
        '''electricity''\s*(::\w+)?\s*,\s*''security''\s*(::\w+)?\s*,\s*''safety''(\s*::\w+)?',
        new_list, 'gi');
      if newdef <> def then
        execute newdef;
        raise notice 'Updated function %.% to accept the new topics', f.nspname, f.proname;
      end if;
    end if;
  end loop;
end $$;
