// Subah Tak Wi-Fi link: an ESP8266 (NodeMCU) between the room box's Arduino Mega and AWS IoT Core, so the box
// needs no laptop. It does what bridge/bridge.mjs does, over Wi-Fi:
//   Mega's JSON line (Serial1, 115200)        → subahtak/<room>/telemetry
//   subahtak/<room>/command                   → F1 / F0, L<text>, O<on>,<off> back to the Mega
// and adds two things the bridge does not have:
//   the thing's classic shadow: what the cloud wants the box to hold (fan, screen line, oxygen line, danger
//   line). After a reconnect the board asks for it, so a box that was offline catches up. It reports what it
//   put on the Mega.
//   IoT jobs: set the box's danger line (80 for a baby's or an elder's room) or how often it sends a reading.
//
// Board: NodeMCU 1.0 (ESP-12E) with the ESP8266 Arduino core 3.x. Libraries: PubSubClient 2.8 (Nick O'Leary)
// and ArduinoJson 7. secrets.h is written by scripts/provision-box.mjs and never committed.
//
// Wiring (the Mega is 5 V, the ESP8266 3.3 V):
//   Mega TX1 (pin 18) → divider (1 kΩ in series, 2 kΩ to GND) → NodeMCU D7 (GPIO13, RX after Serial.swap)
//   Mega RX1 (pin 19) ← NodeMCU D8 (GPIO15, TX after Serial.swap); the Mega reads 3.3 V as high
//   GND ↔ GND. Power the NodeMCU from 5 V on VIN, never from the Mega's 3.3 V pin.
//   Logs, if wanted: NodeMCU D4 (GPIO2, Serial1 TX) at 115200.
// The Mega runs the fan by itself on its own lines whether this board is online or not; this board never
// sends the Mega anything while it is offline.
//
// Not flashed or tested on hardware yet: written to the libraries' documented APIs, and the same flow runs in
// scripts/virtual-box.mjs against the real AWS IoT Core.

#include <ESP8266WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <time.h>
#include "secrets.h"

// 1: the Mega is on D7/D8 and USB stays free for flashing and logs. 0: the Mega is on RX/TX as in BreatheIQ
// (unplug USB while it runs; no logs then).
#define SWAP_UART 1
#if SWAP_UART
#define LOG(...) Serial1.printf(__VA_ARGS__)
#else
#define LOG(...)
#endif

const char *FIRMWARE = "subah_tak_wifi 1";
const unsigned int INTERVAL_MIN = 2, INTERVAL_MAX = 300;

BearSSL::WiFiClientSecure net;
PubSubClient mqtt(net);
BearSSL::X509List *rootCa, *deviceCert;
BearSSL::PrivateKey *deviceKey;

String tTelemetry, tCommand, tShadowGet, tShadowGetAccepted, tShadowUpdate, tShadowDelta, tNotifyNext, tStartNext, tStartNextAccepted, tJobs;

// what this board has put on the Mega; it reports exactly this in the shadow
struct Applied {
  int fan = -1; // -1: not told yet
  String screen;
  int oxyOn = 0, oxyOff = 0;
  int line = 0; // 0: not known yet
} applied;

unsigned int intervalS = 2; // seconds between readings sent; the Mega reads every 2 s
unsigned long lastSentAt = 0, lastResync = 0, nextAttempt = 0, backoffMs = 1000;
bool sentOnce = false;
char lastFlags[4] = "";
char megaLine[256];
size_t megaLen = 0;

// ── the Mega ──

void megaSend(const String &cmd) {
  Serial.print(cmd);
  Serial.print('\n');
  delay(20); // the Mega reads one command per loop
}

void applyFan(bool on) {
  megaSend(on ? "F1" : "F0");
  applied.fan = on ? 1 : 0;
}

void applyScreen(const char *text) {
  String s;
  for (const char *p = text; *p && s.length() < 16; p++)
    if (*p >= 0x20 && *p <= 0x7e) s += *p; // the LCD has no Devanagari
  s.trim();
  if (!s.length()) return;
  megaSend("L" + s);
  applied.screen = s;
}

