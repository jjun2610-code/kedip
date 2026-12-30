drop trigger if exists kedip_link_student_account_trg on public.kedip_students;
drop function if exists public.kedip_link_student_account();
-- Data tidak dikembalikan ke NULL (menyambung kembali itu perbaikan, bukan perubahan yang perlu dibatalkan).
