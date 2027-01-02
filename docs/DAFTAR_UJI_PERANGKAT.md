# Daftar uji di perangkat nyata (T12)

Centang setelah dicoba. Bila ada yang gagal, catat layar/pesan galatnya dan kirim ke saya.

## HP Android (aplikasi KEDIP 1.2.1) - tutup aplikasi sepenuhnya dulu, lalu buka lagi
- [ ] Halaman login muat satu layar, tidak tergeser; tab "Admin, Guru & TU" satu baris; saat keyboard muncul kolom dan tombol Masuk masih terlihat.
- [ ] Login siswa: kartu "Riwayat kelas" tampil (bila ada riwayat); tombol "Cetak rekap" membuka jendela Bagikan/Simpan, PDF tanpa kop.
- [ ] Unduh PDF buku presensi dan rekap: jendela Bagikan muncul, PDF terbuka benar (tanggal 1-31, Sabtu/Minggu/libur merah, terlambat berupa centang).
- [ ] Tombol kembali Android saat dialog terbuka menutup dialog (bukan pindah halaman).
- [ ] Pilih kamera di menu Scan (bila HP punya lebih dari satu kamera).
- [ ] Akun Guru: menu Foto Cepat tidak tampil.

## Laptop (Chrome)
- [ ] Menu Scan QR: kotak pilihan kamera tampil bila ada dua kamera; pilihan tetap setelah muat ulang.
- [ ] Foto Cepat (akun Admin): pilihan kamera tampil di jendela kamera.
- [ ] Dasbor Admin: tidak ada peringatan cadangan (cadangan terakhir kurang dari 2 hari).

## Alat ESP32
- [ ] Tempel kartu: dasbor "Aktivitas terbaru" di laptop langsung bertambah tanpa muat ulang (Realtime).
- [ ] Kartu tidak dikenal menampilkan pesan yang benar di OLED.
- [ ] (Setelah langkah TLS di PANDUAN_TINDAKAN_MANUAL) tempel kartu tetap berhasil dengan sertifikat terverifikasi.

## Pemulihan (uji sekali, di proyek Supabase salinan, BUKAN produksi)
- [ ] Buat proyek Supabase Free kedua, pasang skema dari `supabase/migrations`, lalu jalankan Pemulihan dari berkas cadangan terbaru dan periksa jumlah siswa dan presensi sama.
