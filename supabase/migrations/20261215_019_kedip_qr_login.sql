-- 019: login siswa lewat QR (tautan /q#<qr_id>), pencabutan/penggantian QR, pembatas laju QR.
-- Semua kolom baru boleh NULL (NULL = aktif) agar pemulihan dari backup lama tetap berjalan.
alter table public.kedip_students add column if not exists qr_login_enabled boolean default true;
alter table public.kedip_settings add column if not exists qr_login_enabled boolean default true;

-- qr_id tidak boleh diubah/diisi klien lagi; hanya fungsi kedip_regenerate_qr (security definer) dan pemulihan backup.
do $$
declare ucols text; icols text;
begin
  select string_agg(quote_ident(column_name), ', ') into ucols from information_schema.columns
   where table_schema='public' and table_name='kedip_students' and column_name <> 'qr_id';
  execute 'revoke update on public.kedip_students from authenticated';
  execute 'revoke insert on public.kedip_students from authenticated';
  execute 'grant update (' || ucols || ') on public.kedip_students to authenticated';
  execute 'grant insert (' || ucols || ') on public.kedip_students to authenticated';
end $$;

-- Log audit tidak lagi menyimpan qr_id; baris lama disamarkan.
create or replace function public.kedip_audit_trg() returns trigger language plpgsql security definer set search_path = public as
$$ begin
  insert into public.kedip_activity_logs(user_id, action, entity, entity_id, detail)
  values (auth.uid(), tg_op, tg_table_name, coalesce((case when tg_op='DELETE' then old.id else new.id end)::text, ''),
    case when tg_op='DELETE' then jsonb_build_object('old', to_jsonb(old) - 'qr_id')
         else jsonb_build_object('new', to_jsonb(new) - 'qr_id') end);
  return null; end $$;
update public.kedip_activity_logs set detail = detail #- '{new,qr_id}' #- '{old,qr_id}'
 where detail ? 'new' and detail->'new' ? 'qr_id' or detail ? 'old' and detail->'old' ? 'qr_id';

-- Presensi: terima 'KEDIP:<id>', tautan '.../q#<id>', atau '<id>'. Mengenali kode TIDAK membuktikan identitas untuk login.
create or replace function public.kedip__scan_core(p_method text, p_code text, p_device uuid, p_by uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; st record; v_att record; v_code text; v_local timestamp; v_date date; v_status text; v_id uuid; v_hol text; v_stu jsonb;
begin
  select * into s from public.kedip_settings where id = 1;
  if p_method = 'QR' and s.attendance_mode = 'RFID' then
    return jsonb_build_object('ok', false, 'code', 'MODE_NONAKTIF', 'message', 'Mode presensi saat ini hanya RFID'); end if;
  if p_method = 'RFID' and s.attendance_mode = 'QR' then
    return jsonb_build_object('ok', false, 'code', 'MODE_NONAKTIF', 'message', 'Mode presensi saat ini hanya QR Code'); end if;
  v_code := trim(coalesce(p_code, ''));
  if length(v_code) = 0 or length(v_code) > 200 then
    return jsonb_build_object('ok', false, 'code', 'KODE_TIDAK_VALID', 'message', 'Kode tidak valid'); end if;
  if p_method = 'QR' then
    v_code := regexp_replace(v_code, '^(KEDIP:|https?://[^/#?]+/q#)', '', 'i');
  end if;
  if length(v_code) > 64 then
    return jsonb_build_object('ok', false, 'code', 'KODE_TIDAK_VALID', 'message', 'Kode tidak valid'); end if;
  if p_method = 'QR' then
    select * into st from public.kedip_students where qr_id = lower(v_code);
  else
    select * into st from public.kedip_students where rfid_uid = upper(v_code);
  end if;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'TIDAK_DITEMUKAN', 'message', 'Kartu/QR tidak terdaftar'); end if;
  v_stu := jsonb_build_object('id', st.id, 'full_name', st.full_name, 'gender', st.gender, 'photo_path', st.photo_path, 'photo_file_id', st.photo_file_id,
    'class_name', (select name from public.kedip_classes where id = st.class_id));
  if st.status <> 'AKTIF' then
    return jsonb_build_object('ok', false, 'code', 'SISWA_NONAKTIF', 'message', 'Siswa tidak aktif', 'student', v_stu); end if;
  v_local := now() at time zone s.timezone;
  v_date := v_local::date;
  if not (extract(isodow from v_date)::int = any(s.school_days)) then
    return jsonb_build_object('ok', false, 'code', 'LIBUR', 'message', 'Hari ini bukan hari sekolah', 'student', v_stu); end if;
  select name into v_hol from public.kedip_holidays where att_date = v_date;
  if v_hol is not null then
    return jsonb_build_object('ok', false, 'code', 'LIBUR', 'message', 'Hari libur: ' || v_hol, 'student', v_stu); end if;
  select * into v_att from public.kedip_attendance where student_id = st.id and att_date = v_date;
  if found then
    return jsonb_build_object('ok', false, 'code', 'SUDAH_TERCATAT', 'duplicate', true, 'message', 'Sudah tercatat hari ini',
      'student', v_stu, 'status', v_att.status, 'check_in', v_att.check_in, 'method', v_att.method); end if;
  v_status := case when v_local::time > (s.start_time + make_interval(mins => s.late_tolerance_min)) then 'TERLAMBAT' else 'HADIR' end;
  insert into public.kedip_attendance(student_id, class_id, att_date, check_in, status, method, recorded_by, device_id)
  values (st.id, st.class_id, v_date, now(), v_status, p_method, p_by, p_device)
  on conflict (student_id, att_date) do nothing returning id into v_id;
  if v_id is null then
    return jsonb_build_object('ok', false, 'code', 'SUDAH_TERCATAT', 'duplicate', true, 'message', 'Sudah tercatat hari ini', 'student', v_stu); end if;
  return jsonb_build_object('ok', true, 'code', 'OK', 'message', 'Presensi tersimpan', 'student', v_stu,
    'status', v_status, 'check_in', now(), 'attendance_id', v_id, 'method', p_method);
end $$;
revoke all on function public.kedip__scan_core(text,text,uuid,uuid) from public, anon, authenticated;

-- Admin: ganti QR satu siswa (kartu lama tidak berlaku) dan cabut semua sesi akun siswa itu.
create or replace function public.kedip_regenerate_qr(p_student uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid;
begin
  if coalesce(public.kedip_role(), '') <> 'ADMIN' then raise exception 'Hanya Admin' using errcode = '42501'; end if;
  update public.kedip_students set qr_id = encode(extensions.gen_random_bytes(9), 'hex') where id = p_student;
  if not found then raise exception 'Siswa tidak ditemukan'; end if;
  select id into v_uid from public.kedip_profiles where student_id = p_student and role = 'SISWA';
  if v_uid is not null then delete from auth.sessions where user_id = v_uid; end if;
  insert into public.kedip_activity_logs(user_id, action, entity, entity_id, detail)
  values (auth.uid(), 'QR_REGENERATE', 'kedip_students', p_student::text, jsonb_build_object('sessions_revoked', v_uid is not null));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.kedip_regenerate_qr(uuid) from public, anon;
grant execute on function public.kedip_regenerate_qr(uuid) to authenticated;

-- Pembatas laju login QR: hanya KEGAGALAN dihitung, per IP (hash). Tidak ada akun yang bisa dikunci dengan cara ini.
create or replace function public.kedip_qr_gate(p_ip text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int; oldest timestamptz;
begin
  select count(*), min(at) into n, oldest from public.kedip_login_events
   where uname = '@qr' and ip_h = p_ip and at > now() - interval '15 minutes';
  if n >= 30 then
    return jsonb_build_object('ok', false, 'retry_after', greatest(1, ceil(extract(epoch from (oldest + interval '15 minutes' - now())))::int));
  end if;
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.kedip_qr_fail(p_ip text) returns void
language sql security definer set search_path = public as
$$ insert into public.kedip_login_events(uname, ip_h) values ('@qr', p_ip) $$;

-- Cari akun siswa dari qr_id. Alasan gagal hanya untuk log server; klien selalu menerima pesan seragam.
create or replace function public.kedip_qr_resolve(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; g boolean;
begin
  select coalesce(qr_login_enabled, true) into g from public.kedip_settings where id = 1;
  if not coalesce(g, true) then return jsonb_build_object('ok', false, 'reason', 'global_off'); end if;
  select s.status, coalesce(s.qr_login_enabled, true) as en, p.id as uid, p.username, p.active, p.must_change_password
    into r from public.kedip_students s
    join public.kedip_profiles p on p.student_id = s.id and p.role = 'SISWA'
   where s.qr_id = lower(p_code);
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown'); end if;
  if r.status <> 'AKTIF' or not r.active then return jsonb_build_object('ok', false, 'reason', 'inactive'); end if;
  if not r.en then return jsonb_build_object('ok', false, 'reason', 'student_off'); end if;
  return jsonb_build_object('ok', true, 'uid', r.uid, 'username', r.username, 'must_change_password', r.must_change_password);
end $$;
revoke all on function public.kedip_qr_gate(text), public.kedip_qr_fail(text), public.kedip_qr_resolve(text) from public, anon, authenticated;
grant execute on function public.kedip_qr_gate(text), public.kedip_qr_fail(text), public.kedip_qr_resolve(text) to service_role;
