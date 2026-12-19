// How accurate is the bedtime forecast? Hundreds of different nights, each with its own heater, room, window,
// door and people, and with things the forecast is not told about: a breathing rate learned on a windier
// night, a door opened for a while, an LPG cylinder running low. Each night locks the first bedtime warning
// exactly as the ingest Lambda would give it (four agreeing forecasts, r² ≥ 0.9), then lets the night run
// with nobody acting and records when the air really crossed the line.
import { DEFAULT_BASELINE, RoomSim, airChanges, forecast, rng, safeAfterWarning, smokeGasIndex, type Heater, type RoomControls } from '../../core/src/index.ts'
import { t as tr } from './lang.ts'

const MIN = 60_000
const NIGHT = 600 // minutes: 9 PM to 7 AM
const T0 = Date.UTC(2026, 11, 19, 15, 30) // 9 PM IST

export type Outcome = 'inside' | 'early' | 'late' | 'too-late' | 'stayed-under' | 'called-off' | 'missed' | 'quiet'

export interface Trial {
  n: number
  heater: Exclude<Heater, 'off'>
  size: number
  window: RoomControls['window']
  door: RoomControls['door']
  sleepers: number
  hours: number | null
  learned: boolean
  /** Learned breathing rate ÷ true one, for learned rooms. */
  kOff?: number
  disturbances: string[]
  /** All times in minutes after the heater went on. */
  warnedAt?: number
  forecastAt?: number
  window_?: [number, number]
  safeAt?: number
  /** After the warning, the forecast settled under the line and the room was told it is safe after all. */
  calledOffAt?: number
  /** Warned again after being called safe. */
  rewarnedAt?: number
  /** The air crossed the line while the room's last message was "safe after all". */
  wronglyCleared?: boolean
  crossAt?: number
  outcome: Outcome
}

const pick = <T>(r: () => number, xs: readonly T[]) => xs[Math.floor(r() * xs.length)]

