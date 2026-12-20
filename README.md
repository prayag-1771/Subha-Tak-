# Subah Tak · सुबह तक

**A weather forecast for your bedroom tonight, so your family makes it to morning.**

Every winter in North India, families warm closed bedrooms with an LPG gas heater or a coal angithi, often because the power goes out at night. The room slowly fills with gas no one can see or smell, and whole families do not wake up: in a 15-year AIIMS New Delhi study, 53 of 56 fatal carbon monoxide cases happened in winter. An alarm can only answer gas that is already in the room, and, in that study's words, people who are asleep "may be unable to detect its presence". Subah Tak speaks at bedtime, while opening a window is still easy.

Subah Tak warns **before** anyone sleeps:

1. **At bedtime** a small sensor box learns how fast the room is filling and how fast it breathes, and forecasts when the air will cross the danger line ("about 2:10 AM"), and when the oxygen could fall to 18%, whichever comes first.
2. **Before sleep** it says so in Hindi and tells the family what to change: open the window a little, or take the heater out.
3. **If the warning is ignored** and the air turns bad at night, it sounds the alarm in the room, switches on the exhaust fan, and messages the family, then a neighbour, on Telegram until someone responds and the air is clean again.

## Who it is for

A son or daughter in a city whose parents live in a small town, village or the hills, where night power cuts mean a gas heater or an angithi in a closed bedroom. They link the room on Telegram; their parents just hear a Hindi voice at bedtime.

## How the forecast works

A closed room with a steady heater fills along one curve, `C(t) = A + B·e^(−k·t)`: `k` is how fast the room swaps its air with outside, `A` is where it settles if nothing changes. Subah Tak fits that curve to the first minutes of readings and reports when it crosses the danger line as a time window, not a falsely exact minute. Once it has learned a room's breathing rate (from one night or one test run), the window narrows. Engine and tests: [`core/src/forecast.ts`](core/src/forecast.ts), [`core/test/forecast.test.ts`](core/test/forecast.test.ts).

**How accurate is it?** The Accuracy page tests the forecast on 200 simulated nights in the browser, each with its own heater, room, window, door and sleepers and a heater knob turned anywhere from low to high, plus things the forecast is not told about (a door opened for a while, an LPG cylinder running low, a breathing rate learned on a different night). Each room is built like a real one, brick, tin roof or mud, with its own windows, roshandan and door gap, so it leaks air the way such rooms do (see below). With the page's default seed: the bedtime warning came before the line on **all 23 nights that crossed it**, a median **3 h 27 min** ahead; the real crossing fell inside the forecast window on **20 of 23**; the single "about 2 AM" time was off by a median **46 min**. The window is honest and wide: a median **4 h 52 min**. No warned room was told "safe after all" before it crossed. These are simulated nights from the same simple room model, not measurements; the real box's runs are listed beside them as they are recorded.

## The oxygen, without an oxygen sensor

A flame in a shut room also uses up the room's oxygen, and in the test it is the danger that comes first. The kit has no oxygen sensor, so Subah Tak works it out:

- A heater uses about **0.2 m³ of oxygen for every kWh** of heat (an LPG heater 1.4–2.8 kW, an angithi 1.5–3 kW), and each sleeper about **15 litres an hour**.
- The leaks bring it back at the room's air-change rate, which the shape of tonight's curve gives away even from uncalibrated sensors: the same `k` as above, fitted to the whole night's build-up of the heater's exhaust (smoke and combustible gas; not the stale-air sensor, which breath moves too).
- **18%** is where gas codes require an unvented heater's oxygen cut-off to put the flame out (IFGC); under **19.5%** air counts as oxygen-deficient (OSHA).

The box cannot see how far the knob is turned, so the estimate runs for the low, typical and high setting together. The warning names the **earliest** time, with the heater on high, and the alarm goes once the oxygen could be at 18% on high. "Safe" needs the oxygen to settle above 19.5% as well as the air under its line. When the exhaust starts to fall (a window opened, the heater out), the heater's share of the shortfall follows it down; after a gap in the readings it is rescaled to the exhaust seen now. Code and tests: [`core/src/oxygen.ts`](core/src/oxygen.ts), [`core/test/oxygen.test.ts`](core/test/oxygen.test.ts).