void applyOxygen(int on, int off) {
  if (on <= 0) return;
  off = constrain(off, 0, on);
  megaSend("O" + String(on) + "," + String(off));
  applied.oxyOn = on;
  applied.oxyOff = off;
}

void applyLine(int line) {
  if (line != 80 && line != 100) return;
  megaSend("D" + String(line));
  applied.line = line;
}

// a Mega that restarted has lost the oxygen line, the cloud's fan and its screen line: give them back
void resyncMega(JsonDocument &j, bool fan) {
  if (millis() - lastResync < 10000) return;
  bool lost = (applied.oxyOn > 0 && j["oxyLine"].as<int>() != applied.oxyOn) || (applied.line && j["line"].is<int>() && j["line"].as<int>() != applied.line) || (applied.fan == 1 && !fan);
  if (!lost) return;
  lastResync = millis();
  LOG("the Mega lost what it was told (restarted?): sending it again\n");
  if (applied.fan >= 0) applyFan(applied.fan == 1);
  if (applied.screen.length()) applyScreen(applied.screen.c_str());
  if (applied.oxyOn > 0) applyOxygen(applied.oxyOn, applied.oxyOff);
  if (applied.line) applyLine(applied.line);
}

void reportState(int desiredLine = 0);

void onMegaLine(const char *line) {
  JsonDocument j;
  if (deserializeJson(j, line)) return; // boot text or half a line
  if (j["pm25"].isNull() || j["gas"].isNull() || j["warm"].isNull()) return;
  if (!applied.line && j["line"].is<int>()) { // the line the Mega holds, from its EEPROM
    applied.line = j["line"].as<int>();
    if (mqtt.connected()) reportState();
  }
  if (j["warm"].as<int>() != 1) return; // MQ heaters still warming up
  float temp = j["temp"] | -99.0f;
  int rh = j["rh"] | -1;
  if (temp <= -98 || rh == -1) return; // the DHT read failed this time
  bool fan = j["fan"].as<int>() == 1, local = j["localDanger"].as<int>() == 1, oxy = j["oxyDanger"].as<int>() == 1;
  if (mqtt.connected()) resyncMega(j, fan);
  if (!mqtt.connected()) return; // offline: the Mega carries on by itself, nothing is queued

  // once per interval, and at once when the box switches its fan or its own alarms by itself
  char flags[4] = {fan ? '1' : '0', local ? '1' : '0', oxy ? '1' : '0', 0};
  bool due = !sentOnce || strcmp(flags, lastFlags) != 0 || millis() - lastSentAt >= intervalS * 1000UL - 50;
  if (!due) return;
  char out[256];
  snprintf(out, sizeof(out), "{\"t\":%lu000,\"pm25\":%d,\"pm10\":%d,\"pm1\":%d,\"gas\":%d,\"air\":%d,\"temp\":%.1f,\"rh\":%d,\"fan\":%s,\"localDanger\":%s,\"oxyDanger\":%s}", (unsigned long)time(nullptr),
           j["pm25"].as<int>(), j["pm10"].as<int>(), j["pm1"].as<int>(), j["gas"].as<int>(), j["air"].as<int>(), temp, rh, fan ? "true" : "false", local ? "true" : "false", oxy ? "true" : "false");
  if (mqtt.publish(tTelemetry.c_str(), out)) {
    sentOnce = true;
    lastSentAt = millis();
    strcpy(lastFlags, flags);
  }
}

void pollMega() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      megaLine[megaLen] = 0;
      if (megaLen) onMegaLine(megaLine);
      megaLen = 0;
    } else if (megaLen < sizeof(megaLine) - 1) megaLine[megaLen++] = c;
    else megaLen = 0; // far too long: not a line from the Mega
  }
}

// ── the cloud ──

// what this board holds; `desiredLine` when a job set the line, so the shadow does not pull it back
void reportState(int desiredLine) {
  JsonDocument doc;
  if (desiredLine) doc["state"]["desired"]["line"] = desiredLine;
  JsonObject r = doc["state"]["reported"].to<JsonObject>();
  if (applied.fan >= 0) r["fan"] = applied.fan == 1;
  if (applied.screen.length()) r["screen"] = applied.screen;
  if (applied.oxyOn > 0) {
    r["oxygen"]["on"] = applied.oxyOn;
    r["oxygen"]["off"] = applied.oxyOff;
  }
  if (applied.line) r["line"] = applied.line;
  r["interval"] = intervalS;
  r["link"] = "wifi";
  r["firmware"] = FIRMWARE;
  char out[384];
  serializeJson(doc, out, sizeof(out));
  mqtt.publish(tShadowUpdate.c_str(), out);
}

