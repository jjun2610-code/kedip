-- Status presensi CABUT dihapus dari sistem (tidak ada data berstatus CABUT saat migrasi ini dibuat).
do $$ begin
  if exists (select 1 from public.kedip_attendance where status = 'CABUT') then
    raise exception 'Masih ada presensi berstatus CABUT; pindahkan dulu sebelum migrasi ini';
  end if;
end $$;

alter table public.kedip_attendance drop constraint kedip_attendance_status_check;
alter table public.kedip_attendance add constraint kedip_attendance_status_check
  check (status = any (array['HADIR','TERLAMBAT','SAKIT','IZIN','ALFA']));

create or replace function public.kedip_dashboard(p_date date) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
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
      select c.id, c.name, (select count(*) from public.kedip_students st where st.class_id = c.id and st.status = 'AKTIF') total,
        count(*) filter (where a.status = 'HADIR') hadir, count(*) filter (where a.status = 'TERLAMBAT') terlambat,
        count(*) filter (where a.status = 'SAKIT') sakit, count(*) filter (where a.status = 'IZIN') izin,
        count(*) filter (where a.status = 'ALFA') alfa
      from public.kedip_classes c left join public.kedip_attendance a on a.class_id = c.id and a.att_date = p_date
      where c.id = any(v_cls) group by c.id, c.name) x),
    'trend', (select coalesce(jsonb_agg(row_to_json(t) order by t.att_date), '[]') from (
      select a.att_date, count(*) filter (where a.status in ('HADIR','TERLAMBAT')) present, count(*) total
      from public.kedip_attendance a join public.kedip_students st on st.id = a.student_id
      where a.att_date between p_date - 29 and p_date and st.class_id = any(v_cls) group by a.att_date) t));
  return r;
end $$;

drop function if exists public.kedip_recap(date, date, uuid);
create function public.kedip_recap(p_from date, p_to date, p_class uuid default null)
returns table(student_id uuid, nisn text, full_name text, gender text, class_id uuid, class_name text, hadir integer, terlambat integer, sakit integer, izin integer, alfa integer)
language plpgsql stable security definer set search_path to 'public' as $$
declare v_role text := public.kedip_role();
begin
  if v_role is null then raise exception 'Tidak berhak' using errcode = '42501'; end if;
  if p_to < p_from or p_to - p_from > 400 then raise exception 'Rentang tanggal tidak valid'; end if;
  return query
  select st.id, st.nisn, st.full_name, st.gender, st.class_id, c.name,
    (count(*) filter (where a.status = 'HADIR'))::int, (count(*) filter (where a.status = 'TERLAMBAT'))::int,
    (count(*) filter (where a.status = 'SAKIT'))::int, (count(*) filter (where a.status = 'IZIN'))::int,
    (count(*) filter (where a.status = 'ALFA'))::int
  from public.kedip_students st
  left join public.kedip_classes c on c.id = st.class_id
  left join public.kedip_attendance a on a.student_id = st.id and a.att_date between p_from and p_to
  where st.status = 'AKTIF' and public.kedip_can_view_student(st.id) and (p_class is null or st.class_id = p_class)
  group by st.id, st.nisn, st.full_name, st.gender, st.class_id, c.name
  order by c.name nulls last, st.full_name;
end $$;
revoke all on function public.kedip_recap(date, date, uuid) from public, anon;
grant execute on function public.kedip_recap(date, date, uuid) to authenticated, service_role;

create or replace function public.kedip_set_attendance(p_date date, p_items jsonb) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare it record; st record; v_role text := public.kedip_role(); v_today date; v_n int := 0; tz text;
begin
  if v_role is null or v_role = 'SISWA' then raise exception 'Tidak berhak' using errcode = '42501'; end if;
  select timezone into tz from public.kedip_settings where id = 1;
  v_today := (now() at time zone tz)::date;
  if p_date is null or p_date > v_today then raise exception 'Tanggal tidak boleh di masa depan'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then raise exception 'Data tidak valid'; end if;
  for it in select * from jsonb_to_recordset(p_items) as x(student_id uuid, status text, note text) loop
    if it.status not in ('HADIR','TERLAMBAT','SAKIT','IZIN','ALFA') then raise exception 'Status tidak valid: %', it.status; end if;
    select * into st from public.kedip_students where id = it.student_id and status = 'AKTIF';
    if not found then raise exception 'Siswa tidak ditemukan atau tidak aktif'; end if;
    if not (v_role = 'ADMIN' or (v_role = 'TU' and public.kedip_has_perm('presensi')) or (v_role = 'GURU' and public.kedip_is_my_class(st.class_id))) then
      raise exception 'Tidak berhak mengubah presensi siswa ini' using errcode = '42501'; end if;
    insert into public.kedip_attendance(student_id, class_id, att_date, check_in, status, method, note, recorded_by)
    values (st.id, st.class_id, p_date, case when it.status in ('HADIR','TERLAMBAT') then now() else null end, it.status, 'MANUAL', left(coalesce(it.note,''),300), auth.uid())
    on conflict (student_id, att_date) do update set status = excluded.status, note = excluded.note, corrected_by = auth.uid(), corrected_at = now();
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
