# Laporan Pengujian KEDIP (jujur, hanya yang benar-benar dijalankan)

Tanggal: 2026-12-12. Lingkungan uji: sandbox cloud (tanpa Android SDK; akses shell ke Supabase/Vercel/Google diblokir).

| # | Pengujian | Cara | Hasil |
|---|-----------|------|-------|
| 1 | Skema DB, RLS, RPC | Migrasi diterapkan ke Supabase via MCP | Lulus (setelah 2 perbaikan, lihat riwayat commit) |
| 2 | Guru hanya melihat siswa/kelas sendiri; tidak bisa presensi kelas lain | SQL dengan peran simulasi, di-rollback | Lulus |
| 3 | Insert langsung ke `kedip_attendance` ditolak | SQL | Lulus |
| 4 | Siswa hanya melihat datanya, tidak bisa scan | SQL | Lulus |
| 5 | Scan QR (dengan awalan), terlambat otomatis, duplikat, RFID huruf kecil, kode tak dikenal | SQL (`kedip_scan`) | Lulus |
| 6 | Finalisasi hari membuat Alfa; dashboard ter-scope per guru | SQL | Lulus |
| 7 | anon ditolak pada tabel dan `kedip_scan_device` | SQL | Lulus |
| 8 | Kenaikan kelas massal (tanpa naik dua kali, lulus, riwayat kelas) | SQL, di-rollback | Lulus |
| 9 | Advisor keamanan Supabase | `get_advisors` | Sisa peringatan: RPC SECURITY DEFINER yang memang dibatasi peran; `kedip_public_info` anon (disengaja); *leaked password protection* nonaktif (pengaturan akun Anda) |
| 10 | Build frontend | `vite build` lokal dan GitHub Actions | Lulus |
| 11 | Pemeriksaan konsistensi versi | `npm test` (lokal + CI) | Lulus |
| 12 | Kompilasi APK debug | GitHub Actions job `android-debug` | Lulus |
| 13 | Deploy Vercel produksi | Deployment READY; `/version.json` dibaca dari URL produksi (HTTP 200) | Lulus |
| 14 | Halaman login di 360px dan desktop, tanpa scroll horizontal | Playwright, jaringan Supabase di-mock | Lulus (hanya halaman login) |

## Belum diuji / tidak dapat diuji dari sini
- Halaman setelah login (UI semua peran), unggah foto, impor Excel, cetak kartu, PDF/Excel rekap: **belum diuji di browser**; hanya dikompilasi.
- Kamera pemindai QR, perangkat ESP32+RC522, WhatsApp gateway: **belum diuji** (butuh perangkat/kredensial).
- Edge Function `admin-users`, `rfid-scan`, `wa-send`: terpasang tetapi **belum dipanggil** (shell tidak bisa menjangkau Supabase).
- APK rilis bertanda tangan, pemasangan di HP, alur pembaruan APK: **belum dilakukan**; menunggu secret penandatanganan di GitHub (lihat README).
- Apakah APK debug benar-benar berjalan di HP: belum diuji.


---
# Tambahan: Login siswa NISN dan tema biru muda (2026-12-12)

Data produksi yang ada sebelum perubahan (1 siswa "Agus", 1 presensi, akun admin, 6 kelas) tidak diubah. Migrasi 006 dan 007 bersifat aditif.

