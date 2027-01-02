# Uji browser (Playwright)

Skrip ini menjalankan aplikasi di browser tanpa perlu login sungguhan (data dan WebSocket Supabase ditiruan di dalam skrip bila perlu).

Persiapan:
1. `npm i -g playwright` (atau di folder lain) lalu `npx playwright install chromium`.
2. Jalankan server pengembangan: `npx vite --port 5199` (untuk `eb.mjs` bagian build: `npx vite build && npx vite preview --port 5198`).
3. `PLAYWRIGHT_DIR=/jalur/ke/node_modules node scripts/e2e/<skrip>.mjs`

| Skrip | Menguji |
|---|---|
| pdf_check.mjs | PDF buku presensi dan rekap (tata letak, kop) |
| sr.mjs | PDF rekap pribadi siswa (tanpa kop) |
| eb.mjs | ErrorBoundary dan pemuatan halaman per bagian |
| cam.mjs | Pemilih kamera pada jendela kamera foto |
| lg.mjs | Halaman login muat satu layar HP |
| e2e_rt.mjs | Dasbor Realtime (WebSocket ditiruan) |
| e2e_dash.mjs | Kartu dasbor yang bisa diklik |
| e2e_libur2.mjs | Input hari libur |
| e2e_kop.mjs | Pengaturan kop surat |

Hasil berupa keluaran di terminal dan berkas PDF/PNG di folder kerja. Skrip-skrip ini belum dijalankan otomatis oleh CI.
