-- KEDIP core schema. Semua tabel berawalan kedip_ (proyek Supabase dibagi dengan aplikasi lain).
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create table public.kedip_settings (
  id int primary key default 1 check (id = 1),
  school_name text not null default 'SDN Tanjung Baru',
  school_address text not null default '',
  logo_path text,
  principal_name text not null default '',
  principal_nip text not null default '',
  academic_year text not null default '2026/2027',
  semester smallint not null default 1 check (semester in (1,2)),
  timezone text not null default 'Asia/Jakarta',
  start_time time not null default '07:00',
  late_tolerance_min int not null default 0 check (late_tolerance_min between 0 and 240),
  attendance_mode text not null default 'GABUNGAN' check (attendance_mode in ('QR','RFID','GABUNGAN')),
  school_days smallint[] not null default '{1,2,3,4,5}',
  wa_help text not null default '',
  wa_mode text not null default 'LINK' check (wa_mode in ('LINK','GATEWAY')),
  wa_gateway_enabled boolean not null default false,
  wa_template text not null default 'Assalamualaikum. Informasi presensi {nama} (kelas {kelas}) pada {tanggal}: {status}{jam}. - {sekolah}',
  updated_at timestamptz not null default now()
);
insert into public.kedip_settings (id) values (1);

create table public.kedip_classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  grade smallint not null check (grade between 1 and 6),
  homeroom_teacher_id uuid,
  academic_year text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (name, academic_year)
);

create table public.kedip_students (
  id uuid primary key default gen_random_uuid(),
  nisn text unique check (nisn is null or nisn ~ '^[0-9]{5,12}$'),
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  gender text not null check (gender in ('L','P')),
  class_id uuid references public.kedip_classes(id) on delete set null,
  rfid_uid text unique check (rfid_uid is null or rfid_uid ~ '^[0-9A-F]{4,20}$'),
  qr_id text not null unique default encode(extensions.gen_random_bytes(9), 'hex'),
  status text not null default 'AKTIF' check (status in ('AKTIF','NONAKTIF','LULUS')),
  photo_path text,
  address text not null default '',
  parent_wa text check (parent_wa is null or parent_wa ~ '^62[0-9]{8,13}$'),
  graduated_year text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index kedip_students_class_idx on public.kedip_students(class_id) where status = 'AKTIF';
create index kedip_students_name_trgm on public.kedip_students using gin (lower(full_name) extensions.gin_trgm_ops);
create index kedip_students_status_idx on public.kedip_students(status);

create table public.kedip_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,40}$'),
  full_name text not null,
  role text not null check (role in ('ADMIN','GURU','TU','SISWA')),
  nip text,
  phone text,
  permissions text[] not null default '{}',
  student_id uuid unique references public.kedip_students(id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index kedip_profiles_role_idx on public.kedip_profiles(role);
alter table public.kedip_classes add constraint kedip_classes_homeroom_fk
  foreign key (homeroom_teacher_id) references public.kedip_profiles(id) on delete set null;
create index kedip_classes_homeroom_idx on public.kedip_classes(homeroom_teacher_id);

create table public.kedip_class_history (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.kedip_students(id) on delete cascade,
  class_id uuid references public.kedip_classes(id) on delete set null,
  class_name text not null,
  academic_year text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index kedip_class_history_student_idx on public.kedip_class_history(student_id);

create table public.kedip_attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.kedip_students(id) on delete cascade,
  class_id uuid references public.kedip_classes(id) on delete set null,
  att_date date not null,
  check_in timestamptz,
  status text not null check (status in ('HADIR','TERLAMBAT','SAKIT','IZIN','ALFA','CABUT')),
  method text not null check (method in ('QR','RFID','MANUAL','SISTEM')),
  note text not null default '',
  recorded_by uuid references public.kedip_profiles(id) on delete set null,
  device_id uuid,
  corrected_by uuid references public.kedip_profiles(id) on delete set null,
  corrected_at timestamptz,
  created_at timestamptz not null default now(),
  unique (student_id, att_date)
);
create index kedip_att_date_idx on public.kedip_attendance(att_date);
create index kedip_att_class_date_idx on public.kedip_attendance(class_id, att_date);

create table public.kedip_holidays (
  att_date date primary key,
  name text not null
);

create table public.kedip_devices (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  key_hash text not null unique,
  active boolean not null default true,
  last_seen timestamptz,
  created_at timestamptz not null default now()
);

create table public.kedip_wa_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.kedip_students(id) on delete cascade,
  attendance_id uuid references public.kedip_attendance(id) on delete set null,
  att_date date not null,
  phone text not null,
  message text not null,
  mode text not null check (mode in ('LINK','GATEWAY')),
  status text not null check (status in ('DIBUKA','TERKIRIM','GAGAL')),
  error text,
  sent_by uuid references public.kedip_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
-- cegah pesan ganda untuk siswa+tanggal+mode jika sudah berhasil/dibuka
create unique index kedip_wa_once on public.kedip_wa_logs(student_id, att_date, mode) where status in ('DIBUKA','TERKIRIM');
create index kedip_wa_date_idx on public.kedip_wa_logs(att_date);

create table public.kedip_activity_logs (
  id bigint generated always as identity primary key,
  user_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index kedip_activity_created_idx on public.kedip_activity_logs(created_at desc);

-- ===== helper fungsi hak akses (security definer, bebas rekursi RLS) =====
create or replace function public.kedip_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.kedip_profiles where id = auth.uid() and active $$;

create or replace function public.kedip_has_perm(p text) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.kedip_profiles
   where id = auth.uid() and active and (role = 'ADMIN' or (role = 'TU' and p = any(permissions)))) $$;

create or replace function public.kedip_my_student_id() returns uuid
language sql stable security definer set search_path = public as
$$ select student_id from public.kedip_profiles where id = auth.uid() and active and role = 'SISWA' $$;

create or replace function public.kedip_is_my_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.kedip_classes c join public.kedip_profiles p on p.id = c.homeroom_teacher_id
   where c.id = cid and p.id = auth.uid() and p.active and p.role = 'GURU') $$;

