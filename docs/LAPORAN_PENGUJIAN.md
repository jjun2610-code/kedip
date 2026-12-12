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
