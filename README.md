<p align="center">
  <a href="https://main.d1lzu6jxaicne3.amplifyapp.com"><img src="docs/readme/banner.jpg" alt="Subah Tak · सुबह तक: a bedtime forecast for closed, heated rooms, so the family makes it to morning" width="100%"></a>
</p>

<p align="center">
  <a href="https://main.d1lzu6jxaicne3.amplifyapp.com"><b>Open the live site</b></a>
  &nbsp;·&nbsp;
  <a href="https://youtu.be/nfrpnjMEmWc"><b>Watch the 3-minute demo</b></a>
  &nbsp;·&nbsp;
  <a href="#how-it-runs-on-aws"><b>How it runs on AWS</b></a>
  &nbsp;·&nbsp;
  <a href="#run-it-yourself"><b>Run it yourself</b></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/WeMakeDevs_%C3%97_AWS-Winter_Hacks-ff8a3d?style=flat-square&labelColor=171614" alt="WeMakeDevs × AWS Winter Hacks">
  <img src="https://img.shields.io/badge/AWS_services-17-ff8a3d?style=flat-square&labelColor=171614" alt="17 AWS services">
  <img src="https://img.shields.io/badge/voice-Hindi_%2B_English-7cc9dc?style=flat-square&labelColor=171614" alt="Hindi and English">
  <img src="https://img.shields.io/badge/infra-AWS_CDK_%C2%B7_TypeScript-f4eee6?style=flat-square&labelColor=171614" alt="AWS CDK in TypeScript">
  <img src="https://img.shields.io/badge/hardware-optional-8fd6a3?style=flat-square&labelColor=171614" alt="Runs with or without the box">
</p>

<br>

Every winter in North India, families warm a shut bedroom with an **LPG gas heater** or a **coal angithi**, often because the power goes out at night. The room slowly fills with gas no one can see or smell, and loses its oxygen. Whole families do not wake up.

> [!IMPORTANT]
> In a 15-year AIIMS New Delhi study, **53 of 56** fatal carbon monoxide cases happened in winter, and people who are asleep "may be unable to detect its presence". ([J Family Med Prim Care 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11368315/))

An alarm can only answer gas that is already in the room. **Subah Tak** ("until morning") speaks **at bedtime**, while opening a window is still easy.

<table>
<tr>
<td width="33%" valign="top">

### 1 · Forecast
A small box on the wall learns how fast the room fills and how fast it breathes, estimates the oxygen, and names the hour the night turns dangerous: *"about 2:10 AM"*.

</td>
<td width="33%" valign="top">

### 2 · Warn
Before anyone sleeps, a **Hindi voice** says what to change: open the window a little, or take the heater out.

</td>
<td width="33%" valign="top">

### 3 · Wake
If the warning is ignored, the box turns the **exhaust fan** on by itself, the room phone sounds a **siren**, and Telegram wakes the **family**, then a **neighbour**, until the air is clean.

</td>
</tr>
</table>

**Who it is for:** a son or daughter in a city whose parents live in a small town, a village or the hills, where night power cuts mean a heater in a closed bedroom. They link the room on Telegram; their parents just hear a Hindi voice at bedtime. Families with no box get a **Hindi phone call** on the coldest nights, and **health workers** get a list of the homes to visit tonight.

<br>

## See a whole night

<p align="center">
  <a href="https://main.d1lzu6jxaicne3.amplifyapp.com/night"><img src="docs/readme/night.gif" alt="Play a night: the siren, the Hindi alarm on the room phone, the family's Telegram voice note and the neighbour" width="100%"></a>
  <br>
  <sub><a href="https://main.d1lzu6jxaicne3.amplifyapp.com/night"><b>Play a night</b></a> at 3× speed: the box turns the fan on, the room phone sounds the siren and speaks in Hindi, then the family gets a Telegram voice note and the neighbour is asked to knock.</sub>
</p>

<p align="center">
  <a href="https://youtu.be/nfrpnjMEmWc"><img src="docs/readme/video.jpg" alt="Watch the 3-minute demo video on YouTube" width="78%"></a>
</p>

<br>

## Everything you can try

No box needed: a simulated room streams through the same AWS pipeline around the clock, and every page reads in Hindi or English (the switch in the top bar, or `?lang=hi`).

