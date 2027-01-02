-- Kop surat laporan PDF yang dapat diedit (Pengaturan > Sekolah). Logo kop disimpan di bucket publik kedip-public.
alter table public.kedip_settings
  add column if not exists kop jsonb not null default jsonb_build_object(
    'l1', 'PEMERINTAH DAERAH KABUPATEN SUBANG',
    'l2', 'DINAS PENDIDIKAN DAN KEBUDAYAAN',
    'l3', 'SATUAN PENDIDIKAN FORMAL',
    'l4', 'SD NEGERI TANJUNG BARU',
    'l5', 'BLANAKAN',
    'address', 'Alamat : Dsn. Tanjung Baru Ds/Kec. Blanakan Kab. Subang 41259',
    'email', 'Email : sdnegeritanjungbaru1985@gmail.com',
    'npsn', '20233479', 'nss', '101021909071', 'nis', '108740',
    'show_logo', true),
  add column if not exists kop_logo_path text;
