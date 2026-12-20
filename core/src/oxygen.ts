import { CLEAN, forecast } from './forecast.ts'
import type { Index } from './risk.ts'
import type { Forecast } from './types.ts'
import type { Heater } from './room.ts'

/**
 * Oxygen in a closed, heated room.
 *
 * The sensors cannot see oxygen, but the forecast already learns how fast the room swaps its air with
 * outside (k, air changes per hour). Oxygen follows the same well-mixed box model as every other gas:
 * the heater and the sleepers use it up at a known rate, the leaks bring it back, so the shortfall
 * below outdoor air heads towards  use ÷ (k × volume)  along the same curve, e^(−k·t).
 *
 * That gives a second, physical forecast next to the sensor one: when the oxygen falls to the level at
 * which a gas heater's safety cut-off is designed to stop the flame. Both are estimates; the window
 * spans the heater's low and high settings, because the box cannot tell how far the knob is turned.
 */

/** Oxygen in outdoor air, %. */
export const O2_OUTSIDE = 20.9
/** Gas codes require an unvented heater's oxygen cut-off to trip at no lower than 18% (IFGC 621.6). */
export const O2_CUTOFF = 18
/** Below 19.5% air counts as oxygen-deficient (US OSHA). The room should stay above it. */
export const O2_LOW = 19.5
/** A small bedroom (10 × 10 ft floor, 9 ft ceiling) in m³. `size` scales the floor area. */
export const ROOM_M3 = 25
/** Burning LPG or charcoal uses about 0.2 m³ of oxygen per kWh of heat. */
export const O2_PER_KWH = 0.2
/** A sleeping adult uses about a quarter of a litre of oxygen a minute: 0.015 m³ an hour. */
export const O2_PER_SLEEPER = 0.015
/**
 * Heat a heater is likely giving overnight, kW: [low setting, typical, high setting]. Indian three-setting
 * LPG room heaters run at about 1.4, 2.8 and 4.2 kW (roughly 109 to 310 g of gas an hour); overnight they
 * are usually on low or middle. An angithi's output depends on how much coal is lit.
 */
export const HEATER_KW: Record<Exclude<Heater, 'off'>, [number, number, number]> = {
  'gas-heater': [1.4, 2, 2.8],
  angithi: [1.5, 2, 3],
}

export interface OxygenSetup {
  heater: Heater
  /** Floor area relative to a small 10 × 10 ft bedroom. */
  size?: number
  sleepers: number
}

const HOUR = 3_600_000
const volume = (s: OxygenSetup) => ROOM_M3 * (s.size ?? 1)

/** Oxygen the room uses, m³ an hour, with the heater at `kw` (defaults to its typical setting). */
export function oxygenUse(s: OxygenSetup, kw?: number): number {
  const heat = s.heater === 'off' ? 0 : (kw ?? HEATER_KW[s.heater][1])
  return heat * O2_PER_KWH + Math.max(0, s.sleepers) * O2_PER_SLEEPER
}

/** Shortfall below outdoor air, in percentage points, that the room settles at. */
export function oxygenShortfall(s: OxygenSetup, ach: number, kw?: number): number {
  return (100 * oxygenUse(s, kw)) / (Math.max(ach, 0.05) * volume(s))
}

/** Oxygen % after `hours`, starting `from` percentage points short (0 = fresh air when the heater was lit). */
export function oxygenAfter(s: OxygenSetup, ach: number, hours: number, from = 0, kw?: number): number {
  const settle = oxygenShortfall(s, ach, kw)
  return O2_OUTSIDE - (settle + (from - settle) * Math.exp(-Math.max(ach, 0.05) * hours))
}

/** Hours until the oxygen falls to `level` %, or undefined if the room settles above it. */
export function hoursToOxygen(s: OxygenSetup, ach: number, level: number, from = 0, kw?: number): number | undefined {
  const settle = oxygenShortfall(s, ach, kw)
  const need = O2_OUTSIDE - level
  if (from >= need) return 0
  if (settle <= need) return undefined
  return -Math.log((settle - need) / (settle - from)) / Math.max(ach, 0.05)
}

/** Air changes an hour that keep the room at or above O2_LOW with the heater on its high setting. */
export function airToStaySafe(s: OxygenSetup): number {
  const kw = s.heater === 'off' ? 0 : HEATER_KW[s.heater][2]
  return (100 * oxygenUse(s, kw)) / ((O2_OUTSIDE - O2_LOW) * volume(s))
}

