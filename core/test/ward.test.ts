import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ACH,
  COLD,
  HEATER_BELOW_C,
  HEATER_KW,
  O2_CUTOFF,
  O2_LOW,
  SAMPLE_AREAS,
  TYPICAL_NIGHT,
  areaReport,
  boxReportOf,
  BOX_FRESH_MS,
  coldLevel,
  heatersOn,
  hoursToOxygen,
  leakWeather,
  nightOf,
  openMeteoUrl,
  parseOpenMeteo,
  rankRooms,
  roomAir,
  roomRisk,
  sampleAreas,
  savedNight,
  shutAirChanges,
  wardReport,
  type Area,
  type NightWeather,
  type RoomDescription,
  type WardRoom,
} from '../src/index.ts'

const HOUR = 3_600_000
// the evening of 20 December 2026, 5:30 PM IST
const EVENING = Date.UTC(2026, 11, 20, 12)
const night = nightOf(EVENING)
const desc: RoomDescription = { size: 1, build: 'pucca', windows: 1, frame: 'aluminium', vent: 'none', doorGap: false, floor: 'ground' }
const room = (o: Partial<WardRoom> = {}): WardRoom => ({ id: 'x-01', house: 1, lane: 1, heater: 'gas-heater', sleepers: 3, sensitive: false, size: 1, box: false, phone: true, lat: 26.85, lng: 80.95, ...o })
/** A night from 6 PM to 8 AM at one temperature and wind. */
const flat = (temp: number, wind = 1.5): NightWeather => ({ hours: Array.from({ length: 15 }, (_, i) => ({ t: night.bedtime - 4 * HOUR + i * HOUR, temp, wind })), source: 'sample' })

test('the night runs from 10 PM to 6 AM IST, and before 8 AM it is still last night', () => {
  assert.equal(night.date, '2026-12-20')
  assert.equal(new Date(night.bedtime).toISOString(), '2026-12-20T16:30:00.000Z')
  assert.equal(night.morning - night.bedtime, 8 * HOUR)
  assert.equal(nightOf(Date.UTC(2026, 11, 20, 21)).date, '2026-12-20') // 2:30 AM IST on the 21st
  assert.equal(nightOf(Date.UTC(2026, 11, 21, 3)).date, '2026-12-21') // 8:30 AM IST on the 21st
})

test("the cold is named by IMD's actual-minimum thresholds for plains", () => {
  assert.equal(coldLevel(11), 'mild')
  assert.equal(coldLevel(COLD.night), 'cold')
  assert.equal(coldLevel(4), 'wave')
  assert.equal(coldLevel(2), 'severe')
  assert.equal(coldLevel(undefined), 'mild')
})

test('heaters go on at bedtime on a cold night, later on a warm evening, and not at all on a warm night', () => {
  assert.equal(heatersOn(flat(8), night), night.bedtime)
  const warmEvening: NightWeather = { ...flat(8), hours: flat(8).hours.map((h) => ({ ...h, temp: h.t <= night.bedtime + HOUR ? HEATER_BELOW_C + 1 : 10 })) }
  assert.equal(heatersOn(warmEvening, night), night.bedtime + 2 * HOUR)
  assert.equal(heatersOn(flat(HEATER_BELOW_C + 3), night), undefined)
})

test('a colder, windier night makes a shut room leak faster, as the leak formula says', () => {
  const mild = leakWeather(flat(14, 0.5), night, night.bedtime)
  const bitter = leakWeather(flat(2, 3), night, night.bedtime)
  assert.ok(bitter.dT > mild.dT && bitter.wind > mild.wind)
  assert.ok(shutAirChanges(desc, bitter) > shutAirChanges(desc, mild))
})

