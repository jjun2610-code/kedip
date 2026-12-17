-- Pengembalian 021. Gagal dengan aman (tanpa menghapus apa pun) bila sudah ada akun ber-username email:
-- pindahkan/ganti username akun itu dulu secara sadar, baru jalankan ulang.
alter table public.kedip_profiles drop constraint kedip_profiles_username_check;
alter table public.kedip_profiles add constraint kedip_profiles_username_check check (username ~ '^[a-z0-9._-]{3,40}$');
