insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('kedip-public', 'kedip-public', true, 2097152, array['image/png','image/jpeg','image/webp']),
  ('kedip-photos', 'kedip-photos', false, 307200, array['image/jpeg','image/webp','image/png'])
on conflict (id) do nothing;

create or replace function public.kedip_photo_owner(n text) returns uuid
language sql immutable as
$$ select case when n ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|webp|png)$' then substring(n from 1 for 36)::uuid end $$;
grant execute on function public.kedip_photo_owner(text) to authenticated;

create policy kedip_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'kedip-photos' and public.kedip_can_view_student(public.kedip_photo_owner(name)));
create policy kedip_photos_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'kedip-photos' and public.kedip_has_perm('siswa') and public.kedip_photo_owner(name) is not null);
create policy kedip_photos_upd on storage.objects for update to authenticated
  using (bucket_id = 'kedip-photos' and public.kedip_has_perm('siswa')) with check (bucket_id = 'kedip-photos' and public.kedip_has_perm('siswa'));
create policy kedip_photos_del on storage.objects for delete to authenticated
  using (bucket_id = 'kedip-photos' and public.kedip_has_perm('siswa'));

create policy kedip_public_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'kedip-public' and public.kedip_role() = 'ADMIN');
create policy kedip_public_upd on storage.objects for update to authenticated
  using (bucket_id = 'kedip-public' and public.kedip_role() = 'ADMIN') with check (bucket_id = 'kedip-public' and public.kedip_role() = 'ADMIN');
create policy kedip_public_del on storage.objects for delete to authenticated
  using (bucket_id = 'kedip-public' and public.kedip_role() = 'ADMIN');
