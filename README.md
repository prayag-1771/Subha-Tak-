# Subah Tak · सुबह तक

**A weather forecast for your bedroom tonight, so your family makes it to morning.**

Every winter in North India, families warm closed bedrooms with an LPG gas heater or a coal angithi, often because the power goes out at night. The room slowly fills with gas no one can see or smell, and whole families do not wake up (an AIIMS New Delhi study found 95% of fatal carbon monoxide cases happen in winter). Alarms only go off once the air is already poisonous, when people are too drowsy to get up.

Subah Tak warns **before** anyone sleeps:

1. **At bedtime** a small sensor box learns how fast the room is filling and how fast it breathes, and forecasts when the air will cross the danger line ("about 2:10 AM").
2. **Before sleep** it says so in Hindi and tells the family what to change: open the window a little, or take the heater out.
3. **If the warning is ignored** and the air turns bad at night, it sounds the alarm in the room, switches on the exhaust fan, and messages the family, then a neighbour, on Telegram until someone responds and the air is clean again.

## Who it is for

A son or daughter in a city whose parents live in a small town, village or the hills, where night power cuts mean a gas heater or an angithi in a closed bedroom. They link the room on Telegram; their parents just hear a Hindi voice at bedtime.

## How the forecast works

A closed room with a steady heater fills along one curve, `C(t) = A + B·e^(−k·t)`: `k` is how fast the room swaps its air with outside, `A` is where it settles if nothing changes. Subah Tak fits that curve to the first minutes of readings and reports when it crosses the danger line as a time window, not a falsely exact minute. Once it has learned a room's breathing rate (from one night or one test run), the bedtime forecast tightens from a three-hour window to about one hour. Engine and tests: [`core/src/forecast.ts`](core/src/forecast.ts), [`core/test/forecast.test.ts`](core/test/forecast.test.ts).

**Fixed rules make every safety decision.** The danger line, the forecast and the alert chain are plain code. An AI model may only reword the friendly bedtime sentence, and its answer is discarded unless the time and the instruction survive unchanged.

## The site

| Page | What you can do there |
|---|---|
| **Live room** `/` | The demo room running through the real AWS pipeline at 20× speed: the dial, tonight's forecast, the alert chain as it climbs, the family's Telegram, what AWS is doing right now, tonight's morning report, every sensor, past alerts. A 60-second guided tour walks through it. |
| **Play a night** `/night` | A whole night in about a minute, four ways: the warning ignored, the warning heard, the Wi-Fi down all night, a safe room. The same room model, forecast and alert rules as the cloud, run in the browser; it stops on each moment and reads every message aloud in Hindi. |
| **Plan tonight** `/plan` | Describe a room and a heater; the night plays forward and shows the one change that keeps it safe. Plans are shareable links. |
| **Neighbourhood** `/street` | Sixteen sample homes, each night played twice: with nobody watching, and with Subah Tak. |
| **How it works** `/system` | The AWS map, lit up by each reading as it travels, with what each service does. |
| **The box** `/box` | The hardware, its pins, what its screen says, how it talks to AWS and what it does offline. |
| **Safety** `/safety` | What to do right now, in Hindi and English, with India's emergency numbers. |
| **Room phone** `/room/demo` | The phone by the bed: the forecast in big type, the Hindi voice, and the full-screen alarm with one button to answer it. |
| **Family page** `/family/<room>` | The same live view for one family's room, plus forecast-against-reality results. |

## Proof, not promises

- **Forecast vs reality.** A test run locks the first bedtime forecast, then records when the box really crosses the danger line. The family page lists every run: forecast, actual, error, and how much warning it gave.
- **Sensor vs reference.** The dust sensor is checked next to a reference monitor (the nearest government station or a calibrated meter) and the difference is shown.
- **Every number is labelled** measured, estimate or learned.
- **No risky parts.** The kit's ozone relays are held off in firmware; Subah Tak only switches an exhaust fan.
- **Works offline.** If the internet drops, the box still switches the fan on by itself and shows a warning when its own readings cross the danger line.

## On AWS

```
 room box (Arduino) ─USB─ bridge ─MQTT/TLS─► AWS IoT Core ◄── simulated room (Lambda, same topic)
                                               │ rule
                                               ▼
                         Lambda ingest: Smoke-Gas Index + bedtime forecast ─► DynamoDB
                                               │ EventBridge (BedtimeWarning · ForecastSafe · AirDangerous)
                                               ▼
          Step Functions: bedtime flow ─► Polly (Hindi voice) · Bedrock (friendly wording, optional) · Telegram
          Step Functions: night alert chain ─► alarm + fan (IoT command) → family → neighbour → watch until clear
                                               │
                 web pages on Amplify ◄── API Gateway ◄── Lambda api        CloudWatch alarms · dashboard · Budgets
```

One command deploys everything: `node scripts/deploy.mjs --profile <aws-profile> --alert-email you@example.com`. Telegram: `node scripts/telegram.mjs --token <token from @BotFather>`. Record the replay's Hindi lines with Polly: `node scripts/voices.mjs --profile <aws-profile>`. Remove it all: `node scripts/teardown.mjs --profile <aws-profile> --yes`.

## Layout

| Folder | What is in it |
|---|---|
| `core/` | Forecast engine, Smoke-Gas Index, simulated room, Hindi and English messages, tests |
| `infra/` | AWS CDK stack and the Lambda functions |
| `web/` | The site above (React, Vite, Tailwind). `web/src/replay.ts` is the in-browser night: the core room model and forecast plus the ingest Lambda's rules and the alert chain's waits |
| `firmware/` | Arduino Mega sketch for the room box |
| `bridge/` | Laptop bridge: USB serial ⇄ AWS IoT Core |
| `scripts/` | Deploy, Telegram setup, web publish, teardown |

## The room box

Arduino Mega 2560 with a DHT11 (D8), MQ-2 (A0) and MQ-135 (A1) read from their analog outputs, a PMS7003 dust sensor (D11/D12), a 16×2 LCD and a relay for the exhaust fan (D26, active-low). Flash `firmware/subah_tak_box`, then run the bridge: `cd bridge && npm install && node bridge.mjs --port COM5`.

## Honest limits

- The Smoke-Gas Index compares each low-cost sensor with the room's own clean air. It estimates how much combustion gas and smoke have built up; **it does not measure carbon monoxide, and Subah Tak is not a certified CO alarm**. A product version adds an electrochemical CO sensor.
- Our tests use incense smoke in a sealed box as a safe stand-in for a heater in a room. We never burn a heater or angithi indoors to test.
- The automatic fan only helps where the room has an exhaust fan; elsewhere the alarm and the people do the work.

## Credits

Subah Tak grows out of what our team learned building **BreatheIQ** for Environmental Hacks in October 2026 ([github.com/prayag-1771/BreatheIQ](https://github.com/prayag-1771/BreatheIQ)): reading a closed space's air with the same sensor kit, acting on it automatically, and deploying the whole stack on AWS from one command. Subah Tak is a new product for a different problem, and its code is written for it during Winter Hacks.
