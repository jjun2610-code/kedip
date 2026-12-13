-- Impor siswa: dukung kolom Tempat Lahir dan Tanggal Lahir (tanggal diterima sebagai YYYY-MM-DD).
create or replace function public.kedip_import_students(p_rows jsonb, p_update boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare r record; v_ins int := 0; v_upd int := 0; v_skip int := 0; v_err jsonb := '[]'; v_cls uuid; v_id uuid; i int := 0; v_bd date;
begin
  if not public.kedip_has_perm('siswa') then raise exception 'Tidak berhak' using errcode = '42501'; end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Maksimal 1000 baris per impor'; end if;
  for r in select * from jsonb_to_recordset(p_rows) as x(nisn text, full_name text, gender text, class_name text, address text, parent_wa text, rfid_uid text, birth_place text, birth_date text) loop
    i := i + 1;
    begin
      if r.full_name is null or length(trim(r.full_name)) < 2 then raise exception 'Nama kosong'; end if;
      if r.gender not in ('L','P') then raise exception 'Jenis kelamin harus L atau P'; end if;
      v_bd := null;
      if coalesce(trim(r.birth_date),'') <> '' then
        if trim(r.birth_date) !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Tanggal lahir tidak valid'; end if;
        v_bd := trim(r.birth_date)::date;
      end if;
      v_cls := null;
      if coalesce(r.class_name,'') <> '' then
        select id into v_cls from public.kedip_classes where lower(name) = lower(trim(r.class_name)) order by active desc, created_at desc limit 1;
        if v_cls is null then raise exception 'Kelas "%" tidak ditemukan', r.class_name; end if;
      end if;
      v_id := null;
      select id into v_id from public.kedip_students where nisn is not null and nisn = nullif(trim(r.nisn),'');
      if v_id is not null then
        if p_update then
          update public.kedip_students set full_name = trim(r.full_name), gender = r.gender, class_id = coalesce(v_cls, class_id),
            address = coalesce(nullif(r.address,''), address), parent_wa = coalesce(nullif(r.parent_wa,''), parent_wa),
            birth_place = coalesce(nullif(trim(r.birth_place),''), birth_place), birth_date = coalesce(v_bd, birth_date) where id = v_id;
          v_upd := v_upd + 1;
        else v_skip := v_skip + 1; end if;
      else
        insert into public.kedip_students(nisn, full_name, gender, class_id, address, parent_wa, rfid_uid, birth_place, birth_date)
        values (nullif(trim(r.nisn),''), trim(r.full_name), r.gender, v_cls, coalesce(r.address,''), nullif(r.parent_wa,''), nullif(upper(trim(r.rfid_uid)),''), nullif(trim(r.birth_place),''), v_bd);
        v_ins := v_ins + 1;
      end if;
    exception when others then
      v_err := v_err || jsonb_build_object('row', i, 'error', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('inserted', v_ins, 'updated', v_upd, 'skipped', v_skip, 'errors', v_err);
end $function$;
