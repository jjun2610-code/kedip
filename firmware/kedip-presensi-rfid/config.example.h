// Salin file ini menjadi config.h di folder yang sama, lalu isi. JANGAN di-commit / dibagikan.
#pragma once

#define WIFI_SSID      "NAMA_WIFI_2_4GHZ"
#define WIFI_PASSWORD  "SANDI_WIFI"

// Kunci perangkat dibuat di KEDIP: Pengaturan > Perangkat RFID > tambah perangkat.
// Kunci hanya tampil sekali. (Kunci lama Google Apps Script TIDAK berlaku lagi.)
#define DEVICE_KEY     "KUNCI_PERANGKAT_DARI_KEDIP"

#define ENDPOINT_URL   "https://hpdbzayvfccuqmolpwxu.supabase.co/functions/v1/rfid-scan"

// Ada buzzer terpasang? (true/false)
#define ADA_BUZZER     true

// --- Keamanan koneksi (pilih SATU) ---
// A) Disarankan: verifikasi sertifikat. Isi ROOT_CA dengan sertifikat akar (PEM) dari rantai
//    sertifikat endpoint di atas (peramban: ikon gembok > sertifikat > sertifikat paling atas > ekspor PEM).
// B) Hanya untuk uji coba awal: hapus tanda // pada baris di bawah. Koneksi tetap terenkripsi
//    tetapi identitas server tidak diperiksa.
// #define TLS_TANPA_VERIFIKASI
static const char ROOT_CA[] PROGMEM = R"EOF(
-----BEGIN CERTIFICATE-----
GANTI_DENGAN_SERTIFIKAT_AKAR
-----END CERTIFICATE-----
)EOF";