test("the air-change rate comes from the box, then SageMaker's description, then the formula, then a tight room", () => {
  const w = TYPICAL_NIGHT
  assert.deepEqual(roomAir(room({ box: true, tonight: { online: true, ach: 0.7 }, description: desc, described: 0.4 }), w), { ach: 0.7, air: 'box' })
  // a box that is offline tells us nothing tonight
  assert.equal(roomAir(room({ box: true, tonight: { online: false }, description: desc, described: 0.4 }), w).air, 'described')
  // on a typical night SageMaker's rate is used as it is; tonight's weather scales it the way the formula would
  assert.ok(Math.abs(roomAir(room({ description: desc, described: 0.4 }), w).ach - 0.4) < 1e-9)
  const cold = { dT: 25, wind: 3 }
  assert.ok(Math.abs(roomAir(room({ description: desc, described: 0.4 }), cold).ach - (0.4 * shutAirChanges(desc, cold)) / shutAirChanges(desc, w)) < 1e-9)
  assert.deepEqual(roomAir(room({ description: desc }), w), { ach: shutAirChanges(desc, w), air: 'formula' })
  assert.deepEqual(roomAir(room(), w), { ach: ACH.sealed, air: 'assumed' })
})

test("a room's danger time is the oxygen estimate's, on the high setting for the earliest and the usual one for likely", () => {
  const r = roomRisk(room({ box: true, tonight: { online: true, ach: 0.4 } }), night, night.bedtime, TYPICAL_NIGHT)
  const s = { heater: 'gas-heater' as const, size: 1, sleepers: 3 }
  const [, usual, high] = HEATER_KW['gas-heater']
  assert.equal(r.level, 'likely')
  assert.equal(r.dangerAt, night.bedtime + hoursToOxygen(s, 0.4, O2_CUTOFF, 0, high)! * HOUR)
  assert.equal(r.likelyAt, night.bedtime + hoursToOxygen(s, 0.4, O2_CUTOFF, 0, usual)! * HOUR)
  assert.ok(r.dangerAt! < r.likelyAt!)
  assert.equal(r.boxOnline, true)
  // a box watches it: no call, no visit
  assert.equal(r.call, false)
  assert.equal(r.visit, false)
})

test('where a baby or an elder sleeps, the line is 19.5% and the danger comes sooner', () => {
  const plain = roomRisk(room({ description: desc }), night, night.bedtime, TYPICAL_NIGHT)
  const sensitive = roomRisk(room({ description: desc, sensitive: true }), night, night.bedtime, TYPICAL_NIGHT)
  assert.equal(plain.line, O2_CUTOFF)
  assert.equal(sensitive.line, O2_LOW)
  assert.ok(sensitive.dangerAt! < plain.dangerAt!)
})

test('a danger that would only come after 6 AM does not count tonight', () => {
  // a big, leaky room with one sleeper takes long to fall that far, or never does
  const leaky = room({ size: 2.24, sleepers: 1, box: true, tonight: { online: true, ach: 0.75 } })
  const r = roomRisk(leaky, night, night.bedtime, TYPICAL_NIGHT)
  const h = hoursToOxygen({ heater: 'gas-heater', size: 2.24, sleepers: 1 }, 0.75, O2_CUTOFF, 0, HEATER_KW['gas-heater'][2])
  assert.ok(h === undefined || h > 8)
  assert.equal(r.level, 'ok')
  assert.equal(r.dangerAt, undefined)
  assert.ok(r.lowest > O2_CUTOFF)
  // the same room lit at 5 AM has one hour to go
  assert.equal(roomRisk(room({ tonight: { online: true, ach: 0.3 }, box: true }), night, night.morning - HOUR, TYPICAL_NIGHT).level, 'ok')
})

test('no heater, or a night too warm for one, is no danger and no call', () => {
  const off = roomRisk(room({ heater: 'off' }), night, night.bedtime, TYPICAL_NIGHT)
  assert.equal(off.level, 'off')
  assert.equal(off.call || off.visit, false)
  assert.equal(roomRisk(room(), night, undefined, TYPICAL_NIGHT).level, 'off')
})

test("a box's own report wins: danger now means go, safe till morning means no call", () => {
  const now = roomRisk(room({ box: true, tonight: { online: true, dangerNow: true, updatedAt: night.bedtime + HOUR } }), night, night.bedtime, TYPICAL_NIGHT)
  assert.equal(now.level, 'now')
  assert.equal(now.visit, true)
  const safe = roomRisk(room({ box: true, tonight: { online: true, safe: true } }), night, night.bedtime, TYPICAL_NIGHT)
  assert.equal(safe.level, 'ok')
  assert.equal(safe.call, false)
  const soon = roomRisk(room({ box: true, tonight: { online: true, dangerAt: night.bedtime + 3 * HOUR } }), night, night.bedtime, TYPICAL_NIGHT)
  assert.equal(soon.likelyAt, night.bedtime + 3 * HOUR)
})

