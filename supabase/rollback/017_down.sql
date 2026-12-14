-- Rollback H1. PERHATIAN: akun yang sudah "berpepper" (tabel kedip_auth_pw) memakai sandi terhash HMAC di Supabase Auth.
-- Mengembalikan kode lama TANPA mengembalikan sandi akan membuat akun tersebut tidak bisa login sampai Admin mereset
-- sandinya (admin-users reset_password versi lama / dashboard Supabase). Karena itu rollback yang disarankan adalah
-- MEMPERBAIKI KE DEPAN (deploy ulang auth-login terbaru), bukan menjalankan skrip ini.
drop function if exists public.kedip_login_begin(text,text), public.kedip_login_ok(text,text), public.kedip_login_reset(text);
drop table if exists public.kedip_login_events;
-- drop table public.kedip_auth_pw;           -- hanya bila SEMUA akun sudah direset ke sandi mentah
-- delete from public.kedip_secrets where key = 'AUTH_PEPPER';  -- idem
