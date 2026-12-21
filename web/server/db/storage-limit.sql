-- Only for the hosted version: 10 MB of files per user, 100 MB on Pro.
-- Keep the numbers in step with server/utils/assetsRoom.ts.
-- A copy request is tiny, so the size of the stored file counts too.
create or replace function public.assets_upload_allowed(size bigint)
returns boolean
language sql
stable
as $$
  select
    coalesce((
      select sum((o.metadata->>'size')::bigint)
      from storage.objects o
      join public.decks d on d.id::text = (storage.foldername(o.name))[1]
      where o.bucket_id = 'assets' and d.lapidarist = auth.uid()
    ), 0)
    + greatest(
      size,
      coalesce(
        (current_setting('request.headers', true)::jsonb->>'content-length')::bigint,
        1000000000000
      )
    )
    <= case
      when exists (
        select 1 from public.lapidaries l
        where l.id = auth.uid() and cardinality(l.unlocked_modules) > 0
      ) then 104857600
      else 10485760
    end
$$;

drop policy if exists assets_storage_limit_insert on storage.objects;
create policy assets_storage_limit_insert on storage.objects
  as restrictive for insert to authenticated
  with check (
    bucket_id <> 'assets'
    or public.assets_upload_allowed((metadata->>'size')::bigint)
  );

drop policy if exists assets_storage_limit_update on storage.objects;
create policy assets_storage_limit_update on storage.objects
  as restrictive for update to authenticated
  with check (
    bucket_id <> 'assets'
    or public.assets_upload_allowed((metadata->>'size')::bigint)
  );
