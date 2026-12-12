# Panduan penyiapan Google Drive untuk KEDIP

Tujuan: memberi Edge Function KEDIP izin menyimpan foto dan backup ke Google Drive **privat** milik sekolah.
Semua rahasia hanya dimasukkan ke **Secrets Edge Function Supabase**. Jangan ditempel di chat, GitHub, atau kode.
Tampilan Google bisa berubah; ikuti nama menunya, bukan letaknya.

## Keputusan yang perlu dicek dulu
- **Akun belajar.id / Google Workspace for Education:** admin domain sering membatasi pembuatan proyek Cloud dan aplikasi pihak ketiga. Coba langkah 1. Jika ditolak, minta admin domain mengizinkan, atau pakai satu akun Gmail khusus KEDIP yang dikelola sekolah.
- **Jenis akun menentukan pengaturan OAuth:**
  - Workspace: pilih *User type = Internal* (tanpa verifikasi, token tidak kedaluwarsa 7 hari).
  - Gmail biasa: pilih *External*, lalu **wajib** ubah status ke *In production* (jika tetap *Testing*, token mati tiap 7 hari).
- Gratis: Drive API tidak memerlukan kartu tagihan. **Jangan** mengaktifkan penagihan (billing) pada proyek Cloud.

## Langkah
1. Buka https://console.cloud.google.com dengan akun sekolah. Buat proyek baru bernama `kedip-sdntb`.
2. *APIs & Services > Library* > cari **Google Drive API** > **Enable**.
3. *APIs & Services > OAuth consent screen* (atau *Google Auth Platform*):
   - Nama aplikasi `KEDIP`, email dukungan = email Anda.
   - Pilih Internal (Workspace) atau External (Gmail).
   - Tambahkan scope **`.../auth/drive.file`** saja (hanya file yang dibuat KEDIP; bukan seluruh Drive).
   - External: tambahkan akun Anda sebagai *Test user*, lalu **Publish app** ke *In production*.
4. *Credentials > Create credentials > OAuth client ID* > tipe **Web application**. Pada *Authorized redirect URIs* isi persis:
   `https://developers.google.com/oauthplayground`
   Catat **Client ID** dan **Client secret**.
5. Buka https://developers.google.com/oauthplayground
   - Ikon roda gigi > centang **Use your own OAuth credentials** > isi Client ID dan Secret.
   - Di kolom scope ketik `https://www.googleapis.com/auth/drive.file` > **Authorize APIs** > masuk dengan akun sekolah > izinkan.
   - **Exchange authorization code for tokens**. Salin **Refresh token** (bukan access token).
6. Masukkan ke Supabase: *Dashboard proyek > Edge Functions > Secrets* (proyek `hpdbzayvfccuqmolpwxu`):
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REFRESH_TOKEN`
7. **Tidak perlu** membuat folder manual. Karena scope `drive.file` hanya melihat file buatannya sendiri, Edge Function akan membuat folder `KEDIP/` beserta subfoldernya sendiri di Drive akun tersebut, lalu menyimpan ID-nya di tabel `kedip_drive_folders`. Folder buatan manual tidak akan terlihat oleh aplikasi.
8. Setelah selesai, kabari saya dengan kata "Google siap". Saya akan menguji dengan file uji, bukan data siswa.

## Keamanan
- Jangan membagikan folder KEDIP ke publik atau "siapa saja yang punya link".
- Bila token bocor: Google Account > Security > Third-party access > cabut akses KEDIP, lalu ulangi langkah 5-6.
- Simpan Client secret dan Refresh token di pengelola kata sandi, bukan di berkas biasa.
