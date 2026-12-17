-- 021: username Admin/Guru/TU boleh berupa alamat email (Gmail). Hanya melonggarkan aturan; tidak mengubah data/akun yang ada.
-- Akun lama (huruf kecil/angka/titik/strip, 3-40) dan siswa (NISN) tetap valid. Username selalu disimpan huruf kecil.
alter table public.kedip_profiles drop constraint kedip_profiles_username_check;
alter table public.kedip_profiles add constraint kedip_profiles_username_check check (
  username ~ '^[a-z0-9._-]{3,40}$'
  or (length(username) <= 100 and username ~ '^[a-z0-9._+-]{1,64}@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$')
);
