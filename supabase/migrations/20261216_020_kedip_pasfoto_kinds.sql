-- KEDIP 020: jenis berkas tambahan untuk pasfoto (foto asli + PNG transparan). ADITIF: data lama tidak diubah.
-- FOTO_SISWA tetap = foto utama (kini latar merah) yang ditunjuk kedip_students.photo_file_id (kartu/avatar).
-- Rollback: supabase/rollback/020_down.sql
alter table public.kedip_files drop constraint kedip_files_kind_check;
alter table public.kedip_files add constraint kedip_files_kind_check check (kind in
  ('FOTO_SISWA','FOTO_SISWA_ASLI','FOTO_SISWA_PNG','FOTO_GURU','LOGO','TEMPLATE_KARTU','TANDA_TANGAN','STEMPEL','DOKUMEN','BACKUP'));

drop index if exists public.kedip_files_one_photo;
create unique index kedip_files_one_photo on public.kedip_files (owner_type, owner_id, kind)
  where deleted_at is null and kind in ('FOTO_SISWA','FOTO_SISWA_ASLI','FOTO_SISWA_PNG','FOTO_GURU');

drop policy if exists kedip_files_read on public.kedip_files;
create policy kedip_files_read on public.kedip_files for select to authenticated
  using (deleted_at is null and (
    public.kedip_role() = 'ADMIN'
    or (owner_type = 'STUDENT' and kind in ('FOTO_SISWA','FOTO_SISWA_ASLI','FOTO_SISWA_PNG') and public.kedip_can_view_student(owner_id))
    or (owner_type = 'PROFILE' and kind = 'FOTO_GURU' and owner_id = auth.uid())
  ));
