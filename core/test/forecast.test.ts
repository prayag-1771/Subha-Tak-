import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forecast, learnAirChanges, safeAfterWarning, type Forecast, type Sample } from '../src/forecast.ts'
import { RoomSim, DEFAULT_CONTROLS, type RoomControls } from '../src/room.ts'
import { baselineFrom, smokeGasIndex } from '../src/risk.ts'
import type { Reading } from '../src/types.ts'

const MIN = 60_000
const T0 = Date.UTC(2026, 11, 17, 16, 30) // 10 PM IST

function curve(fn: (h: number) => number, minutes: number, everySec = 10, noise = 2): Sample[] {
  const out: Sample[] = []
  let seed = 1
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noise
  for (let s = 0; s <= minutes * 60; s += everySec) out.push({ t: T0 + s * 1000, v: Math.max(0, fn(s / 3600) + rand()) })
  return out
}

test('a clean room reads clear', () => {
  const f = forecast(curve(() => 1, 30))
  assert.equal(f.status, 'clear')
})

test('too little build-up is still learning', () => {
  const f = forecast(curve((h) => 180 * (1 - Math.exp(-0.6 * h)), 4))
  assert.equal(f.status, 'learning')
})

test('a filling room forecasts the crossing inside its window', () => {
  const k = 0.6
  const trueCross = T0 + (-Math.log(1 - 100 / 180) / k) * 3_600_000 // ≈ 81 min after start
  const f = forecast(curve((h) => 180 * (1 - Math.exp(-k * h)), 50))
  assert.equal(f.status, 'danger-soon')
  assert.ok(f.window && f.window[0] <= trueCross + 5 * MIN && trueCross - 5 * MIN <= f.window[1], 'true crossing inside the window')
  assert.ok(Math.abs(f.at! - trueCross) < 20 * MIN, `best guess within 20 min (off by ${((f.at! - trueCross) / MIN).toFixed(1)} min)`)
  // early in a build-up the breathing rate is only loosely pinned down: within a factor of two
  assert.ok(f.airChangesPerHour! > k / 2 && f.airChangesPerHour! < k * 2, `air changes per hour near ${k}, got ${f.airChangesPerHour}`)
})

test('opening the window turns the forecast safe', () => {
  const k1 = 0.6
  const peak = 180 * (1 - Math.exp(-k1 * 1))
  const f = forecast(
    curve((h) => (h <= 1 ? 180 * (1 - Math.exp(-k1 * h)) : 20 + (peak - 20) * Math.exp(-6 * (h - 1))), 68),
  )
  assert.equal(f.status, 'safe')
  assert.ok(f.settle! < 60)
})

test('above the line is danger now', () => {
  const f = forecast(curve((h) => 150 * (1 - Math.exp(-3 * h)), 40))
  assert.equal(f.status, 'danger-now')
})

/** Full pipeline: simulated room → raw sensors → index → forecast, checked against the room's real crossing. */
test('simulated gas-heater night: forecast vs actual crossing', () => {
  const sim = new RoomSim(T0)
  const off: RoomControls = { ...DEFAULT_CONTROLS, heater: 'off' }
  const warm: Reading[] = []
  for (let i = 0; i < 6; i++) warm.push(sim.step(30_000, off))
  const base = baselineFrom(warm)
  const samples: Sample[] = []
  const add = (r: Reading) => {
    const ix = smokeGasIndex(r, base)
    samples.push({ t: r.t, v: ix.value, driver: ix.driver })
    return ix.value
  }
  warm.forEach(add)
  for (let i = 0; i < 90; i++) add(sim.step(30_000, DEFAULT_CONTROLS)) // 45 min with the heater on, room sealed
  const f = forecast(samples)
  assert.equal(f.status, 'danger-soon', `status ${f.status}`)

  // keep the simulated night going until the room really crosses the line
  let actual = 0
  for (let i = 0; i < 2000 && !actual; i++) {
    const r = sim.step(30_000, DEFAULT_CONTROLS)
    if (smokeGasIndex(r, base).value >= 100) actual = r.t
  }
  assert.ok(actual > 0, 'the sealed room crosses the line')
  const errMin = (f.at! - actual) / MIN
  console.log(`  forecast ${new Date(f.at!).toISOString()} vs actual ${new Date(actual).toISOString()} → ${errMin.toFixed(0)} min, window ${((f.window![1] - f.window![0]) / MIN).toFixed(0)} min wide, r² ${f.fit!.r2.toFixed(3)}`)
  assert.ok(Math.abs(errMin) < 45, `forecast within 45 min of the actual crossing (off by ${errMin.toFixed(0)})`)
})

