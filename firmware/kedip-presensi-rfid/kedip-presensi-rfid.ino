// KEDIP - Alat presensi RFID (ESP32 + RC522 + OLED 128x64 + lampu R-Y-G + buzzer).
// Versi untuk aplikasi KEDIP berbasis Supabase (menggantikan kode Google Apps Script lama).
//
// Cara kerja:
//  - Kartu ditempel -> lampu bergelombang + "MEMERIKSA" seketika, UID dikirim di BELAKANG
//    (tugas terpisah di inti 0) ke endpoint rfid-scan. Kartu berikutnya bisa langsung dibaca.
//  - Hasil (HADIR / TERLAMBAT / SUDAH / ditolak) HANYA ditampilkan setelah server menjawab.
//    Alat tidak pernah menyatakan berhasil sebelum server mengonfirmasi.
//  - Gangguan jaringan sesaat: dicoba ulang otomatis (maks. 3x, dalam ~20 detik). Bila tetap gagal,
//    alat menampilkan "BELUM TERKIRIM" - tempel ulang setelah koneksi pulih.
//  - Alat tidak menyimpan daftar kartu; semua keputusan (kartu dikenal, libur, siswa nonaktif,
//    terlambat) ada di server, sehingga selalu sama dengan aplikasi.
//
// Library: MFRC522, Adafruit SSD1306, Adafruit GFX Library, ArduinoJson (versi 7). Board: ESP32 Dev Module.
// Pin sama dengan alat lama: RC522 SS=5 RST=4 SCK=18 MISO=19 MOSI=23; OLED SDA=21 SCL=22;
// LED merah=25 kuning=26 hijau=33; buzzer=32.

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <SPI.h>
#include <Wire.h>
#include <MFRC522.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ArduinoJson.h>
#include <atomic>
#include <string.h>
#include "config.h"

// Pengaturan lanjutan
const unsigned long TAHAN_HASIL_MS     = 1200;   // lama hasil HADIR/SUDAH tampil
const unsigned long TAHAN_PENTING_MS   = 2200;   // lama untuk penolakan/gagal
const unsigned long ABAIKAN_KARTU_SAMA = 1500;   // tempelan kartu sama dalam waktu ini diabaikan
const unsigned long MAKS_UMUR_TUGAS_MS = 20000;  // tempelan lebih tua dari ini dianggap gagal
const int           MAKS_PERCOBAAN     = 3;

// Pin
#define SS_PIN   5
#define RST_PIN  4
const int LED_R = 25, LED_Y = 26, LED_G = 33, BUZ = 32;

MFRC522 rfid(SS_PIN, RST_PIN);
Adafruit_SSD1306 oled(128, 64, &Wire, -1);

struct Tugas {
  uint32_t id;
  char uid[25];
  uint8_t coba;
  uint32_t mulai;          // millis saat ditempel
};

struct Balasan {
  uint32_t id;
  char uid[25];
  bool ok;                 // server menjawab ok=true
  char kode[24];           // OK, SUDAH_TERCATAT, TIDAK_DITEMUKAN, LIBUR, ... atau GAGAL_KIRIM
  char pesan[72];
  char nama[40];
  char status[12];         // HADIR / TERLAMBAT (bila ada)
};

QueueHandle_t antrianKirim;
QueueHandle_t antrianBalasan;
std::atomic<int> tertunda(0);

// Status layar (hanya inti 1)
uint32_t idTerakhir = 0;
unsigned long tahanSampai = 0;
bool layarSiap = false;
int tertundaTampil = -1;
bool gelombang = false;
unsigned long gelombangT = 0;
int gelombangI = 0;
bool wifiPutus = false;
unsigned long cobaWifiTerakhir = 0;
unsigned long cekRfidTerakhir = 0;
char uidTerakhir[25] = "";
unsigned long waktuUidTerakhir = 0;

// ---------- Utilitas ----------
void salin(char* tujuan, size_t n, const char* sumber) { strlcpy(tujuan, sumber ? sumber : "", n); }
String pot(const String& s, size_t n = 21) { return s.length() > n ? s.substring(0, n) : s; }
String sambungan(const String& s) { return s.length() > 21 ? s.substring(21, 42) : String(""); }

