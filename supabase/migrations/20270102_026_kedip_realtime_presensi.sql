-- Dashboard memperbarui "Aktivitas terbaru" otomatis saat ada presensi baru (RFID/ESP32, QR, manual).
-- Realtime menghormati RLS: wali kelas hanya menerima perubahan presensi siswa di kelasnya.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'kedip_attendance') then
    alter publication supabase_realtime add table public.kedip_attendance;
  end if;
end $$;
