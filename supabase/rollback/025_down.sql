-- Mengembalikan CABUT sebagai status yang sah (constraint). Fungsi lama: lihat migrasi 002 dan perubahan setelahnya.
alter table public.kedip_attendance drop constraint kedip_attendance_status_check;
alter table public.kedip_attendance add constraint kedip_attendance_status_check
  check (status = any (array['HADIR','TERLAMBAT','SAKIT','IZIN','ALFA','CABUT']));
-- kedip_dashboard / kedip_recap / kedip_set_attendance: pulihkan dari definisi sebelum 025 bila perlu (kolom cabut).
