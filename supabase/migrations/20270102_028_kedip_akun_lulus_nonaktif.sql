-- Akun siswa yang lulus otomatis dinonaktifkan; diaktifkan lagi bila statusnya kembali AKTIF.
create or replace function public.kedip_sync_graduate_account() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'LULUS' and old.status is distinct from 'LULUS' then
    update public.kedip_profiles set active = false where student_id = new.id and role = 'SISWA';
  elsif old.status = 'LULUS' and new.status = 'AKTIF' then
    update public.kedip_profiles set active = true where student_id = new.id and role = 'SISWA';
  end if;
  return new;
end $$;
revoke all on function public.kedip_sync_graduate_account() from public, anon, authenticated;

drop trigger if exists kedip_sync_graduate_account_trg on public.kedip_students;
create trigger kedip_sync_graduate_account_trg after update of status on public.kedip_students
  for each row execute function public.kedip_sync_graduate_account();

-- Siswa yang sudah berstatus LULUS sebelum migrasi ini.
update public.kedip_profiles p set active = false
from public.kedip_students s where p.student_id = s.id and p.role = 'SISWA' and s.status = 'LULUS' and p.active;