<table>
<tr>
<td width="50%" valign="top">
<a href="https://main.d1lzu6jxaicne3.amplifyapp.com/"><img src="docs/readme/live.jpg" alt="Live room"></a>
<b><a href="https://main.d1lzu6jxaicne3.amplifyapp.com/">Live room</a></b><br>
<sub>The demo room through the real AWS pipeline at 20× speed: the dial, tonight's forecast, the alert chain as it climbs, the family's Telegram and a 60-second guided tour.</sub>
</td>
<td width="50%" valign="top">
<a href="https://main.d1lzu6jxaicne3.amplifyapp.com/street"><img src="docs/readme/street.jpg" alt="Neighbourhood"></a>
<b><a href="https://main.d1lzu6jxaicne3.amplifyapp.com/street">Neighbourhood</a></b><br>
<sub>Sixteen sample homes, one winter night, played twice: with nobody watching, and with Subah Tak.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://main.d1lzu6jxaicne3.amplifyapp.com/call"><img src="docs/readme/call.jpg" alt="Bedtime call"></a>
<b><a href="https://main.d1lzu6jxaicne3.amplifyapp.com/call">Bedtime call</a></b><br>
<sub>No box? The 9:30 PM Hindi call: five keypad questions about the room, then tonight's forecast and the one change that keeps it safe.</sub>
</td>
<td width="50%" valign="top">
<a href="https://main.d1lzu6jxaicne3.amplifyapp.com/ward"><img src="docs/readme/ward.jpg" alt="Health workers"></a>
<b><a href="https://main.d1lzu6jxaicne3.amplifyapp.com/ward">Health workers</a></b><br>
<sub>Tonight's coldest areas and the homes most likely to reach the oxygen line, on an Amazon Location map. Sign-in with Amazon Cognito.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://main.d1lzu6jxaicne3.amplifyapp.com/ask"><img src="docs/readme/ask.jpg" alt="Ask Subah Tak"></a>
<b><a href="https://main.d1lzu6jxaicne3.amplifyapp.com/ask">Ask Subah Tak</a></b><br>
<sub>Questions in Hindi or English, answered from nine documents checked against NDMA, WHO, CDC, EPA and NHS guidance, screened by Amazon Bedrock Guardrails.</sub>
</td>
<td width="50%" valign="top">
<a href="https://main.d1lzu6jxaicne3.amplifyapp.com/accuracy"><img src="docs/readme/accuracy.jpg" alt="Accuracy"></a>
<b><a href="https://main.d1lzu6jxaicne3.amplifyapp.com/accuracy">Accuracy</a></b><br>
<sub>The forecast tested on 200 simulated nights, run in your browser. One button runs 200 new ones.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://main.d1lzu6jxaicne3.amplifyapp.com/system"><img src="docs/readme/system.jpg" alt="How it works"></a>
<b><a href="https://main.d1lzu6jxaicne3.amplifyapp.com/system">How it works</a></b><br>
<sub>The AWS map, lit up by each reading as it travels, with what every service does.</sub>
</td>
<td width="50%" valign="top">
<a href="https://main.d1lzu6jxaicne3.amplifyapp.com/plan"><img src="docs/readme/plan.jpg" alt="Plan tonight"></a>
<b><a href="https://main.d1lzu6jxaicne3.amplifyapp.com/plan">Plan tonight</a></b><br>
<sub>Describe a room and a heater; the night plays forward and shows the one change that keeps it safe. SageMaker estimates how leaky the room is.</sub>
</td>
</tr>
</table>

<details>
<summary><b>Every page, and what you can do there</b></summary>
<br>

