# Subah Tak

**A weather forecast for your bedroom tonight, so your family makes it to morning.**

Every winter in North India, families warm closed bedrooms with an LPG gas heater or a coal angithi, often because the power goes out at night. The room slowly fills with gas no one can see or smell, and whole families do not wake up. Alarms only go off once the air is already poisonous, when people are too drowsy to get up.

Subah Tak warns **before** anyone sleeps:

1. **At bedtime** a small sensor box learns how fast the room is filling and how fast it breathes, and forecasts when the air will cross the danger line ("about 2:10 AM").
2. **Before sleep** it says so in Hindi and tells the family what to change: open the window a little, or take the heater out.
3. **If the warning is ignored** and the air turns bad at night, it sounds the alarm in the room, switches on the exhaust fan, and messages the family, then a neighbour, until someone responds and the air is clean again.

> Status: being built during Winter Hacks (WeMakeDevs × AWS, 17–20 Dec 2026).

## How the forecast works

A closed room with a steady heater fills along one curve, `C(t) = A + B·e^(−k·t)`: `k` is how fast the room swaps its air with outside, `A` is where it settles if nothing changes. Subah Tak fits that curve to the first minutes of readings and reports when it crosses the danger line, as a time window rather than a falsely exact minute. Once it has learned a room's breathing rate (from one night or a short calibration), the bedtime forecast tightens from a three-hour window to about an hour. See [`core/src/forecast.ts`](core/src/forecast.ts) and its tests.

**Honest limits.** The Smoke-Gas Index compares each sensor with the room's own clean air. It estimates how much combustion gas and smoke have built up; it does not measure carbon monoxide, and Subah Tak is not a certified CO alarm.

## Layout

| Folder | What is in it |
|---|---|
| `core/` | Forecast engine, Smoke-Gas Index, simulated room, Hindi and English messages (shared by cloud and web) |

## Credits

Subah Tak grows out of what our team learned building **BreatheIQ** for Environmental Hacks in October 2026 ([github.com/prayag-1771/BreatheIQ](https://github.com/prayag-1771/BreatheIQ)): reading a closed space's air with the same sensor kit, acting on it automatically, and deploying the whole stack on AWS from one command. Subah Tak is a new product for a different problem, and its code is written for it during Winter Hacks.
