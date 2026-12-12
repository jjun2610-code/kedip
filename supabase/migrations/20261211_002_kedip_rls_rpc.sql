-- ===== RLS =====
alter table public.kedip_settings enable row level security;
alter table public.kedip_classes enable row level security;
alter table public.kedip_students enable row level security;
alter table public.kedip_profiles enable row level security;
alter table public.kedip_class_history enable row level security;
alter table public.kedip_attendance enable row level security;
alter table public.kedip_holidays enable row level security;
alter table public.kedip_devices enable row level security;
alter table public.kedip_wa_logs enable row level security;
alter table public.kedip_activity_logs enable row level security;

revoke all on public.kedip_settings, public.kedip_classes, public.kedip_students, public.kedip_profiles,
  public.kedip_class_history, public.kedip_attendance, public.kedip_holidays, public.kedip_devices,
  public.kedip_wa_logs, public.kedip_activity_logs from anon;

create or replace function public.kedip_my_class_id() returns uuid
language sql stable security definer set search_path = public as
$$ select s.class_id from public.kedip_students s where s.id = public.kedip_my_student_id() $$;

-- settings
create policy settings_select on public.kedip_settings for select to authenticated using (public.kedip_role() is not null);
create policy settings_update on public.kedip_settings for update to authenticated using (public.kedip_role() = 'ADMIN') with check (public.kedip_role() = 'ADMIN');

-- classes
create policy classes_select on public.kedip_classes for select to authenticated using (
  public.kedip_role() in ('ADMIN','TU')
  or (public.kedip_role() = 'GURU' and homeroom_teacher_id = auth.uid())
  or (public.kedip_role() = 'SISWA' and id = public.kedip_my_class_id()));
create policy classes_ins on public.kedip_classes for insert to authenticated with check (public.kedip_has_perm('kelas'));
create policy classes_upd on public.kedip_classes for update to authenticated using (public.kedip_has_perm('kelas')) with check (public.kedip_has_perm('kelas'));
create policy classes_del on public.kedip_classes for delete to authenticated using (public.kedip_has_perm('kelas'));

-- students
create policy students_select on public.kedip_students for select to authenticated using (public.kedip_can_view_student(id));
create policy students_ins on public.kedip_students for insert to authenticated with check (public.kedip_has_perm('siswa'));
create policy students_upd on public.kedip_students for update to authenticated using (public.kedip_has_perm('siswa')) with check (public.kedip_has_perm('siswa'));
create policy students_del on public.kedip_students for delete to authenticated using (public.kedip_role() = 'ADMIN');

-- profiles
create policy profiles_select on public.kedip_profiles for select to authenticated using (id = auth.uid() or public.kedip_role() = 'ADMIN');
create policy profiles_upd on public.kedip_profiles for update to authenticated using (public.kedip_role() = 'ADMIN') with check (public.kedip_role() = 'ADMIN');

-- class history
create policy chist_select on public.kedip_class_history for select to authenticated using (public.kedip_can_view_student(student_id));

-- attendance: baca saja; tulis hanya lewat RPC
create policy att_select on public.kedip_attendance for select to authenticated using (public.kedip_can_view_student(student_id));

-- holidays
create policy hol_select on public.kedip_holidays for select to authenticated using (public.kedip_role() is not null);
create policy hol_write on public.kedip_holidays for all to authenticated using (public.kedip_has_perm('presensi')) with check (public.kedip_has_perm('presensi'));

-- devices
create policy dev_admin on public.kedip_devices for all to authenticated using (public.kedip_role() = 'ADMIN') with check (public.kedip_role() = 'ADMIN');

-- wa logs
create policy wa_select on public.kedip_wa_logs for select to authenticated using (public.kedip_role() in ('ADMIN','TU','GURU') and public.kedip_can_view_student(student_id));
create policy wa_insert on public.kedip_wa_logs for insert to authenticated with check (public.kedip_role() in ('ADMIN','TU','GURU') and public.kedip_can_view_student(student_id) and sent_by = auth.uid());

-- activity logs
create policy act_select on public.kedip_activity_logs for select to authenticated using (public.kedip_role() = 'ADMIN');