export interface OxygenForecast {
  /** Oxygen now, % (estimate). */
  now: number
  /** Where it settles if nothing changes, %. */
  settle: number
  /** When it reaches the cut-off level with the heater on its typical setting (epoch ms). */
  at?: number
  /** Earliest (high setting) and latest (low setting) time it could reach the cut-off; latest is undefined if the low setting never gets there. */
  window?: [number, number | undefined]
  /**
   * When it reaches the cut-off with the heater on high at the best-known air-change rate. The warning goes by
   * this, as the alarm does: the box cannot see the knob, and a room turned up past its usual setting is still in danger.
   */
  atHigh?: number
  /** Air changes an hour used, and those needed to stay above O2_LOW on the high setting. */
  ach: number
  airNeeded: number
}

/**
 * Tonight's oxygen, for a room whose heater was lit at `since` with fresh air in the room, breathing at
 * `ach` air changes an hour (learned by the sensor forecast, or from the room's description).
 */
export function oxygenForecast(s: OxygenSetup, o: { ach: number; since: number; now: number }): OxygenForecast {
  const hours = Math.max(0, (o.now - o.since) / HOUR)
  const out: OxygenForecast = {
    now: oxygenAfter(s, o.ach, hours),
    settle: O2_OUTSIDE - oxygenShortfall(s, o.ach),
    ach: o.ach,
    airNeeded: airToStaySafe(s),
  }
  if (s.heater === 'off') return out
  const [low, typical, high] = HEATER_KW[s.heater]
  const when = (kw: number) => {
    const h = hoursToOxygen(s, o.ach, O2_CUTOFF, 0, kw)
    return h === undefined ? undefined : o.since + h * HOUR
  }
  const at = when(typical)
  const early = when(high)
  if (early === undefined) return out
  return { ...out, at, atHigh: early, window: [early, when(low)] }
}

/** Where the air-change rate behind an oxygen estimate came from, most trusted first. */
export type AirSource = 'fit' | 'learned' | 'described' | 'assumed'

/** The best air-change rate known for a room right now. */
export function airForOxygen(f: Pick<Forecast, 'fit' | 'airChangesPerHour'>, known?: number, described?: number): { ach: number; source: AirSource } {
  if (f.airChangesPerHour && (f.fit?.r2 ?? 0) >= 0.9) return { ach: f.airChangesPerHour, source: 'fit' }
  if (known && known > 0) return { ach: known, source: 'learned' }
  if (described && described > 0) return { ach: described, source: 'described' }
  // Nothing known: assume a shut room, the worst case. The estimate runs but forecasts no time from it.
  return { ach: 0.25, source: 'assumed' }
}

/**
 * The heater's own exhaust, on the index's scale: the smoke and LPG sensors only. Breath raises the third
 * (MQ-135) part too, and a family of five in a shut room keeps it well above clean air with the heater out.
 */
export const exhaustOf = (ix: Pick<Index, 'parts'>) => 100 * Math.max(ix.parts.smoke, ix.parts.gas)

/** Tonight's heater exhaust in 2-minute steps: small enough to travel with the room from reading to reading. */
export interface NightTrace {
  t0: number
  v: number[]
}
export const TRACE_STEP = 120_000
const TRACE_MAX = 360 // 12 hours

/** Add a reading to tonight's trace (the latest reading in each 2-minute step stands for it). */
export function traceAdd(trace: NightTrace | undefined, t: number, v: number): NightTrace {
  if (!trace || t < trace.t0 || t - trace.t0 > (trace.v.length + 30) * TRACE_STEP) return { t0: t, v: [Math.round(v * 10) / 10] }
  const i = Math.floor((t - trace.t0) / TRACE_STEP)
  const vs = [...trace.v]
  // a short gap (the box offline for a while) is bridged with a straight line to the new reading
  const last = vs.length - 1
  for (let j = vs.length; j < i; j++) vs.push(Math.round((vs[last] + ((v - vs[last]) * (j - last)) / (i - last)) * 10) / 10)
  vs[i] = Math.round(v * 10) / 10
  const drop = Math.max(0, vs.length - TRACE_MAX)
  return { t0: trace.t0 + drop * TRACE_STEP, v: vs.slice(drop) }
}

const traceSamples = (tr: NightTrace) => tr.v.map((v, i) => ({ t: tr.t0 + i * TRACE_STEP, v }))

/**
 * A room's description is for the room shut. A shut room at that rate keeps filling for hours, so once the heater has
 * burned for an hour tonight's curve can check it: how much the exhaust rose over the last 40 minutes, against how
 * much a room at that rate would still be rising. If it rose far less (a window open a crack, the door ajar), the
 * room is breathing faster tonight, and the rate that explains the rise is used instead. It never goes below the
 * description, so a room that fills as described, or faster, keeps the description's warning.
 */
