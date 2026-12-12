-- KEDIP 008: metadata file Google Drive + riwayat backup. ADITIF: tidak menghapus/mengubah objek lama.
-- Rollback: supabase/rollback/008_down.sql

-- 1) Metadata file (isi file ada di Google Drive privat; di sini hanya ID dan metadata)
create table if not exists public.kedip_files (
  id            uuid primary key default gen_random_uuid(),
  drive_file_id text not null unique check (char_length(drive_file_id) between 5 and 200),
  kind          text not null check (kind in ('FOTO_SISWA','FOTO_GURU','LOGO','TEMPLATE_KARTU','TANDA_TANGAN','STEMPEL','DOKUMEN','BACKUP')),
  owner_type    text not null check (owner_type in ('STUDENT','PROFILE','SCHOOL')),
  owner_id      uuid,
  name          text not null check (char_length(name) <= 200),
  mime          text not null check (char_length(mime) <= 100),
  size_bytes    bigint not null check (size_bytes >= 0),
  sha256        text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  check ((owner_type = 'SCHOOL') = (owner_id is null))
);
-- satu foto aktif per pemilik
create unique index if not exists kedip_files_one_photo on public.kedip_files (owner_type, owner_id, kind)
  where deleted_at is null and kind in ('FOTO_SISWA','FOTO_GURU');
create index if not exists kedip_files_owner on public.kedip_files (owner_type, owner_id) where deleted_at is null;
create index if not exists kedip_files_kind on public.kedip_files (kind, created_at desc);

alter table public.kedip_files enable row level security;
-- baca: Admin semua; guru/TU/siswa hanya milik yang boleh dilihat; tulis HANYA lewat Edge Function (service role)
create policy kedip_files_read on public.kedip_files for select to authenticated
  using (deleted_at is null and (
    public.kedip_role() = 'ADMIN'
    or (owner_type = 'STUDENT' and kind = 'FOTO_SISWA' and public.kedip_can_view_student(owner_id))
    or (owner_type = 'PROFILE' and kind = 'FOTO_GURU' and owner_id = auth.uid())
  ));
revoke all on public.kedip_files from anon, authenticated;
-- drive_file_id tidak diberikan ke klien
grant select (id, kind, owner_type, owner_id, name, mime, size_bytes, created_by, created_at, deleted_at)
  on public.kedip_files to authenticated;

-- 2) Penunjuk foto (kolom lama photo_path DIPERTAHANKAN untuk jalur mundur)
alter table public.kedip_students add column if not exists photo_file_id uuid references public.kedip_files(id) on delete set null;
alter table public.kedip_profiles add column if not exists photo_file_id uuid references public.kedip_files(id) on delete set null;

-- 3) Riwayat backup
create table if not exists public.kedip_backups (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('OTOMATIS','MANUAL','PRA_RESTORE')),
  status       text not null default 'BERJALAN' check (status in ('BERJALAN','BERHASIL','GAGAL')),
  file_id      uuid references public.kedip_files(id) on delete set null,
  size_bytes   bigint check (size_bytes is null or size_bytes >= 0),
  sha256       text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  row_counts   jsonb,
  verified_at  timestamptz,
  error        text check (error is null or char_length(error) <= 1000),
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  created_by   uuid references auth.users(id) on delete set null,
  -- BERHASIL hanya sah jika sudah diverifikasi
  check (status <> 'BERHASIL' or (verified_at is not null and file_id is not null and sha256 is not null))
);
create index if not exists kedip_backups_time on public.kedip_backups (started_at desc);
alter table public.kedip_backups enable row level security;
create policy kedip_backups_read on public.kedip_backups for select to authenticated using (public.kedip_role() = 'ADMIN');
revoke all on public.kedip_backups from anon, authenticated;
grant select on public.kedip_backups to authenticated;

-- 4) ID folder Drive (bukan rahasia; hanya service role)
create table if not exists public.kedip_drive_folders (
  key             text primary key check (key in ('ROOT','DATA_SISWA','DATA_GURU','LOGO_SEKOLAH','TEMPLATE_KARTU','TANDA_TANGAN','STEMPEL','DOKUMEN_PENDUKUNG','BACKUP_DATABASE','BACKUP_MANUAL')),
  drive_folder_id text not null,
  updated_at      timestamptz not null default now()
);
alter table public.kedip_drive_folders enable row level security;
revoke all on public.kedip_drive_folders from anon, authenticated;