-- ===== RPC =====
create or replace function public.kedip_public_info() returns jsonb
language sql stable security definer set search_path = public as
$$ select jsonb_build_object('school_name', school_name, 'logo_path', logo_path, 'wa_help', wa_help) from public.kedip_settings where id = 1 $$;

create or replace function public.kedip_teacher_names() returns table(id uuid, full_name text, nip text)
language sql stable security definer set search_path = public as
$$ select p.id, p.full_name, p.nip from public.kedip_profiles p
   where p.role = 'GURU' and p.active and public.kedip_role() in ('ADMIN','TU','GURU') $$;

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
  if length(v_code) = 0 or length(v_code) > 64 then
    return jsonb_build_object('ok', false, 'code', 'KODE_TIDAK_VALID', 'message', 'Kode tidak valid'); end if;
  if p_method = 'QR' then
    v_code := regexp_replace(v_code, '^KEDIP:', '');
    select * into st from public.kedip_students where qr_id = lower(v_code);
  else
    select * into st from public.kedip_students where rfid_uid = upper(v_code);
  end if;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'TIDAK_DITEMUKAN', 'message', 'Kartu/QR tidak terdaftar'); end if;
  v_stu := jsonb_build_object('id', st.id, 'full_name', st.full_name, 'gender', st.gender, 'photo_path', st.photo_path,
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

create or replace function public.kedip_scan(p_method text, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public.kedip_role() not in ('ADMIN','GURU','TU') then raise exception 'Tidak berhak melakukan scan' using errcode = '42501'; end if;
  if p_method not in ('QR','RFID') then raise exception 'Metode tidak valid'; end if;
  return public.kedip__scan_core(p_method, p_code, null, auth.uid());
end $$;

create or replace function public.kedip_scan_device(p_key text, p_uid text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d record;
begin
  select * into d from public.kedip_devices where key_hash = encode(extensions.digest(coalesce(p_key,''), 'sha256'), 'hex') and active;
  if not found then return jsonb_build_object('ok', false, 'code', 'DEVICE_TIDAK_SAH', 'message', 'Perangkat tidak sah'); end if;
  update public.kedip_devices set last_seen = now() where id = d.id;
  return public.kedip__scan_core('RFID', p_uid, d.id, null);
end $$;
revoke all on function public.kedip_scan_device(text,text) from public, anon, authenticated;
grant execute on function public.kedip_scan_device(text,text) to service_role;

create or replace function public.kedip_set_attendance(p_date date, p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare it record; st record; v_role text := public.kedip_role(); v_today date; v_n int := 0; tz text;
begin
  if v_role is null or v_role = 'SISWA' then raise exception 'Tidak berhak' using errcode = '42501'; end if;
  select timezone into tz from public.kedip_settings where id = 1;
  v_today := (now() at time zone tz)::date;
  if p_date is null or p_date > v_today then raise exception 'Tanggal tidak boleh di masa depan'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then raise exception 'Data tidak valid'; end if;
  for it in select * from jsonb_to_recordset(p_items) as x(student_id uuid, status text, note text) loop
    if it.status not in ('HADIR','TERLAMBAT','SAKIT','IZIN','ALFA','CABUT') then raise exception 'Status tidak valid: %', it.status; end if;
    select * into st from public.kedip_students where id = it.student_id and status = 'AKTIF';
    if not found then raise exception 'Siswa tidak ditemukan atau tidak aktif'; end if;
    if not (v_role = 'ADMIN' or (v_role = 'TU' and public.kedip_has_perm('presensi')) or (v_role = 'GURU' and public.kedip_is_my_class(st.class_id))) then
      raise exception 'Tidak berhak mengubah presensi siswa ini' using errcode = '42501'; end if;
    insert into public.kedip_attendance(student_id, class_id, att_date, check_in, status, method, note, recorded_by)
    values (st.id, st.class_id, p_date, case when it.status in ('HADIR','TERLAMBAT') then now() else null end, it.status, 'MANUAL', left(coalesce(it.note,''),300), auth.uid())
    on conflict (student_id, att_date) do update set status = excluded.status, note = excluded.note,
      corrected_by = auth.uid(), corrected_at = now();
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function public.kedip_delete_attendance(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.kedip_role() <> 'ADMIN' then raise exception 'Hanya Admin' using errcode = '42501'; end if;
  delete from public.kedip_attendance where id = p_id;
end $$;

create or replace function public.kedip_finalize_day(p_date date) returns int
language plpgsql security definer set search_path = public as $$
declare s record; n int; v_today date;
begin
  if not public.kedip_has_perm('presensi') then raise exception 'Tidak berhak' using errcode = '42501'; end if;
  select * into s from public.kedip_settings where id = 1;
  v_today := (now() at time zone s.timezone)::date;
  if p_date > v_today then raise exception 'Tanggal belum tiba'; end if;
  if not (extract(isodow from p_date)::int = any(s.school_days)) or exists (select 1 from public.kedip_holidays where att_date = p_date) then
    raise exception 'Tanggal tersebut bukan hari sekolah'; end if;
  insert into public.kedip_attendance(student_id, class_id, att_date, status, method, recorded_by, note)
  select st.id, st.class_id, p_date, 'ALFA', 'SISTEM', auth.uid(), 'Ditetapkan otomatis (belum ada keterangan)'
  from public.kedip_students st where st.status = 'AKTIF' and st.class_id is not null
    and not exists (select 1 from public.kedip_attendance a where a.student_id = st.id and a.att_date = p_date);
  get diagnostics n = row_count;
  perform public.kedip_log('FINALIZE_DAY', 'kedip_attendance', p_date::text, jsonb_build_object('alfa', n));
  return n;
end $$;

create or replace function public.kedip_school_days(p_from date, p_to date) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from generate_series(p_from, least(p_to, (now() at time zone (select timezone from public.kedip_settings where id=1))::date), interval '1 day') d
  where array[extract(isodow from d)::smallint] <@ (select school_days from public.kedip_settings where id=1)
    and not exists (select 1 from public.kedip_holidays h where h.att_date = d::date)
    and public.kedip_role() is not null $$;

create or replace function public.kedip_dashboard(p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_role text := public.kedip_role(); v_cls uuid[]; r jsonb; v_total int; v_counts jsonb; v_hol text; s record; v_isday boolean;
begin
  if v_role is null or v_role = 'SISWA' then raise exception 'Tidak berhak' using errcode = '42501'; end if;
  select * into s from public.kedip_settings where id = 1;
  select array_agg(id) into v_cls from public.kedip_classes c where c.active and (v_role in ('ADMIN','TU') or c.homeroom_teacher_id = auth.uid());
  v_cls := coalesce(v_cls, '{}');
  select count(*) into v_total from public.kedip_students st where st.status = 'AKTIF' and st.class_id = any(v_cls);
  select coalesce(jsonb_object_agg(status, n), '{}') into v_counts from (
    select a.status, count(*) n from public.kedip_attendance a join public.kedip_students st on st.id = a.student_id
    where a.att_date = p_date and st.status = 'AKTIF' and st.class_id = any(v_cls) group by a.status) x;
  select name into v_hol from public.kedip_holidays where att_date = p_date;
  v_isday := extract(isodow from p_date)::int = any(s.school_days) and v_hol is null;
  r := jsonb_build_object(
    'students', v_total,
    'teachers', case when v_role in ('ADMIN','TU') then (select count(*) from public.kedip_profiles where role = 'GURU' and active) else null end,
    'counts', v_counts,
    'recorded', (select coalesce(sum(value::int),0) from jsonb_each_text(v_counts)),
    'is_school_day', v_isday, 'holiday', v_hol,
    'by_class', (select coalesce(jsonb_agg(row_to_json(x) order by x.name), '[]') from (
        select c.id, c.name,
          (select count(*) from public.kedip_students st where st.class_id = c.id and st.status = 'AKTIF') total,
          count(*) filter (where a.status = 'HADIR') hadir, count(*) filter (where a.status = 'TERLAMBAT') terlambat,
          count(*) filter (where a.status = 'SAKIT') sakit, count(*) filter (where a.status = 'IZIN') izin,
          count(*) filter (where a.status = 'ALFA') alfa, count(*) filter (where a.status = 'CABUT') cabut
        from public.kedip_classes c left join public.kedip_attendance a on a.class_id = c.id and a.att_date = p_date
        where c.id = any(v_cls) group by c.id, c.name) x),
    'trend', (select coalesce(jsonb_agg(row_to_json(t) order by t.att_date), '[]') from (
        select a.att_date, count(*) filter (where a.status in ('HADIR','TERLAMBAT')) present, count(*) total
        from public.kedip_attendance a join public.kedip_students st on st.id = a.student_id
        where a.att_date between p_date - 29 and p_date and st.class_id = any(v_cls) group by a.att_date) t));
  return r;
end $$;

create or replace function public.kedip_recap(p_from date, p_to date, p_class uuid default null)
returns table(student_id uuid, nisn text, full_name text, gender text, class_id uuid, class_name text,
  hadir int, terlambat int, sakit int, izin int, alfa int, cabut int)
language plpgsql stable security definer set search_path = public as $$
declare v_role text := public.kedip_role();
begin
  if v_role is null then raise exception 'Tidak berhak' using errcode = '42501'; end if;
  if p_to < p_from or p_to - p_from > 400 then raise exception 'Rentang tanggal tidak valid'; end if;
  return query
  select st.id, st.nisn, st.full_name, st.gender, st.class_id, c.name,
    (count(*) filter (where a.status = 'HADIR'))::int, (count(*) filter (where a.status = 'TERLAMBAT'))::int,
    (count(*) filter (where a.status = 'SAKIT'))::int, (count(*) filter (where a.status = 'IZIN'))::int,
    (count(*) filter (where a.status = 'ALFA'))::int, (count(*) filter (where a.status = 'CABUT'))::int
  from public.kedip_students st
  left join public.kedip_classes c on c.id = st.class_id
  left join public.kedip_attendance a on a.student_id = st.id and a.att_date between p_from and p_to
  where st.status = 'AKTIF' and public.kedip_can_view_student(st.id) and (p_class is null or st.class_id = p_class)
  group by st.id, st.nisn, st.full_name, st.gender, st.class_id, c.name
  order by c.name nulls last, st.full_name;
end $$;

create or replace function public.kedip_move_students(p_ids uuid[], p_to uuid, p_note text default '') returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; st record; c record; s record;
begin
  if not public.kedip_has_perm('siswa') then raise exception 'Tidak berhak' using errcode = '42501'; end if;
  select * into c from public.kedip_classes where id = p_to;
  if not found then raise exception 'Kelas tujuan tidak ditemukan'; end if;
  for st in select * from public.kedip_students where id = any(p_ids) and status = 'AKTIF' loop
    insert into public.kedip_class_history(student_id, class_id, class_name, academic_year, note)
    select st.id, st.class_id, coalesce(cc.name, '-'), coalesce(cc.academic_year, ''), 'Pindah kelas. ' || coalesce(p_note, '')
    from (select 1) z left join public.kedip_classes cc on cc.id = st.class_id;
    update public.kedip_students set class_id = p_to where id = st.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.kedip_promote_apply(p_map jsonb, p_new_year text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m record; fc record; tc record; st record; moved int := 0; grad int := 0;
begin
  if public.kedip_role() <> 'ADMIN' then raise exception 'Hanya Admin yang dapat menaikkan kelas' using errcode = '42501'; end if;
  if p_new_year !~ '^[0-9]{4}/[0-9]{4}$' then raise exception 'Format tahun ajaran harus 2026/2027'; end if;
  for m in select * from jsonb_to_recordset(p_map) as x("from" uuid, "to" uuid) loop
    select * into fc from public.kedip_classes where id = m."from";
    if not found then raise exception 'Kelas asal tidak ditemukan'; end if;
    if m."to" is not null then
      select * into tc from public.kedip_classes where id = m."to";
      if not found then raise exception 'Kelas tujuan tidak ditemukan'; end if;
    end if;
    for st in select * from public.kedip_students where class_id = fc.id and status = 'AKTIF' loop
      insert into public.kedip_class_history(student_id, class_id, class_name, academic_year, note)
      values (st.id, fc.id, fc.name, fc.academic_year, case when m."to" is null then 'Lulus' else 'Naik kelas ke ' || tc.name end);
      if m."to" is null then
        update public.kedip_students set status = 'LULUS', class_id = null, graduated_year = p_new_year where id = st.id; grad := grad + 1;
      else
        update public.kedip_students set class_id = m."to" where id = st.id; moved := moved + 1;
      end if;
    end loop;
  end loop;
  update public.kedip_settings set academic_year = p_new_year where id = 1;
  perform public.kedip_log('PROMOTE', 'kedip_students', p_new_year, jsonb_build_object('moved', moved, 'graduated', grad));
  return jsonb_build_object('moved', moved, 'graduated', grad);
end $$;

create or replace function public.kedip_import_students(p_rows jsonb, p_update boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; v_ins int := 0; v_upd int := 0; v_skip int := 0; v_err jsonb := '[]'; v_cls uuid; v_id uuid; i int := 0;
begin
  if not public.kedip_has_perm('siswa') then raise exception 'Tidak berhak' using errcode = '42501'; end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Maksimal 1000 baris per impor'; end if;
  for r in select * from jsonb_to_recordset(p_rows) as x(nisn text, full_name text, gender text, class_name text, address text, parent_wa text, rfid_uid text) loop
    i := i + 1;
    begin
      if r.full_name is null or length(trim(r.full_name)) < 2 then raise exception 'Nama kosong'; end if;
      if r.gender not in ('L','P') then raise exception 'Jenis kelamin harus L atau P'; end if;
      v_cls := null;
      if coalesce(r.class_name,'') <> '' then
        select id into v_cls from public.kedip_classes where lower(name) = lower(trim(r.class_name)) order by active desc, created_at desc limit 1;
        if v_cls is null then raise exception 'Kelas "%" tidak ditemukan', r.class_name; end if;
      end if;
      select id into v_id from public.kedip_students where nisn is not null and nisn = nullif(trim(r.nisn),'');
      if v_id is not null then
        if p_update then
          update public.kedip_students set full_name = trim(r.full_name), gender = r.gender, class_id = coalesce(v_cls, class_id),
            address = coalesce(nullif(r.address,''), address), parent_wa = coalesce(nullif(r.parent_wa,''), parent_wa) where id = v_id;
          v_upd := v_upd + 1;
        else v_skip := v_skip + 1; end if;
      else
        insert into public.kedip_students(nisn, full_name, gender, class_id, address, parent_wa, rfid_uid)
        values (nullif(trim(r.nisn),''), trim(r.full_name), r.gender, v_cls, coalesce(r.address,''), nullif(r.parent_wa,''), nullif(upper(trim(r.rfid_uid)),''));
        v_ins := v_ins + 1;
      end if;
    exception when others then
      v_err := v_err || jsonb_build_object('row', i, 'error', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('inserted', v_ins, 'updated', v_upd, 'skipped', v_skip, 'errors', v_err);
end $$;

create or replace function public.kedip_create_device(p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text := encode(extensions.gen_random_bytes(24), 'hex'); d uuid;
begin
  if public.kedip_role() <> 'ADMIN' then raise exception 'Hanya Admin' using errcode = '42501'; end if;
  insert into public.kedip_devices(name, key_hash) values (left(trim(p_name),60), encode(extensions.digest(k,'sha256'),'hex')) returning id into d;
  return jsonb_build_object('id', d, 'key', k);
end $$;

create or replace function public.kedip_db_usage() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.kedip_role() <> 'ADMIN' then raise exception 'Hanya Admin' using errcode = '42501'; end if;
  return jsonb_build_object(
    'db_bytes', (select pg_database_size(current_database())),
    'kedip_bytes', (select coalesce(sum(pg_total_relation_size(c.oid)),0) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname like 'kedip\_%'),
    'storage_bytes', (select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects where bucket_id in ('kedip-photos','kedip-public')),
    'rows', jsonb_build_object('students',(select count(*) from public.kedip_students),'attendance',(select count(*) from public.kedip_attendance),'logs',(select count(*) from public.kedip_activity_logs)));
end $$;

-- grants: hanya authenticated yang boleh memanggil RPC (anon hanya kedip_public_info)
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'kedip\_%' and p.proname not in ('kedip__scan_core','kedip_log','kedip_scan_device','kedip_audit_trg','kedip_touch')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
grant execute on function public.kedip_public_info() to anon, authenticated;
