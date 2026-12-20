// Subah Tak room box: Arduino Mega 2560
//
// Reads the room every 2 s and prints one JSON line at 115200 baud on two ports: USB serial for the laptop
// bridge, and Serial1 (TX1 18 / RX1 19) for the ESP8266 that talks to AWS IoT Core over Wi-Fi by itself
// (firmware/subah_tak_wifi). Takes commands back on either:
//   F1 / F0        exhaust fan on / off (from the cloud alert chain)
//   L<text>        second LCD line (the forecast or alert, max 16 characters)
//   O<on>,<off>    the room's oxygen line, in exhaust units (the Smoke-Gas Index scale, smoke and gas only)
//   D<line>        the box's own danger line: 100, or 80 where a baby or an elderly person sleeps (kept in EEPROM)
//
// Works without the internet too: the box keeps its own clean-air baseline and, if the air crosses
// the danger line while no command arrives, switches the fan on by itself and shows a warning.
// The kit has no oxygen sensor, but the heater's share of the oxygen used rises and falls with its
// exhaust, so the cloud works out tonight's exhaust level at which the oxygen could reach 18% and
// sends it down (O). The box holds it and, at that level, runs the fan by itself too, until the
// exhaust is back under the level at which the oxygen is above 19.5% (the second number).
//
// Wiring (unchanged kit): DHT11 D8 · MQ-2 AO→A0 · MQ-135 AO→A1 (move each jumper from DO to AO)
// PMS7003 TX→D11, RX←D12 · LCD RS,EN,D4..D7 = 2,3,4,5,6,7 · relays active-low: fan D26,
// ozone D53 and D51 (held OFF: Subah Tak never runs ozone generators).

#include <SoftwareSerial.h>
#include <LiquidCrystal.h>
#include <DHT.h>
#include <EEPROM.h>

const uint8_t PIN_DHT = 8, PIN_GAS = A0, PIN_AIR = A1, PIN_FAN = 26, PIN_OZONE_1 = 53, PIN_OZONE_2 = 51;
const unsigned long PERIOD_MS = 2000, WARMUP_MS = 120000UL;

DHT dht(PIN_DHT, DHT11);
SoftwareSerial pms(11, 12);
LiquidCrystal lcd(2, 3, 4, 5, 6, 7);

struct Pm { uint16_t pm1, pm25, pm10; bool fresh; } pm = {0, 0, 0, false};

// local safety net: same lines as the cloud's Smoke-Gas Index
const float LINE_PM25 = 250.0, LINE_GAS = 2.5, LINE_AIR = 2.0;
float baseGas = 0, baseAir = 0, basePm = 0;
uint16_t baseCount = 0;
bool cloudFan = false, localDanger = false, oxyDanger = false;
float oxyOn = 0, oxyOff = 0; // the oxygen line from the cloud; 0 until it sends one
float dangerLine = 100;      // on the index scale; 80 in a sensitive room
const int EEPROM_MARK = 0, EEPROM_LINE = 1; // a marker first, so a byte some older sketch left there is not taken for a line
unsigned long lastSend = 0, clearSince = 0, oxyClearSince = 0;
char line2[17] = "Subah Tak";

// PMS7003 frame: 0x42 0x4D, length (28), 13 data words, checksum; the "atmospheric" PM values are words 4..6
bool readPms() {
  static uint8_t buf[32];
  static uint8_t n = 0;
  while (pms.available()) {
    uint8_t b = pms.read();
    if (n == 0 && b != 0x42) continue;
    if (n == 1 && b != 0x4D) { n = 0; continue; }
    buf[n++] = b;
    if (n == 32) {
      n = 0;
      uint16_t sum = 0;
      for (uint8_t i = 0; i < 30; i++) sum += buf[i];
      if (sum != ((buf[30] << 8) | buf[31])) continue;
      pm.pm1 = (buf[10] << 8) | buf[11];
      pm.pm25 = (buf[12] << 8) | buf[13];
      pm.pm10 = (buf[14] << 8) | buf[15];
      pm.fresh = true;
      return true;
    }
  }
  return false;
}

int averaged(uint8_t pin) {
  long s = 0;
  for (uint8_t i = 0; i < 16; i++) { s += analogRead(pin); delay(2); }
  return s / 16;
}

// how far an MQ sensor's resistance fell since clean air (baseline / now), as in core/src/risk.ts
float mqRise(int adc, float base) {
  if (base <= 0) return 1;
  float a = constrain(adc, 1, 1022), b = constrain(base, 1, 1022);
  return (1023.0 / b - 1.0) / (1023.0 / a - 1.0);
}

void setFan() {
  bool on = cloudFan || localDanger || oxyDanger;
  digitalWrite(PIN_FAN, on ? LOW : HIGH);
}

void handleCommand(String cmd) {
  cmd.trim();
  if (cmd == "F1") cloudFan = true;
  else if (cmd == "F0") cloudFan = false;
  else if (cmd.startsWith("L")) {
    cmd.substring(1, 17).toCharArray(line2, sizeof(line2));
  } else if (cmd.startsWith("O")) {
    int comma = cmd.indexOf(',');
    oxyOn = (comma > 0 ? cmd.substring(1, comma) : cmd.substring(1)).toFloat();
    oxyOff = comma > 0 ? cmd.substring(comma + 1).toFloat() : oxyOn / 2;
  } else if (cmd.startsWith("D")) {
    float line = cmd.substring(1).toFloat();
    if (line >= 50 && line <= 100) {
      dangerLine = line;
      // a power cut with no internet must not lose a baby's room's line
      EEPROM.update(EEPROM_MARK, 'S');
      EEPROM.update(EEPROM_LINE, (uint8_t)line);
    }
  }
  setFan();
}