create or replace function public.kedip_can_view_student(sid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select case public.kedip_role()
   when 'ADMIN' then true
   when 'TU' then true
   when 'GURU' then exists (select 1 from public.kedip_students s where s.id = sid and public.kedip_is_my_class(s.class_id))
   when 'SISWA' then sid = public.kedip_my_student_id()
   else false end $$;

-- log aktivitas
create or replace function public.kedip_log(p_action text, p_entity text, p_entity_id text, p_detail jsonb default '{}')
returns void language sql security definer set search_path = public as
$$ insert into public.kedip_activity_logs(user_id, action, entity, entity_id, detail) values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_detail,'{}')) $$;
revoke all on function public.kedip_log(text,text,text,jsonb) from public, anon, authenticated;

create or replace function public.kedip_touch() returns trigger language plpgsql as
$$ begin new.updated_at = now(); return new; end $$;
create trigger kedip_students_touch before update on public.kedip_students for each row execute function public.kedip_touch();
create trigger kedip_settings_touch before update on public.kedip_settings for each row execute function public.kedip_touch();

create or replace function public.kedip_audit_trg() returns trigger language plpgsql security definer set search_path = public as
$$ begin
  insert into public.kedip_activity_logs(user_id, action, entity, entity_id, detail)
  values (auth.uid(), tg_op, tg_table_name, coalesce((case when tg_op='DELETE' then old.id else new.id end)::text, ''),
    case when tg_op='DELETE' then jsonb_build_object('old', to_jsonb(old) - 'photo_path')
         when tg_op='UPDATE' then jsonb_build_object('new', to_jsonb(new))
         else jsonb_build_object('new', to_jsonb(new)) end);
  return null; end $$;
create trigger kedip_students_audit after insert or update or delete on public.kedip_students for each row execute function public.kedip_audit_trg();
create trigger kedip_classes_audit after insert or update or delete on public.kedip_classes for each row execute function public.kedip_audit_trg();
create trigger kedip_profiles_audit after insert or update or delete on public.kedip_profiles for each row execute function public.kedip_audit_trg();
create trigger kedip_attendance_audit after update or delete on public.kedip_attendance for each row execute function public.kedip_audit_trg();
