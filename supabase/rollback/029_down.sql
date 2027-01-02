-- Rollback 029
-- Fungsi kedip_restore versi sebelum 029 (DELETE tanpa WHERE: gagal di lapisan API; hanya untuk pemulihan kondisi lama)
create or replace function public.kedip_restore(p_snapshot jsonb, p_apply boolean default false)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  t jsonb := p_snapshot->'tables';
  k text;
  profs jsonb; files_j jsonb; ok_ids uuid[]; n_ok int; n_skip int;
  cur jsonb := '{}'::jsonb; c bigint;
  data_tables text[] := array['kedip_settings','kedip_classes','kedip_students','kedip_profiles','kedip_class_history','kedip_attendance','kedip_holidays','kedip_devices','kedip_wa_logs','kedip_files'];
begin
  if p_snapshot->>'app' is distinct from 'KEDIP' or p_snapshot->>'format' is distinct from '1' then
    raise exception 'Format snapshot tidak dikenal';
  end if;
  foreach k in array data_tables loop
    if jsonb_typeof(t->k) is distinct from 'array' then raise exception 'Snapshot tidak lengkap: tabel % tidak ada', k; end if;
  end loop;

  select coalesce(array_agg((e->>'id')::uuid) filter (where exists(select 1 from auth.users u where u.id::text = e->>'id')), '{}'),
         count(*) filter (where exists(select 1 from auth.users u where u.id::text = e->>'id')),
         count(*) filter (where not exists(select 1 from auth.users u where u.id::text = e->>'id'))
    into ok_ids, n_ok, n_skip
  from jsonb_array_elements(t->'kedip_profiles') e;

  foreach k in array data_tables loop
    execute format('select count(*) from public.%I', k) into c;
    cur := cur || jsonb_build_object(k, c);
  end loop;

  if not p_apply then
    return jsonb_build_object('applied', false, 'current', cur, 'snapshot', p_snapshot->'counts',
      'profiles_restorable', n_ok, 'profiles_skipped_no_login', n_skip);
  end if;

  alter table kedip_students disable trigger user;
  alter table kedip_classes disable trigger user;
  alter table kedip_profiles disable trigger user;
  alter table kedip_attendance disable trigger user;
  alter table kedip_settings disable trigger user;

  delete from kedip_wa_logs; delete from kedip_attendance; delete from kedip_class_history;
  delete from kedip_students; delete from kedip_classes; delete from kedip_holidays; delete from kedip_devices;
  delete from kedip_settings;
  delete from kedip_files where kind <> 'BACKUP';
  delete from kedip_profiles where id = any(ok_ids);

  select coalesce(jsonb_agg(e || '{"student_id":null,"photo_file_id":null}'::jsonb), '[]') into profs
    from jsonb_array_elements(t->'kedip_profiles') e where (e->>'id')::uuid = any(ok_ids);
  insert into kedip_profiles select * from jsonb_populate_recordset(null::kedip_profiles, profs);

  select kedip__nullmissing(coalesce(jsonb_agg(e), '[]'), 'created_by', 'auth.users') into files_j
    from jsonb_array_elements(t->'kedip_files') e where e->>'kind' <> 'BACKUP';
  insert into kedip_files select * from jsonb_populate_recordset(null::kedip_files, files_j);

  insert into kedip_settings select * from jsonb_populate_recordset(null::kedip_settings, t->'kedip_settings');
  insert into kedip_classes select * from jsonb_populate_recordset(null::kedip_classes, kedip__nullmissing(t->'kedip_classes', 'homeroom_teacher_id', 'kedip_profiles'));
  insert into kedip_students select * from jsonb_populate_recordset(null::kedip_students, kedip__nullmissing(t->'kedip_students', 'photo_file_id', 'kedip_files'));
  insert into kedip_class_history select * from jsonb_populate_recordset(null::kedip_class_history, t->'kedip_class_history');
  insert into kedip_attendance select * from jsonb_populate_recordset(null::kedip_attendance, kedip__nullmissing(kedip__nullmissing(t->'kedip_attendance', 'recorded_by', 'kedip_profiles'), 'corrected_by', 'kedip_profiles'));
  insert into kedip_wa_logs select * from jsonb_populate_recordset(null::kedip_wa_logs, kedip__nullmissing(kedip__nullmissing(t->'kedip_wa_logs', 'attendance_id', 'kedip_attendance'), 'sent_by', 'kedip_profiles'));
  insert into kedip_holidays select * from jsonb_populate_recordset(null::kedip_holidays, t->'kedip_holidays');
  insert into kedip_devices select * from jsonb_populate_recordset(null::kedip_devices, t->'kedip_devices');

  update kedip_profiles p set student_id = s.student_id, photo_file_id = s.photo_file_id
  from (select (e->>'id')::uuid id,
               (select st.id from kedip_students st where st.id::text = e->>'student_id') student_id,
               (select f.id from kedip_files f where f.id::text = e->>'photo_file_id') photo_file_id
        from jsonb_array_elements(t->'kedip_profiles') e) s
  where p.id = s.id and p.id = any(ok_ids);

  alter table kedip_students enable trigger user;
  alter table kedip_classes enable trigger user;
  alter table kedip_profiles enable trigger user;
  alter table kedip_attendance enable trigger user;
  alter table kedip_settings enable trigger user;

  return jsonb_build_object('applied', true, 'before', cur, 'snapshot', p_snapshot->'counts',
    'profiles_restored', n_ok, 'profiles_skipped_no_login', n_skip);
