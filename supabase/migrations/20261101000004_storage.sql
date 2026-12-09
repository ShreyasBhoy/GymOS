-- =====================================================================
-- GymOS V1  |  Migration 4 of 4  |  File storage
--   gym-public     PUBLIC bucket  : logos and website photos
--   member-photos  PRIVATE bucket : member photos (shown via signed links)
-- Files live under  <gym_id>/...  and policies check that first folder.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('gym-public',    'gym-public',    true,  2097152, array['image/jpeg','image/png','image/webp']),
  ('member-photos', 'member-photos', false, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy gym_public_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'gym-public' and public.is_owner() and (storage.foldername(name))[1] = public.current_gym_id()::text);
create policy gym_public_update on storage.objects for update to authenticated
  using (bucket_id = 'gym-public' and public.is_owner() and (storage.foldername(name))[1] = public.current_gym_id()::text);
create policy gym_public_delete on storage.objects for delete to authenticated
  using (bucket_id = 'gym-public' and public.is_owner() and (storage.foldername(name))[1] = public.current_gym_id()::text);

create policy member_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'member-photos' and (storage.foldername(name))[1] = public.current_gym_id()::text);
create policy member_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'member-photos' and (storage.foldername(name))[1] = public.current_gym_id()::text);
create policy member_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'member-photos' and (storage.foldername(name))[1] = public.current_gym_id()::text);
create policy member_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'member-photos' and public.is_owner() and (storage.foldername(name))[1] = public.current_gym_id()::text);