test('who gets a call and who a visit', () => {
  const tight = { description: undefined } // a tight room: likely to reach the line
  const called = roomRisk(room({ ...tight, phone: true }), night, night.bedtime, TYPICAL_NIGHT)
  assert.equal(called.level, 'likely')
  assert.deepEqual([called.call, called.visit], [true, false])
  const noPhone = roomRisk(room({ ...tight, phone: false }), night, night.bedtime, TYPICAL_NIGHT)
  assert.deepEqual([noPhone.call, noPhone.visit], [false, true])
  const elder = roomRisk(room({ ...tight, phone: true, sensitive: true }), night, night.bedtime, TYPICAL_NIGHT)
  assert.deepEqual([elder.call, elder.visit], [true, true])
  // a box that has gone offline is no box tonight
  const offline = roomRisk(room({ ...tight, box: true, phone: true, tonight: { online: false } }), night, night.bedtime, TYPICAL_NIGHT)
  assert.equal(offline.boxOnline, false)
  assert.equal(offline.call, true)
})

test('rooms are ranked: danger now, then the earliest time, then the lowest oxygen', () => {
  const rs = [
    roomRisk(room({ id: 'ok', size: 2.24, sleepers: 1, box: true, tonight: { online: true, ach: 1.5 } }), night, night.bedtime, TYPICAL_NIGHT),
    roomRisk(room({ id: 'late', size: 2.24 }), night, night.bedtime, TYPICAL_NIGHT),
    roomRisk(room({ id: 'soon', size: 1 }), night, night.bedtime, TYPICAL_NIGHT),
    roomRisk(room({ id: 'now', box: true, tonight: { online: true, dangerNow: true } }), night, night.bedtime, TYPICAL_NIGHT),
    roomRisk(room({ id: 'off', heater: 'off' }), night, night.bedtime, TYPICAL_NIGHT),
  ]
  assert.deepEqual(
    rankRooms(rs).map((r) => r.room.id),
    ['now', 'soon', 'late', 'ok', 'off'],
  )
})

test("an area's counts add up from its rooms, and the coldest area comes first", () => {
  const areas: Area[] = [
    { id: 'a', city: 'A', cityHi: 'ए', lat: 26, lng: 80, rooms: [room({ id: 'a1' }), room({ id: 'a2', phone: false }), room({ id: 'a3', heater: 'off' }), room({ id: 'a4', box: true, tonight: { online: true, ach: 2 } })] },
    { id: 'b', city: 'B', cityHi: 'बी', lat: 28, lng: 77, rooms: [room({ id: 'b1' })] },
    { id: 'c', city: 'C', cityHi: 'सी', lat: 30, lng: 75, rooms: [room({ id: 'c1' })] },
  ]
  const a = areaReport(areas[0], flat(9), night)
  assert.equal(a.counts.rooms, 4)
  assert.equal(a.counts.heaters, 3)
  assert.equal(a.counts.likely, 2)
  assert.equal(a.counts.boxesOnline, 1)
  assert.equal(a.counts.calls, 1)
  assert.equal(a.counts.visits, 1)
  assert.equal(a.counts.firstAt, Math.min(...a.rooms.filter((r) => r.level === 'likely').map((r) => r.dangerAt!)))
  assert.equal(a.cold, 'cold')
  assert.equal(a.min?.temp, 9)
  const all = wardReport(areas, { a: flat(9), b: flat(3) }, night)
  assert.deepEqual(
    all.map((x) => x.area.id),
    ['b', 'a'],
  )
  assert.equal(all[0].cold, 'wave')
})

