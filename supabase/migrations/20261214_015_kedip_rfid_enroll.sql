-- Mode pendaftaran kartu lewat ESP32: selama sesi aktif pada satu perangkat, UID yang ditempel
-- TIDAK dicatat sebagai presensi, melainkan disimpan sebagai "kartu terakhir" untuk halaman Daftar Kartu.
-- Perangkat lain tidak terpengaruh. Sesi kedaluwarsa otomatis 10 menit setelah halaman terakhir memantau.
create table if not exists public.kedip_rfid_enroll (
  device_id uuid primary key references public.kedip_devices(id) on delete cascade,
  started_by uuid,
  expires_at timestamptz not null,
  last_uid text,
  last_at timestamptz
);
alter table public.kedip_rfid_enroll enable row level security;  -- tanpa policy: hanya lewat fungsi di bawah
revoke all on public.kedip_rfid_enroll from anon, authenticated;

create or replace function public.kedip_enroll_devices() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.kedip_has_perm('siswa') then raise exception 'Tidak diizinkan'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'last_seen', d.last_seen) order by d.name)
                   from public.kedip_devices d where d.active), '[]'::jsonb);
end $$;

create or replace function public.kedip_enroll_start(p_device uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.kedip_has_perm('siswa') then raise exception 'Tidak diizinkan'; end if;
  if not exists (select 1 from public.kedip_devices where id = p_device and active) then raise exception 'Perangkat tidak ditemukan'; end if;
  insert into public.kedip_rfid_enroll(device_id, started_by, expires_at, last_uid, last_at)
  values (p_device, auth.uid(), now() + interval '10 minutes', null, null)
  on conflict (device_id) do update set started_by = auth.uid(), expires_at = now() + interval '10 minutes', last_uid = null, last_at = null;
  insert into public.kedip_activity_logs(user_id, action, entity, detail)
  values (auth.uid(), 'MODE_DAFTAR_KARTU_MULAI', 'kedip_devices', jsonb_build_object('device_id', p_device));
  return jsonb_build_object('ok', true);
end $$;

-- Dipanggil berkala oleh halaman: memperpanjang sesi dan mengembalikan kartu terakhir.
create or replace function public.kedip_enroll_poll(p_device uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not public.kedip_has_perm('siswa') then raise exception 'Tidak diizinkan'; end if;
  update public.kedip_rfid_enroll set expires_at = now() + interval '10 minutes'
   where device_id = p_device and expires_at > now() returning * into r;
  if not found then return jsonb_build_object('active', false); end if;
  return jsonb_build_object('active', true, 'uid', r.last_uid, 'at', r.last_at);
end $$;

create or replace function public.kedip_enroll_stop(p_device uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.kedip_has_perm('siswa') then raise exception 'Tidak diizinkan'; end if;
  delete from public.kedip_rfid_enroll where device_id = p_device;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.kedip_enroll_devices(), public.kedip_enroll_start(uuid), public.kedip_enroll_poll(uuid), public.kedip_enroll_stop(uuid) from public, anon;
grant execute on function public.kedip_enroll_devices(), public.kedip_enroll_start(uuid), public.kedip_enroll_poll(uuid), public.kedip_enroll_stop(uuid) to authenticated;

-- Jalur ESP32: bila perangkat ini sedang mode pendaftaran, simpan UID, jangan catat presensi.
create or replace function public.kedip_scan_device(p_key text, p_uid text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d record; e_ok boolean;
begin
  select * into d from public.kedip_devices where key_hash = encode(extensions.digest(coalesce(p_key,''), 'sha256'), 'hex') and active;
  if not found then return jsonb_build_object('ok', false, 'code', 'DEVICE_TIDAK_SAH', 'message', 'Perangkat tidak sah'); end if;
  update public.kedip_devices set last_seen = now() where id = d.id;
  update public.kedip_rfid_enroll set last_uid = upper(p_uid), last_at = clock_timestamp()
   where device_id = d.id and expires_at > now() returning true into e_ok;
  if e_ok then return jsonb_build_object('ok', true, 'code', 'MODE_DAFTAR', 'message', 'Kartu terbaca (mode pendaftaran)'); end if;
  return public.kedip__scan_core('RFID', p_uid, d.id, null);
end $$;