// ---------- Layar, lampu, bunyi ----------
void tampil(const String& l1, const String& l2 = "", const String& l3 = "", const String& l4 = "") {
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(l1.length() <= 10 ? 2 : 1);
  oled.setCursor(0, 0);
  oled.print(pot(l1, l1.length() <= 10 ? 10 : 21));
  oled.setTextSize(1);
  oled.setCursor(0, 22); oled.print(pot(l2));
  oled.setCursor(0, 34); oled.print(pot(l3));
  oled.setCursor(0, 46); oled.print(pot(l4));
  oled.display();
}

void lampu(bool r, bool y, bool g) {
  digitalWrite(LED_R, r);
  digitalWrite(LED_Y, y);
  digitalWrite(LED_G, g);
}

void bip(int kali, int ms) {
  if (!ADA_BUZZER) return;
  for (int i = 0; i < kali; i++) {
    digitalWrite(BUZ, HIGH); delay(ms);
    digitalWrite(BUZ, LOW);
    if (i < kali - 1) delay(ms);
  }
}

void tampilSiap() {
  gelombang = false;
  int t = tertunda.load();
  tampil("KEDIP", "Siap", "Tempel kartu...", t > 0 ? ("Mengirim: " + String(t)) : String(""));
  lampu(false, false, false);
  layarSiap = true;
  tertundaTampil = t;
}

// ---------- WiFi ----------
void sambungWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long mulai = millis();
  int titik = 0;
  while (WiFi.status() != WL_CONNECTED && millis() - mulai < 20000) {
    tampil("KEDIP", "Menyambung WiFi", String(WIFI_SSID), String("...").substring(0, 1 + (titik++ % 3)));
    delay(500);
  }
}

// ---------- Kirim ke KEDIP (dipakai tugas jaringan) ----------
#ifndef TLS_TANPA_VERIFIKASI
// Verifikasi sertifikat butuh jam yang benar (tanggal berlaku sertifikat). Sinkronkan lewat NTP sekali.
static bool waktuSiap() {
  if (time(nullptr) > 1700000000) return true;
  static bool mulai = false;
  if (!mulai) { configTime(0, 0, "pool.ntp.org", "time.google.com"); mulai = true; }
  for (int i = 0; i < 16 && time(nullptr) <= 1700000000; i++) delay(500);
  return time(nullptr) > 1700000000;
}
#endif