export function trial(n: number, seed: number): Trial {
  const r = rng(seed * 7919 + n * 104_729 + 1)
  const heater = pick(r, ['gas-heater', 'angithi'] as const)
  const size = pick(r, [1, 1.2, 1.44, 1.8, 2.24])
  const window = r() < 0.75 ? 'closed' : 'crack'
  const door = r() < 0.75 ? 'closed' : 'ajar'
  const sleepers = 1 + Math.floor(r() * 5)
  const hours = r() < 0.25 ? 2 + Math.floor(r() * 3) : null
  const learned = r() < 0.5
  const c0: RoomControls = { heater, window, door, fan: false, sleepers, size }
  const kOff = learned ? 0.8 + r() * 0.45 : undefined
  const known = kOff ? airChanges(c0) * kOff : undefined

  // things the forecast is not told about
  const disturbances: string[] = []
  const doorOpen = r() < 0.3 ? { at: 40 + Math.floor(r() * 240), for: 5 + Math.floor(r() * 16) } : undefined
  if (doorOpen) disturbances.push(tr(`door opened for ${doorOpen.for} min`, `दरवाज़ा ${doorOpen.for} मिनट खुला`))
  const weakens = heater === 'gas-heater' && r() < 0.4
  if (weakens) disturbances.push(tr('LPG cylinder running low', 'LPG सिलेंडर ख़त्म होने को'))
  if (kOff) disturbances.push(`${tr('learned rate', 'सीखी रफ़्तार')} ${kOff < 1 ? '' : '+'}${Math.round((kOff - 1) * 100)}%`)

  const sim = new RoomSim(T0, DEFAULT_BASELINE, seed * 31 + n)
  const pts: { t: number; v: number }[] = []
  let soon = 0
  let calm = 0
  let safe = false // told "safe after all" since the last warning
  const out: Trial = { n, heater, size, window, door, sleepers, hours, learned, kOff, disturbances, outcome: 'quiet' }
  for (let m = 1; m <= NIGHT; m++) {
    const t = T0 + m * MIN
    const c: RoomControls = {
      ...c0,
      heater: hours && m > hours * 60 ? 'off' : heater,
      door: doorOpen && m >= doorOpen.at && m < doorOpen.at + doorOpen.for ? 'ajar' : door,
      size: weakens ? size * (1 + 0.4 * Math.min(1, m / 360)) : size,
    }
    const v = smokeGasIndex(sim.step(MIN, c), DEFAULT_BASELINE).value
    pts.push({ t, v })
    const last5 = pts.slice(-5)
    if (out.crossAt === undefined && last5.reduce((a, b) => a + b.v, 0) / last5.length >= 100) {
      out.crossAt = m
      out.wronglyCleared = safe
    }
    if (out.crossAt !== undefined) continue // from here the alarm chain has it
    // the Lambda's rules: every minute until the first warning, then every two (streaks count minutes)
    const warned = out.warnedAt !== undefined
    if (warned && m % 2) continue
    const step = warned ? 2 : 1
    const recent = pts.filter((p) => p.t > t - 40 * MIN)
    const f = forecast(recent, { knownAirChanges: known })
    soon = f.status === 'danger-soon' ? soon + step : 0
    calm = f.status === 'safe' || f.status === 'clear' ? calm + step : 0
    if (soon >= 4 && (f.fit?.r2 ?? 0) >= 0.9 && f.at && (!warned || safe)) {
      if (!warned) {
        out.warnedAt = m
        out.forecastAt = (f.at - T0) / MIN
        if (f.window) out.window_ = [(f.window[0] - T0) / MIN, (f.window[1] - T0) / MIN]
      } else out.rewarnedAt ??= m
      safe = false
    } else if (!warned && calm >= 6 && (f.settle ?? 0) < 85) out.safeAt ??= m
    else if (warned && !safe && calm >= 6 && safeAfterWarning(f, recent)) {
      safe = true
      out.calledOffAt ??= m
    }
  }
  const { warnedAt, forecastAt, crossAt, window_: w } = out
  if (warnedAt !== undefined && crossAt !== undefined) {
    if (warnedAt >= crossAt) out.outcome = 'too-late'
    else if (w && crossAt >= w[0] - 5 && crossAt <= w[1] + 5) out.outcome = 'inside'
    else out.outcome = forecastAt! < crossAt ? 'early' : 'late'
  } else if (warnedAt !== undefined) out.outcome = out.calledOffAt !== undefined ? 'called-off' : 'stayed-under'
  else if (crossAt !== undefined) out.outcome = 'missed'
  return out
}

const median = (xs: number[]) => {
  if (!xs.length) return undefined
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : undefined)

export interface Summary {
  nights: number
  crossed: number
  warned: number
  /** Of the nights that crossed: warned before the crossing. */
  inTime: number
  inside: number
  early: number
  late: number
  tooLate: number
  missed: number
  stayedUnder: number
  calledOff: number
  wronglyCleared: number
  quiet: number
  insidePct?: number
  inTimePct?: number
  medianError?: number
  medianLead?: number
  medianWidth?: number
}

export function summarise(ts: Trial[]): Summary {
  const crossed = ts.filter((t) => t.crossAt !== undefined)
  const timed = crossed.filter((t) => t.warnedAt !== undefined && t.warnedAt < t.crossAt!)
  const count = (o: Outcome) => ts.filter((t) => t.outcome === o).length
  return {
    nights: ts.length,
    crossed: crossed.length,
    warned: ts.filter((t) => t.warnedAt !== undefined).length,
    inTime: timed.length,
    inside: count('inside'),
    early: count('early'),
    late: count('late'),
    tooLate: count('too-late'),
    missed: count('missed'),
    stayedUnder: count('stayed-under'),
    calledOff: count('called-off'),
    wronglyCleared: ts.filter((t) => t.wronglyCleared).length,
    quiet: count('quiet'),
    insidePct: pct(count('inside'), timed.length),
    inTimePct: pct(timed.length, crossed.length),
    medianError: median(timed.map((t) => Math.abs(t.forecastAt! - t.crossAt!))),
    medianLead: median(timed.map((t) => t.crossAt! - t.warnedAt!)),
    medianWidth: median(timed.filter((t) => t.window_).map((t) => t.window_![1] - t.window_![0])),
  }
}
