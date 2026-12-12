-- Rollback migrasi 008 (aman selama belum ada data Drive yang dibutuhkan).
alter table public.kedip_students drop column if exists photo_file_id;
alter table public.kedip_profiles drop column if exists photo_file_id;
drop table if exists public.kedip_backups;
drop table if exists public.kedip_drive_folders;
drop table if exists public.kedip_files;
