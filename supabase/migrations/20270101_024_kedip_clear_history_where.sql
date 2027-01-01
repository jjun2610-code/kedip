-- Hapus semua log aktivitas gagal lewat aplikasi: lapisan API Supabase (safeupdate) menolak DELETE tanpa WHERE.
-- Perbaikan: "delete ... where true". Perilaku lain tidak berubah.
create or replace function public.kedip_clear_history(p_kind text) returns integer
language plpgsql security definer set search_path = public as $$
declare n int := 0; tz text; day0 timestamptz;
begin
  if public.kedip_role() is distinct from 'ADMIN' then raise exception 'Hanya Admin yang dapat menghapus riwayat' using errcode = '42501'; end if;
  if p_kind = 'activity' then
    delete from public.kedip_activity_logs where true; get diagnostics n = row_count;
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