test('second night: a learned breathing rate makes the bedtime forecast tight', () => {
  const base = { pm25: 35, gas: 180, air: 210 }
  const toSample = (r: Reading): Sample => {
    const ix = smokeGasIndex(r, base)
    return { t: r.t, v: ix.value, driver: ix.driver }
  }
  // night 1: the heater runs for four hours in the sealed room; we learn the room from that curve
  const night1 = new RoomSim(T0, base, 11)
  const n1: Sample[] = []
  for (let i = 0; i < 480; i++) n1.push(toSample(night1.step(30_000, DEFAULT_CONTROLS)))
  const learned = learnAirChanges(n1)
  assert.ok(learned, 'night 1 pins the room down')
  console.log(`  learned ${learned!.airChangesPerHour.toFixed(2)} air changes/hour (true 0.25), r² ${learned!.r2.toFixed(3)}`)

  // night 2: same room, forecast after 45 minutes using what night 1 taught us
  const night2 = new RoomSim(T0 + 24 * 60 * MIN, base, 12)
  const n2: Sample[] = []
  for (let i = 0; i < 90; i++) n2.push(toSample(night2.step(30_000, DEFAULT_CONTROLS)))
  const f = forecast(n2, { knownAirChanges: learned!.airChangesPerHour })
  assert.equal(f.status, 'danger-soon')
  let actual = 0
  for (let i = 0; i < 2000 && !actual; i++) {
    const r = night2.step(30_000, DEFAULT_CONTROLS)
    if (smokeGasIndex(r, base).value >= 100) actual = r.t
  }
  const errMin = (f.at! - actual) / MIN
  const widthMin = (f.window![1] - f.window![0]) / MIN
  console.log(`  night 2: off by ${errMin.toFixed(0)} min, window ${widthMin.toFixed(0)} min wide`)
  assert.ok(Math.abs(errMin) < 25, `within 25 min (off by ${errMin.toFixed(0)})`)
  assert.ok(widthMin < 120, `window narrower than two hours (${widthMin.toFixed(0)} min)`)
  assert.ok(f.window![0] <= actual && actual <= f.window![1] + 10 * MIN, 'actual crossing inside the window')
})

test('cracking the window in the simulated room makes it safe', () => {
  const sim = new RoomSim(T0)
  const base = { pm25: 35, gas: 180, air: 210 }
  const samples: Sample[] = []
  for (let i = 0; i < 80; i++) {
    const r = sim.step(30_000, DEFAULT_CONTROLS)
    samples.push({ t: r.t, v: smokeGasIndex(r, base).value })
  }
  for (let i = 0; i < 40; i++) {
    const r = sim.step(30_000, { ...DEFAULT_CONTROLS, window: 'crack' })
    samples.push({ t: r.t, v: smokeGasIndex(r, base).value })
  }
  const f = forecast(samples)
  assert.equal(f.status, 'safe', `status ${f.status}, settle ${f.settle}`)
})

test('a warned room is only called safe once the air has stopped climbing', () => {
  const calm: Forecast = { status: 'safe', now: 40, driver: 'gas', settle: 55 }
  // still filling: 3 points an hour, the kind of slow climb an early fit can mistake for settling
  const climbing = curve((h) => 30 + 30 * h, 40, 10, 0.3)
  assert.equal(safeAfterWarning(calm, climbing), false)
  // a window was opened: the air levels off
  const flat = curve(() => 40, 40, 10, 0.3)
  assert.equal(safeAfterWarning(calm, flat), true)
  // levelled off, but close to the line: keep the warning
  assert.equal(safeAfterWarning({ ...calm, settle: 80 }, flat), false)
  // the forecast itself still sees danger
  assert.equal(safeAfterWarning({ ...calm, status: 'danger-soon' }, flat), false)
})
