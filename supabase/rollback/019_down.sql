-- Rollback 019. scan_core lama: terapkan ulang versi dari migrasi 002 + photo_file_id bila perlu. Log audit yang sudah disamarkan tidak dipulihkan.
drop function if exists public.kedip_qr_resolve(text);
drop function if exists public.kedip_qr_fail(text);
drop function if exists public.kedip_qr_gate(text);
drop function if exists public.kedip_regenerate_qr(uuid);
grant update (qr_id) on public.kedip_students to authenticated;
grant insert (qr_id) on public.kedip_students to authenticated;
-- kolom qr_login_enabled sengaja dibiarkan (nullable, tidak berbahaya)