end $function$;
drop function if exists public.kedip__restore_insert(text, jsonb);
create table if not exists public.kedip_login_attempts (username text primary key, fails integer not null default 0, last_fail timestamptz, locked_until timestamptz);
alter table public.kedip_login_attempts enable row level security;
drop policy if exists hol_ins on public.kedip_holidays; drop policy if exists hol_upd on public.kedip_holidays; drop policy if exists hol_del on public.kedip_holidays;
create policy hol_write on public.kedip_holidays for all to authenticated using (kedip_has_perm('presensi'::text)) with check (kedip_has_perm('presensi'::text));
drop policy if exists classes_select on public.kedip_classes;
create policy classes_select on public.kedip_classes for select to authenticated using ((kedip_role() = any (array['ADMIN'::text,'TU'::text])) or ((kedip_role()='GURU'::text) and (homeroom_teacher_id = auth.uid())) or ((kedip_role()='SISWA'::text) and (id = kedip_my_class_id())));
drop policy if exists profiles_select on public.kedip_profiles;
create policy profiles_select on public.kedip_profiles for select to authenticated using ((id = auth.uid()) or (kedip_role()='ADMIN'::text));
drop policy if exists wa_insert on public.kedip_wa_logs;
create policy wa_insert on public.kedip_wa_logs for insert to authenticated with check ((kedip_role() = any (array['ADMIN'::text,'TU'::text,'GURU'::text])) and kedip_can_view_student(student_id) and (sent_by = auth.uid()));
drop policy if exists kedip_files_read on public.kedip_files;
create policy kedip_files_read on public.kedip_files for select to authenticated using ((deleted_at is null) and ((kedip_role()='ADMIN'::text) or ((owner_type='STUDENT'::text) and (kind = any (array['FOTO_SISWA'::text,'FOTO_SISWA_ASLI'::text,'FOTO_SISWA_PNG'::text])) and kedip_can_view_student(owner_id)) or ((owner_type='PROFILE'::text) and (kind='FOTO_GURU'::text) and (owner_id = auth.uid()))));
drop index if exists kedip_attendance_corrected_by_idx, kedip_attendance_recorded_by_idx, kedip_backups_created_by_idx, kedip_backups_file_id_idx, kedip_class_history_class_id_idx, kedip_files_created_by_idx, kedip_profiles_photo_file_id_idx, kedip_settings_signature_file_id_idx, kedip_settings_stamp_file_id_idx, kedip_students_photo_file_id_idx, kedip_wa_logs_attendance_id_idx, kedip_wa_logs_sent_by_idx;
-- Hak TRUNCATE/TRIGGER/REFERENCES sengaja tidak dikembalikan (tidak diperlukan). 