// Mengembalikan true bila gangguan jaringan/server sementara (layak diulang).
bool kirimScan(const Tugas& t, Balasan& b) {
  memset(&b, 0, sizeof(b));
  b.id = t.id;
  salin(b.uid, sizeof(b.uid), t.uid);

#ifndef TLS_TANPA_VERIFIKASI
  if (!waktuSiap()) {
    salin(b.kode, sizeof(b.kode), "NETWORK");
    salin(b.pesan, sizeof(b.pesan), "Jam belum sinkron");
    return true;
  }
#endif
  WiFiClientSecure klien;
#ifdef TLS_TANPA_VERIFIKASI
  klien.setInsecure();
#else
  klien.setCACert(ROOT_CA);
#endif
  HTTPClient http;
  http.setTimeout(8000);
  if (!http.begin(klien, ENDPOINT_URL)) {
    salin(b.kode, sizeof(b.kode), "NETWORK");
    salin(b.pesan, sizeof(b.pesan), "Gagal memulai koneksi");
    return true;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-key", DEVICE_KEY);
  int code = http.POST(String("{\"uid\":\"") + t.uid + "\"}");
  String resp = (code > 0) ? http.getString() : String("");
  http.end();
  Serial.println("scan " + String(t.uid) + " -> HTTP " + String(code));

  if (code <= 0 || code >= 500 || code == 429) {      // jaringan putus / server sibuk: ulangi
    salin(b.kode, sizeof(b.kode), "NETWORK");
    salin(b.pesan, sizeof(b.pesan), "Server tidak merespons");
    return true;
  }
  JsonDocument doc;
  if (deserializeJson(doc, resp)) {
    salin(b.kode, sizeof(b.kode), "SERVER");
    salin(b.pesan, sizeof(b.pesan), "Balasan server tidak valid");
    return false;                                      // jangan diulang: bukan gangguan sementara
  }
  b.ok = doc["ok"] | false;
  salin(b.kode, sizeof(b.kode), doc["code"] | "SERVER");
  salin(b.pesan, sizeof(b.pesan), doc["message"] | "");
  salin(b.nama, sizeof(b.nama), doc["name"] | "");
  salin(b.status, sizeof(b.status), doc["status"] | "");
  return false;
}

// ---------- Tugas jaringan (inti 0) ----------
void tugasJaringan(void*) {
  for (;;) {
    Tugas t;
    if (xQueueReceive(antrianKirim, &t, pdMS_TO_TICKS(200)) != pdTRUE) continue;

    if (millis() - t.mulai > MAKS_UMUR_TUGAS_MS || WiFi.status() != WL_CONNECTED) {
      Balasan g; memset(&g, 0, sizeof(g));
      g.id = t.id; salin(g.uid, sizeof(g.uid), t.uid);
      salin(g.kode, sizeof(g.kode), "GAGAL_KIRIM");
      salin(g.pesan, sizeof(g.pesan), "Data belum terkirim");
      tertunda--;
      xQueueSendToBack(antrianBalasan, &g, pdMS_TO_TICKS(100));
      continue;
    }

    Balasan b;
    bool ulang = kirimScan(t, b);
    if (ulang && t.coba + 1 < MAKS_PERCOBAAN) {
      t.coba++;
      vTaskDelay(pdMS_TO_TICKS(2000));
      if (xQueueSendToBack(antrianKirim, &t, 0) == pdTRUE) continue;
    }
    if (ulang) {
      salin(b.kode, sizeof(b.kode), "GAGAL_KIRIM");
      salin(b.pesan, sizeof(b.pesan), "Data belum terkirim");
    }
    tertunda--;
    xQueueSendToBack(antrianBalasan, &b, pdMS_TO_TICKS(100));
  }
}

// ---------- Tampilan hasil ----------
void tampilHasilServer(const Balasan& b) {
  gelombang = false;
  String nama = String(b.nama), status = String(b.status), kode = String(b.kode), pesan = String(b.pesan);
  unsigned long tahan = TAHAN_HASIL_MS;

  if (b.ok && kode == "OK") {
    bool telat = status == "TERLAMBAT";
    lampu(false, false, true);
    tampil(telat ? "TERLAMBAT" : "HADIR", pot(nama), sambungan(nama), "Presensi tersimpan");
    bip(1, 60);
  } else if (kode == "SUDAH_TERCATAT") {
    lampu(false, true, false);
    tampil("SUDAH", pot(nama), "Sudah tercatat", status);
    bip(2, 50);
  } else if (b.ok && kode == "MODE_DAFTAR") {
    lampu(false, false, true);
    tampil("TERBACA", "Mode pendaftaran", "UID: " + String(b.uid));
    bip(2, 80);
    tahan = TAHAN_PENTING_MS;
  } else {
    lampu(true, false, false);
    if (kode == "TIDAK_DITEMUKAN")      tampil("DITOLAK", "Kartu belum terdaftar", "UID: " + String(b.uid));
    else if (kode == "SISWA_NONAKTIF")  tampil("NONAKTIF", pot(nama), "Siswa tidak aktif");
    else if (kode == "LIBUR")           tampil("LIBUR", pot(pesan), sambungan(pesan));
    else if (kode == "MODE_NONAKTIF")   tampil("MODE", pot(pesan), sambungan(pesan));
    else if (kode == "GAGAL_KIRIM")     tampil("BELUM TERKIRIM", "Cek WiFi alat", "UID: " + String(b.uid), "Tempel ulang nanti");
    else if (kode == "DEVICE_TIDAK_SAH") tampil("KUNCI", "Kunci alat tidak sah", "Buat ulang di KEDIP");
    else                                tampil("DITOLAK", pot(pesan), sambungan(pesan));
    bip(3, 50);
    tahan = TAHAN_PENTING_MS;
  }
  tahanSampai = millis() + tahan;
  layarSiap = false;
}

// ---------- Tempelan kartu ----------
void tanganiKartu(const char* uid) {
  if (WiFi.status() != WL_CONNECTED) {                 // jangan menjanjikan apa pun saat offline
    gelombang = false;
    lampu(true, false, false);
    tampil("OFFLINE", "WiFi terputus", "Tempel ulang nanti");
    bip(3, 50);
    tahanSampai = millis() + TAHAN_PENTING_MS;
    layarSiap = false;
    return;
  }
  Tugas t;
  t.id = ++idTerakhir;
  t.coba = 0;
  t.mulai = millis();
  salin(t.uid, sizeof(t.uid), uid);

  gelombang = true;                                    // merah-kuning-hijau bergantian
  gelombangI = 0;
  gelombangT = 0;
  tampil("MEMERIKSA", "UID: " + String(uid), "Mohon tunggu...");
  bip(1, 30);
  layarSiap = false;
  tahanSampai = millis() + MAKS_UMUR_TUGAS_MS + 5000;  // ditimpa hasil server

  tertunda++;
  if (xQueueSendToBack(antrianKirim, &t, 0) != pdTRUE) {
    tertunda--;
    gelombang = false;
    lampu(true, false, false);
    tampil("ANTRIAN PENUH", "Tunggu sebentar", "lalu tempel ulang");
    tahanSampai = millis() + 2000;
  }
}

// ---------- Utama ----------
void setup() {
  Serial.begin(115200);
  pinMode(LED_R, OUTPUT);
  pinMode(LED_Y, OUTPUT);
  pinMode(LED_G, OUTPUT);
  pinMode(BUZ, OUTPUT);
  digitalWrite(BUZ, LOW);
  lampu(false, false, false);

  Wire.begin(21, 22);
  oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  SPI.begin(18, 19, 23, SS_PIN);
  rfid.PCD_Init();

  antrianKirim = xQueueCreate(30, sizeof(Tugas));
  antrianBalasan = xQueueCreate(10, sizeof(Balasan));

  sambungWifi();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("WiFi tersambung: " + WiFi.localIP().toString());
  } else {
    wifiPutus = true;
    tampil("OFFLINE", "WiFi gagal tersambung", "Cek nama dan sandi");
    lampu(true, false, false);
  }

  xTaskCreatePinnedToCore(tugasJaringan, "jaringan", 16384, NULL, 1, NULL, 0);
  if (WiFi.status() == WL_CONNECTED) tampilSiap();
}

