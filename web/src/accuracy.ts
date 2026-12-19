// How accurate is the bedtime forecast? Hundreds of different nights, each with its own heater, room, window,
// door and people, and with things the forecast is not told about: a breathing rate learned on a windier
// night, a door opened for a while, an LPG cylinder running low. Each night locks the first bedtime warning
// exactly as the ingest Lambda would give it (four agreeing forecasts, r² ≥ 0.9), then lets the night run
// with nobody acting and records when the air really crossed the line.
import {
  DEFAULT_BASELINE,
  HEATER_KW,
  O2_CUTOFF,
  O2_LOW,
  RoomSim,
  exhaustOf,
  oxygenAlarm,
  airChanges,
  forecast,
  randomNight,
  randomRoom,
  rng,
  safeAfterWarning,
  shutAirChanges,
  smokeGasIndex,
  trackOxygen,
  type Heater,
  type Oxygen,
  type RoomControls,
  type RoomDescription,
} from '../../core/src/index.ts'
import { t as tr } from './lang.ts'

const MIN = 60_000
const NIGHT = 600 // minutes: 9 PM to 7 AM
const T0 = Date.UTC(2026, 11, 19, 15, 30) // 9 PM IST

export type Outcome = 'inside' | 'early' | 'late' | 'too-late' | 'stayed-under' | 'called-off' | 'missed' | 'quiet'

export interface Trial {
  n: number
  heater: Exclude<Heater, 'off'>
  size: number
  /** How the room is built, and how fast it really changed its air shut that night (the forecast is never told). */
  room: RoomDescription
  leak: number
  /** The air model's rate for the room's description (SageMaker), told to the oxygen estimate on a first night. */
  described?: number
  /** The same first night without the description: when the oxygen warning came and the time it named. */
  bare?: { o2WarnedAt?: number; o2ForecastAt?: number; o2AlarmAt?: number }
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
  /** The heater's real output, kW: the forecast only knows its type, so it reckons with the low to high setting. */
  kw: number
  /**
   * Oxygen, all in minutes after the heater went on: when it really fell to the cut-off, when the estimate warned,
   * the time the warning named (the earliest, with the heater on high), the typical setting's time, and the window.
   */
  o2At?: number
  /** The true lowest oxygen of the night, %. */
  o2Min?: number
  o2WarnedAt?: number
  o2ForecastAt?: number
  o2TypicalAt?: number
  o2Window?: [number, number | null]
  /** Median gap between the estimated and the true oxygen while the heater burned, percentage points. */
  o2Gap?: number
  /** When the oxygen alarm would sound if nobody acted (the high-setting estimate at the cut-off), and the true oxygen then. */
  o2AlarmAt?: number
  o2TrueAtAlarm?: number
}

