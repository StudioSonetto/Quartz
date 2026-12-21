-- What a fresh Supabase project needs besides the tables in schema.ts.
-- Run it once after `bun run db:push`. Running it again is safe.

-- Every new user gets a row in lapidaries.
create or replace function public.create_lapidary_data()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  insert into public.lapidaries (id, name)
  values (new.id, new.raw_user_meta_data->>'username');
  return new;
end;
$$;

drop trigger if exists create_lapidary_data_on_first_sign_in on auth.users;
create trigger create_lapidary_data_on_first_sign_in
  after insert on auth.users
  for each row execute function public.create_lapidary_data();

-- Files live under <deck id>/, and only the deck's owner can reach them.
-- `bun run storage:push` sets the size and types for assets.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('assets', 'assets', false, null, null),
  ('snapshots', 'snapshots', false, 1048576, '{image/png}')
on conflict (id) do nothing;

drop policy if exists "Enable storage for deck lapidarist" on storage.objects;
create policy "Enable storage for deck lapidarist" on storage.objects
  for all to authenticated
  using (
    exists (
      select 1 from public.decks
      where decks.id = ((storage.foldername(objects.name))[1])::uuid
        and decks.lapidarist = auth.uid()
    )
  );

-- Live updates: private channels named dashboard:<user>, atelier:<deck>:...
-- and live:<deck>:...
drop policy if exists "realtime: own deck channels" on realtime.messages;
create policy "realtime: own deck channels" on realtime.messages
  for select to authenticated
  using (
    (
      split_part((select realtime.topic()), ':', 1) = 'dashboard'
      and split_part((select realtime.topic()), ':', 2) = (select auth.uid())::text
    )
    or (
      split_part((select realtime.topic()), ':', 1) in ('atelier', 'live')
      and exists (
        select 1 from public.decks d
        where d.id::text = split_part((select realtime.topic()), ':', 2)
          and d.lapidarist = (select auth.uid())
      )
    )
  );

alter publication supabase_realtime
  set table public.components, public.decks, public.nodes, public.slides;