| Page | What you can do there |
| --- | --- |
| **Live room** `/` | The demo room running through the real AWS pipeline at 20× speed: the dial, tonight's forecast, the alert chain as it climbs, the family's Telegram, what AWS is doing right now, tonight's morning report, every sensor, past alerts. A 60-second guided tour walks through it. **Demo controls** (`P`, or keys `1`–`4` for a scene) set the room in one tap, mark it as a baby's or an elder's room, and, with the team's PIN, change the speed, pause, or end the night and start the next one. |
| **Play a night** `/night` | A whole night in about a minute, four ways: the warning ignored (the box switches the fan on, the siren and the Hindi voice, the family, the neighbour, the all-clear and the fan off), the warning heard, the Wi-Fi down all night, a safe room. The same room model, forecast and alert rules as the cloud, run in the browser; it stops on each moment and reads every message aloud in Hindi. |
| **Plan tonight** `/plan` | Describe a room and a heater; the night plays forward, air and oxygen, and shows the one change that keeps it safe on both. Say how the room is built (walls, windows, roshandan, door gap, floor) and SageMaker estimates how fast it changes its air. Plans are shareable links. |
| **Neighbourhood** `/street` | Sixteen sample homes, each night played twice: with nobody watching, and with Subah Tak. |
| **Accuracy** `/accuracy` | The forecast tested on 200 simulated nights in your browser: how often it warned in time for the oxygen and for the air, how far ahead, a learned room against a first night, and what SageMaker's estimate of a room's air changes on a first night. Run 200 new nights with one button. |
| **How it works** `/system` | The AWS map, lit up by each reading as it travels, with what each service does. |
| **The box** `/box` | The hardware, its pins, what its screen says, how it talks to AWS and what it does offline. **Plug the real box in by USB** (Chrome or Edge, Web Serial) and the page reads it live, learns the room's clean air, runs the same index and forecast as the cloud, and switches its fan or writes on its screen. The two ways a box reaches AWS (the laptop bridge, or its own ESP8266 on Wi-Fi), and any box's shadow, live: what the cloud wants it to hold against what it holds. |
| **Bedtime call** `/call` | For a family with no box: the 9:30 PM phone call, in the browser. Pick up, answer five keypad questions (what burns, room size, window, how many sleep there, how the house is built), and hear tonight's forecast for that room in Hindi with the one change that keeps it safe. The neighbour's call from the alert chain beside it, and tonight's scheduled check of every registered area's low. The same code as the Amazon Connect flow. |
| **Health workers** `/ward` | The ASHA or ward worker's cold night. Sign in (Amazon Cognito) and see tonight's coldest areas from the Open-Meteo forecast, and in each area the rooms most likely to reach the oxygen line before morning, on an Amazon Location map: which to visit, which to call at bedtime, which already have a box watching. A printable, shareable evening list. The rooms are sample households, never real ones. |
| **Ask** `/ask` | Questions about heaters, angithis, fresh air and what to do, in Hindi or English, answered only from nine short documents checked against NDMA, WHO, CDC, EPA and NHS guidance, with their sources. It refuses gas amounts, diagnosis and anything that keeps a heated room shut, and says so when the documents do not cover a question. |
| **Safety** `/safety` | What to do right now, in Hindi and English, with India's emergency numbers. |
| **Room phone** `/room/demo` | The phone by the bed: the forecast in big type, the Hindi voice, and the full-screen alarm with one button to answer it. The screen stays awake and dims to a black night screen that lights up for a warning. It installs to the home screen as an app, warns when the phone is not charging, and still opens with no internet. |
| **Family page** `/family/<room>` | The same live view for one family's room, plus forecast-against-reality results. |

</details>

<br>

## How it runs on AWS

```mermaid
flowchart LR
  classDef dev fill:#171614,stroke:#7cc9dc,color:#f4eee6
  classDef aws fill:#171614,stroke:#ff8a3d,color:#f4eee6
  classDef ppl fill:#171614,stroke:#8fd6a3,color:#f4eee6

  box["Room box<br/>Arduino Mega + ESP8266"]:::dev
  sim["Simulated room<br/>Lambda, every minute"]:::aws
  iot["AWS IoT Core<br/>MQTT · Shadow · Jobs"]:::aws
  ing["Lambda ingest<br/>index · forecast · oxygen"]:::aws
  ddb[("DynamoDB")]:::aws
  eb["EventBridge<br/>BedtimeWarning · AirDangerous"]:::aws
  bed["Step Functions<br/>bedtime flow"]:::aws
  chain["Step Functions<br/>night alert chain"]:::aws
  polly["Polly<br/>Hindi voice"]:::aws
  tg["Family + neighbour<br/>Telegram"]:::ppl
  web["Website<br/>Amplify Hosting"]:::aws
  api["API Gateway + Lambda"]:::aws
  sm["SageMaker serverless<br/>room air model"]:::aws

  box -- "reading every 2 s" --> iot
  sim --> iot
  iot -- "topic rule" --> ing
  ing --> ddb
  ing --> eb
  eb --> bed
  eb --> chain
  bed --> polly
  chain -- "fan + siren" --> iot
  chain --> tg
  web --> api
  api --> ddb
  api --> sm
```

