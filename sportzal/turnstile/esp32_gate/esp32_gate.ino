// ESP32 + QR o'quvchi (UART) + rele modul. Kod serverga yuboriladi, "OPEN" kelsa rele yoqiladi.
// Kutubxona: faqat ESP32 core (WiFi, HTTPClient). Pinlar o'quvchi va releingizga qarab o'zgartiriladi.
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>

const char* WIFI_SSID = "ZAL_WIFI";
const char* WIFI_PASS = "PAROL";
const char* GATE_URL  = "https://<loyiha>.supabase.co/functions/v1/gym-gate";
const char* GATE_KEY  = "<kalit>";
const int RELAY_PIN = 26;       // rele moduli kirishi
const int OPEN_MS   = 1500;     // eshik ochiq turish vaqti
const int READER_RX = 16, READER_TX = 17;  // QR o'quvchi UART (9600 baud)

void setup() {
  pinMode(RELAY_PIN, OUTPUT); digitalWrite(RELAY_PIN, LOW);
  Serial.begin(115200);
  Serial2.begin(9600, SERIAL_8N1, READER_RX, READER_TX);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(300);
}

void loop() {
  if (!Serial2.available()) return;
  String code = Serial2.readStringUntil('\n'); code.trim();
  if (code.length() < 4) return;
  WiFiClientSecure tls; tls.setInsecure();  // ishlab chiqarishda sertifikatni tekshirish tavsiya etiladi
  HTTPClient http;
  if (!http.begin(tls, String(GATE_URL) + "?format=text&qr=" + code)) return;
  http.addHeader("x-gate-key", GATE_KEY);
  int st = http.GET(); String body = http.getString(); http.end();
  if (st == 200 && body == "OPEN") { digitalWrite(RELAY_PIN, HIGH); delay(OPEN_MS); digitalWrite(RELAY_PIN, LOW); }
  delay(800);  // ketma-ket o'qishdan himoya
}