void loop() {
  // 1) Hasil akhir dari server
  Balasan b;
  while (xQueueReceive(antrianBalasan, &b, 0) == pdTRUE) {
    Serial.println(String("hasil: ok=") + (b.ok ? "1 " : "0 ") + b.kode + " " + b.nama);
    if (b.id == idTerakhir) tampilHasilServer(b);      // hanya tempelan terbaru yang menimpa layar
  }

  // 2) WiFi (tidak memblokir)
  if (WiFi.status() != WL_CONNECTED) {
    if (!wifiPutus) {
      wifiPutus = true;
      tampil("OFFLINE", "WiFi terputus", "Mencoba menyambung...");
      lampu(true, false, false);
      layarSiap = false;
      gelombang = false;
    }
    if (millis() - cobaWifiTerakhir > 5000) {
      WiFi.reconnect();
      cobaWifiTerakhir = millis();
    }
  } else if (wifiPutus) {
    wifiPutus = false;
    tahanSampai = 0;
  }

  // 2b) Animasi gelombang lampu
  if (gelombang && millis() - gelombangT > 130) {
    gelombangT = millis();
    int i = gelombangI++ % 3;
    lampu(i == 0, i == 1, i == 2);
  }

  // 3) Kembali ke layar siap / perbarui jumlah antrean
  if (!wifiPutus && millis() > tahanSampai && (!layarSiap || tertundaTampil != tertunda.load())) tampilSiap();

  // 4) RC522 tetap hidup
  if (millis() - cekRfidTerakhir > 30000) {
    cekRfidTerakhir = millis();
    byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
    if (v == 0x00 || v == 0xFF) {
      Serial.println("RC522 tidak merespons, inisialisasi ulang");
      rfid.PCD_Init();
    }
  }

  // 5) Baca kartu
  if (!rfid.PICC_IsNewCardPresent()) { delay(5); return; }
  if (!rfid.PICC_ReadCardSerial()) return;

  char uid[25] = "";
  for (byte i = 0; i < rfid.uid.size && i < 10; i++) {
    char dua[3];
    snprintf(dua, sizeof(dua), "%02X", rfid.uid.uidByte[i]);
    strlcat(uid, dua, sizeof(uid));
  }
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();

  if (strcmp(uid, uidTerakhir) == 0 && millis() - waktuUidTerakhir < ABAIKAN_KARTU_SAMA) return;
  salin(uidTerakhir, sizeof(uidTerakhir), uid);
  waktuUidTerakhir = millis();

  Serial.println(String("UID: ") + uid);
  tanganiKartu(uid);
}
