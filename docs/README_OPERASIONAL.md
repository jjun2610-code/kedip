# KEDIP - Panduan Operasional

Stack: React+Vite+Tailwind+Lucide, Supabase (proyek `hpdbzayvfccuqmolpwxu`, tabel berawalan `kedip_`), Capacitor Android, GitHub (jjun2610-code/kedip), Vercel (proyek `kedip-sdntb`, https://kedip-sdntb.vercel.app).

## Login awal
Username `admin`. Kata sandi awal diserahkan terpisah; **ganti segera** setelah login pertama.

## Struktur
- `supabase/migrations`: skema, RLS, RPC, storage. `supabase/functions`: `admin-users`, `rfid-scan`, `wa-send`.
- `src`: aplikasi web. `android-overlay` + `scripts/android-overlay.mjs`: kustomisasi Android. `.github/workflows`: `ci.yml`, `release.yml`.

## Rilis APK
1. Tambahkan secrets GitHub: `KEDIP_KEYSTORE_BASE64`, `KEDIP_KEYSTORE_PASSWORD`, `KEDIP_KEY_ALIAS`, `KEDIP_KEY_PASSWORD`; dan variable `KEDIP_WEB_URL=https://kedip-sdntb.vercel.app`.
2. Naikkan `version` di `package.json`, `latestVersion` dan `apkVersion` di `public/version.json`, serta `apkVersionCode` (harus lebih tinggi dari rilis sebelumnya). `npm test` memeriksa konsistensi.
3. Actions > Release APK > Run workflow. Workflow menguji, membangun APK bertanda tangan, memverifikasi package/versionCode/tanda tangan, membuat GitHub Release, lalu memperbarui `version.json` (URL, SHA-256, ukuran) di main, yang memicu deploy Vercel.
4. **Jangan pernah mengganti keystore atau applicationId** (`id.sch.sdntanjungbaru.kedip`); jika keystore hilang, APK tidak dapat diperbarui.

## Sistem pembaruan
- Frontend: APK memuat web dari Vercel, jadi pembaruan web tidak perlu instal ulang.
- APK: menu "APLIKASI HP" membaca `/version.json`, mengunduh APK via HTTPS, memverifikasi SHA-256, package, dan versionCode, lalu membuka pemasang Android. Aplikasi hanya melaporkan "pemasang dibuka"; keberhasilan tidak diklaim sebelum Android selesai memasang.

## Batas Supabase Free
DB 500 MB, storage 1 GB, egress 5 GB/bulan, 500 rb pemanggilan Edge Function. Tidak ada backup otomatis di Free: lakukan backup JSON dari menu Pengaturan secara berkala. Pantau di menu Pengaturan (penggunaan DB).

## Perangkat RFID (ESP32 + RC522)
POST `https://hpdbzayvfccuqmolpwxu.supabase.co/functions/v1/rfid-scan`, header `x-device-key: <kunci perangkat dari menu>`, body `{"uid":"AABBCCDD"}`. Jika jaringan gagal, tampilkan kegagalan di perangkat (jangan anggap tersimpan).

## WhatsApp
Mode LINK aktif secara bawaan. Mode GATEWAY hanya jalan bila Admin mengaktifkannya dan secret `WA_GATEWAY_URL`/`WA_GATEWAY_TOKEN` diisi.


## Login siswa (NISN)
- Username dan password awal = NISN (harus 10 digit). Akun dibuat otomatis ketika Admin menambah atau mengimpor siswa, atau lewat Data Guru & Akun > tab Siswa > "Buat akun".
- Saat login pertama (dan setelah reset Admin) siswa dipaksa mengganti password di halaman khusus. Selama belum diganti, database menolak semua akses data (peran efektif kosong), bukan sekadar menyembunyikan menu.
- Ketentuan password baru: minimal 8 karakter, huruf dan angka, tidak boleh sama/mengandung NISN. Penggantian lewat Edge Function `change-password` (Supabase Auth); tabel siswa tidak menyimpan password.
- Pembatasan login: 5 kali gagal berturut-turut mengunci username 15 menit (`kedip_login_attempts`, hanya dapat diakses service role). Reset Admin membuka kunci.
- Admin dapat nonaktifkan/aktifkan, reset (kembali ke NISN + wajib ganti), dan hapus akun di Data Guru & Akun.
- Hak akses siswa: profil, presensi dan rekap sendiri, kalender akademik, kartu sendiri, ganti password.

## Firmware RFID (contoh)
Lihat `firmware/esp32-rc522/` (salin `config.example.h` menjadi `config.h`, isi WiFi, kunci perangkat, dan sertifikat akar). Tap hanya dianggap tersimpan bila server menjawab `ok`; saat koneksi gagal perangkat menampilkan kegagalan. Belum diuji dengan perangkat.
