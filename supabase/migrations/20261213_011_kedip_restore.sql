-- Tahap 6: fungsi pemulihan (restore) database KEDIP dari snapshot backup.
-- Hanya service_role (dipanggil Edge Function backup-run setelah memeriksa Admin + kata sandi + konfirmasi).
-- Satu transaksi: gagal di mana pun = seluruhnya dibatalkan.
-- TIDAK menyentuh: auth.users/kata sandi, kedip_backups, kedip_drive_folders, kedip_activity_logs, kedip_login_attempts,
-- baris kedip_files bertipe BACKUP, maupun tabel aplikasi lain. Profil/akun TIDAK pernah dihapus (hanya ditimpa bila akun Auth-nya masih ada).

create or replace function public.kedip__nullmissing(p_rows jsonb, p_col text, p_ref regclass)
returns jsonb language plpgsql set search_path = public as $$
declare r jsonb;
begin
  execute format(
    $f$select coalesce(jsonb_agg(case when e->>%1$L is null or exists(select 1 from %2$s x where x.id::text = e->>%1$L)
        then e else e || jsonb_build_object(%1$L, null) end), '[]'::jsonb)
       from jsonb_array_elements($1) e$f$, p_col, p_ref) into r using p_rows;
  return r;
end $$;

create or replace function public.kedip_restore(p_snapshot jsonb, p_apply boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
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

  -- akun yang bisa dipulihkan: hanya yang masih punya akun login (auth.users)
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

  -- trigger audit/touch dimatikan selama pemulihan (dalam transaksi ini saja) agar log tidak banjir dan updated_at asli terjaga
  alter table kedip_students disable trigger user;
  alter table kedip_classes disable trigger user;
  alter table kedip_profiles disable trigger user;
  alter table kedip_attendance disable trigger user;
  alter table kedip_settings disable trigger user;

  -- hapus data (semua FK bertipe CASCADE/SET NULL, sehingga urutan aman)
  delete from kedip_wa_logs; delete from kedip_attendance; delete from kedip_class_history;
  delete from kedip_students; delete from kedip_classes; delete from kedip_holidays; delete from kedip_devices;
  delete from kedip_settings;
  delete from kedip_files where kind <> 'BACKUP';
  delete from kedip_profiles where id = any(ok_ids);

  -- profil dulu (tanpa penunjuk ke siswa/foto), lalu berkas, kelas, siswa, sisanya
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
  insert into kedip_attendance select * from jsonb_populate_recordset(null::kedip_attendance,
    kedip__nullmissing(kedip__nullmissing(t->'kedip_attendance', 'recorded_by', 'kedip_profiles'), 'corrected_by', 'kedip_profiles'));
  insert into kedip_wa_logs select * from jsonb_populate_recordset(null::kedip_wa_logs,
    kedip__nullmissing(kedip__nullmissing(t->'kedip_wa_logs', 'attendance_id', 'kedip_attendance'), 'sent_by', 'kedip_profiles'));
  insert into kedip_holidays select * from jsonb_populate_recordset(null::kedip_holidays, t->'kedip_holidays');
  insert into kedip_devices select * from jsonb_populate_recordset(null::kedip_devices, t->'kedip_devices');

  -- pasang kembali penunjuk profil → siswa/foto bila targetnya ada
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
end $$;

revoke all on function public.kedip_restore(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.kedip__nullmissing(jsonb, text, regclass) from public, anon, authenticated;
grant execute on function public.kedip_restore(jsonb, boolean) to service_role;
