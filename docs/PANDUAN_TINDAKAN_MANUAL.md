# Tindakan manual setelah audit (3 Januari 2027)

Hal-hal berikut memerlukan akun, keputusan, atau perangkat Anda. Urut dari yang paling penting.

## 1. Cadangkan kunci penandatangan APK (T2) - PENTING
Tanpa berkas ini, APK berikutnya tidak bisa menimpa APK yang sudah terpasang.
1. Buka github.com/codespaces, masuk ke codespace milik repo `kedip`.
2. Di panel berkas (Explorer), buka folder `/workspaces`, cari `kedip.keystore`, klik kanan, Download.
3. Simpan berkas itu di dua tempat aman (flashdisk dan Google Drive pribadi), bersama sandinya yang dicatat terpisah. Jangan dikirim lewat obrolan.
4. Setelah tersimpan, hapus codespace (github.com/codespaces, menu titik tiga, Delete) sebelum akhir Januari 2027.
(Bila menulis "keystore" di obrolan, saya pandu langkah demi langkah.)

## 2. Buat akun Admin kedua (T3)
1. Masuk sebagai `admin`, buka menu Guru (atau Akun), tambah akun baru.
2. Isi username berupa email milik orang yang dipercaya (mis. kepala sekolah/operator), pilih peran Admin, isi sandi sementara yang Anda ketik sendiri, lalu minta orangnya menggantinya saat login pertama.
3. Uji: login dengan akun kedua dan buka Pengaturan.

## 3. Keamanan akun siswa baru (T4) - butuh keputusan Anda
Sandi awal siswa adalah NISN. Selama siswa belum login pertama, siapa pun yang tahu NISN bisa masuk lebih dulu. Saat ini 9 dari 9 akun belum pernah login.
Langkah segera: minta semua siswa login di sekolah (di bawah pengawasan guru) dan mengganti sandi hari ini.
Pilihan jangka panjang (beri tahu saya mana yang dipilih, saya kerjakan):
- A. Sandi awal acak per siswa yang dicetak di kartu/lembar pembagian (paling aman, mengubah alur pembuatan akun siswa).
- B. Tetap NISN, tetapi akun baru dibuat hanya pada hari pembagian kartu (paling murah, cukup untuk sekolah kecil).

## 4. Hubungkan Vercel ke GitHub (T9)
1. vercel.com, proyek `kedip-sdntb`, Settings, Git, Connect Git Repository, pilih `jjun2610-code/kedip`, branch production = `main`.
2. Di Settings, Git, matikan "Preview Deployments" agar cabang uji tidak memakai basis data produksi.
3. Setelah tersambung, setiap merge ke `main` (termasuk commit otomatis rilis APK) terpasang sendiri. Sebelum itu, deploy tetap dilakukan saya.

## 5. TLS terverifikasi pada alat ESP32 (T5)
Alat sekarang boleh tetap memakai `TLS_TANPA_VERIFIKASI`. Untuk melindungi kunci perangkat dari penyadapan di jaringan Wi-Fi:
1. Di laptop (butuh openssl): `bash scripts/ambil-root-ca.sh` dari folder repo. Salin hasilnya (mulai `-----BEGIN CERTIFICATE-----`).
2. Di `config.h` alat, tempel ke `ROOT_CA` dan hapus/komentari baris `#define TLS_TANPA_VERIFIKASI`.
3. Unggah ulang firmware. Firmware kini menyinkronkan jam lewat internet (NTP) sebelum mengirim, karena verifikasi sertifikat butuh jam yang benar (penting: pemindaian pertama setelah menyala bisa tertunda beberapa detik).
4. Uji tempel kartu. Bila gagal terus, kembalikan baris `TLS_TANPA_VERIFIKASI` dan kabari saya.
Catatan: sertifikat akar punya masa berlaku panjang, tetapi bila suatu hari diganti penyedia, ulangi langkah 1-3.

## 6. Cegah proyek Supabase Free terjeda (T11)
Buka dashboard Supabase, proyek KEDIP, Settings. Catat kebijakan jeda untuk proyek tidak aktif pada paket Free. Selama libur panjang, buka aplikasi atau lakukan satu pemindaian minimal seminggu sekali. Cadangan harian (02:00) jalan di dalam database, belum tentu dihitung sebagai aktivitas.

## 7. QR kartu (T10)
Sampaikan ke wali murid: jangan mengunggah foto kartu ke media sosial (QR di kartu bisa dipakai masuk ke akun anak). Bila kartu bocor, Admin bisa membuat ulang QR di menu Siswa. Bila login QR tidak dipakai, matikan `qr_login_enabled` (Pengaturan).

## 8. Uji di perangkat nyata (T12)
Lihat `docs/DAFTAR_UJI_PERANGKAT.md`.

## 9. Lengkapi data (T21)
- Pengaturan, Sekolah: isi nama dan NIP kepala sekolah yang benar (NIP sekarang tampak contoh), nomor WhatsApp bantuan (agar tautan "Lupa password?" muncul di halaman login).
- Menu Foto Cepat (akun Admin): 8 dari 9 siswa belum berfoto.
- Tetapkan wali kelas untuk tiap kelas (menu Kelas).

## 10. Pembaruan alat build (T18)
Sisa peringatan `npm audit` hanya pada `@capacitor/cli` (alat build di GitHub Actions). Perbaikannya butuh lompatan Capacitor 6 ke 8 yang mengubah proyek Android. Tunda sampai ada jadwal pemeliharaan; bila dikerjakan, rilis APK uji dulu sebelum dibagikan.

## 11. Cadangan sementara di database
Saya menyalin tabel data ke skema `kedip_bak_20270103` sebelum perubahan database hari ini (hanya terbaca lewat SQL Editor, tidak terbuka ke aplikasi). Setelah Anda yakin semuanya normal (mis. 1-2 minggu), minta saya menghapusnya, atau hapus sendiri dengan `drop schema kedip_bak_20270103 cascade;`.
