-- 022: pembersihan riwayat agar tabel log tidak menumpuk (hemat kuota Supabase Free).
--  * kedip_purge_history(days): hapus log aktivitas, riwayat WhatsApp, dan riwayat backup GAGAL (tanpa berkas) yang lebih tua dari N hari.
--    TIDAK menyentuh backup BERHASIL / manual / berkas Drive (titik pemulihan diatur rotasi backup-run).
--  * kedip_clear_history(kind): tombol "Hapus riwayat" khusus Admin. WhatsApp: riwayat HARI INI tetap disimpan
--    (dipakai menandai siswa yang sudah dikirimi pesan hari ini, agar tidak terkirim ganda).
--  * pg_cron harian 02:30 WIB.
-- Rollback: supabase/rollback/022_down.sql

create or replace function public.kedip_purge_history(p_days int default 7)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a int; w int; b int; cutoff timestamptz;
begin
  if p_days is null or p_days < 1 then raise exception 'p_days minimal 1'; end if;
  cutoff := now() - make_interval(days => p_days);
  delete from public.kedip_activity_logs where created_at < cutoff; get diagnostics a = row_count;
  delete from public.kedip_wa_logs where created_at < cutoff; get diagnostics w = row_count;
  delete from public.kedip_backups where status = 'GAGAL' and file_id is null and coalesce(started_at, finished_at) < cutoff; get diagnostics b = row_count;
  return jsonb_build_object('aktivitas', a, 'whatsapp', w, 'backup_gagal', b, 'hari', p_days);
end $$;
revoke all on function public.kedip_purge_history(int) from public, anon, authenticated;

create or replace function public.kedip_clear_history(p_kind text)
returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; tz text; day0 timestamptz;
begin
  if public.kedip_role() is distinct from 'ADMIN' then raise exception 'Hanya Admin yang dapat menghapus riwayat' using errcode = '42501'; end if;
  if p_kind = 'activity' then
    delete from public.kedip_activity_logs; get diagnostics n = row_count;
    insert into public.kedip_activity_logs (user_id, action, entity, detail) values (auth.uid(), 'HISTORY_CLEAR', 'kedip_activity_logs', jsonb_build_object('deleted', n));
  elsif p_kind = 'wa' then
    select coalesce((select timezone from public.kedip_settings limit 1), 'Asia/Jakarta') into tz;
    day0 := date_trunc('day', now() at time zone tz) at time zone tz;
    delete from public.kedip_wa_logs where created_at < day0; get diagnostics n = row_count;
    insert into public.kedip_activity_logs (user_id, action, entity, detail) values (auth.uid(), 'HISTORY_CLEAR', 'kedip_wa_logs', jsonb_build_object('deleted', n));
  elsif p_kind = 'backup_fail' then
    delete from public.kedip_backups where status = 'GAGAL' and file_id is null; get diagnostics n = row_count;
    insert into public.kedip_activity_logs (user_id, action, entity, detail) values (auth.uid(), 'HISTORY_CLEAR', 'kedip_backups', jsonb_build_object('deleted', n));
  else
    raise exception 'Jenis riwayat tidak dikenal';
  end if;
  return n;
end $$;
revoke all on function public.kedip_clear_history(text) from public, anon;
grant execute on function public.kedip_clear_history(text) to authenticated;

select cron.unschedule('kedip-bersih-riwayat') where exists (select 1 from cron.job where jobname = 'kedip-bersih-riwayat');
select cron.schedule('kedip-bersih-riwayat', '30 19 * * *', $$select public.kedip_purge_history(7)$$);