| Service | What it does in Subah Tak |
| --- | --- |
| **AWS IoT Core** | Each box is a thing with its own certificate, under one least-privilege policy: it can publish only its own room's readings and hear only its own commands. A topic rule hands every reading to Lambda. Commands (fan, screen, oxygen line) are kept in the box's **Device Shadow**, and **IoT Jobs** set a box's danger line to 80 for a baby's or an elder's room. |
| **AWS Lambda** | Ingest (the Smoke-Gas Index, the bedtime forecast and the oxygen estimate on every reading), the site's API, notifications, the Telegram bot, voice, the room air model, the health workers' ranking, Ask, the simulated room and the phone dialler. |
| **Amazon DynamoDB** | Readings, rooms, alerts and incidents, the health workers' cache and rate limits. |
| **Amazon EventBridge** | `BedtimeWarning`, `ForecastSafe` and `AirDangerous` events start the right workflow. **EventBridge Scheduler** runs the 9:30 PM India-time check of every area's overnight low. |
| **AWS Step Functions** | The bedtime flow, and the night alert chain: alarm and fan, then the family, then the neighbour, then watching until the all-clear. A reply on Telegram or a neighbour's key press resumes it with a task token. |
| **Amazon Polly** | Kajal's neural voice speaks every warning, alarm and call in Hindi and Indian English. |
| **Amazon SageMaker** | An XGBoost model, trained on 17,640 simulated rooms and served from a serverless endpoint, estimates how leaky a room is from six questions a family can answer. |
| **Amazon Bedrock Guardrails** | Screens every question and answer on the Ask page: denied topics, content filters, prompt-attack detection and phone numbers masked. The Standard tier reads Hindi. |
| **Amazon Cognito · Amazon Location Service** | The health workers' sign-in (managed login, with a JWT authorizer on their API) and their map, with a key that only serves this site. |
| **API Gateway · Amplify Hosting · S3** | The site's API, the website itself, and the voice clips and model files. |
| **CloudWatch · Systems Manager · Budgets + SNS** | Alarms and a dashboard, settings in Parameter Store, and an email when spending moves. |

**So far:** more than **50,000 readings** have gone through IoT Core and Lambda, Step Functions has run the bedtime flow **260+** times and the night alert chain **230+** times. At AWS list price it costs **about $20 per family for a whole winter**.

<details>
<summary><b>The five CDK stacks</b></summary>
<br>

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

