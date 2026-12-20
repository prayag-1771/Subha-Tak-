import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DEFAULT_BASELINE,
  DEFAULT_CONTROLS,
  describedRate,
  HEATER_KW,
  O2_CUTOFF,
  O2_OUTSIDE,
  oxygenShortfall,
  boxOxygenLine,
  exhaustOf,
  RoomSim,
  airChanges,
  firstDanger,
  forecast,
  hoursToOxygen,
  oxygenAfter,
  oxygenForecast,
  smokeGasIndex,
  trackOxygen,
  type Oxygen,
} from '../src/index.ts'

const HOUR = 3_600_000
const MIN = 60_000
const room = { heater: 'gas-heater' as const, size: 1, sleepers: 3 }

test('the model matches the simulated room it forecasts', () => {
  const sim = new RoomSim(0)
  for (let m = 0; m < 300; m++) sim.step(60_000, DEFAULT_CONTROLS)
  assert.ok(Math.abs(sim.state.o2 - oxygenAfter(room, airChanges(DEFAULT_CONTROLS), 5)) < 0.01)
})

test("with the heater out, a family's breath does not keep the estimate falling", () => {
  const sim = new RoomSim(0)
  let o: Oxygen | undefined
  const family = { ...DEFAULT_CONTROLS, sleepers: 5, size: 2.24 }
  for (let t = 30_000; t <= 8 * HOUR; t += 30_000) {
    const r = sim.step(30_000, { ...family, heater: t > 2 * HOUR ? 'off' : 'angithi' })
    o = trackOxygen(o, { t, setup: { heater: 'angithi', size: 2.24, sleepers: 5 }, exhaust: exhaustOf(smokeGasIndex(r, DEFAULT_BASELINE)) })
  }
  assert.ok(!o!.burning)
  assert.ok(Math.abs(o!.now - sim.state.o2) < 0.5, `estimate ${o!.now.toFixed(2)} vs true ${sim.state.o2.toFixed(2)}`)
})

test('a shut small room reaches the cut-off within a few hours; a window open a crack never does', () => {
  const shut = oxygenForecast(room, { ach: 0.25, since: 0, now: 0 })
  assert.ok(shut.at && shut.at > 1 * HOUR && shut.at < 3 * HOUR, `at ${shut.at! / HOUR} h`)
  assert.ok(shut.window && shut.window[0] < shut.at && (shut.window[1] ?? Infinity) > shut.at)
  const crack = oxygenForecast(room, { ach: 1.75, since: 0, now: 0 })
  assert.equal(crack.at, undefined)
  assert.ok(crack.settle > 19.5)
})

test('a bigger room or more fresh air pushes the cut-off later', () => {
  const small = hoursToOxygen(room, 0.4, O2_CUTOFF)!
  const big = hoursToOxygen({ ...room, size: 1.44 }, 0.4, O2_CUTOFF)!
  const airier = hoursToOxygen(room, 0.6, O2_CUTOFF)!
  assert.ok(big > small && airier > small)
})

test('the first danger is whichever forecast comes first', () => {
  const o = oxygenForecast(room, { ach: 0.25, since: 0, now: 0 })
  const early = o.window![0]
  assert.ok(early < o.at!, 'the high setting gets there first')
  const later = firstDanger({ status: 'danger-soon', at: early + HOUR, window: [early, early + 2 * HOUR] }, o)
  assert.equal(later?.cause, 'oxygen')
  // the oxygen is warned about at its earliest: the box cannot see how high the knob is turned
  assert.equal(later?.at, early)
  const sooner = firstDanger({ status: 'danger-soon', at: early - HOUR, window: [early - 2 * HOUR, early] }, o)
  assert.equal(sooner?.cause, 'air')
  assert.equal(firstDanger({ status: 'safe' }, undefined), undefined)
})

/** Play a simulated night through the same steps the cloud runs: sensors → index → forecast → oxygen. */
function night(change?: { atH: number; controls: Partial<typeof DEFAULT_CONTROLS> }, hours = 4) {
  const sim = new RoomSim(0)
  let controls = { ...DEFAULT_CONTROLS }
  let o: Oxygen | undefined
  const out: { t: number; truth: number; est: Oxygen }[] = []
  for (let t = 30_000; t <= hours * HOUR; t += 30_000) {
    if (change && t >= change.atH * HOUR) controls = { ...DEFAULT_CONTROLS, ...change.controls }
    const r = sim.step(30_000, controls)
    o = trackOxygen(o, { t, setup: room, exhaust: exhaustOf(smokeGasIndex(r, DEFAULT_BASELINE)) })
    out.push({ t, truth: sim.state.o2, est: o })
  }
  return out
}

test('read from the sensors alone, the estimate follows the true oxygen of a shut room', () => {
  const run = night()
  const last = run[run.length - 1]
  assert.ok(Math.abs(last.est.now - last.truth) < 0.4, `estimate ${last.est.now.toFixed(2)} vs true ${last.truth.toFixed(2)}`)
  const trueCut = run.find((x) => x.truth <= O2_CUTOFF)!.t
  const told = run.find((x) => x.est.source === 'fit' && x.est.at)!
  assert.ok(told.t < trueCut - HOUR, 'first forecast more than an hour ahead')
  assert.ok(told.est.window![0] <= trueCut + 5 * 60_000 && (told.est.window![1] ?? Infinity) >= trueCut, 'the true time inside the first window')
  const hourIn = run.find((x) => x.t >= 1.25 * HOUR)!
  assert.ok(Math.abs(hourIn.est.at! - trueCut) < 20 * 60_000, `forecast ${(hourIn.est.at! / HOUR).toFixed(2)} h vs true ${(trueCut / HOUR).toFixed(2)} h`)
})

