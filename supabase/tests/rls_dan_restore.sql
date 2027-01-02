-- Uji basis data. Aman dijalankan di produksi: seluruhnya dibatalkan oleh "raise exception" di akhir.
-- Jalankan di SQL Editor Supabase. Hasil uji tampil sebagai pesan galat "HASIL_UJI ...".
-- 1) Aturan akses: Admin boleh menulis hari libur, Siswa tidak; Siswa hanya melihat profilnya sendiri.
do $t$ declare adm uuid; sis uuid; hi bool; gi bool; n bigint; begin
  select id into adm from kedip_profiles where role='ADMIN' limit 1;
  select id into sis from kedip_profiles where role='SISWA' limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated')::text, true);
  set local role authenticated;
  begin insert into kedip_holidays(att_date, name) values ('2031-01-01','uji'); hi := true; exception when others then hi := false; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', sis, 'role','authenticated')::text, true);
  set local role authenticated;
  begin insert into kedip_holidays(att_date, name) values ('2031-01-02','uji'); gi := true; exception when others then gi := false; end;
  select count(*) into n from kedip_profiles;
  reset role;
  if hi is not true then raise exception 'GAGAL admin tidak bisa menambah libur'; end if;
  if gi is true then raise exception 'GAGAL siswa bisa menambah libur'; end if;
  if n <> 1 then raise exception 'GAGAL siswa melihat % profil', n; end if;
  raise exception 'HASIL_UJI akses OK';
end $t$;
-- 2) Restore dari snapshot format lama (tanpa kolom baru) harus berhasil dan data identik: lihat migrasi 029
--    dan tes yang dijalankan saat perbaikan (snapshot dibuat dari tabel saat ini, kedip_restore(snap, true), lalu dibatalkan).
