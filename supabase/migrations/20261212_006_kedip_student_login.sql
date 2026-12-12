-- Login siswa NISN: wajib ganti password awal + pembatasan percobaan login (aditif)
alter table public.kedip_profiles
  add column if not exists must_change_password boolean not null default false,
  add column if not exists password_changed_at timestamptz;

create or replace function public.kedip_role() returns text
language sql stable security definer set search_path to 'public' as
$$ select role from public.kedip_profiles where id = auth.uid() and active and not must_change_password $$;

create table if not exists public.kedip_login_attempts (
  username text primary key check (char_length(username) <= 60),
  fails int not null default 0,
  last_fail timestamptz,
  locked_until timestamptz
);
alter table public.kedip_login_attempts enable row level security;
revoke all on public.kedip_login_attempts from anon, authenticated;

create unique index if not exists kedip_students_nisn_uniq on public.kedip_students (nisn) where nisn is not null and nisn <> '';
create unique index if not exists kedip_profiles_student_uniq on public.kedip_profiles (student_id) where student_id is not null;