- **SubahTak**: the pipeline above.
- **SubahTakBox**: the box on Wi-Fi: the `subahtak-boxes` thing group, its policy, Device Shadow and Jobs.
- **SubahTakWard**: the health worker's view: a Cognito user pool with its sign-in page, an HTTP API with a JWT authorizer, a Lambda that ranks the rooms, a DynamoDB cache for the evening's weather and air estimates, and an Amazon Location map key that only serves tiles to the site's own address.
- **SubahTakPhone**: families with no box. An EventBridge Scheduler run at 9:30 PM India time checks each registered area's overnight low (Open-Meteo); on a very cold night an **Amazon Connect** flow, written as code, calls each family, asks five keypad questions in Polly's Hindi voice, and a Lambda plays the night for the room they described (with SageMaker's air rate) and speaks the forecast. The night alert chain's neighbour step also hands the call to this stack: the key the neighbour presses goes back to Step Functions with the step's task token. The call also plays in the browser on `/call`.
- **SubahTakAsk**: an **Amazon Bedrock guardrail** (Standard tier, which reads Hindi) with denied topics for gas amounts and for keeping a room shut or defeating a heater's cut-off, content filters, prompt-attack detection and phone numbers masked; a Lambda behind a function URL with the documents and the Hindi/English search bundled in; and a DynamoDB rate limit per address and per day.

</details>

<br>

## Does it work?

<table>
<tr>
<td align="center" width="25%"><h3>23 / 23</h3><sub>nights that crossed the danger line were warned first, a median <b>3 h 27 min</b> ahead</sub></td>
<td align="center" width="25%"><h3>44 / 44</h3><sub>nights where the oxygen fell to 18% were warned first, a median <b>3 h 25 min</b> ahead</sub></td>
<td align="center" width="25%"><h3>0.18 pp</h3><sub>median gap between the oxygen estimate and the room model's true oxygen</sub></td>
<td align="center" width="25%"><h3>17,640</h3><sub>simulated rooms trained SageMaker's room air model</sub></td>
</tr>
</table>

<sub>From the <a href="https://main.d1lzu6jxaicne3.amplifyapp.com/accuracy">Accuracy page</a>: 200 simulated nights with the page's default seed, each with its own heater, room, window, door and sleepers.</sub>

<details>
<summary><b>How the forecast works</b></summary>
<br>

A closed room with a steady heater fills along one curve:

$$C(t) = A + B\,e^{-k t}$$

`k` is how fast the room swaps its air with outside, `A` is where it settles if nothing changes. Subah Tak fits that curve to the first minutes of readings and reports when it crosses the danger line as a time window, not a falsely exact minute. Once it has learned a room's breathing rate (from one night or one test run), the window narrows. Engine and tests: [`core/src/forecast.ts`](core/src/forecast.ts), [`core/test/forecast.test.ts`](core/test/forecast.test.ts).

The Accuracy page tests it on 200 simulated nights, each with a heater knob turned anywhere from low to high, plus things the forecast is not told about (a door opened for a while, an LPG cylinder running low, a breathing rate learned on a different night). Each room is built like a real one, brick, tin roof or mud, with its own windows, roshandan and door gap, so it leaks air the way such rooms do. The bedtime warning came before the line on **all 23 nights that crossed it**, a median **3 h 27 min** ahead, and the real crossing fell inside the forecast window on **20 of 23**. No warned room was told "safe after all" before it crossed.

**Fixed rules make every safety decision.** The danger line, the forecast and the alert chain are plain code. An AI model may only reword the friendly bedtime sentence, and its answer is discarded unless the time and the instruction survive unchanged.

**A line for the most vulnerable.** Where a baby or an elderly person sleeps, the danger line is 80 instead of 100, so the bedtime warning comes earlier and the alarm sooner.

</details>

<details>
<summary><b>How the oxygen is estimated</b></summary>
<br>

A flame in a shut room also uses up the room's oxygen, and in the test it is the danger that comes first. Subah Tak works it out:

- A heater uses about **0.2 m³ of oxygen for every kWh** of heat (an LPG heater 1.4–2.8 kW, an angithi 1.5–3 kW), and each sleeper about **15 litres an hour**.
- The leaks bring it back at the room's air-change rate, which the shape of tonight's curve gives away: the same `k` as above, fitted to the whole night's build-up of the heater's exhaust (smoke and combustible gas).
- **18%** is where gas codes require an unvented heater's oxygen cut-off to put the flame out (IFGC); under **19.5%** air counts as oxygen-deficient (OSHA).

The estimate runs for the low, typical and high heater setting together. The warning names the **earliest** time, with the heater on high, and the alarm goes once the oxygen could be at 18% on high. "Safe" needs the oxygen to settle above 19.5% as well as the air under its line. Code and tests: [`core/src/oxygen.ts`](core/src/oxygen.ts), [`core/test/oxygen.test.ts`](core/test/oxygen.test.ts).

**The box keeps an oxygen line too.** While it is online, the cloud turns its own alarm into a level of the exhaust and hands it to the box (`O<on>,<off>`); the box runs the fan at that level by itself, online or not. In the "Wi-Fi drops" night the box reaches that line five times and runs the fan for 96 minutes on its own; the oxygen's lowest is 18.5%, where the same room with nothing watching falls to 13.8%.

On the 200 nights the oxygen fell to 18% on **44**. The warning came before it on **all 44**, a median **3 h 25 min** ahead, and the time it named was **never late**. While the heater burned, the estimate for its usual setting was a median **0.18 percentage points** from the room model's true oxygen. The alarm sounded on **all 44**, a median 43 min before the true 18%.

</details>

<details>
<summary><b>How leaky is the room? SageMaker learns it from the description</b></summary>
<br>

No bedroom is airtight. Air seeps in through window frames, a roshandan, the gap under a door and the walls themselves, faster on a cold windy night. Subah Tak uses the standard infiltration model (the LBL model in ASHRAE's handbook): a leakage area from how the room is built, driven by the indoor–outdoor temperature difference and the wind. Code and tests: [`core/src/leak.ts`](core/src/leak.ts), [`core/test/leak.test.ts`](core/test/leak.test.ts).

The box learns its own room's rate from about 40 minutes of curve. Before that, or for a family with no box at all, a model on **Amazon SageMaker** answers it from six questions: brick, tin roof or mud; how many windows and what frames; a roshandan and whether it is stuffed; a gap under the door; ground or upper floor.

- **Trained on 17,640 simulated rooms**, each played through a shut night and labelled with the rate learned from its curve, the same way a box learns it. XGBoost on the log of the rate, served from a **serverless endpoint** (`POST /air`): 334 ms a room once warm, nothing paid while idle.
- **On 2,649 rooms it never saw**, its rate was a median **27%** off. Real rooms, measured by their own boxes, join the next training (`scripts/train-air.mjs` reads them from DynamoDB and weights them five times).
- **On the 108 first nights** of the 200-night test, told SageMaker's rate: the oxygen warning came a median **7 min** after the heater went on instead of 50, a median **3 h 49 min** ahead of the true 18%, and in time on all 26 nights it fell that far.

</details>

<details>
<summary><b>Proof, not promises</b></summary>
<br>

- **Forecast vs reality.** A test run locks the first bedtime forecast, then records when the box really crosses the danger line. The family page lists every run: forecast, actual, error, and how much warning it gave.
- **Sensor vs reference.** The dust sensor is checked next to a reference monitor (the nearest government station or a calibrated meter) and the difference is shown.
- **Checked against published measurements.** The Accuracy page sets the model's assumptions beside measurements other people published, each with its link. Shut bedrooms change their air a median 0.34–0.40 times an hour (294 Chinese homes; Danish bedrooms during sleep) and US homes 0.65; the model assumes 0.25, tighter than all of them, so it warns earlier rather than later. A USDA Forest Service test saw a propane heater with no fresh air take a room from 20.95% to 18–19% oxygen. Plantower dust sensors follow official monitors with R² 0.83–0.92 hourly. Real Indian winter rooms start far smokier than the demo room (Lucknow 228.6 µg/m³, Pune a median 167), which is why the index judges each room by its rise over its own clean air.
- **Every number is labelled** measured, estimate or learned.
- **Works offline.** If the internet drops, the box still switches the fan on by itself and shows a warning when its own readings cross the danger line, or reach the oxygen line the cloud handed it.

</details>

<br>

## The box

<table>
<tr>
<td width="52%" valign="top"><img src="docs/readme/hardware.jpg" alt="The Subah Tak room box: Arduino Mega, gas sensors, dust sensor, DHT11, ESP8266, LCD, relays and exhaust fan"></td>
<td width="48%" valign="top">

| Part | Used for |
| --- | --- |
| **Arduino Mega 2560** | Reads the sensors, runs the fan |
| **MQ-2 · MQ-135** | LPG, smoke and combustion gases: the Smoke-Gas Index |
| **PMS7003** | Laser dust sensor: PM1, PM2.5, PM10 |
| **DHT11** | When the heater went on or the room was aired |
| **ESP8266** | Wi-Fi straight to AWS IoT Core |
| **16×2 LCD** | The readings and a Hinglish line, on the wall |
| **Relay + exhaust fan** | Switched by the cloud or by the box itself |

</td>
</tr>
</table>

<details>
<summary><b>Pins, firmware and the box on Wi-Fi</b></summary>
<br>

Arduino Mega 2560 with a DHT11 (D8), MQ-2 (A0) and MQ-135 (A1) read from their analog outputs, a PMS7003 dust sensor (D11/D12), a 16×2 LCD and a relay for the exhaust fan (D26, active-low).

| Part | Used for |
| --- | --- |
| MQ-2, MQ-135, PMS7003 PM2.5 | The Smoke-Gas Index, the forecast, the oxygen estimate and every alarm |
| PMS7003 PM1 and PM10 | Stored and shown beside PM2.5; not in the index |
| DHT11 | When the heater went on (the room warms 2 °C) and off or the room was aired (it cools 2 °C), and how much the humidity rose: on the dashboard, the LCD and the morning report. Never in an alarm |
| Relay + exhaust fan | Switched by the cloud's alert chain and by the box itself |
| 16×2 LCD | PM2.5 taking turns with temperature and humidity, the fan, and a Hinglish line |
| ESP8266 | The box's own Wi-Fi link to AWS IoT Core (no laptop) |
| Two ozone relays | Held off in firmware. Subah Tak only switches an exhaust fan |

Flash `firmware/subah_tak_box`, then run the bridge: `cd bridge && npm install && node bridge.mjs --port COM5`. Commands on the same serial line: `F1`/`F0` the fan, `L<text>` the screen's second line, `O<on>,<off>` the oxygen line.

**On Wi-Fi, with no laptop.** An ESP8266 on the Mega's Serial1 (TX1 18 → 1k/2k divider → D7, D8 → RX1 19) runs `firmware/subah_tak_wifi` and connects straight to AWS IoT Core with the box's own certificate. Each box is a thing in the `subahtak-boxes` group under one least-privilege policy (the **SubahTakBox** stack). Whatever the cloud commands (fan, screen, oxygen line, danger line) it also writes into the thing's **Device Shadow**, so a box that was offline picks it up when it reconnects and reports back what it holds. **IoT Jobs** set a box's danger line to 80 for a baby's or an elder's room, or how often it sends a reading, one box or the whole group.

```
cd infra && node build.mjs && npx cdk deploy SubahTakBox --exclusively --outputs-file cdk-outputs-box.json
node scripts/provision-box.mjs --profile <aws-profile> --room <id>      # thing + certificate → .boxes/<id>/ and secrets.h
node scripts/virtual-box.mjs  --profile <aws-profile> --room <id>      # no hardware: the same certificate, a software Mega
node scripts/box-shadow.mjs   --profile <aws-profile> --room <id>      # what the cloud wants against what the box holds
node scripts/box-job.mjs      --profile <aws-profile> --room <id> --line 80 --wait
```

The virtual box connects exactly as the ESP8266 would, plays a room from the simulator through a software copy of the Mega's firmware, and answers the shadow and the jobs, so the whole Wi-Fi path runs without a board.

</details>

<br>

## Run it yourself

```bash
# everything: IoT Core, Lambda, DynamoDB, EventBridge, Step Functions, Polly, API, Amplify, alarms, budget
node scripts/deploy.mjs --profile <aws-profile> --alert-email you@example.com

node scripts/telegram.mjs --token <token from @BotFather>           # the family's Telegram bot
node scripts/voices.mjs --profile <aws-profile>                      # record the Hindi and English lines with Polly
node scripts/train-air.mjs --profile <aws-profile>                   # train and deploy the SageMaker room air model
node scripts/deploy-ward.mjs --profile <aws-profile>                 # health workers: Cognito, Location, API
node scripts/deploy-phone.mjs --profile <aws-profile>                # the bedtime call: Scheduler, dialler, Connect flows
cd infra && node build.mjs && npx cdk deploy SubahTakAsk --exclusively --outputs-file cdk-outputs-ask.json

node scripts/teardown.mjs --profile <aws-profile> --yes              # remove it all
```

Nothing on the site needs the box: the demo room, the replays, the planner and the tests all run on the same room model.

| Folder | What is in it |
| --- | --- |
| `core/` | Forecast engine, oxygen estimate, Smoke-Gas Index, simulated room, Hindi and English messages, tests |
| `infra/` | The five AWS CDK stacks and the Lambda functions |
| `web/` | The site (React, Vite, Tailwind). `web/src/replay.ts` is the in-browser night, `web/src/accuracy.ts` the 200-night test, `web/src/serial.ts` the USB connection to the box, `web/src/lang.ts` the Hindi/English switch |
| `firmware/` | Arduino Mega sketch for the room box, and the ESP8266 sketch for Wi-Fi |
| `bridge/` | Laptop bridge: USB serial ⇄ AWS IoT Core |
| `scripts/` | Deploy, Telegram setup, web publish, box provisioning, teardown |

<br>

## Team Nimbus

**Prayag Sharma** ([@prayag-1771](https://github.com/prayag-1771)) and **Harsh Yadav**, for WeMakeDevs × AWS Winter Hacks.

Subah Tak grows out of what our team learned building **BreatheIQ** for Environmental Hacks in October 2026 ([github.com/prayag-1771/BreatheIQ](https://github.com/prayag-1771/BreatheIQ)): reading a closed space's air with the same sensor kit, acting on it automatically, and deploying the whole stack on AWS from one command. Subah Tak is a new product for a different problem, and its code is written for it during Winter Hacks.

Built with the help of **Claude Code** as an AI coding assistant.
