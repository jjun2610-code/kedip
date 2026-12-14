-- H1: pembatasan login yang tidak bisa dilewati lewat endpoint Supabase Auth langsung.
-- (1) Sandi di Supabase Auth disimpan dalam bentuk HMAC-SHA256(pepper_server, sandi_pengguna). Pepper hanya ada di
--     tabel kedip_secrets (terbaca service_role saja). Menebak sandi langsung ke /auth/v1/token tidak pernah berhasil
--     untuk akun yang sudah "berpepper", karena penyerang tidak punya pepper; semua tebakan harus lewat auth-login.
-- (2) Pembatas laju: per (akun+IP), per IP, dan per akun (perlambatan, bukan penguncian) -> penyerang tidak bisa
--     mengunci akun orang lain dari IP lain. Semua hitungan berasal dari log kejadian yang kedaluwarsa sendiri.
-- Akun lama bermigrasi otomatis saat login berikutnya yang berhasil. Tidak ada sandi/token disimpan terbuka.

create table if not exists public.kedip_login_events (
  id bigint generated always as identity primary key,
  uname text not null,
  ip_h text not null,          -- HMAC dari IP (bukan IP asli)
  at timestamptz not null default now()
);
create index if not exists kedip_login_events_pair_idx on public.kedip_login_events(uname, ip_h, at);
create index if not exists kedip_login_events_ip_idx on public.kedip_login_events(ip_h, at);
create index if not exists kedip_login_events_user_idx on public.kedip_login_events(uname, at);
alter table public.kedip_login_events enable row level security;
revoke all on public.kedip_login_events from anon, authenticated;

create table if not exists public.kedip_auth_pw (
  user_id uuid primary key references auth.users(id) on delete cascade,
  peppered_at timestamptz not null default now()
);
alter table public.kedip_auth_pw enable row level security;
revoke all on public.kedip_auth_pw from anon, authenticated;

-- Pepper acak 256-bit, dibuat sekali di database; tidak pernah ditampilkan.
insert into public.kedip_secrets(key, value) values ('AUTH_PEPPER', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

-- Batas: 5 gagal / 15 menit per (akun+IP); 100 / 15 menit per IP; per akun (semua IP) >=30 / jam -> jeda 60 dtk
create or replace function public.kedip_login_begin(p_user text, p_ip text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_pair int; n_ip int; n_user int; oldest timestamptz; last_at timestamptz; ra int;
begin
  perform pg_advisory_xact_lock(hashtextextended('login:' || p_user || ':' || p_ip, 0));
  if random() < 0.02 then delete from public.kedip_login_events where at < now() - interval '2 days'; end if;

  select count(*), min(at) into n_pair, oldest from public.kedip_login_events
   where uname = p_user and ip_h = p_ip and at > now() - interval '15 minutes';
  if n_pair >= 5 then
    ra := greatest(1, ceil(extract(epoch from (oldest + interval '15 minutes' - now())))::int);
    return jsonb_build_object('ok', false, 'retry_after', ra, 'reason', 'akun-ip');
  end if;

  select count(*), min(at) into n_ip, oldest from public.kedip_login_events
   where ip_h = p_ip and at > now() - interval '15 minutes';
  if n_ip >= 100 then
    ra := greatest(1, ceil(extract(epoch from (oldest + interval '15 minutes' - now())))::int);
    return jsonb_build_object('ok', false, 'retry_after', ra, 'reason', 'ip');
  end if;

  select count(*), max(at) into n_user, last_at from public.kedip_login_events
   where uname = p_user and at > now() - interval '60 minutes';
  if n_user >= 30 and last_at > now() - interval '60 seconds' then
    ra := greatest(1, ceil(extract(epoch from (last_at + interval '60 seconds' - now())))::int);
    return jsonb_build_object('ok', false, 'retry_after', ra, 'reason', 'akun-global');
  end if;

  -- catat SEBELUM sandi diperiksa (kunci advisory mencegah lonjakan paralel melewati batas)
  insert into public.kedip_login_events(uname, ip_h) values (p_user, p_ip);
  return jsonb_build_object('ok', true, 'remaining', greatest(0, 4 - n_pair));
end $$;

-- Login berhasil: hapus hitungan pasangan akun+IP ini saja (hitungan IP lain tidak dihapus)
create or replace function public.kedip_login_ok(p_user text, p_ip text) returns void
language sql security definer set search_path = public as $$
  delete from public.kedip_login_events where uname = p_user and ip_h = p_ip $$;

-- Pemulihan oleh Admin: hapus semua pembatasan untuk satu akun
create or replace function public.kedip_login_reset(p_user text) returns void
language sql security definer set search_path = public as $$
  delete from public.kedip_login_events where uname = p_user $$;

revoke all on function public.kedip_login_begin(text,text), public.kedip_login_ok(text,text), public.kedip_login_reset(text) from public, anon, authenticated;
grant execute on function public.kedip_login_begin(text,text), public.kedip_login_ok(text,text), public.kedip_login_reset(text) to service_role;