test('opening the window brings the estimate back up with the real air', () => {
  const run = night({ atH: 1.5, controls: { window: 'open' } }, 3)
  const after = run.filter((x) => x.t >= 2 * HOUR)
  assert.ok(after.every((x) => x.truth > 19.5))
  assert.ok(
    after.every((x) => x.est.now > 19.5),
    `estimate ${Math.min(...after.map((x) => x.est.now)).toFixed(2)}`,
  )
  assert.equal(after[after.length - 1].est.at, undefined)
})

test('throwing the window open brings the estimate back within minutes when the short fit is passed in', () => {
  const sim = new RoomSim(0)
  let o: Oxygen | undefined
  const samples: { t: number; v: number }[] = []
  let back: number | undefined
  for (let t = 30_000; t <= 3 * HOUR; t += 30_000) {
    const open = t >= 2.25 * HOUR
    const r = sim.step(30_000, { ...DEFAULT_CONTROLS, window: open ? 'open' : 'closed', door: open ? 'ajar' : 'closed' })
    const ix = smokeGasIndex(r, DEFAULT_BASELINE)
    samples.push({ t, v: ix.value })
    const fast = forecast(samples.filter((p) => p.t > t - 40 * 60_000))
    o = trackOxygen(o, { t, setup: room, exhaust: exhaustOf(ix), fast })
    if (open && back === undefined && o.now >= 19.5) back = t
  }
  assert.ok(back !== undefined && back - 2.25 * HOUR < 15 * 60_000, `back above 19.5% after ${back ? (back - 2.25 * HOUR) / 60_000 : '—'} min`)
})

test('offline, the box running its fan at the oxygen line the cloud handed it keeps the oxygen above the cut-off', () => {
  const setup = { heater: 'angithi' as const, size: 1, sleepers: 2 }
  const night = (withLine: boolean) => {
    const sim = new RoomSim(0, DEFAULT_BASELINE, 5)
    let o: Oxygen | undefined
    let line: { on: number; off: number } | undefined
    let fan = false
    let clearSince: number | undefined
    let low = 21
    for (let t = MIN; t <= 8 * HOUR; t += MIN) {
      const ix = smokeGasIndex(sim.step(MIN, { ...DEFAULT_CONTROLS, heater: 'angithi', sleepers: 2, fan }), DEFAULT_BASELINE)
      const exhaust = exhaustOf(ix)
      // online for the first 15 minutes, as in the "Wi-Fi drops" night, then the box is on its own
      if (t <= 15 * MIN) {
        o = trackOxygen(o, { t, setup, exhaust, known: airChanges(DEFAULT_CONTROLS) })
        line = boxOxygenLine(o, setup) ?? line
      }
      if (withLine && line) {
        if (exhaust >= line.on) [fan, clearSince] = [true, undefined]
        else if (fan && exhaust < line.off) {
          clearSince ??= t
          if (t - clearSince > 2 * MIN) fan = false
        } else clearSince = undefined
      }
      low = Math.min(low, sim.state.o2)
    }
    return { line, low }
  }
  const without = night(false)
  const kept = night(true)
  assert.ok(kept.line, 'the cloud worked out a line within 15 minutes')
  assert.ok(without.low < O2_CUTOFF, `without the line the room falls to ${without.low.toFixed(2)}%`)
  assert.ok(kept.low > O2_CUTOFF, `with it the lowest is ${kept.low.toFixed(2)}%`)
})

test('a room that only reaches the cut-off with the heater turned up is still warned, as the alarm would be', () => {
  const s = { heater: 'angithi' as const, size: 1, sleepers: 2 }
  const [, typical, high] = HEATER_KW.angithi
  // an air-change rate where the usual setting settles above 18% but the high setting does not
  let lo = 0.1
  let hi = 5
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (oxygenShortfall(s, mid, typical) > O2_OUTSIDE - O2_CUTOFF) lo = mid
    else hi = mid
  }
  const ach = hi * 1.1
  assert.ok(oxygenShortfall(s, ach, typical) < O2_OUTSIDE - O2_CUTOFF && oxygenShortfall(s, ach, high) > O2_OUTSIDE - O2_CUTOFF)
  const o = oxygenForecast(s, { ach, since: 0, now: 0 })
  assert.equal(o.at, undefined, 'the usual setting never gets there')
  assert.ok(o.atHigh !== undefined, 'the high setting does')
  const d = firstDanger({ status: 'safe' }, o)
  assert.equal(d?.cause, 'oxygen')
  assert.equal(d?.at, o.window![0])
})

test("a room's description gives way when tonight's curve shows it breathing faster", () => {
  const step = (k: number, minutes: number) => Array.from({ length: minutes / 2 }, (_, i) => Math.round(40 * (1 - Math.exp((-k * (i + 1) * 2) / 60)) * 10) / 10)
  const trace = (v: number[]) => ({ t0: 0, v: [0, ...v] })
  // filling as a 0.5-an-hour shut room does: the description stands
  assert.equal(describedRate(trace(step(0.5, 120)), 0.5), 0.5)
  // under an hour: too early for the curve to say anything
  assert.equal(describedRate(trace(step(3, 50)), 0.5), 0.5)
  // settled within the first hour (a window open a crack): the rate the curve implies, well above the description
  const fast = describedRate(trace(step(3, 120)), 0.5)
  assert.ok(fast > 2, `expected a fast rate, got ${fast}`)
  // filling faster than described never makes it slower than the description
  assert.ok(describedRate(trace(step(0.2, 120)), 0.5) >= 0.5)
})