test("Open-Meteo's answer becomes the night's hours, in the order the areas were asked", () => {
  const url = openMeteoUrl(SAMPLE_AREAS.map((a) => ({ lat: a.lat, lng: a.lng })))
  const q = new URL(url).searchParams
  assert.deepEqual([...q.keys()].sort(), ['forecast_days', 'hourly', 'latitude', 'longitude', 'past_days', 'timezone', 'wind_speed_unit'])
  assert.equal(q.get('latitude')!.split(',').length, SAMPLE_AREAS.length)
  const times = Array.from({ length: 48 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 11, 20) + i * HOUR)
    return d.toISOString().slice(0, 16)
  })
  const point = (temp: number) => ({ utc_offset_seconds: 19_800, hourly: { time: times, temperature_2m: times.map((_, i) => temp - (i % 24) / 10), wind_speed_10m: times.map(() => 1) } })
  const [a, b, missing] = parseOpenMeteo([point(12), point(6), {}], night, EVENING)
  assert.equal(a?.source, 'open-meteo')
  assert.equal(missing, undefined)
  // 22:00 IST on the 20th is the 23rd hour of the list
  const ten = a!.hours.find((h) => h.t === night.bedtime)!
  assert.ok(Math.abs(ten.temp - (12 - 2.2)) < 1e-9)
  assert.ok(a!.hours.every((h) => h.t >= night.bedtime - 4 * HOUR && h.t <= night.morning + 2 * HOUR))
  assert.ok(b!.hours[0].temp < a!.hours[0].temp)
  assert.deepEqual(parseOpenMeteo({ error: true, reason: 'x' }, night, EVENING), [undefined])
})

test('the sample areas are the same every time, near their cities, and carry no names', () => {
  const one = sampleAreas()
  assert.deepEqual(one, sampleAreas())
  assert.notDeepEqual(one, sampleAreas(2))
  const rooms = one.flatMap((a) => a.rooms)
  assert.equal(new Set(rooms.map((r) => r.id)).size, rooms.length)
  for (const a of one)
    for (const r of a.rooms) {
      assert.ok(Math.abs(r.lat - a.lat) < 0.01 && Math.abs(r.lng - a.lng) < 0.01)
      assert.ok(!('name' in r) && !('person' in r))
      if (r.tonight?.online) assert.ok(r.tonight.ach! > 0)
    }
  // some of everything, so the view has something to show
  assert.ok(rooms.some((r) => r.box && r.tonight?.online) && rooms.some((r) => r.box && !r.tonight?.online) && rooms.some((r) => !r.phone) && rooms.some((r) => r.sensitive))
})

test('the saved night is laid on the asked night, 6 PM to 8 AM', () => {
  const w = savedNight(night, 'lko', 'sample')!
  assert.equal(w.hours.length, 15)
  assert.equal(w.hours[0].t, night.bedtime - 4 * HOUR)
  assert.equal(w.hours[14].t, night.morning + 2 * HOUR)
  assert.equal(savedNight(night, 'nowhere'), undefined)
  const report = wardReport(sampleAreas(), Object.fromEntries(SAMPLE_AREAS.map((a) => [a.id, savedNight(night, a.id, 'sample')])), night)
  assert.equal(report.length, SAMPLE_AREAS.length)
  assert.ok(report.every((a, i) => i === 0 || a.min!.temp >= report[i - 1].min!.temp))
})

test("the live demo room reads as a box: online while fresh, its night's times laid on tonight's", () => {
  const now = night.bedtime - HOUR
  const simNight = Date.UTC(2026, 0, 1, 16, 30) // the simulated room's own 10 PM
  const live = {
    sim: { nightStartedAt: simNight },
    state: {
      t: simNight + HOUR,
      updatedAt: now - 30_000,
      forecast: { status: 'safe' as const },
      oxygen: { atHigh: simNight + 3 * HOUR, window: [simNight + 3 * HOUR, undefined] as [number, number | undefined], ach: 0.4, short: [1, 1.5, 2] as [number, number, number], source: 'fit' as const },
    },
  }
  const b = boxReportOf(live, night, now)
  assert.equal(b.online, true)
  assert.equal(b.dangerAt, night.bedtime + 3 * HOUR)
  assert.equal(b.ach, 0.4)
  assert.equal(b.dangerNow, false)
  assert.equal(b.safe, false)
  // the oxygen could be at the cut-off on high: danger now
  assert.equal(boxReportOf({ ...live, state: { ...live.state, oxygen: { ...live.state.oxygen, short: [2, 2.5, 3] } } }, night, now).dangerNow, true)
  // calm, and the air settles under its line: safe till morning
  assert.equal(boxReportOf({ ...live, state: { ...live.state, oxygen: undefined } }, night, now).safe, true)
  assert.equal(boxReportOf(live, night, now + BOX_FRESH_MS + 60_000).online, false)
  assert.equal(boxReportOf({}, night, now).online, false)
})
