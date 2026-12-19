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

A closed room with a steady heater fills along one curve, `C(t) = A + B·e^(−k·t)`: `k` is how fast the room swaps its air with outside, `A` is where it settles if nothing changes. Subah Tak fits that curve to the first minutes of readings and reports when it crosses the danger line as a time window, not a falsely exact minute. Once it has learned a room's breathing rate (from one night or one test run), the window narrows. Engine and tests: [`core/src/forecast.ts`](core/src/forecast.ts), [`core/test/forecast.test.ts`](core/test/forecast.test.ts).

**How accurate is it?** The Accuracy page tests the forecast on 200 simulated nights in the browser, each with its own heater, room, window, door and sleepers, plus things the forecast is not told about (a door opened for a while, an LPG cylinder running low, a breathing rate learned on a different night). With the page's default seed: the bedtime warning came before the line on **all 62 nights that crossed it**, a median **4 h 17 min** ahead; the real crossing fell inside the forecast window on **61 of 62**; the single "about 2 AM" time was off by a median **1 h 12 min**. The window is honest and wide: a median **5 h 22 min** (4 h 56 min for a learned room, 6 h 42 min on a first night). On **4 of the 62**, a warned room was later told "safe after all" before it crossed; the alarm still rang at the line. These are simulated nights from the same simple room model, not measurements; the real box's runs are listed beside them as they are recorded.

**A line for the most vulnerable.** Where a baby or an elderly person sleeps, the danger line is 80 instead of 100, so the bedtime warning comes earlier and the alarm sooner.

**Fixed rules make every safety decision.** The danger line, the forecast and the alert chain are plain code. An AI model may only reword the friendly bedtime sentence, and its answer is discarded unless the time and the instruction survive unchanged.

## The site

Every page can be read in Hindi or English (the switch in the top bar, or `?lang=hi`). Press `?` on a desktop for keyboard shortcuts.

| Page | What you can do there |
|---|---|
| **Live room** `/` | The demo room running through the real AWS pipeline at 20× speed: the dial, tonight's forecast, the alert chain as it climbs, the family's Telegram, what AWS is doing right now, tonight's morning report, every sensor, past alerts. A 60-second guided tour walks through it. **Demo controls** (`P`, or keys `1`–`4` for a scene) set the room in one tap, mark it as a baby's or an elder's room, and, with the team's PIN, change the speed, pause, or end the night and start the next one. |
| **Play a night** `/night` | A whole night in about a minute, four ways: the warning ignored, the warning heard, the Wi-Fi down all night, a safe room. The same room model, forecast and alert rules as the cloud, run in the browser; it stops on each moment and reads every message aloud in Hindi. |
| **Plan tonight** `/plan` | Describe a room and a heater; the night plays forward and shows the one change that keeps it safe. Plans are shareable links. |
| **Neighbourhood** `/street` | Sixteen sample homes, each night played twice: with nobody watching, and with Subah Tak. |
| **Accuracy** `/accuracy` | The forecast tested on 200 simulated nights in your browser: how often it warned in time, how often reality fell inside the window, where it went wrong, and a learned room against a first night. Run 200 new nights with one button. |
| **How it works** `/system` | The AWS map, lit up by each reading as it travels, with what each service does. |
| **The box** `/box` | The hardware, its pins, what its screen says, how it talks to AWS and what it does offline. **Plug the real box in by USB** (Chrome or Edge, Web Serial) and the page reads it live, learns the room's clean air, runs the same index and forecast as the cloud, and switches its fan or writes on its screen. |
| **Safety** `/safety` | What to do right now, in Hindi and English, with India's emergency numbers. |
| **Room phone** `/room/demo` | The phone by the bed: the forecast in big type, the Hindi voice, and the full-screen alarm with one button to answer it. Once the voice is on, the screen stays awake and dims to a black night screen that lights up for a warning. It installs to the home screen as an app, warns when the phone is not charging, and still opens with no internet. |
| **Family page** `/family/<room>` | The same live view for one family's room, plus forecast-against-reality results. |

## Proof, not promises

- **Tested on 200 nights.** The Accuracy page runs the forecast and the cloud's own warning rules on 200 varied nights and shows every miss. It found a real bug: a warned room could be told "safe after all" while it was still slowly filling. The cloud now waits until the forecast settles well under the line and the air has stopped climbing.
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

One command deploys everything: `node scripts/deploy.mjs --profile <aws-profile> --alert-email you@example.com`. Telegram: `node scripts/telegram.mjs --token <token from @BotFather>`. Record the replay's lines with Polly, in Hindi and English: `node scripts/voices.mjs --profile <aws-profile>`. Remove it all: `node scripts/teardown.mjs --profile <aws-profile> --yes`.

## Layout

| Folder | What is in it |
|---|---|
| `core/` | Forecast engine, Smoke-Gas Index, simulated room, Hindi and English messages, tests |
| `infra/` | AWS CDK stack and the Lambda functions |
| `web/` | The site above (React, Vite, Tailwind). `web/src/replay.ts` is the in-browser night: the core room model and forecast plus the ingest Lambda's rules and the alert chain's waits. `web/src/accuracy.ts` is the 200-night test, `web/src/serial.ts` the USB connection to the box, `web/src/lang.ts` the Hindi/English switch |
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
