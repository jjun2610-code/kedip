// KEDIP - pembaca RFID ESP32 + RC522 (CONTOH, BELUM DIUJI DENGAN PERANGKAT).
// Pustaka: "MFRC522" (miguelbalboa), ESP32 core (WiFi, WiFiClientSecure, HTTPClient, ArduinoJson).
// Pin RC522 -> ESP32: SDA(SS)=5, SCK=18, MOSI=23, MISO=19, RST=22, 3.3V, GND. LED hijau=26, merah=27, buzzer=25.
//
// Prinsip: sebuah tap hanya dianggap TERSIMPAN bila server menjawab ok=true. Jika WiFi/server gagal,
// perangkat menampilkan KEGAGALAN (LED merah + bunyi panjang). Tidak ada antrean offline, sehingga
// tidak pernah menyatakan sukses palsu; ulangi tap setelah koneksi pulih.
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <SPI.h>
#include <MFRC522.h>
#include <ArduinoJson.h>
#include "config.h"

#define SS_PIN 5
#define RST_PIN 22
#define LED_OK 26
#define LED_ERR 27
#define BUZZER 25

MFRC522 rfid(SS_PIN, RST_PIN);
String lastUid; unsigned long lastTapMs = 0;

void beep(int ms) { digitalWrite(BUZZER, HIGH); delay(ms); digitalWrite(BUZZER, LOW); }
void signalOk() { digitalWrite(LED_OK, HIGH); beep(120); delay(300); digitalWrite(LED_OK, LOW); }
void signalDuplicate() { digitalWrite(LED_OK, HIGH); digitalWrite(LED_ERR, HIGH); beep(80); delay(120); beep(80); delay(300); digitalWrite(LED_OK, LOW); digitalWrite(LED_ERR, LOW); }
void signalFail() { digitalWrite(LED_ERR, HIGH); beep(700); delay(300); digitalWrite(LED_ERR, LOW); }

void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long t = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t < 10000) delay(250);
}

String uidHex() {
  String s;
  for (byte i = 0; i < rfid.uid.size; i++) { if (rfid.uid.uidByte[i] < 0x10) s += "0"; s += String(rfid.uid.uidByte[i], HEX); }
  s.toUpperCase();
  return s;
}

void sendUid(const String& uid) {
  ensureWifi();
  if (WiFi.status() != WL_CONNECTED) { Serial.println("GAGAL: tidak ada WiFi"); signalFail(); return; }
  WiFiClientSecure client; client.setCACert(ROOT_CA);
  HTTPClient http; http.setTimeout(8000);
  if (!http.begin(client, ENDPOINT_URL)) { signalFail(); return; }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-key", DEVICE_KEY);
  int code = http.POST(String("{\"uid\":\"") + uid + "\"}");
  String body = http.getString(); http.end();
  JsonDocument doc;
  if (code <= 0 || deserializeJson(doc, body)) { Serial.printf("GAGAL: HTTP %d\n", code); signalFail(); return; }
  const char* c = doc["code"] | "";
  Serial.printf("HTTP %d code=%s nama=%s\n", code, c, (const char*)(doc["name"] | "-"));
  if (doc["ok"] == true && String(c) != "SUDAH_TERCATAT") signalOk();
  else if (String(c) == "SUDAH_TERCATAT") signalDuplicate();
  else signalFail(); // kartu tidak dikenal, perangkat tidak sah, hari libur, dll. Bukan tersimpan.
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_OK, OUTPUT); pinMode(LED_ERR, OUTPUT); pinMode(BUZZER, OUTPUT);
  SPI.begin(); rfid.PCD_Init();
  ensureWifi();
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) { delay(30); return; }
  String uid = uidHex();
  rfid.PICC_HaltA(); rfid.PCD_StopCrypto1();
  // Cegah kirim ganda dari kartu yang menempel lama
  if (uid == lastUid && millis() - lastTapMs < 3000) return;
  lastUid = uid; lastTapMs = millis();
  Serial.println("UID " + uid);
  sendUid(uid);
}
