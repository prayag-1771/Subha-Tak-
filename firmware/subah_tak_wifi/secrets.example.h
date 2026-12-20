// What secrets.h looks like. Do not fill this in by hand: run
//   node scripts/provision-box.mjs --profile <aws-profile> --room <room id> --wifi-ssid <name>
// (the Wi-Fi password from the WIFI_PASSWORD environment variable), which writes secrets.h beside this file
// with the box's own certificate and key. secrets.h is in .gitignore and must never be committed.
#pragma once

#define WIFI_SSID "your-wifi-name"
#define WIFI_PASSWORD "your-wifi-password"
#define IOT_ENDPOINT "xxxxxxxxxxxxxx-ats.iot.us-east-1.amazonaws.com"
#define THING_NAME "subahtak-<room>"
#define ROOM_ID "<room>"

static const char AWS_ROOT_CA[] PROGMEM = R"PEM(
-----BEGIN CERTIFICATE-----
Amazon Root CA 1
-----END CERTIFICATE-----
)PEM";

static const char DEVICE_CERT[] PROGMEM = R"PEM(
-----BEGIN CERTIFICATE-----
this box's certificate
-----END CERTIFICATE-----
)PEM";

static const char DEVICE_KEY[] PROGMEM = R"PEM(
-----BEGIN RSA PRIVATE KEY-----
this box's private key
-----END RSA PRIVATE KEY-----
)PEM";
