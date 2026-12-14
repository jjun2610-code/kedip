create or replace function public.kedip_scan_device(p_key text, p_uid text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d record;
begin
  select * into d from public.kedip_devices where key_hash = encode(extensions.digest(coalesce(p_key,''), 'sha256'), 'hex') and active;
  if not found then return jsonb_build_object('ok', false, 'code', 'DEVICE_TIDAK_SAH', 'message', 'Perangkat tidak sah'); end if;
  update public.kedip_devices set last_seen = now() where id = d.id;
  return public.kedip__scan_core('RFID', p_uid, d.id, null);
end $$;
drop function if exists public.kedip_enroll_devices(), public.kedip_enroll_start(uuid), public.kedip_enroll_poll(uuid), public.kedip_enroll_stop(uuid);
drop table if exists public.kedip_rfid_enroll;
