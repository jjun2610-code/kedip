-- Scan menampilkan foto Drive: tambahkan photo_file_id pada objek siswa hasil kedip__scan_core.
-- Memodifikasi definisi yang ada lewat penggantian teks (grant/owner tidak berubah); gagal bila pola tidak ditemukan.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.kedip__scan_core(text,text,uuid,uuid)'::regprocedure);
  if position($a$'photo_path', st.photo_path$a$ in d) = 0 then raise exception 'pola photo_path tidak ditemukan'; end if;
  if position($b$'photo_file_id'$b$ in d) > 0 then return; end if;
  d := replace(d, $a$'photo_path', st.photo_path$a$, $a$'photo_path', st.photo_path, 'photo_file_id', st.photo_file_id$a$);
  execute d;
end $$;