// the shadow's desired state, or a delta: only the fields a box understands. False if there was nothing to apply.
bool applyState(JsonVariantConst s) {
  bool any = false;
  if (s["fan"].is<bool>()) {
    applyFan(s["fan"].as<bool>());
    any = true;
  }
  if (s["screen"].is<const char *>()) {
    applyScreen(s["screen"].as<const char *>());
    any = true;
  }
  if (!s["oxygen"]["on"].isNull()) {
    int on = round(s["oxygen"]["on"].as<float>());
    applyOxygen(on, s["oxygen"]["off"].isNull() ? on / 2 : (int)round(s["oxygen"]["off"].as<float>()));
    any = true;
  }
  if (s["line"] == 80 || s["line"] == 100) {
    applyLine(s["line"].as<int>());
    any = true;
  }
  return any;
}

const char *screenFor(const char *kind) {
  if (!strcmp(kind, "bedtime")) return "KHIDKI KHOLIYE";
  if (!strcmp(kind, "alarm")) return "UTHIYE! KHATRA";
  if (!strcmp(kind, "all-clear")) return "HAWA SAAF HAI";
  if (!strcmp(kind, "safe")) return "AAJ RAAT SAFE";
  return nullptr;
}

void runJob(const char *jobId, JsonVariantConst d) {
  const char *op = d["operation"] | "";
  JsonDocument update;
  update["status"] = "REJECTED";
  JsonObject details = update["statusDetails"].to<JsonObject>();
  if (!strcmp(op, "set-line") && (d["line"] == 80 || d["line"] == 100)) {
    applyLine(d["line"].as<int>());
    update["status"] = "SUCCEEDED";
    details["line"] = String(applied.line);
  } else if (!strcmp(op, "set-interval") && d["seconds"].as<int>() >= (int)INTERVAL_MIN && d["seconds"].as<int>() <= (int)INTERVAL_MAX) {
    intervalS = d["seconds"].as<int>();
    update["status"] = "SUCCEEDED";
    details["interval"] = String(intervalS);
  } else details["reason"] = "unknown operation or value";
  LOG("job %s: %s\n", jobId, update["status"].as<const char *>());
  char out[256];
  serializeJson(update, out, sizeof(out));
  mqtt.publish((tJobs + "/" + jobId + "/update").c_str(), out);
  // a line set by a job becomes the box's desired line too
  reportState(!strcmp(op, "set-line") && update["status"] == "SUCCEEDED" ? applied.line : 0);
}

void onMessage(char *topic, byte *payload, unsigned int len) {
  String t = topic;
  JsonDocument filter, doc;
  // a 'say' command carries the Hindi text and an audio link; only these fields are kept
  if (t == tCommand) {
    filter["type"] = true;
    filter["on"] = true;
    filter["off"] = true;
    filter["kind"] = true;
  } else if (t == tShadowDelta) filter["state"] = true;
  else if (t == tShadowGetAccepted) {
    filter["state"]["desired"] = true;
    filter["state"]["reported"]["interval"] = true;
  } else if (t == tNotifyNext || t == tStartNextAccepted) {
    filter["execution"]["jobId"] = true;
    filter["execution"]["jobDocument"] = true;
  } else return;
  if (deserializeJson(doc, payload, len, DeserializationOption::Filter(filter))) return;

  if (t == tCommand) {
    const char *type = doc["type"] | "";
    if (!strcmp(type, "fan")) applyFan(doc["on"] | false);
    else if (!strcmp(type, "say") && screenFor(doc["kind"] | "")) applyScreen(screenFor(doc["kind"] | ""));
    else if (!strcmp(type, "oxygen-line") && !doc["on"].isNull()) {
      int on = round(doc["on"].as<float>());
      applyOxygen(on, doc["off"].isNull() ? on / 2 : (int)round(doc["off"].as<float>()));
    } else return;
    LOG("command: %s\n", type);
    reportState();
  } else if (t == tShadowDelta) {
    LOG("shadow delta\n");
    if (applyState(doc["state"])) reportState(); // nothing it understands: no report, so no loop
  } else if (t == tShadowGetAccepted) {
    // back online: take everything the cloud wants now, and the interval this box last reported
    unsigned int was = doc["state"]["reported"]["interval"] | 0;
    if (was >= INTERVAL_MIN && was <= INTERVAL_MAX) intervalS = was;
    LOG("shadow: catching up\n");
    applyState(doc["state"]["desired"]);
    reportState();
  } else if (t == tNotifyNext) {
    if (!doc["execution"]["jobId"].isNull()) mqtt.publish(tStartNext.c_str(), "{}");
  } else if (t == tStartNextAccepted) {
    const char *jobId = doc["execution"]["jobId"];
    if (jobId) runJob(jobId, doc["execution"]["jobDocument"]);
  }
}

