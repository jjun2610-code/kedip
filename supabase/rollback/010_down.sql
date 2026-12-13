-- Rollback migrasi 010
select cron.unschedule('kedip-backup-harian');
drop function if exists public.kedip_trigger_backup();
drop table if exists public.kedip_backup_triggers;
-- Ekstensi pg_cron/pg_net sengaja tidak dihapus (bisa dipakai aplikasi lain di proyek ini).
