-- Rollback 022: hapus jadwal dan fungsi pembersihan riwayat (data yang sudah terhapus tidak dapat dikembalikan dari sini).
select cron.unschedule('kedip-bersih-riwayat') where exists (select 1 from cron.job where jobname = 'kedip-bersih-riwayat');
drop function if exists public.kedip_clear_history(text);
drop function if exists public.kedip_purge_history(int);
