drop trigger if exists kedip_sync_graduate_account_trg on public.kedip_students;
drop function if exists public.kedip_sync_graduate_account();
-- Catatan: akun yang sudah dinonaktifkan tidak otomatis diaktifkan kembali (aktifkan manual bila perlu).
