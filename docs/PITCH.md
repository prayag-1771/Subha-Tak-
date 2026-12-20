# Subah Tak: the pitch

Two minutes, eight slides, and every figure with its source. The family is a **composite**, not real people. Every night shown is **simulated** by the project's room model; nothing here was tested with a burning heater.

## Two-minute script

**[0:00] Hook.** A carbon-monoxide alarm rings at 3 AM. Subah Tak speaks at 10 PM.

**[0:08] The family.** Sunita ji lives in a small town in North India. On cold nights the power goes, so she shuts the door, lights the gas heater and goes to sleep. Her daughter Priya lives in Bengaluru and worries.

**[0:20] The problem.** At AIIMS New Delhi, 53 of 56 fatal carbon-monoxide cases over fifteen years came in winter, most from coal burned to heat a room. This month in Srinagar, a father and his daughter died; police blamed a lack of oxygen in a closed room with a gas heater.

**[0:38] Why an alarm is not enough.** An alarm answers gas that is already in the room; at 70 ppm the US standard gives it one to four hours. And in the AIIMS doctors' words, "individuals who are asleep may be unable to detect its presence."

**[0:50] What Subah Tak does.** A box built from parts we already had learns how fast her room fills and how fast it breathes. At 9 PM it tells her in Hindi when the air could turn dangerous and when the oxygen could reach 18%, the US gas code's heater cut-off, and the one fix: open the window a little, or take the heater out.

**[1:05] The night she ignores it** (simulated, *Play a night*). Warning at 9:06 PM. At 10:15 the box switches the exhaust fan on by itself, the siren starts and a Hindi voice wakes her. 10:16, Priya gets a voice note. 10:18, the neighbour is asked to knock; he answers at 10:20. 10:25, all clear, fan off. The same room with nothing watching, and a heater with no working oxygen cut-off, falls to 13.8% oxygen. (A heater whose cut-off works switches itself off near 18%; an angithi has none.)

**[1:25] No box?** A Hindi phone call at 9:30 PM on the coldest nights: five keypad questions, then tonight's forecast for that room. A health worker sees which rooms in her area to visit tonight, on a map.

**[1:38] Proof.** 200 simulated nights. The bedtime warning came first on every night that turned dangerous: 23 of 23 for the air, 44 of 44 for the oxygen, a median three and a half hours ahead. The price is caution: 67 warnings on nights that never reached 18%.

**[1:50] On AWS.** IoT Core, Lambda, DynamoDB, Step Functions, Polly in Hindi, SageMaker for a room's leakiness, Bedrock Guardrails, Cognito and Location for health workers. About twenty dollars per family per winter at list price.

**[1:58] Close.** It works beside a CO alarm, not instead of one. It is a bedtime forecast, so the family makes it to morning. *Subah Tak.*

Before recording, play the *Warning ignored* night on the site and read the times off it; the ones above are from the current replay.

## Slides

