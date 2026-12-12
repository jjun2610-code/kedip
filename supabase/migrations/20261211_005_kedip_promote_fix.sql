-- Perbaikan: kenaikan kelas harus memproses snapshot siswa (agar siswa tidak naik dua kali) dan mencatat tahun ajaran lama.
create or replace function public.kedip_promote_apply(p_map jsonb, p_new_year text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare old_year text; moved int; grad int; nbad int;
begin
  if public.kedip_role() <> 'ADMIN' then raise exception 'Hanya Admin yang dapat menaikkan kelas' using errcode = '42501'; end if;
  if p_new_year !~ '^[0-9]{4}/[0-9]{4}$' then raise exception 'Format tahun ajaran harus 2026/2027'; end if;
  select academic_year into old_year from public.kedip_settings where id = 1;
  select count(*) into nbad from (select m."from" from jsonb_to_recordset(p_map) as m("from" uuid, "to" uuid) group by m."from" having count(*) > 1) d;
  if nbad > 0 then raise exception 'Kelas asal ganda dalam pemetaan'; end if;
  if exists (select 1 from jsonb_to_recordset(p_map) as m("from" uuid, "to" uuid) left join public.kedip_classes c on c.id = m."from" where c.id is null) then
    raise exception 'Kelas asal tidak ditemukan'; end if;
  if exists (select 1 from jsonb_to_recordset(p_map) as m("from" uuid, "to" uuid) left join public.kedip_classes c on c.id = m."to" where m."to" is not null and c.id is null) then
    raise exception 'Kelas tujuan tidak ditemukan'; end if;
  drop table if exists _promo;
  create temp table _promo on commit drop as
    select st.id as student_id, fc.id as from_id, fc.name as from_name, m."to" as to_id, tc.name as to_name
    from jsonb_to_recordset(p_map) as m("from" uuid, "to" uuid)
    join public.kedip_classes fc on fc.id = m."from"
    left join public.kedip_classes tc on tc.id = m."to"
    join public.kedip_students st on st.class_id = fc.id and st.status = 'AKTIF';
  insert into public.kedip_class_history(student_id, class_id, class_name, academic_year, note)
    select student_id, from_id, from_name, coalesce(old_year, ''), case when to_id is null then 'Lulus' else 'Naik kelas ke ' || to_name end from _promo;
  update public.kedip_students s set class_id = p.to_id,
    status = case when p.to_id is null then 'LULUS' else s.status end,
    graduated_year = case when p.to_id is null then p_new_year else s.graduated_year end
  from _promo p where s.id = p.student_id;
  select count(*) filter (where to_id is not null), count(*) filter (where to_id is null) into moved, grad from _promo;
  update public.kedip_settings set academic_year = p_new_year where id = 1;
  perform public.kedip_log('PROMOTE', 'kedip_students', p_new_year, jsonb_build_object('moved', moved, 'graduated', grad));
  return jsonb_build_object('moved', moved, 'graduated', grad);
end $$;

create or replace function public.kedip_move_students(p_ids uuid[], p_to uuid, p_note text default '') returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; st record; c record; v_year text;
begin
  if not public.kedip_has_perm('siswa') then raise exception 'Tidak berhak' using errcode = '42501'; end if;
  select * into c from public.kedip_classes where id = p_to;
  if not found then raise exception 'Kelas tujuan tidak ditemukan'; end if;
  select academic_year into v_year from public.kedip_settings where id = 1;
  for st in select * from public.kedip_students where id = any(p_ids) and status = 'AKTIF' loop
    insert into public.kedip_class_history(student_id, class_id, class_name, academic_year, note)
    select st.id, st.class_id, coalesce(cc.name, '-'), coalesce(v_year, ''), 'Pindah ke ' || c.name || '. ' || coalesce(p_note, '')
    from (select 1) z left join public.kedip_classes cc on cc.id = st.class_id;
    update public.kedip_students set class_id = p_to where id = st.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.kedip_promote_apply(jsonb, text) from public, anon;
revoke all on function public.kedip_move_students(uuid[], uuid, text) from public, anon;
grant execute on function public.kedip_promote_apply(jsonb, text) to authenticated;
grant execute on function public.kedip_move_students(uuid[], uuid, text) to authenticated;
