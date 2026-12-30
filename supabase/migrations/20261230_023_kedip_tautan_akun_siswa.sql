-- Akun siswa kehilangan tautan student_id saat data siswa dihapus lalu diimpor ulang (FK ON DELETE SET NULL).
-- 1) Sambungkan kembali akun SISWA yatim ke siswa ber-NISN sama. 2) Trigger agar impor ulang otomatis menyambung.
update public.kedip_profiles p set student_id = s.id
  from public.kedip_students s
 where p.role = 'SISWA' and p.student_id is null and p.username = s.nisn
   and not exists (select 1 from public.kedip_profiles x where x.student_id = s.id);

create or replace function public.kedip_link_student_account() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.nisn is not null and not exists (select 1 from public.kedip_profiles x where x.student_id = new.id) then
    update public.kedip_profiles set student_id = new.id
     where role = 'SISWA' and student_id is null and username = new.nisn;
  end if;
  return new;
end $$;
revoke all on function public.kedip_link_student_account() from public, anon, authenticated;

drop trigger if exists kedip_link_student_account_trg on public.kedip_students;
create trigger kedip_link_student_account_trg after insert or update of nisn on public.kedip_students
  for each row execute function public.kedip_link_student_account();