| # | Title | On the slide |
|---|---|---|
| 1 | **A CO alarm rings at 3 AM. Subah Tak speaks at 10 PM.** | Sunita ji's room at bedtime; "composite family" in small type |
| 2 | **Winter, a shut door, a heater** | AIIMS: 53 of 56 fatal CO cases in winter, 44 of 56 from coal burned for room heating. Srinagar, Dec 2026. Kurukshetra, Dec 2025 (5 dead). NCRB 2022 lists 10 CO deaths nationally |
| 3 | **An alarm answers gas already in the room** | UL 2034: at 70 ppm, alarm within 60–240 min. The AIIMS line on sleepers. CO alarms on Amazon.in: ₹799–₹4,645 (Dec 2026) |
| 4 | **A forecast for your bedroom tonight** | The fill curve and the room's air changes; the oxygen estimate against 18% (US gas code cut-off) and 19.5% (OSHA "oxygen deficient"); the Hindi bedtime line |
| 5 | **The night the warning is ignored (simulated)** | 9:06 warning → 10:15 box fan + siren + Hindi voice → 10:16 family → 10:18 neighbour → 10:20 answered → 10:25 all clear, fan off. Unwatched, with no working cut-off: 13.8% oxygen |
| 6 | **Families without a box, and the people who look after them** | The 9:30 PM Hindi call (five keys, tonight's forecast); the health worker's cold-night map; Ask Subah Tak in Hindi, answered only from checked documents |
| 7 | **Tested on 200 simulated nights, checked against published measurements** | 23/23 and 44/44 warned in time, about 3.5 h ahead; 67 cautious warnings; alarm a median 43 min before 18%, 18 unneeded; SageMaker: 17,640 simulated rooms, 27% median error (rules: 28%) |
| 8 | **On AWS, about $20 a family a winter; honest limits** | The architecture map. DynamoDB is two thirds of the bill. Limits: works alongside a CO alarm rather than replacing it, the oxygen is an estimate, simulated rooms (checked against published measurements), no live phone calls |

## Figures and sources

| Figure | Source |
|---|---|
| 53 of 56 fatal CO cases in winter (Nov–Feb); 44 of 56 from coal or wood burned for room heating; "individuals who are asleep may be unable to detect its presence" | AIIMS New Delhi, 15-year single-institution autopsy study, *J Family Med Prim Care* 2024;13(8):3106–3110. https://pmc.ncbi.nlm.nih.gov/articles/PMC11368315/ |
| 10 CO deaths in India in 2022 (121 from all poisonous gases) | NCRB, *Accidental Deaths & Suicides in India 2022*, Table 1.10 |
| Srinagar: father and 13-year-old daughter, closed room with a gas heater | Kashmir Reader, 11 Dec 2026 |
| Kurukshetra: 5 dead in a closed room with a charcoal angithi | Xinhua, 23 Dec 2025 |
| UL 2034: 70 ppm → alarm in 60–240 min; 150 ppm → 10–50 min; 400 ppm → 4–15 min | BRK / First Alert summary of UL 2034 |
| 18%: unvented heaters' oxygen cut-off "not lower than 18 percent" | International Fuel Gas Code 621.6 (a US model code, not Indian law) |
| 19.5%: "oxygen deficient atmosphere" | OSHA 29 CFR 1910.146(b) |
| 2.3% of Indian households heat a room; Himachal 85%, Delhi 13.5%; of those, about 1 in 5 use a gas heater and 1 in 4 a chulha | CEEW, IRES 2020 |
| CO alarms ₹799–₹4,645 on Amazon.in | Listings checked 20 Dec 2026; prices change daily |
| About $19.6 per box family per 120-night winter (list price, us-east-1, room phone on, alert chain on 10 nights) | Our estimate from AWS Price List files and the code's request counts; Lambda duration assumed at 150 ms |
| 23/23, 44/44, ~3.5 h ahead, 67 cautious warnings, alarm 43 min ahead with 18 unneeded | The project's Accuracy page, 200 simulated nights, default seed |
| Shut bedrooms change their air 0.34–0.40 times an hour (medians); US homes 0.65. Our model assumes 0.25, so it warns earlier | Hou et al. 2019 (294 Chinese homes); Fan et al., CLIMA 2022 (Danish bedrooms); NIST |
| A propane heater with no fresh air took the room from 20.95% to 18–19% oxygen, then its cut-off tripped | USDA Forest Service, *Portable Propane Heaters in Enclosed Spaces* |
| UL 1370 closed-room test: oxygen must stay above 15.1% | ASHRAE position document on unvented combustion devices |
| Plantower dust sensors against official monitors: R² 0.83–0.92 hourly; less accurate above 50% humidity | Kelly et al. 2017 (in Zheng et al., AMT 2018); Levy Zamora et al. 2018 |
| DHT11: ±2 °C, ±5% humidity | Aosong datasheet |
| Winter indoor PM2.5: Lucknow 24 homes 228.6 µg/m³; Pune 166 homes median 167 µg/m³ | Springer ACIEQ 2022 chapter; Elf et al. 2018 |

## What we must not say

- That Subah Tak is a CO alarm, certified, or a replacement for one. Name only what the sensors read: smoke, burnable gases, temperature and humidity; the oxygen is an estimate.
- Any number of lives saved, or that it "would have prevented" any named death.
- How much carbon monoxide a heater or angithi gives off, in any unit.
- "95% of CO deaths in India happen in winter": it is 53 of 56 autopsies at one hospital.
- "Most North Indian families heat with angithis": 2.3% of households heat at all.
- That the accuracy figures are real-world, or that the SageMaker model beats the rules (27% against 28% on simulated rooms).
- That the phone call rings real phones: our AISPL account cannot create Amazon Connect, and no number is claimed. The scheduler and the dialler run; the call plays in the browser.
- That Ask Subah Tak is AI-written: our free-plan account cannot call Bedrock models, so it answers in the documents' own words, screened by a Bedrock guardrail.
- "Tested with real heaters": we test with incense smoke in a sealed box.
- That the published measurements (air change rates, heater cut-offs, sensor accuracy, Lucknow and Pune) are our own tests: other people measured them, and we compare our model with them.
- That IFGC or OSHA are Indian rules, or that AIIMS, NDMA or IMD endorse Subah Tak.