**The box keeps an oxygen line too.** In a well-mixed room the heater's share of the oxygen used and its exhaust rise and fall together. So while it is online, the cloud turns its own alarm into a level of the exhaust and hands it to the box (`O<on>,<off>`); the box runs the fan at that level by itself, online or not, as it does at its own air line of 100. Its readings carry the flags, so when the box has had to act, the cloud starts the night alert chain too: the fan is the first answer and people the second. In the "Wi-Fi drops" night the box reaches that line five times and runs the fan for 96 minutes on its own; the oxygen's lowest is 18.5%, where the same room with nothing watching falls to 13.8%.

**How accurate is the oxygen?** On the same 200 nights the oxygen really fell to 18% on **44**. The warning came before it on **all 44**, a median **3 h 25 min** ahead, and the time it named was **never late** (a median 1 h 14 min early; the typical setting's time would have been more than 30 minutes late on 15 of them, which is why the warning names the earliest). While the heater burned, the estimate for its usual setting was a median **0.18 percentage points** from the room model's true oxygen. The alarm sounded on **all 44**, a median 43 min before the true 18%, and once more than 10 minutes late; it also sounded on 18 nights that never got there, at a true oxygen of 18.9% (median) and at most 19.7%. On every night where any danger came, the oxygen reached 18% first, a median 1 h 8 min before the air crossed its line; on 21 the air never crossed at all, and on 33 only the oxygen ever raised a warning. The price is caution: the oxygen warning also came on 67 nights where it never reached 18%, and on 40 of those it still fell under 19.5%.

## How leaky is the room? SageMaker learns it from the description

No bedroom is airtight. Air seeps in through window frames, a roshandan, the gap under a door and the walls themselves, faster on a cold windy night. Subah Tak uses the standard infiltration model (the LBL model in ASHRAE's handbook): a leakage area from how the room is built, driven by the indoor–outdoor temperature difference and the wind. In the test's rooms a shut room changes its air a median **0.49 times an hour**, and nine rooms in ten between 0.2 and 1.5. Code and tests: [`core/src/leak.ts`](core/src/leak.ts), [`core/test/leak.test.ts`](core/test/leak.test.ts).

The box learns its own room's rate from about 40 minutes of curve. Before that, on a first night, or for a family with no box at all, the rate is a guess. So a model on **Amazon SageMaker** answers it from six questions a family can answer: brick, tin roof or mud; how many windows and what frames; a roshandan and whether it is stuffed; a gap under the door; ground or upper floor.

- **Trained on 17,640 simulated rooms**, each played through a shut night and labelled with the rate learned from its curve, the same way a box learns it. XGBoost on the log of the rate, served from a **serverless endpoint** (`POST /air`): 334 ms a room once warm, nothing paid while idle.
- **On 2,649 rooms it never saw**, its rate was a median **27%** off (54% of rooms within ±30%). Every room assumed airtight: 80% off. The fixed leakage rules: 28%. On simulated rooms the model is no better than the rules it learned from; its point is that real rooms, measured by their own boxes, join the next training (`scripts/train-air.mjs` reads them from DynamoDB and weights them five times), which fixed rules cannot do.
- **On the 108 first nights** of the 200-night test, told SageMaker's rate for the room: the oxygen warning came a median **7 min** after the heater went on instead of 50, a median **3 h 49 min** ahead of the true 18% instead of 3 h 4 min, and in time on all 26 nights it fell that far, with or without. The cost is more warnings the night did not need: 52 instead of 24. A description is for the room shut, so after an hour tonight's curve checks it: if the exhaust has nearly stopped rising when a room at that rate would still be filling (a window open a crack, the door ajar), the rate the curve implies is used instead. That check took the unneeded oxygen alarms on these 200 nights from 23 to 18, and the highest true oxygen at one of them from 20.6% to 19.7%.
- **Trained here, served by SageMaker.** This new AWS account has no SageMaker training quota yet (an increase is requested), so `node scripts/train-air.mjs --profile <aws-profile>` falls back to training on this computer with the same XGBoost 1.7 as SageMaker's built-in container, uploads the model to S3 and deploys the endpoint. Once the quota is granted the same command trains on SageMaker.

**A line for the most vulnerable.** Where a baby or an elderly person sleeps, the danger line is 80 instead of 100, so the bedtime warning comes earlier and the alarm sooner.

**Fixed rules make every safety decision.** The danger line, the forecast and the alert chain are plain code. An AI model may only reword the friendly bedtime sentence, and its answer is discarded unless the time and the instruction survive unchanged.

## The site

Every page can be read in Hindi or English (the switch in the top bar, or `?lang=hi`). Press `?` on a desktop for keyboard shortcuts.

| Page | What you can do there |
|---|---|
| **Live room** `/` | The demo room running through the real AWS pipeline at 20× speed: the dial, tonight's forecast, the alert chain as it climbs, the family's Telegram, what AWS is doing right now, tonight's morning report, every sensor, past alerts. A 60-second guided tour walks through it. **Demo controls** (`P`, or keys `1`–`4` for a scene) set the room in one tap, mark it as a baby's or an elder's room, and, with the team's PIN, change the speed, pause, or end the night and start the next one. |
| **Play a night** `/night` | A whole night in about a minute, four ways: the warning ignored (the box switches the fan on, the siren and the Hindi voice, the family, the neighbour, the all-clear and the fan off), the warning heard, the Wi-Fi down all night, a safe room. The same room model, forecast and alert rules as the cloud, run in the browser; it stops on each moment and reads every message aloud in Hindi. |
| **Plan tonight** `/plan` | Describe a room and a heater; the night plays forward, air and oxygen, and shows the one change that keeps it safe on both. Say how the room is built (walls, windows, roshandan, door gap, floor) and SageMaker estimates how fast it changes its air; the night then plays at that rate. Plans are shareable links. |
| **Neighbourhood** `/street` | Sixteen sample homes, each night played twice: with nobody watching, and with Subah Tak. |
| **Accuracy** `/accuracy` | The forecast tested on 200 simulated nights in your browser: how often it warned in time for the oxygen and for the air, how far off the times were, the alarms it did not need, where it went wrong, a learned room against a first night, and what SageMaker's estimate of a room's air changes on a first night. Run 200 new nights with one button. |
| **How it works** `/system` | The AWS map, lit up by each reading as it travels, with what each service does. |
| **The box** `/box` | The hardware, its pins, what its screen says, how it talks to AWS and what it does offline. **Plug the real box in by USB** (Chrome or Edge, Web Serial) and the page reads it live, learns the room's clean air, runs the same index and forecast as the cloud, and switches its fan or writes on its screen. The two ways a box reaches AWS (the laptop bridge, or its own ESP8266 on Wi-Fi), and any box's shadow, live: what the cloud wants it to hold against what it holds. |
| **Bedtime call** `/call` | For a family with no box: the 9:30 PM phone call, in the browser. Pick up, answer five keypad questions (what burns, room size, window, how many sleep there, how the house is built), and hear tonight's forecast for that room in Hindi with the one change that keeps it safe. The neighbour's call from the alert chain beside it (1 going, 2 cannot), and tonight's scheduled check of every registered area's low. The same code as the Amazon Connect flow. |
| **Health workers** `/ward` | The ASHA or ward worker's cold night. Sign in (Amazon Cognito) and see tonight's coldest areas from the Open-Meteo forecast, and in each area the rooms most likely to reach the oxygen line before morning, on an Amazon Location map: which to visit, which to call at bedtime, which already have a box watching. Rooms described by how they are built get SageMaker's air estimate. A printable, shareable evening list. The rooms are sample households, never real ones. |
| **Ask** `/ask` | Questions about heaters, angithis, fresh air and what to do, in Hindi or English, answered only from nine short documents checked against NDMA, WHO, CDC, EPA and NHS guidance, with their sources. It refuses gas amounts, diagnosis and anything that keeps a heated room shut, and says so when the documents do not cover a question. |
| **Safety** `/safety` | What to do right now, in Hindi and English, with India's emergency numbers. |
| **Room phone** `/room/demo` | The phone by the bed: the forecast in big type, the Hindi voice, and the full-screen alarm with one button to answer it. Once the voice is on, the screen stays awake and dims to a black night screen that lights up for a warning. It installs to the home screen as an app, warns when the phone is not charging, and still opens with no internet. |
| **Family page** `/family/<room>` | The same live view for one family's room, plus forecast-against-reality results. |

## Proof, not promises

- **Tested on 200 nights.** The Accuracy page runs the forecast and the cloud's own warning rules on 200 varied nights and shows every miss. It found real bugs: a warned room could be told "safe after all" while it was still slowly filling (the cloud now waits until the forecast settles well under the line and the air has stopped climbing), and the oxygen warning named a time that came late on most nights (it now names the earliest).
- **Forecast vs reality.** A test run locks the first bedtime forecast, then records when the box really crosses the danger line. The family page lists every run: forecast, actual, error, and how much warning it gave.
- **Sensor vs reference.** The dust sensor is checked next to a reference monitor (the nearest government station or a calibrated meter) and the difference is shown.
- **Every number is labelled** measured, estimate or learned.
- **No risky parts.** The kit's ozone relays are held off in firmware; Subah Tak only switches an exhaust fan.
- **Works offline.** If the internet drops, the box still switches the fan on by itself and shows a warning when its own readings cross the danger line, or reach the oxygen line the cloud handed it.

## On AWS

```
 room box (Arduino) ─USB─ bridge ─MQTT/TLS─► AWS IoT Core ◄── simulated room (Lambda, same topic)
                                               │ rule
                                               ▼
             Lambda ingest: Smoke-Gas Index + bedtime forecast + oxygen estimate ─► DynamoDB
                                               │ IoT command: the box's oxygen line
                                               │ EventBridge (BedtimeWarning · ForecastSafe · AirDangerous)
                                               ▼
          Step Functions: bedtime flow ─► Polly (Hindi voice) · Bedrock (friendly wording, optional) · Telegram
          Step Functions: night alert chain ─► alarm + fan (IoT command) → family → neighbour → watch until clear
                                               │
                 web pages on Amplify ◄── API Gateway ◄── Lambda api ──► SageMaker serverless: room air model
                                                     CloudWatch alarms · dashboard · Budgets
```

The health worker's view is its own stack, **SubahTakWard**: a Cognito user pool with its sign-in page, an HTTP API with a JWT authorizer, a Lambda that ranks the rooms, a DynamoDB cache for the evening's weather and air estimates, and an Amazon Location map key that only serves tiles to the site's own address. Deploy it with `node scripts/deploy-ward.mjs --profile <aws-profile>`; the next web publish picks up its settings.

Families with no box are reached by phone in their own stack, **SubahTakPhone**: an EventBridge Scheduler run at 9:30 PM India time checks each registered area's overnight low (Open-Meteo); on a very cold night an **Amazon Connect** flow, written as code, calls each family, asks five keypad questions in Polly's Hindi voice, and a Lambda plays the night for the room they described (with SageMaker's air rate) and speaks the forecast. The night alert chain's neighbour step also hands the call to this stack: the key the neighbour presses goes back to Step Functions with the step's task token. Deploy it with `node scripts/deploy-phone.mjs --profile <aws-profile>` (`--no-connect` leaves Connect out); it claims no phone number and places no call. Our own deployment runs with `--no-connect`: the account is run by AISPL (AWS in India), and AISPL accounts cannot create Amazon Connect instances, so the scheduler, the dialler and the neighbour hookup are live while the two flows stay as tested code.

**Ask Subah Tak** is its own stack too, **SubahTakAsk**: an **Amazon Bedrock guardrail** (Standard tier, which reads Hindi) with denied topics for gas amounts and for keeping a room shut or defeating a heater's cut-off, content filters, prompt-attack detection and phone numbers masked; a Lambda behind a function URL with the documents and the Hindi/English search bundled in; and a DynamoDB rate limit per address and per day. The Lambda asks a Bedrock model to write the answer from the passages and screens it again; when no model can be called it answers with the passages' own words. Deploy: `cd infra && node build.mjs && npx cdk deploy SubahTakAsk --exclusively --outputs-file cdk-outputs-ask.json`.

One command deploys everything: `node scripts/deploy.mjs --profile <aws-profile> --alert-email you@example.com`. Telegram: `node scripts/telegram.mjs --token <token from @BotFather>`. Record the replay's lines with Polly, in Hindi and English: `node scripts/voices.mjs --profile <aws-profile>`. Train and deploy the room air model: `node scripts/train-air.mjs --profile <aws-profile>` (add `--python <path>` for the local fallback). Remove it all: `node scripts/teardown.mjs --profile <aws-profile> --yes`.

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

Arduino Mega 2560 with a DHT11 (D8), MQ-2 (A0) and MQ-135 (A1) read from their analog outputs, a PMS7003 dust sensor (D11/D12), a 16×2 LCD and a relay for the exhaust fan (D26, active-low). Flash `firmware/subah_tak_box`, then run the bridge: `cd bridge && npm install && node bridge.mjs --port COM5`. Commands on the same serial line: `F1`/`F0` the fan, `L<text>` the screen's second line, `O<on>,<off>` the oxygen line. Nothing on the site needs the box: the demo room, the replays, the planner and the tests all run on the same room model.

**On Wi-Fi, with no laptop.** An ESP8266 on the Mega's Serial1 (TX1 18 → 1k/2k divider → D7, D8 → RX1 19) runs `firmware/subah_tak_wifi` and connects straight to AWS IoT Core with the box's own certificate. Each box is a thing in the `subahtak-boxes` group under one least-privilege policy (the **SubahTakBox** stack): it can publish only its own room's readings and hear only its own commands. Whatever the cloud commands (fan, screen, oxygen line, danger line) it also writes into the thing's **Device Shadow**, so a box that was offline picks it up when it reconnects and reports back what it holds. **IoT Jobs** set a box's danger line to 80 for a baby's or an elder's room, or how often it sends a reading, one box or the whole group.

```
cd infra && node build.mjs && npx cdk deploy SubahTakBox --exclusively --outputs-file cdk-outputs-box.json
node scripts/provision-box.mjs --profile <aws-profile> --room <id>      # thing + certificate → .boxes/<id>/ and secrets.h
node scripts/virtual-box.mjs  --profile <aws-profile> --room <id>      # no hardware: the same certificate, a software Mega
node scripts/box-shadow.mjs   --profile <aws-profile> --room <id>      # what the cloud wants against what the box holds
node scripts/box-job.mjs      --profile <aws-profile> --room <id> --line 80 --wait
```

The virtual box connects exactly as the ESP8266 would, plays a room from the simulator through a software copy of the Mega's firmware, and answers the shadow and the jobs, so the whole Wi-Fi path runs without a board. The Wi-Fi firmware has not yet been flashed onto a real ESP8266.

## Honest limits

- The Smoke-Gas Index compares each low-cost sensor with the room's own clean air. It estimates how much combustion gas and smoke have built up; **it does not measure carbon monoxide, and Subah Tak is not a certified CO alarm**. A product version adds an electrochemical CO sensor.
- Our tests use incense smoke in a sealed box as a safe stand-in for a heater in a room. We never burn a heater or angithi indoors to test.
- **The oxygen is an estimate, never a measurement.** It rests on rough heater strengths, a well-mixed room and the air-change rate in the curve; the knob's setting is unknown, which is why the warning and the alarm go by the high setting. A product version would add an oxygen sensor beside the CO sensor.
- **The room's leakiness is an estimate too.** The leakage areas are typical values for each kind of window, roshandan and wall, not measured Indian homes, and the SageMaker model has so far learned only from simulated rooms. A real box's own curve replaces both after about 40 minutes.
- The automatic fan only helps where the room has an exhaust fan; elsewhere the alarm and the people do the work.
- **Ask Subah Tak answers in the documents' own words.** Our free-plan account cannot call Bedrock's text or embedding models (their on-demand quota is zero), so there is no knowledge base and no model-written answer; the search runs in the function and the guardrail still screens every question. If the quota opens, the same function starts writing short answers from the passages, checked again by the guardrail.
- **No real phone rings yet.** Amazon Connect cannot be created on our AISPL (AWS India) account, and a call also needs a phone number, which is a monthly cost and, for an Indian number, business papers; we have not claimed one. Until a number is attached and calls are switched on (`/subahtak/phone/calls`), each run only logs who it would have called, and the sample families' numbers are not real.
- **The health worker's rooms are samples.** The households, their positions and their heaters are made up and placed near each city's centre; the temperatures are tonight's real forecast. A real rollout would take its rooms from the worker's own survey, with the family's consent.

## Credits

Subah Tak grows out of what our team learned building **BreatheIQ** for Environmental Hacks in October 2026 ([github.com/prayag-1771/BreatheIQ](https://github.com/prayag-1771/BreatheIQ)): reading a closed space's air with the same sensor kit, acting on it automatically, and deploying the whole stack on AWS from one command. Subah Tak is a new product for a different problem, and its code is written for it during Winter Hacks.