export function describedRate(trace: NightTrace, ach: number): number {
  const v = trace.v
  const lit = v.findIndex((x) => x >= 2)
  const back = 20 // steps: 40 minutes
  const burning = lit < 0 ? 0 : v.length - 1 - lit
  if (burning < 30) return ach // under an hour: too early to tell
  const mean = (i: number) => (v[i] + v[i - 1] + v[i - 2]) / 3
  const then = mean(v.length - 1 - back)
  if (then <= 0) return ach
  const rose = mean(v.length - 1) / then - 1
  const T = (burning * TRACE_STEP) / HOUR
  const dT = (back * TRACE_STEP) / HOUR
  const rise = (k: number) => (1 - Math.exp(-k * T)) / (1 - Math.exp(-k * (T - dT))) - 1
  if (rose >= 0.4 * rise(ach)) return ach
  let [lo, hi] = [ach, 6]
  if (rose <= rise(hi)) return hi
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (rise(mid) > rose) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** A room's running oxygen estimate, carried from reading to reading. */
export interface Oxygen extends OxygenForecast {
  t: number
  /** Shortfall below outdoor air, percentage points, if the heater is on its low, typical or high setting. */
  short: [number, number, number]
  /** Whether the heater looks lit: the sensors show it adding to the air. */
  burning: boolean
  /** The heater exhaust (see exhaustOf) it was carried forward with. */
  exhaust: number
  /** The lowest estimate since tonight's trace began. */
  low: number
  /** The sleepers' share of the shortfall, percentage points: it builds up on its own, whatever the heater does. */
  breath?: number
  /**
   * Where the estimate stood when the exhaust began to fall (a window opened, the heater turned down or out) or
   * when the box came back after a gap: from there the heater's share follows the exhaust, until the exhaust
   * climbs back above where it stood.
   */
  anchor?: { short: [number, number, number]; exhaust: number; breath?: number }
  source: AirSource
  trace: NightTrace
  /** The fit of tonight's trace, kept until the trace gains a step (a real box reads every 2 seconds). */
  night: { n: number; t0: number; known?: number; settle?: number; airChangesPerHour?: number; kRange?: [number, number]; fit?: { r2: number; minutes: number; points: number } }
}

/**
 * Carry the oxygen estimate forward to a new reading. Since the last one, the heater (while it looks lit)
 * and the sleepers used oxygen and the leaks brought fresh air in, at the room's air-change rate. The rate
 * comes from fitting tonight's whole build-up (a 25-minute window is too short to pin a slow room down),
 * or from past nights. Opening a window shows up as the air clearing, the fit switches to the clearing
 * curve, and the estimate recovers with it.
 */
export function trackOxygen(prev: Oxygen | undefined, o: { t: number; setup: OxygenSetup; exhaust: number; known?: number; described?: number; fast?: Pick<Forecast, 'fit' | 'airChangesPerHour' | 'settle' | 'now'> }): Oxygen {
  const s = o.setup
  const trace = traceAdd(prev?.trace, o.t, o.exhaust)
  const same = prev?.night && prev.night.n === trace.v.length && prev.night.t0 === trace.t0 && prev.night.known === o.known
  const fitNight = (known?: number) => forecast(traceSamples(trace), { windowMinutes: 12 * 60, bucketMs: TRACE_STEP, minMinutes: 14, knownAirChanges: known })
  let fitted = same ? undefined : fitNight(o.known)
  // A rate learned on earlier nights holds only while the room is kept the same way. If it no longer explains
  // tonight's curve, or the best fit is pressed against the edge of the range allowed around it (someone
  // opened the window a crack), fit the rate afresh.
  const k = fitted?.airChangesPerHour
  const pressed = o.known && k !== undefined && (k >= o.known * 1.39 || k <= o.known / 1.39)
  if (fitted && o.known && ((fitted.fit?.r2 ?? 0) < 0.9 || pressed)) {
    const free = fitNight(undefined)
    if ((free.fit?.r2 ?? 0) >= 0.9) fitted = free
  }
  const night = !fitted ? prev!.night : { n: trace.v.length, t0: trace.t0, known: o.known, settle: fitted.settle, airChangesPerHour: fitted.airChangesPerHour, kRange: fitted.kRange, fit: fitted.fit }
  // a short, nearly straight rise doesn't pin the rate down yet (it can look like 2.7 an hour in a room at 0.25)
  let { ach, source } = airForOxygen((night.fit?.minutes ?? 0) >= 40 ? night : {}, o.known, o.described && describedRate(trace, o.described))
  // A window thrown open shows in the last few minutes long before the whole-night fit has enough of the
  // falling curve: while the air is clearly clearing and the short fit is good, trust its faster rate.
  const f = o.fast
  const clearing = f?.airChangesPerHour && (f.fit?.r2 ?? 0) >= 0.9 && f.settle !== undefined && f.settle < 0.8 * f.now
  if (clearing && f.airChangesPerHour! > ach) [ach, source] = [f.airChangesPerHour!, 'fit']
  // lit as soon as the exhaust clearly rises (2 on the index's scale), and while the fit says it is still feeding the room
  const burning = s.heater !== 'off' && o.exhaust >= 2 && (night.settle === undefined || night.settle >= CLEAN)
  const kws = s.heater === 'off' ? [0, 0, 0] : HEATER_KW[s.heater]
  const fresh = !prev || o.t < prev.t || !prev.short?.every(Number.isFinite)
  const hours = fresh ? 0 : (o.t - prev.t) / HOUR
  // The sleepers' share builds up at the room's air-change rate towards its own level, whatever the heater does.
  const breathSettle = oxygenShortfall(s, ach, 0)
  const breathBefore = fresh ? 0 : (prev.breath ?? Math.min(prev.short[0], breathSettle))
  const breath = breathSettle + (breathBefore - breathSettle) * Math.exp(-ach * hours)
  // In a well-mixed room the heater's share of the shortfall and its exhaust rise and fall together, whatever
  // the air-change rate does. Two places use that. Back after a long gap (the box offline, perhaps running the
  // fan on its own), the estimate is scaled to the exhaust the sensors see now rather than carried across hours
  // nobody saw. And once the exhaust is falling, quickly (a window thrown open) or slowly (the heater out, a
  // cylinder running low), the heater's share follows it from where it stood, instead of waiting for a new rate
  // to be fitted; until the exhaust climbs back above that point, no new cut-off time is forecast.
  const gap = !fresh && hours > 10 / 60 && prev.exhaust >= CLEAN
  const tv = trace.v
  const before = Math.max(...tv.slice(Math.max(0, tv.length - 7), Math.max(1, tv.length - 2)))
  const quick = tv.length >= 4 && before >= 4 * CLEAN && o.exhaust < 0.88 * before && tv[tv.length - 2] < 0.94 * before
  const hourPeak = Math.max(...tv.slice(Math.max(0, tv.length - 31), Math.max(1, tv.length - 1)))
  const slow = tv.length >= 8 && hourPeak >= 4 * CLEAN && o.exhaust < 0.9 * hourPeak && tv[tv.length - 2] < 0.95 * hourPeak
  const heaterShare = (from: [number, number, number], b = 0) => from.map((x) => Math.max(0, x - b)) as [number, number, number]
  // a reading or two of sensor noise above the anchor does not count as the heater coming back
  const kept = !fresh && prev.anchor && o.exhaust <= prev.anchor.exhaust * 1.06 + 1 ? prev.anchor : undefined
  // after a gap the anchor is the estimate scaled to the exhaust seen now: the heater's share by the exhaust, the breath carried
  const anchor = fresh
    ? undefined
    : gap
      ? { short: heaterShare(prev.short, breathBefore).map((x) => x * (o.exhaust / prev.exhaust) + breath) as [number, number, number], exhaust: o.exhaust, breath }
      : (kept ?? ((quick || slow) && prev.exhaust >= CLEAN ? { short: prev.short, exhaust: prev.exhaust, breath: breathBefore } : undefined))
  const short = kws.map((kw, i) => {
    if (anchor) return Math.min(O2_OUTSIDE, heaterShare(anchor.short, anchor.breath)[i] * (o.exhaust / anchor.exhaust) + breath)
    const settle = oxygenShortfall(s, ach, burning ? kw : 0)
    const from = fresh ? 0 : prev.short[i]
    return settle + (from - settle) * Math.exp(-ach * hours)
  }) as [number, number, number]
  // receding, the heater's share settles where the exhaust is heading (the short fit's level when it fits well)
  const towards = f?.settle !== undefined && (f.fit?.r2 ?? 0) >= 0.9 ? Math.min(f.settle, o.exhaust) : o.exhaust
  const settleShort = anchor ? heaterShare(anchor.short, anchor.breath)[1] * (Math.max(0, towards) / anchor.exhaust) + breathSettle : oxygenShortfall(s, ach, burning ? kws[1] : 0)
  const out: Oxygen = {
    t: o.t,
    short,
    burning,
    exhaust: o.exhaust,
    anchor,
    source,
    trace,
    night,
    ach,
    now: O2_OUTSIDE - short[1],
    low: Math.min(O2_OUTSIDE - short[1], fresh || prev.trace.t0 !== trace.t0 ? O2_OUTSIDE : (prev.low ?? O2_OUTSIDE)),
    breath,
    settle: O2_OUTSIDE - settleShort,
    airNeeded: airToStaySafe(s),
  }
  if (!burning || anchor || source === 'assumed') return out
  // The window spans both unknowns: the knob (low to high setting) and the air-change rate (the range of rates
  // that fit tonight's curve about as well, or a margin around a rate learned before). Less fresh air is sooner.
  const [kLo, kHi] = source === 'fit' && night.kRange ? night.kRange : source === 'learned' ? [ach / 1.25, ach * 1.25] : [ach / 1.6, ach * 1.6]
  const when = (i: number, k: number) => {
    const h = hoursToOxygen(s, k, O2_CUTOFF, short[i], kws[i])
    return h === undefined ? undefined : o.t + h * HOUR
  }
  const early = when(2, Math.min(kLo, ach))
  if (early === undefined) return out
  return { ...out, at: when(1, ach), atHigh: when(2, ach), window: [early, when(0, Math.max(kHi, ach))] }
}

/**
 * The box's own oxygen line, in its exhaust units (the index scale, as exhaustOf): the exhaust at which the
 * high-setting estimate reaches the cut-off (`on`), and under which it is back above the low mark (`off`). The
 * heater's share of the shortfall and its exhaust rise and fall together, so tonight's ratio between them turns
 * the cloud's own alarm into a level the box can watch by itself if the internet goes. The sleepers' share is
 * taken at its full night-long level, so the line errs early.
 */
export function boxOxygenLine(o: Oxygen, s: OxygenSetup): { on: number; off: number } | undefined {
  if (!o.burning || o.source === 'assumed' || o.exhaust < 2 * CLEAN) return undefined
  const share = o.short[2] - (o.breath ?? 0)
  if (!(share > 0.02)) return undefined
  const perUnit = share / o.exhaust
  const breath = oxygenShortfall(s, o.ach, 0)
  const on = Math.max(2 * CLEAN, (O2_OUTSIDE - O2_CUTOFF - breath) / perUnit)
  const off = Math.max(CLEAN, Math.min(0.8 * on, (O2_OUTSIDE - O2_LOW - breath) / perUnit))
  return { on: Math.round(on), off: Math.round(off) }
}

/** How low the oxygen could be now if the heater is on its high setting. */
export const oxygenFloor = (o: Pick<Oxygen, 'short'>) => O2_OUTSIDE - o.short[2]

/**
 * Sound the alarm? A precaution: when the oxygen could have reached the cut-off with the heater on high, since
 * the box cannot see the knob. Waiting for the typical setting missed 7 of 88 nights and was a median 42
 * minutes late in the 200-night test; on the high setting it sounded on all 88, a median 29 minutes early.
 */
export const oxygenAlarm = (o: Pick<Oxygen, 'short' | 'source'>) => o.source !== 'assumed' && oxygenFloor(o) <= O2_CUTOFF

/** Back to safe after an alarm: above the low mark even on the high setting. */
export const oxygenClear = (o: Pick<Oxygen, 'short'>) => oxygenFloor(o) >= O2_LOW

export interface Danger {
  /**
   * The time to warn about (epoch ms). For the air, the curve's best estimate. For the oxygen, the earliest it
   * could happen, with the heater on its high setting: the box cannot see the knob, and in the 200-night test
   * the typical setting's time came more than 30 minutes late on 51 of 88 nights, while the earliest never did.
   */
  at: number
  window: [number, number | undefined]
  /** Which forecast comes first: the sensors' index reaching its line, or the oxygen reaching the cut-off. */
  cause: 'air' | 'oxygen'
}

/** The first danger tonight: the sensor forecast's crossing or the oxygen cut-off, whichever comes first. */
export function firstDanger(f: Pick<Forecast, 'status' | 'at' | 'window'>, o?: OxygenForecast): Danger | undefined {
  const air = f.status === 'danger-soon' && f.at ? { at: f.at, window: (f.window ?? [f.at, f.at]) as [number, number | undefined], cause: 'air' as const } : undefined
  const oxy = o?.atHigh ? { at: o.window?.[0] ?? o.atHigh, window: o.window ?? ([o.atHigh, o.atHigh] as [number, number | undefined]), cause: 'oxygen' as const } : undefined
  if (!air) return oxy
  if (!oxy) return air
  return oxy.at < air.at ? oxy : air
}
