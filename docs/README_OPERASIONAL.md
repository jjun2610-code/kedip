# KEDIP - Panduan Operasional

Stack: React+Vite+Tailwind+Lucide, Supabase (proyek `hpdbzayvfccuqmolpwxu`, tabel berawalan `kedip_`), Capacitor Android, GitHub (jjun2610-code/kedip), Vercel (proyek `kedip-sdntb`, alamat utama https://kedip-presensi.vercel.app; alamat lama https://kedip-sdntb.vercel.app tetap aktif agar QR pada kartu lama tetap berfungsi).

## Login awal
Username `admin`. Kata sandi awal diserahkan terpisah; **ganti segera** setelah login pertama.

## Struktur
- `supabase/migrations`: skema, RLS, RPC, storage. `supabase/functions`: `admin-users`, `rfid-scan`, `wa-send`.
- `src`: aplikasi web. `android-overlay` + `scripts/android-overlay.mjs`: kustomisasi Android. `.github/workflows`: `ci.yml`, `release.yml`.

## Rilis APK
1. Tambahkan secrets GitHub: `KEDIP_KEYSTORE_BASE64`, `KEDIP_KEYSTORE_PASSWORD`, `KEDIP_KEY_ALIAS`, `KEDIP_KEY_PASSWORD`; dan variable `KEDIP_WEB_URL=https://kedip-presensi.vercel.app`.
2. Naikkan `version` di `package.json`, `latestVersion` dan `apkVersion` di `public/version.json`, serta `apkVersionCode` (harus lebih tinggi dari rilis sebelumnya). `npm test` memeriksa konsistensi.
3. Actions > Release APK > Run workflow. Workflow menguji, membangun APK bertanda tangan, memverifikasi package/versionCode/tanda tangan, membuat GitHub Release, lalu memperbarui `version.json` (URL, SHA-256, ukuran) di main, yang memicu deploy Vercel.
4. **Jangan pernah mengganti keystore atau applicationId** (`app.vercel.kedippresensi`; sebelumnya `id.sch.sdntanjungbaru.kedip`. Aplikasi versi lama dengan ID itu tidak dapat diperbarui otomatis: copot lalu pasang APK baru); jika keystore hilang, APK tidak dapat diperbarui.

## Sistem pembaruan
- Frontend: APK memuat web dari Vercel, jadi pembaruan web tidak perlu instal ulang.
- APK: menu "APLIKASI HP" membaca `/version.json`, mengunduh APK via HTTPS, memverifikasi SHA-256, package, dan versionCode, lalu membuka pemasang Android. Aplikasi hanya melaporkan "pemasang dibuka"; keberhasilan tidak diklaim sebelum Android selesai memasang.

## Batas Supabase Free
DB 500 MB, storage 1 GB, egress 5 GB/bulan, 500 rb pemanggilan Edge Function. Tidak ada backup otomatis di Free: lakukan backup JSON dari menu Pengaturan secara berkala. Pantau di menu Pengaturan (penggunaan DB).

## Perangkat RFID (ESP32 + RC522)
POST `https://hpdbzayvfccuqmolpwxu.supabase.co/functions/v1/rfid-scan`, header `x-device-key: <kunci perangkat dari menu>`, body `{"uid":"AABBCCDD"}`. Jika jaringan gagal, tampilkan kegagalan di perangkat (jangan anggap tersimpan).

## WhatsApp
Mode LINK aktif secara bawaan. Mode GATEWAY hanya jalan bila Admin mengaktifkannya. URL dan token gateway diisi di aplikasi (Pengaturan > WhatsApp), disimpan di tabel `kedip_secrets` yang hanya bisa dibaca server.


## Keamanan login dan pemulihan akun (H1)
Login memakai Edge Function `auth-login`. Sandi di Supabase Auth disimpan berlapis kunci rahasia server (pepper, `AUTH_PEPPER` di `kedip_secrets`), sehingga tebakan lewat endpoint Auth langsung (`/auth/v1/token`) tidak pernah cocok untuk akun yang sudah dimigrasi. Akun lama dimigrasi otomatis pada login berhasil berikutnya.

Pembatas percobaan (per akun + IP, bukan per akun saja, supaya penyerang tidak bisa mengunci Admin):
- 5 percobaan salah per akun dari satu IP dalam 15 menit, lalu ditolak (429).
- 300 percobaan gagal per IP dalam 15 menit (jaringan sekolah/CGNAT memakai IP bersama; naik dari 100 pada migrasi 018).
- 30+ percobaan pada satu akun dari banyak IP dalam 60 menit: jeda 60 detik per percobaan (bukan kunci).
- Berlaku juga di ganti password dan konfirmasi password Pulihkan Backup.
- Semua pembatasan kedaluwarsa sendiri; tidak ada status "terkunci permanen".

Pemulihan bila akun terkunci:
1. Tunggu paling lama 15 menit, atau
2. Admin lain: Pengguna > Reset password (sekaligus membuka kunci), atau aksi `unlock` pada `admin-users`.
3. Darurat untuk pemilik (SQL Editor Supabase): `delete from kedip_login_events where uname='admin';`
4. Bila password diatur langsung di dashboard Supabase (bentuk mentah), jalankan juga `delete from kedip_auth_pw where user_id=(select id from kedip_profiles where username='admin');` agar login berikutnya menerima password itu lalu memigrasikannya.
5. JANGAN hapus baris `AUTH_PEPPER` di `kedip_secrets`. Bila hilang, semua akun harus di-reset password-nya.

Password yang diubah langsung di Auth (mis. PUT /auth/v1/user) menghapus tanda berpepper lewat trigger `kedip_auth_pw_clear` (migrasi 018); login berikutnya menerima password itu lalu memigrasikannya lagi, jadi akun tidak terkunci sendiri. Disarankan juga mengaktifkan "Require current password when changing password" di dashboard bila tersedia.

Disarankan: matikan "Allow new users to sign up" di Supabase (Authentication > Sign In / Providers).

## Login siswa lewat QR (H2)
- QR di kartu berisi tautan `https://kedip-presensi.vercel.app/q#<qr_id>` (kartu lama berisi `https://kedip-sdntb.vercel.app/q#<qr_id>` dan tetap berfungsi). Memindai dengan kamera HP apa saja membuka halaman `/q`, yang menukar kode dengan sesi lewat Edge Function `qr-login` lalu masuk ke dashboard siswa itu sendiri. Bagian setelah `#` tidak dikirim ke server web.
- Tidak ada password atau token di dalam QR. Presensi memakai jalur terpisah (`kedip_scan`); memindai di mesin presensi tidak membuat login dan sebaliknya.
- `qr_id` tidak berubah. Kartu lama (`KEDIP:<id>`) tetap sah untuk presensi, tetapi tidak bisa dibuka kamera biasa; cetak ulang dari menu Kartu.
- Siswa yang password-nya masih NISN tetap bisa masuk lewat QR, lalu aplikasi memaksa ganti password (password lama = NISN, tertera di kartu).
- Pembatas: hanya kegagalan yang dihitung, 30 per IP per 15 menit (429). Tidak ada akun yang bisa dikunci lewat QR.
- Kontrol: per siswa (Siswa > QR > "Izinkan login lewat QR"), global (Pengaturan > Presensi), dan **Ganti QR** (Admin; kartu lama tidak berlaku dan sesi siswa dicabut). `qr_id` tidak bisa diubah klien dan tidak masuk ekspor Excel maupun log audit.
- Siapa pun yang memegang atau memotret kartu dapat masuk sebagai siswa itu; bila kartu hilang atau bocor, gunakan Ganti QR.

## Login siswa (NISN)
- Username dan password awal = NISN (harus 10 digit). Akun dibuat otomatis ketika Admin menambah atau mengimpor siswa, atau lewat Data Guru & Akun > tab Siswa > "Buat akun".
- Saat login pertama (dan setelah reset Admin) siswa dipaksa mengganti password di halaman khusus. Selama belum diganti, database menolak semua akses data (peran efektif kosong), bukan sekadar menyembunyikan menu.
- Ketentuan password baru: minimal 8 karakter, huruf dan angka, tidak boleh sama/mengandung NISN. Penggantian lewat Edge Function `change-password` (Supabase Auth); tabel siswa tidak menyimpan password.
- Pembatasan login: lihat bagian "Keamanan login dan pemulihan akun (H1)". Tabel lama `kedip_login_attempts` tidak dipakai lagi (dibiarkan sementara untuk rollback; boleh dihapus lewat migrasi setelah H1 stabil, sekitar 30 hari).
- Admin dapat nonaktifkan/aktifkan, reset (kembali ke NISN + wajib ganti), dan hapus akun di Data Guru & Akun.
- Hak akses siswa: profil, presensi dan rekap sendiri, kalender akademik, kartu sendiri, ganti password.

## Firmware RFID (contoh)
Lihat `firmware/esp32-rc522/` (salin `config.example.h` menjadi `config.h`, isi WiFi, kunci perangkat, dan sertifikat akar). Tap hanya dianggap tersimpan bila server menjawab `ok`; saat koneksi gagal perangkat menampilkan kegagalan. Belum diuji dengan perangkat.

## Firmware RFID dengan OLED dan lampu R-Y-G (alat lama yang dipindah ke KEDIP)
`firmware/kedip-presensi-rfid/`: pin sama dengan alat lama (RC522 SS=5 RST=4, OLED 21/22, LED 25/26/33, buzzer 32). Salin `config.example.h` menjadi `config.h`, isi WiFi, kunci perangkat (Pengaturan > Perangkat RFID) dan sertifikat akar. Hasil hanya ditampilkan setelah server menjawab; gangguan jaringan dicoba ulang maks. 3x. Belum dikompilasi/diuji dengan perangkat.