// one JSON line: the same on USB (the bridge) and on Serial1 (the ESP8266)
void printReading(Print &out, int gas, int air, float t, float h) {
  out.print(F("{\"pm1\":")); out.print(pm.pm1);
  out.print(F(",\"pm25\":")); out.print(pm.pm25);
  out.print(F(",\"pm10\":")); out.print(pm.pm10);
  out.print(F(",\"gas\":")); out.print(gas);
  out.print(F(",\"air\":")); out.print(air);
  out.print(F(",\"temp\":")); out.print(isnan(t) ? -99 : t, 1);
  out.print(F(",\"rh\":")); out.print(isnan(h) ? -1 : h, 0);
  out.print(F(",\"fan\":")); out.print((cloudFan || localDanger || oxyDanger) ? 1 : 0);
  out.print(F(",\"localDanger\":")); out.print(localDanger ? 1 : 0);
  out.print(F(",\"oxyDanger\":")); out.print(oxyDanger ? 1 : 0);
  out.print(F(",\"oxyLine\":")); out.print(oxyOn, 0);
  out.print(F(",\"line\":")); out.print(dangerLine, 0);
  out.print(F(",\"warm\":")); out.print(baseCount >= 30 ? 1 : 0);
  out.println(F("}"));
}

void setup() {
  const uint8_t relays[] = {PIN_FAN, PIN_OZONE_1, PIN_OZONE_2};
  for (uint8_t i = 0; i < 3; i++) { pinMode(relays[i], OUTPUT); digitalWrite(relays[i], HIGH); } // all off
  Serial.begin(115200);
  Serial1.begin(115200); // the ESP8266, if fitted
  uint8_t saved = EEPROM.read(EEPROM_LINE);
  if (EEPROM.read(EEPROM_MARK) == 'S' && saved >= 50 && saved <= 100) dangerLine = saved;
  pms.begin(9600);
  dht.begin();
  lcd.begin(16, 2);
  lcd.print("Subah Tak");
  lcd.setCursor(0, 1);
  lcd.print("Garam ho raha...");
}

void loop() {
  readPms();
  if (Serial.available()) handleCommand(Serial.readStringUntil('\n'));
  if (Serial1.available()) handleCommand(Serial1.readStringUntil('\n'));
  if (millis() - lastSend < PERIOD_MS) return;
  lastSend = millis();

  int gas = averaged(PIN_GAS), air = averaged(PIN_AIR);
  float t = dht.readTemperature(), h = dht.readHumidity();

  // clean-air baseline: running mean of the first readings after the MQ heaters warm up
  if (millis() > WARMUP_MS && baseCount < 30 && pm.fresh) {
    baseCount++;
    baseGas += (gas - baseGas) / baseCount;
    baseAir += (air - baseAir) / baseCount;
    basePm += (pm.pm25 - basePm) / baseCount;
  }
  if (baseCount >= 30) {
    float level = max(max((pm.pm25 - basePm) / LINE_PM25, (mqRise(gas, baseGas) - 1) / (LINE_GAS - 1)), (mqRise(air, baseAir) - 1) / (LINE_AIR - 1));
    if (level * 100.0 >= dangerLine) { localDanger = true; clearSince = 0; }
    else if (localDanger && level * 100.0 < dangerLine / 2) {
      if (!clearSince) clearSince = millis();
      if (millis() - clearSince > 120000UL) localDanger = false;
    }
    // the heater's exhaust on the index scale: smoke and combustible gas, not the stale-air sensor
    float exhaust = 100.0 * max(max((pm.pm25 - basePm) / LINE_PM25, (mqRise(gas, baseGas) - 1) / (LINE_GAS - 1)), 0.0f);
    if (oxyOn > 0 && exhaust >= oxyOn) { oxyDanger = true; oxyClearSince = 0; }
    else if (oxyDanger && exhaust < oxyOff) {
      if (!oxyClearSince) oxyClearSince = millis();
      if (millis() - oxyClearSince > 120000UL) oxyDanger = false;
    } else oxyClearSince = 0;
  }
  setFan();

  printReading(Serial, gas, air, t, h);
  printReading(Serial1, gas, air, t, h);

  // the top line takes turns: PM2.5, then the DHT11's temperature and humidity (skipped when its read failed)
  static bool climate = false;
  climate = !climate && !isnan(t) && !isnan(h);
  lcd.clear();
  if (climate) {
    lcd.print(t, 0); lcd.print((char)223); lcd.print(F("C ")); // 223: the degree sign in the HD44780's character set
    lcd.print(h, 0); lcd.print('%');
  } else {
    lcd.print(F("PM2.5 ")); lcd.print(pm.pm25);
  }
  lcd.print((cloudFan || localDanger || oxyDanger) ? F(" FAN") : F(""));
  lcd.setCursor(0, 1);
  if (localDanger) lcd.print(F("KHATRA! KHIDKI!"));
  else if (oxyDanger) lcd.print(F("O2 KAM! KHIDKI!"));
  else if (baseCount < 30) lcd.print(F("Garam ho raha..."));
  else lcd.print(line2);
}