bool timeSet() {
  return time(nullptr) > 1700000000; // TLS needs the real date to check AWS's certificate
}

void connectCloud() {
  if ((long)(millis() - nextAttempt) < 0) return;
  net.setX509Time(time(nullptr));
  LOG("connecting to AWS IoT Core as %s\n", THING_NAME);
  if (mqtt.connect(THING_NAME)) {
    LOG("connected\n");
    backoffMs = 1000;
    for (const String *s : {&tCommand, &tShadowGetAccepted, &tShadowDelta, &tNotifyNext, &tStartNextAccepted}) mqtt.subscribe(s->c_str());
    mqtt.publish(tShadowGet.c_str(), "{}"); // what the cloud wanted while this box was away
    mqtt.publish(tStartNext.c_str(), "{}"); // any job queued meanwhile
    reportState();
    return;
  }
  LOG("could not connect (mqtt %d, tls %d); next try in %lu s\n", mqtt.state(), net.getLastSSLError(), backoffMs / 1000);
  nextAttempt = millis() + backoffMs + random(0, 1000);
  backoffMs = min(backoffMs * 2, 60000UL);
}

void setup() {
  Serial.begin(115200);
#if SWAP_UART
  Serial.swap();
  Serial1.begin(115200);
#endif
  LOG("\nSubah Tak Wi-Fi link: thing %s, room %s\n", THING_NAME, ROOM_ID);
  randomSeed(ESP.getChipId());
  const String thing = THING_NAME, room = ROOM_ID;
  tTelemetry = "subahtak/" + room + "/telemetry";
  tCommand = "subahtak/" + room + "/command";
  tShadowGet = "$aws/things/" + thing + "/shadow/get";
  tShadowGetAccepted = tShadowGet + "/accepted";
  tShadowUpdate = "$aws/things/" + thing + "/shadow/update";
  tShadowDelta = tShadowUpdate + "/delta";
  tJobs = "$aws/things/" + thing + "/jobs";
  tNotifyNext = tJobs + "/notify-next";
  tStartNext = tJobs + "/start-next";
  tStartNextAccepted = tStartNext + "/accepted";

  rootCa = new BearSSL::X509List(AWS_ROOT_CA);
  deviceCert = new BearSSL::X509List(DEVICE_CERT);
  deviceKey = new BearSSL::PrivateKey(DEVICE_KEY);
  net.setTrustAnchors(rootCa);
  net.setClientRSACert(deviceCert, deviceKey);
  mqtt.setServer(IOT_ENDPOINT, 8883);
  mqtt.setBufferSize(4096); // a 'say' command carries an audio link
  mqtt.setKeepAlive(60);
  mqtt.setCallback(onMessage);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  configTime(0, 0, "pool.ntp.org", "time.google.com");
}

void loop() {
  pollMega();
  static bool wasOnline = false;
  bool online = WiFi.status() == WL_CONNECTED;
  if (online != wasOnline) LOG(online ? "Wi-Fi up, %s\n" : "Wi-Fi down%s\n", online ? WiFi.localIP().toString().c_str() : "");
  wasOnline = online;
  if (!online || !timeSet()) return; // the Mega carries on by itself
  if (!mqtt.connected()) return connectCloud();
  mqtt.loop();
}
