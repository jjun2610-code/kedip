-- 019b: perbaikan otorisasi kedip_regenerate_qr. kedip_role() NULL (akun nonaktif / wajib ganti password / tanpa profil)
-- membuat "NULL <> 'ADMIN'" tidak melempar galat, sehingga fungsi lolos. Kini NULL diperlakukan sebagai bukan Admin.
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
