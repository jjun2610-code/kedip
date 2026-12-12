// Salin menjadi config.h (JANGAN di-commit). Isi sesuai sekolah.
#pragma once
#define WIFI_SSID      "NAMA_WIFI_SEKOLAH"
#define WIFI_PASSWORD  "PASSWORD_WIFI"
// Kunci perangkat dibuat di KEDIP: Pengaturan > Perangkat RFID. Hanya tampil sekali.
#define DEVICE_KEY     "KUNCI_PERANGKAT_DARI_KEDIP"
#define ENDPOINT_URL   "https://hpdbzayvfccuqmolpwxu.supabase.co/functions/v1/rfid-scan"
// Sertifikat akar (PEM) dari rantai sertifikat endpoint di atas. Ambil dan verifikasi sendiri
// (mis. lewat peramban: ikon gembok > sertifikat > akar). Jangan memakai setInsecure().
static const char ROOT_CA[] PROGMEM = R"EOF(
-----BEGIN CERTIFICATE-----
GANTI_DENGAN_SERTIFIKAT_AKAR
-----END CERTIFICATE-----
)EOF";