const median = (xs: number[]) => {
  if (!xs.length) return undefined
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const pick = <T>(r: () => number, xs: readonly T[]) => xs[Math.floor(r() * xs.length)]

/** The room a night is played in, drawn on its own so a page can ask the air model about all of them first. */
export function trialRoom(n: number, seed: number): { room: RoomDescription; leak: number } {
  const r = rng(seed * 104_723 + n * 7_919 + 3)
  const room = randomRoom(r)
  const { weather, build } = randomNight(r)
  return { room, leak: shutAirChanges(room, weather, build) }
}

export function trial(n: number, seed: number, described?: number): Trial {
  const r = rng(seed * 7919 + n * 104_729 + 1)
  const heater = pick(r, ['gas-heater', 'angithi'] as const)
  const { room, leak } = trialRoom(n, seed)
  const size = room.size
  const window = r() < 0.75 ? 'closed' : 'crack'
  const door = r() < 0.75 ? 'closed' : 'ajar'
  const sleepers = 1 + Math.floor(r() * 5)
  const hours = r() < 0.25 ? 2 + Math.floor(r() * 3) : null
  const learned = r() < 0.5
  const c0: RoomControls = { heater, window, door, fan: false, sleepers, size, leak }
  // a learned room's own rate beats any description; the description is for the first night
  const told = learned ? undefined : described
  const kOff = learned ? 0.8 + r() * 0.45 : undefined
  const known = kOff ? airChanges(c0) * kOff : undefined

  // things the forecast is not told about
  const disturbances: string[] = []
  const doorOpen = r() < 0.3 ? { at: 40 + Math.floor(r() * 240), for: 5 + Math.floor(r() * 16) } : undefined
  if (doorOpen) disturbances.push(tr(`door opened for ${doorOpen.for} min`, `दरवाज़ा ${doorOpen.for} मिनट खुला`))
  const weakens = heater === 'gas-heater' && r() < 0.4
  if (weakens) disturbances.push(tr('LPG cylinder running low', 'LPG सिलेंडर ख़त्म होने को'))
  if (kOff) disturbances.push(`${tr('learned rate', 'सीखी रफ़्तार')} ${kOff < 1 ? '' : '+'}${Math.round((kOff - 1) * 100)}%`)
  // how far the knob is turned: anywhere from the low to the high setting, and the forecast is not told
  const [lo, , hi] = HEATER_KW[heater]
  const kw = Math.round((lo + r() * (hi - lo)) * 10) / 10

  const sim = new RoomSim(T0, DEFAULT_BASELINE, seed * 31 + n)
  sim.kw = kw
  const pts: { t: number; v: number }[] = []
  let o: Oxygen | undefined
  let oxySoon = 0
  const gaps: number[] = []
  let soon = 0
  let calm = 0
  let safe = false // told "safe after all" since the last warning
  const out: Trial = { n, heater, size, room, leak, described: told, window, door, sleepers, hours, learned, kOff, disturbances, outcome: 'quiet', kw }
  for (let m = 1; m <= NIGHT; m++) {
    const t = T0 + m * MIN
    const c: RoomControls = {
      ...c0,
      heater: hours && m > hours * 60 ? 'off' : heater,
      door: doorOpen && m >= doorOpen.at && m < doorOpen.at + doorOpen.for ? 'ajar' : door,
      size: weakens ? size * (1 + 0.4 * Math.min(1, m / 360)) : size,
    }
    const ix = smokeGasIndex(sim.step(MIN, c), DEFAULT_BASELINE)
    const v = ix.value
    pts.push({ t, v })
    // the oxygen estimate, told only what a family would: the heater's type, the room's size and who sleeps there
    o = trackOxygen(o, { t, setup: { heater, size, sleepers }, exhaust: exhaustOf(ix), known, described: told })
    if (o.burning) gaps.push(Math.abs(o.now - sim.state.o2))
    if (out.o2At === undefined && sim.state.o2 <= O2_CUTOFF) out.o2At = m
    out.o2Min = Math.min(out.o2Min ?? 100, sim.state.o2)
    if (out.o2AlarmAt === undefined && oxygenAlarm(o)) [out.o2AlarmAt, out.o2TrueAtAlarm] = [m, sim.state.o2]
    if (out.o2WarnedAt === undefined) {
      oxySoon = o.atHigh !== undefined ? oxySoon + 1 : 0
      if (oxySoon >= 4 && o.atHigh && o.window) {
        out.o2WarnedAt = m
        out.o2ForecastAt = (o.window[0] - T0) / MIN
        out.o2TypicalAt = o.at === undefined ? undefined : (o.at - T0) / MIN
        out.o2Window = [(o.window[0] - T0) / MIN, o.window[1] === undefined ? null : (o.window[1] - T0) / MIN]
      }
    }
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
  out.o2Gap = median(gaps)
  const { warnedAt, forecastAt, crossAt, window_: w } = out
  if (warnedAt !== undefined && crossAt !== undefined) {
    if (warnedAt >= crossAt) out.outcome = 'too-late'
    else if (w && crossAt >= w[0] - 5 && crossAt <= w[1] + 5) out.outcome = 'inside'
    else out.outcome = forecastAt! < crossAt ? 'early' : 'late'
  } else if (warnedAt !== undefined) out.outcome = out.calledOffAt !== undefined ? 'called-off' : 'stayed-under'
  else if (crossAt !== undefined) out.outcome = 'missed'
  return out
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
  /** Oxygen: nights it really fell to the cut-off, and warned before it did. */
  o2Fell: number
  o2InTime: number
  o2InTimePct?: number
  /** The earliest time in the warning's window came before the real one (the side that matters for safety). */
  o2EarliestHeld: number
  o2EarliestHeldPct?: number
  /** Windows with no latest time: on its low setting the heater might never have got the room there. */
  o2OpenEnded: number
  /** How far the named time was from the real one (median, minutes), how often it came more than 5 minutes after it, and the same for the typical setting's time. */
  o2MedianError?: number
  o2SaidLate: number
  o2MedianEarly?: number
  o2TypicalError?: number
  o2TypicalLate30: number
  o2MedianLead?: number
  /** Warned about oxygen, but it never fell that far (the heater was on low, or went off), and of those, nights it still fell under 19.5%. */
  o2Extra: number
  o2ExtraNear: number
  /** Median gap between estimated and true oxygen, percentage points. */
  o2Gap?: number
  /** The first danger of either kind: nights with one, warned before it, and how many the air warning alone would have caught. */
  danger: number
  dangerInTime: number
  dangerInTimePct?: number
  airAloneInTimePct?: number
  /** Nights where the oxygen reached the cut-off before the air crossed the line, and by how many minutes (median). */
  o2First: number
  o2FirstBy?: number
  /** Nights the oxygen reached the cut-off but the air never crossed its line. */
  o2NotAir: number
  /** Nights the air forecast alone would have said "safe after all" while the oxygen was still falling to the cut-off. */
  airWronglySafe: number
  /** Nights only the oxygen forecast warned. */
  o2OnlyWarned: number
  /** The oxygen alarm, had nobody acted: nights it sounded of those that reached the cut-off, how many minutes before the true time (median), how many were more than 10 minutes late. */
  o2Alarmed: number
  o2AlarmLead?: number
  o2AlarmLate: number
  /** Nights it sounded though the true oxygen never reached the cut-off, and the true oxygen when it did (median, highest). */
  o2AlarmExtra: number
  o2AlarmExtraTrue?: number
  o2AlarmExtraHighest?: number
}

export function summarise(ts: Trial[]): Summary {
  const crossed = ts.filter((t) => t.crossAt !== undefined)
  const timed = crossed.filter((t) => t.warnedAt !== undefined && t.warnedAt < t.crossAt!)
  const count = (o: Outcome) => ts.filter((t) => t.outcome === o).length
  const fell = ts.filter((t) => t.o2At !== undefined)
  const o2Timed = fell.filter((t) => t.o2WarnedAt !== undefined && t.o2WarnedAt < t.o2At!)
  const held = o2Timed.filter((t) => t.o2Window && t.o2At! >= t.o2Window[0] - 5)
  const firstDanger = (t: Trial) => Math.min(t.crossAt ?? Infinity, t.o2At ?? Infinity)
  const firstWarning = (t: Trial) => Math.min(t.warnedAt ?? Infinity, t.o2WarnedAt ?? Infinity)
  const danger = ts.filter((t) => firstDanger(t) < Infinity)
  const o2First = danger.filter((t) => (t.o2At ?? Infinity) < (t.crossAt ?? Infinity))
  const alarmed = fell.filter((t) => t.o2AlarmAt !== undefined)
  const extraAlarms = ts.filter((t) => t.o2AlarmAt !== undefined && t.o2At === undefined)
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
    o2Fell: fell.length,
    o2InTime: o2Timed.length,
    o2InTimePct: pct(o2Timed.length, fell.length),
    o2EarliestHeld: held.length,
    o2EarliestHeldPct: pct(held.length, o2Timed.length),
    o2OpenEnded: o2Timed.filter((t) => t.o2Window?.[1] === null).length,
    o2MedianError: median(o2Timed.map((t) => Math.abs(t.o2ForecastAt! - t.o2At!))),
    o2SaidLate: o2Timed.filter((t) => t.o2ForecastAt! - t.o2At! > 5).length,
    o2MedianEarly: median(o2Timed.map((t) => t.o2At! - t.o2ForecastAt!)),
    o2TypicalError: median(o2Timed.map((t) => Math.abs(t.o2TypicalAt! - t.o2At!))),
    o2TypicalLate30: o2Timed.filter((t) => t.o2TypicalAt! - t.o2At! > 30).length,
    o2MedianLead: median(o2Timed.map((t) => t.o2At! - t.o2WarnedAt!)),
    o2Extra: ts.filter((t) => t.o2WarnedAt !== undefined && t.o2At === undefined).length,
    o2ExtraNear: ts.filter((t) => t.o2WarnedAt !== undefined && t.o2At === undefined && (t.o2Min ?? 100) < O2_LOW).length,
    o2Gap: median(ts.filter((t) => t.o2Gap !== undefined).map((t) => t.o2Gap!)),
    danger: danger.length,
    dangerInTime: danger.filter((t) => firstWarning(t) < firstDanger(t)).length,
    dangerInTimePct: pct(danger.filter((t) => firstWarning(t) < firstDanger(t)).length, danger.length),
    airAloneInTimePct: pct(danger.filter((t) => (t.warnedAt ?? Infinity) < firstDanger(t)).length, danger.length),
    o2First: o2First.length,
    o2FirstBy: median(o2First.filter((t) => t.crossAt !== undefined).map((t) => t.crossAt! - t.o2At!)),
    o2NotAir: fell.filter((t) => t.crossAt === undefined).length,
    airWronglySafe: fell.filter((t) => t.calledOffAt !== undefined && t.calledOffAt < t.o2At! && !(t.rewarnedAt !== undefined && t.rewarnedAt < t.o2At!)).length,
    o2OnlyWarned: ts.filter((t) => t.o2WarnedAt !== undefined && t.warnedAt === undefined).length,
    o2Alarmed: alarmed.length,
    o2AlarmLead: median(alarmed.map((t) => t.o2At! - t.o2AlarmAt!)),
    o2AlarmLate: alarmed.filter((t) => t.o2AlarmAt! - t.o2At! > 10).length,
    o2AlarmExtra: extraAlarms.length,
    o2AlarmExtraTrue: median(extraAlarms.map((t) => t.o2TrueAtAlarm!)),
    o2AlarmExtraHighest: extraAlarms.length ? Math.max(...extraAlarms.map((t) => t.o2TrueAtAlarm!)) : undefined,
  }
}

/** First nights told the air model's rate for their description, against the very same nights played without it. */
export interface DescribedFigures {
  nights: number
  /** Of those, nights the oxygen really fell to the cut-off. */
  fell: number
  warnedWith: number
  warnedWithout: number
  /** Median minutes from the warning to the real cut-off. */
  leadWith?: number
  leadWithout?: number
  /** Median minutes from the heater going on to the oxygen warning. */
  soonWith?: number
  soonWithout?: number
  /** Warnings whose named time came more than 5 minutes after the real one. */
  lateWith: number
  lateWithout: number
  /** Oxygen warnings on nights it never fell that far. */
  extraWith: number
  extraWithout: number
}

export function describedFigures(ts: Trial[]): DescribedFigures {
  const d = ts.filter((t) => t.described !== undefined && t.bare)
  const fell = d.filter((t) => t.o2At !== undefined)
  const w = fell.filter((t) => t.o2WarnedAt !== undefined && t.o2WarnedAt < t.o2At!)
  const wo = fell.filter((t) => t.bare!.o2WarnedAt !== undefined && t.bare!.o2WarnedAt < t.o2At!)
  return {
    nights: d.length,
    fell: fell.length,
    warnedWith: w.length,
    warnedWithout: wo.length,
    leadWith: median(w.map((t) => t.o2At! - t.o2WarnedAt!)),
    leadWithout: median(wo.map((t) => t.o2At! - t.bare!.o2WarnedAt!)),
    soonWith: median(w.map((t) => t.o2WarnedAt!)),
    soonWithout: median(wo.map((t) => t.bare!.o2WarnedAt!)),
    lateWith: w.filter((t) => t.o2ForecastAt! - t.o2At! > 5).length,
    lateWithout: wo.filter((t) => t.bare!.o2ForecastAt! - t.o2At! > 5).length,
    extraWith: d.filter((t) => t.o2At === undefined && t.o2WarnedAt !== undefined).length,
    extraWithout: d.filter((t) => t.o2At === undefined && t.bare!.o2WarnedAt !== undefined).length,
  }
}

/** A first night played with and without the air model's rate, the way the Accuracy page runs it. */
export function trialWithDescription(n: number, seed: number, described?: number): Trial {
  const t = trial(n, seed, described)
  if (described !== undefined && !t.learned) {
    const b = trial(n, seed)
    t.bare = { o2WarnedAt: b.o2WarnedAt, o2ForecastAt: b.o2ForecastAt, o2AlarmAt: b.o2AlarmAt }
  }
  return t
}