| # | Pengujian | Cara | Hasil |
|---|-----------|------|-------|
| 15 | Akun siswa baru (flag wajib ganti password): tanpa peran efektif, tidak melihat siswa/presensi, tidak bisa memakai RPC staf | SQL (transaksi di-rollback) | Lulus setelah perbaikan (lihat #20) |
| 16 | Setelah flag dimatikan: hanya melihat siswa, presensi, dan profil miliknya; tidak melihat siswa lain; tidak bisa mengubah siswa, peran, atau flag sendiri; tidak bisa insert presensi; tidak bisa membaca `kedip_login_attempts` | SQL | Lulus |
| 17 | Akun dinonaktifkan: peran NULL, 0 baris siswa/presensi | SQL | Lulus |
| 18 | Admin tetap berfungsi (`kedip_db_usage`, `kedip_dashboard`) | SQL | Lulus |
| 19 | Siswa tidak bisa `kedip_scan`, `kedip_create_device`, `kedip_db_usage`, `kedip_promote_apply` | SQL | Lulus |
| 20 | **Temuan**: pola `kedip_role() <> 'ADMIN'` dan `not in (...)` tidak menolak akun tanpa peran (NULL). Berlaku untuk akun nonaktif/tanpa profil sejak awal. | Ditemukan oleh uji #15, diperbaiki di migrasi 007 dan diuji ulang | Diperbaiki |
| 21 | Alur UI dengan backend tiruan (Playwright, 360/768/1280 px): login Siswa/Staf; siswa baru dialihkan ke halaman ganti password; siswa ke /dashboard dan /guru dialihkan ke /portal; menu siswa/admin; tanpa scroll horizontal; tanpa error JS | Playwright, jaringan Supabase di-mock | Lulus |
| 22 | Tampilan tema biru muda diperiksa lewat tangkapan layar (login, dashboard 360 dan 1280 px) | Visual | Baik |
| 23 | Build web dan `npm test` | lokal | Lulus |

## Belum diuji secara nyata (jangan dianggap berhasil)
- **Edge Function `auth-login`, `change-password`, `admin-users` (aksi baru)**: sudah ter-deploy tetapi belum pernah dipanggil, karena shell sandbox tidak dapat menjangkau Supabase. Logika pembatasan login (5 gagal = kunci 15 menit), ganti password, dan pembuatan akun NISN belum terbukti jalan end-to-end. Uji pertama harus dilakukan setelah deploy: login admin, tambah siswa ber-NISN 10 digit, login sebagai siswa, ganti password, lalu coba nonaktifkan/reset akun.
- Penerapan password awal NISN bergantung pada pengaturan Supabase Auth: bila "Leaked password protection" diaktifkan, NISN (angka sederhana) dapat ditolak saat akun dibuat; bila panjang minimum password diatur lebih dari 10, akun gagal dibuat.
- Unggah foto/kartu siswa dengan foto, pada akun siswa: kebijakan storage belum diuji dengan akun siswa.
- Halaman lain (Presensi, Siswa, Kelas, Rekap, Pengaturan) diberi tema otomatis lewat token warna; belum diperiksa satu per satu secara visual. Android/Capacitor: tema ikut karena APK memuat web yang sama, tetapi APK baru belum dibangun ulang.
- Backup Google Drive dan koneksi WhatsApp API otomatis: belum dibuat (lihat catatan di pesan serah terima).


---
# Tambahan: audit visual semua halaman admin (2026-12-12 sore)

| # | Pengujian | Cara | Hasil |
|---|-----------|------|-------|
| 24 | 11 halaman admin (Presensi, Siswa, Kelas, Rekap, WhatsApp, Pengaturan, Scan, Aplikasi HP, Lainnya, Kalender, Kartu) pada 360 px dan 1280 px: tidak ada scroll horizontal halaman dan tidak ada error JavaScript | Playwright, backend tiruan | Lulus setelah 1 perbaikan |
| 25 | **Temuan**: Pengaturan melebar (377 px pada layar 360 px) karena kolom unggah logo | Ditemukan oleh uji #24, diperbaiki | Diperbaiki, diuji ulang: 360/360 |
| 26 | Tabel Rekap di HP bergulir horizontal di dalam kartunya (disengaja); halaman tidak ikut bergulir | Visual | Baik |

Catatan: data pada uji ini tiruan, jadi uji ini tidak membuktikan pengambilan data nyata atau fungsi tombol (tambah, simpan, ekspor, cetak).

## Contoh firmware ESP32+RC522
`firmware/esp32-rc522/` berisi contoh program dan konfigurasi. **Belum dikompilasi dan belum diuji dengan perangkat.** Sertifikat akar harus diisi dan diverifikasi sendiri; contoh ini tidak memakai mode tanpa verifikasi sertifikat.

## H2: login siswa lewat QR (diuji di produksi dengan akun uji sementara, 15 Des 2026)
| Uji | Hasil |
|---|---|
| qr-login dengan tautan `.../q#<id>` | 200 + sesi; `must_change_password` dikembalikan |
| Kode salah / sampah | 401 dengan pesan seragam |
| Kode lama setelah Ganti QR | 401; kode baru 200; sesi siswa dicabut |
| Siswa memanggil `kedip_regenerate_qr` | ditolak 403 (sebelumnya lolos: bug NULL ditemukan dan diperbaiki di migrasi 019b) |
| Siswa memanggil `kedip_qr_resolve` | ditolak (hanya service_role) |
| Sakelar per siswa, global, akun nonaktif, siswa nonaktif | ditolak sesuai (diuji di database, dibatalkan) |
| `kedip__scan_core` menerima `id`, `KEDIP:id`, tautan; menolak URL rusak/terlalu panjang | lulus |
| Pembatas 30 kegagalan per IP | memblokir; IP lain tidak terpengaruh |
| Halaman `/q` (mock): kode dibaca dari #, dihapus dari URL, galat ditampilkan | lulus |
| Tidak diuji: pemindaian kamera sungguhan di HP; pembatas 30 kegagalan lewat HTTP penuh |  |

## Tahap perbaikan audit 2 (branch `fix/audit-tahap-2`, belum di-deploy)

- **H3 alur presensi inti** (diuji nyata di produksi dengan data sementara `ZZ*`, sudah dibersihkan): RFID valid -> OK (TERLAMBAT, method RFID, device_id terisi); kartu dobel -> `SUDAH_TERCATAT` tanpa baris kedua; siswa nonaktif, UID tak dikenal, UID terlalu pendek (400), kunci salah (401), perangkat dinonaktifkan (401); QR via `kedip_scan` oleh ADMIN dan GURU (OK lalu duplikat, balapan 2 permintaan paralel hanya 1 baris); anon ditolak (42501). Logika DB di transaksi yang di-rollback: hari libur, bukan hari sekolah, mode RFID-saja/QR-saja, status HADIR bila tepat waktu, kode >64 karakter. Rekap menampilkan hasil scan. Catatan: siswa tanpa kelas tidak dihitung di `kedip_dashboard` (rancangan, bukan bug).
- **M1** tombol backup JSON: `kedip_holidays` tidak punya `created_at`; sekarang diurutkan per tabel (`att_date`, `id` untuk settings).
- **M2/M3** foto Drive: cache persisten (Cache API) + memori, dikosongkan saat keluar; guru boleh *membaca* foto semua siswa (menulis tetap wali kelas). Perubahan Edge Function `drive-files` perlu deploy setelah disetujui.
- **M4** dependensi: jspdf 4.2.1, jspdf-autotable 5.0.9, react-router-dom 7.18.7. PDF rekap/buku/kredensial/kartu/lembar, Excel tulis/baca, rute `/login` dan `/q` diuji. `write-excel-file` tetap 2.3.10 (naik ke 4.x butuh migrasi API; sisa temuan moderate hanya pada paket Node `archiver` yang tidak ikut bundel browser, sudah diperiksa).
- **M5** header: CSP ketat + `X-Frame-Options: DENY` di `vercel.json`; diuji pada build produksi (halaman login dan `/q`, worker blob) tanpa pelanggaran CSP.

## Pasfoto otomatis (branch `feat/foto-pasfoto`, belum di-deploy)

Dikembangkan pada menu yang ada: **Foto Cepat** dan pemilih foto di form **Data Siswa** (tanpa menu baru).
- Alur: kamera/galeri -> deteksi wajah (blazeface) -> crop 3:4 (tinggi bingkai 2,25x tinggi wajah) -> hapus background (RVM, cadangan selfie) -> latar merah #FF0000 + PNG transparan -> pratinjau (merah/PNG/asli, geser & zoom) -> simpan. Berjalan di peramban (gratis), model dihosting sendiri di `/models/human` (5 MB, tanpa CDN). Wajah tidak diubah: model hanya membuat mask alpha, piksel RGB asli dipertahankan; elips di wajah selalu dipaksa utuh.
- Penyimpanan (Drive privat + metadata `kedip_files`, terhubung lewat `owner_id` = ID siswa): `FOTO_SISWA_ASLI`, `FOTO_SISWA_PNG`, dan `FOTO_SISWA` (merah, ditunjuk `kedip_students.photo_file_id` sehingga kartu/avatar otomatis memakainya). Foto lama TIDAK dihapus dari Drive saat diganti (baris lama diberi `deleted_at` sebagai riwayat).
- Migrasi 020 (aditif; rollback `supabase/rollback/020_down.sql`; diuji dalam transaksi yang dibatalkan).
- Pengujian: 59 tes Node (geometri crop, pemilihan wajah, mask, urutan & pengikatan ID siswa, kegagalan sebagian, otorisasi jenis baru, PNG wajib PNG); E2E Playwright pada build produksi + CSP dengan backend ditiru: galeri dan kamera langsung (webcam palsu) -> 3 unggahan benar (kind, ID siswa, jenis berkas), siswa berikutnya tidak tertukar, tanpa pelanggaran CSP; alur form Siswa (Tambah) juga.
- BELUM terverifikasi: kualitas deteksi wajah/mask pada foto wajah NYATA (tidak ada foto wajah untuk uji; uji memakai gambar sintetis) dan kecepatan di HP asli.

### Foto Cepat: simpan dulu, olah belakangan (18 Des 2026)
- Sesi memotret tidak lagi menunggu pengolahan: foto dari kamera/galeri langsung disimpan sebagai foto asli (maks 1600 px) + foto kartu (maks 960 px, tanpa potong/edit), lalu layar maju ke siswa berikutnya. Kamera laptop tetap menyala antar siswa (nama siswa tampil di atas kamera). Tersedia "Foto ulang" per siswa.
- Pengolahan (deteksi wajah, crop 3:4, latar merah, PNG transparan) dilakukan di Data Siswa → Edit → "Olah foto (latar merah + PNG)", memakai foto asli tersimpan. Foto yang belum diolah diberi catatan "belum diolah".
- Penghalusan tepi: mask di-blur dua kali (±3,6 px) sebelum dibulatkan, lalu celah latar sempit (≤6 px) di dalam badan ditutup. Dites: lompatan tepi antar-baris ≤3 px pada tepi berundak 6 px; celah 3 px tertutup (≥ 78% buram; sisa merah tidak terlihat).
- Uji peramban (Supabase tiruan): galeri dan kamera laptop menyimpan ASLI lalu FOTO_SISWA untuk ID siswa yang benar; kamera tetap terbuka sampai siswa terakhir; Edit Siswa → Olah foto menyimpan ASLI, PNG, merah. Belum diuji pada foto asli kamera di produksi.

## Olah foto massal (Foto Cepat)
- Tombol "Olah foto massal" di halaman Foto Cepat: memproses siswa aktif yang punya foto asli tetapi belum diolah (tanpa PNG, atau PNG lebih lama dari foto asli), satu per satu di perangkat.
- Hasil disimpan hanya bila 1 wajah terdeteksi dan latar terpisah (mode penuh); selain itu ditandai "Perlu dicek" dan foto tidak diubah. Foto asli tidak diunggah ulang.
- Diuji (build produksi + CSP, Supabase dimock): siswa berwajah -> PNG + foto merah terunggah ke ID yang benar; tanpa wajah -> "perlu dicek", tidak ada unggahan; gagal ambil foto -> "gagal" + tombol ulangi; siswa yang sudah diolah tidak ikut. Tanpa pelanggaran CSP. Unit test: needsProcessing, savePasfoto tanpa original (69 lulus).
- Belum diuji: kecepatan di HP asli dan kualitas pada foto kamera sungguhan (hanya gambar sintetis).
- Perbaikan kecil: studentPhotoExtras kini mengabaikan berkas yang sudah dihapus lunak.

## Perbaikan tata letak kartu (cap, tanda tangan, logo)
- Cap dan tanda tangan kepala sekolah kini berdekatan (saling menyentuh) di kiri blok teks "Mengetahui"; teks nama dan NIP tidak tertimpa.
- Logo sekolah memenuhi lingkaran kepala kartu sampai ke tepi (tanpa cincin putih). Tepi transparan/putih polos pada logo, cap, dan tanda tangan dipangkas otomatis (`contentBox`).
- Diuji secara visual di browser dengan aset sintetis (logo bulat berbingkai transparan, cap, tanda tangan). Belum diuji dengan logo, cap, dan tanda tangan asli sekolah.

## Kartu: cap/tanda tangan tidak menindih, logo tidak dipotong
- Cap (rata kanan) dan tanda tangan (rata kiri) kini bersebelahan dengan jarak sekitar 1 mm; tidak saling menindih dan tidak menyentuh nama.
- Logo sekolah digambar dengan bentuk aslinya: tanpa potongan lingkaran dan tanpa alas putih. Logo JPG berlatar putih dibersihkan (putih yang tersambung ke tepi dibuat transparan, `cleanLogo`); logo PNG transparan dipakai apa adanya.
- Diuji visual dengan aset sintetis (logo PNG transparan dan logo JPG berlatar putih). Belum diuji dengan aset asli sekolah.

## Kartu: cap menempel sebagian, logo dinaikkan
- Cap digeser ke kanan sehingga tepi kanannya menempel dan menutup sedikit awal tanda tangan dan awal nama (blend multiply; teks tetap terbaca), tidak menutupi seluruhnya.
- Logo sekolah dinaikkan dan sedikit diperkecil agar tidak menempel ke kode QR.
- Diuji visual dengan aset sintetis; belum dengan aset asli sekolah.

## Pembersihan riwayat (migrasi 022)
- Otomatis: pg_cron `kedip-bersih-riwayat` setiap hari 02:30 WIB memanggil `kedip_purge_history(7)`: menghapus log aktivitas, riwayat WhatsApp, dan riwayat backup GAGAL (tanpa berkas) yang lebih dari 7 hari. Backup BERHASIL/manual dan berkas Drive tidak disentuh (diatur rotasi backup-run).
- Manual (khusus Admin): tombol "Hapus semua log" (Pengaturan > Log Aktivitas), "Hapus riwayat" (WhatsApp > Riwayat; riwayat hari ini dipertahankan agar tidak terkirim ganda), "Hapus riwayat gagal" (Pengaturan > Kuota & Backup). Fungsi `kedip_clear_history` memeriksa peran Admin di database dan mencatat satu baris HISTORY_CLEAR.
- Diuji di database produksi dalam transaksi yang di-rollback: backup berhasil tetap 17/17, non-Admin ditolak, riwayat hari ini tetap ada, log baru bertahan. Diuji di browser (build produksi + CSP, Supabase dimock): tombol, dialog konfirmasi, dan panggilan RPC.
- Catatan: audit log kini hanya 7 hari. Rollback: supabase/rollback/022_down.sql (data yang sudah terhapus tidak kembali).

## Versi 1.0.0 dan tombol kembali Android
- Versi direset ke 1.0.0 (kode 1); riwayat pembaruan dikosongkan; status "belum dirilis" sampai workflow Release APK dijalankan lagi. Karena kode versi lebih kecil dari APK 1.1.1 (kode 3) yang pernah dirilis, aplikasi 1.1.1 di HP harus dicopot dulu sebelum memasang 1.0.0. Rilis/tag v1.1.1 di GitHub sebaiknya dihapus manual.
- Tombol/gestur kembali (plugin @capacitor/app): selain di beranda kembali ke halaman sebelumnya (atau ke Dasbor/Portal bila tidak ada riwayat); di beranda perlu dua kali ketuk dalam 2 detik untuk keluar. Aturan diuji dengan unit test (`back.test.mjs`). Belum diuji di perangkat Android (APK belum dibangun dari sini). Dialog/modal yang terbuka belum ditutup oleh tombol kembali.

Koreksi versi: keputusan akhir pemilik, versi dilanjutkan ke **1.2.0 (kode 4)** (bukan reset ke 1.0.0), sehingga APK baru dapat dipasang di atas 1.1.1 tanpa mencopot dan rilis lama tidak perlu dihapus. Riwayat pembaruan tetap dikosongkan: workflow rilis tidak lagi menyimpan riwayat dan kartu "Riwayat pembaruan" disembunyikan bila kosong.

## Unduh berkas di aplikasi Android (1.2.1)
Penyebab: WebView Android tidak mengunduh tautan blob dan tidak punya navigator.share. Perbaikan: di aplikasi Android berkas ditulis ke cache (plugin Filesystem) lalu dibuka lewat lembar Bagikan (plugin Share); di peramban tetap unduhan biasa. Diuji: build produksi, `npm test` 72/72. TIDAK diuji di perangkat Android (butuh APK 1.2.1 dibuat lewat GitHub Actions).

## Status Cabut dihapus (migrasi 025)
Status presensi CABUT dihapus dari aplikasi dan database (constraint, kedip_dashboard, kedip_recap, kedip_set_attendance). Sebelum migrasi: 0 baris berstatus CABUT. Diuji dalam transaksi yang dibatalkan: CABUT ditolak, ALFA diterima, rekap dan dashboard berjalan tanpa kolom cabut. Status tersisa: Hadir, Terlambat, Sakit, Izin, Alfa.

## Kop surat dan PDF potret A4 (migrasi 027)
Kop surat dapat diedit di Pengaturan > Sekolah (teks, NPSN/NSS/NIS, logo). Bawaan mengikuti kop SDN Tanjung Baru; logo bawaan dipotong dari gambar yang dikirim pengguna dan dibersihkan dari garis tangkapan layar (`public/kop-logo-default.png`, resolusi terbatas; disarankan mengunggah logo asli). Rekap PDF dan Absensi bulanan kini potret A4 dengan kop; Absensi bulanan mengikuti contoh (pertemuan ke, tanggal, jumlah S/I/A, keterangan, tanda tangan) dengan kolom hanya hari sekolah. Diuji: PDF dibuat di browser dengan 33 siswa dan dirender ke gambar (1 halaman untuk absensi), pengaturan kop diuji dengan data tiruan. Belum dicetak di kertas sungguhan.

## Kop surat tanpa kotak NPSN/NSS/NIS (2 Jan 2027)
- Kotak NPSN/NSS/NIS dihapus dari kop PDF, dari editor kop (isian + pratinjau), dan dari bawaan. Kunci lama di database diabaikan.
- Diuji: `npm test` 78 lulus; PDF buku presensi dan rekap dibuat ulang dan diperiksa secara visual (kop tanpa kotak, 1 halaman A4 portrait).

## Buku presensi: format centang + hari libur merah (2 Jan 2027)
- Kolom: NO, NAMA SISWA, tanggal (judul bulan di atas), Jumlah Absensi H/S/I/A, Ket. Hadir = centang hijau, T/S/I/A berwarna sesuai aplikasi.
- Hari libur yang jatuh di hari sekolah tampil sebagai kolom merah (kosong). Akhir pekan tidak dimuat.
- Update: Terlambat ditandai centang dan dihitung sebagai Hadir (H).
- Diuji: npm test 78 lulus; PDF dibuat ulang dan diperiksa visual (1 halaman A4 portrait, libur 1, 13, 14 Jan merah).

## Buku presensi: semua tanggal 1-31 (2 Jan 2027)
- Kolom memuat seluruh tanggal bulan (urut 1 sampai akhir bulan). Sabtu/Minggu (bukan hari sekolah) dan hari libur berwarna merah dan kosong. Diuji visual: 31 kolom muat 1 halaman A4 portrait.

## Akun siswa: riwayat kelas, cetak rekap, akun lulus nonaktif (2 Jan 2027)
- Migrasi 028: trigger menonaktifkan akun SISWA saat status siswa menjadi LULUS dan mengaktifkannya lagi bila kembali AKTIF. Diuji di transaksi yang dibatalkan: LULUS -> akun nonaktif; kembali AKTIF -> aktif; NONAKTIF -> tidak berubah. Saat migrasi tidak ada siswa berstatus LULUS, jadi tidak ada akun yang berubah. Rollback: supabase/rollback/028_down.sql.
- Portal siswa: kartu "Riwayat kelas" (dari kedip_class_history, dibatasi RLS ke siswa itu sendiri) dan tombol "Cetak rekap" (PDF bulan terpilih, tanpa kop/logo). PDF diuji visual; layar Portal belum diuji dengan login siswa sungguhan.

## Pilih kamera dan Foto Cepat khusus Admin (2 Jan 2027)
- Scan QR dan kamera Foto Cepat/unggah foto: pilihan kamera (daftar kamera perangkat), pilihan diingat per perangkat. Bila kamera tersimpan hilang, kembali ke kamera bawaan.
- Foto Cepat: menu dan rute hanya untuk ADMIN (sebelumnya ADMIN dan GURU).
- Diuji: komponen kamera di browser dengan kamera palsu (daftar tampil, pilihan tersimpan, kamera tak valid tidak membuat galat); build dan 78 tes lulus. Pemilih kamera di halaman Scan (qr-scanner) hanya diuji lewat build, belum dengan kamera sungguhan.

## Perbaikan temuan audit (3 Jan 2027)
- Migrasi 029 (rollback: supabase/rollback/029_down.sql), cadangan sebelum perubahan: skema kedip_bak_20270103.
- T1: kedip_restore memakai "where true"; ditambah kedip__restore_insert agar snapshot lama (tanpa kolom baru seperti kop) tetap bisa dipulihkan. Diuji dalam transaksi yang dibatalkan: presensi 27=27, siswa 9, profil 12, 9 akun siswa tertaut, kop terisi bawaan. Uji lewat lapisan API (safeupdate) penuh belum bisa dilakukan dari sini.
- T15, T17, T19: hak TRUNCATE/TRIGGER/REFERENCES dicabut; 12 indeks kunci asing; 4 kebijakan RLS memakai (select auth.uid()); kebijakan libur dipisah; tabel kosong kedip_login_attempts dihapus (datanya di skema cadangan). Advisor performa tidak lagi melaporkan temuan-temuan itu. Aturan akses Admin/Siswa diuji ulang (supabase/tests/rls_dan_restore.sql).
- T6, T8, T22, T19: ErrorBoundary, peringatan cadangan Admin, tombol kembali menutup dialog, halaman dimuat per bagian (bundel utama 403 kB menjadi 56 kB). Uji: 80 tes lulus, build OK, uji browser ErrorBoundary dan halaman lazy.
- T18: vite 7 (kerentanan vite/esbuild hilang). Sisa: @capacitor/cli (alat build).
- T5, T13: firmware masuk Git, sinkron jam NTP pada mode verifikasi sertifikat, skrip scripts/ambil-root-ca.sh; rfid-scan v9 menunda 1 detik pada kunci salah.
