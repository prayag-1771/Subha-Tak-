import { shutAirChanges, TYPICAL_NIGHT, type RoomDescription, type Weather } from './leak.ts'
import { ACH, type Heater } from './room.ts'
import { HEATER_KW, O2_CUTOFF, O2_LOW, firstDanger, hoursToOxygen, oxygenAfter, oxygenAlarm, type Oxygen, type OxygenForecast, type OxygenSetup } from './oxygen.ts'
import type { Forecast } from './types.ts'

/**
 * A cold night for a health worker: which areas face the coldest night, and in each, which registered rooms could
 * reach a dangerous oxygen level before morning, so an ASHA worker or a ward officer can visit or call the evening before.
 *
 * Plain rules, every one of them written down here:
 * - Heaters are lit at bedtime (10 PM), or later in the night once it is colder outside than HEATER_BELOW_C, and burn
 *   until 6 AM with the window and door shut.
 * - The room's oxygen follows the same estimate as a box's first night (oxygen.ts): the heater on its usual setting for
 *   "likely", on its high setting for the earliest time, the time the warning names.
 * - A room counts as in danger once the oxygen could reach 18%, the level a gas heater's cut-off must trip at; where a
 *   baby, an elder or someone ill sleeps, once it could fall under 19.5%, the oxygen-deficient mark.
 * - How fast the shut room changes its air comes, most trusted first: from its own box, from the SageMaker air model
 *   given the room's description (scaled to tonight's cold and wind by the leak formula), from the leak formula alone,
 *   or, with nothing known, a tight room (ACH.sealed).
 */

const HOUR = 3_600_000
const IST = 5.5 * HOUR

/** Bedtime and morning on the night's clock, IST. */
export const BEDTIME_HOUR = 22
export const MORNING_HOUR = 6
/** Our assumption: a heater goes on at bedtime once it is colder than this outside. */
export const HEATER_BELOW_C = 15
/** Our assumption: a heated room is about this warm, for the leak formula's indoor-outdoor difference. */
export const HEATED_ROOM_C = 20
/**
 * IMD's thresholds on the actual minimum temperature for plains stations: a cold wave at 4 °C or less, a severe one at
 * 2 °C or less, both only when the minimum is 10 °C or less. Only IMD declares a cold wave; this just names the level.
 */
export const COLD = { night: 10, wave: 4, severe: 2 } as const

/** One hour of the night's forecast. */
export interface NightHour {
  /** Epoch ms. */
  t: number
  /** Air temperature 2 m above ground, °C. */
  temp: number
  /** Wind 10 m above ground, m/s. */
  wind: number
}

export interface NightWeather {
  hours: NightHour[]
  /** Open-Meteo just now, a forecast fetched earlier this evening, or a saved one when neither can be had. */
  source: 'open-meteo' | 'cached' | 'fallback' | 'sample'
  fetchedAt?: number
}

/** The night a worker plans for: from 10 PM on `date` (IST) to 6 AM the next morning. */
export interface Night {
  date: string
  bedtime: number
  morning: number
}

/** The night that is coming, or still going on: before 8 AM it is last night's. */
export function nightOf(now: number): Night {
  const d = new Date(now + IST - 8 * HOUR)
  const date = d.toISOString().slice(0, 10)
  const bedtime = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), BEDTIME_HOUR) - IST
  return { date, bedtime, morning: bedtime + (24 - BEDTIME_HOUR + MORNING_HOUR) * HOUR }
}

/** What a box reports about its room tonight. */
export interface BoxReport {
  online: boolean
  /** The rate the box learned from its own curves, air changes an hour. */
  ach?: number
  /** The box's own forecast of the first danger (epoch ms), when it has one. */
  dangerAt?: number
  /** The box sees danger now. */
  dangerNow?: boolean
  /** The box sees the room safe till morning. */
  safe?: boolean
  updatedAt?: number
  /** Where the report came from: a sample box, or the site's live demo room. */
  from?: 'sample' | 'demo'
}

/** A room registered with the health worker. Sample rooms carry a house and lane number and never a name. */
export interface WardRoom {
  id: string
  house: number
  lane: number
  heater: Heater
  sleepers: number
  /** A baby, an elderly person, someone pregnant or with heart or lung disease sleeps here. */
  sensitive: boolean
  /** Floor area relative to a small 10 × 10 ft bedroom. */
  size: number
  /** How the room is built, when the family has told us. */
  description?: RoomDescription
  /** The SageMaker air model's shut-room rate for that description (a typical night), air changes an hour. */
  described?: number
  /** The room has a Subah Tak box. */
  box: boolean
  /** A phone number is registered for a bedtime call. */
  phone: boolean
  tonight?: BoxReport
  lat: number
  lng: number
}

export interface Area {
  id: string
  city: string
  cityHi: string
  lat: number
  lng: number
  rooms: WardRoom[]
}

export type RiskLevel = 'now' | 'likely' | 'possible' | 'ok' | 'off'
export type AirFrom = 'box' | 'described' | 'formula' | 'assumed'

export interface RoomRisk {
  room: WardRoom
  level: RiskLevel
  /** The oxygen level this room counts as dangerous at, %. */
  line: number
  /** When the heater is taken as lit tonight. */
  litAt?: number
  /** Earliest time the room could reach its line, with the heater on high (the time a warning names). */
  dangerAt?: number
  /** With the heater on its usual setting. */
  likelyAt?: number
  /** Where the oxygen could be by morning with the heater on high, %. */
  lowest: number
  ach: number
  air: AirFrom
  boxOnline: boolean
  /** Would get the bedtime phone call: no box watching, a phone registered, and the room could reach its line or near it. */
  call: boolean
  /**
   * Worth a visit: the room is likely to reach its line, no box watches it, and nobody can be called or a vulnerable
   * person sleeps there. Also a room whose box sees danger now.
   */
  visit: boolean
}

export type ColdLevel = 'severe' | 'wave' | 'cold' | 'mild'

export interface AreaReport {
  area: Omit<Area, 'rooms'>
  weather: { source: NightWeather['source']; fetchedAt?: number }
  /** The night's lowest temperature between bedtime and morning, and when. */
  min?: { temp: number; t: number }
  cold: ColdLevel
  /** When heaters are taken as lit; undefined on a night too warm for them. */
  litAt?: number
  /** Tonight's indoor-outdoor difference (K) and wind (m/s) while the heaters burn, for the leak formula. */
  leakWeather: Weather
  rooms: RoomRisk[]
  counts: {
    rooms: number
    heaters: number
    /** In danger now, or likely to reach their line before morning. */
    likely: number
    /** Only with the heater on high. */
    possible: number
    /** The earliest any of the likely rooms could reach its line. */
    firstAt?: number
    boxes: number
    boxesOnline: number
    calls: number
    visits: number
  }
}

export const coldLevel = (min?: number): ColdLevel => (min === undefined || min > COLD.night ? 'mild' : min <= COLD.severe ? 'severe' : min <= COLD.wave ? 'wave' : 'cold')

const inNight = (w: NightWeather, n: Night) => w.hours.filter((h) => h.t >= n.bedtime && h.t <= n.morning)

/** When the heaters go on tonight: bedtime, or the first hour after it colder than HEATER_BELOW_C. */
export function heatersOn(w: NightWeather, n: Night): number | undefined {
  const h = inNight(w, n).find((x) => x.temp < HEATER_BELOW_C && x.t < n.morning)
  return h && Math.max(h.t, n.bedtime)
}

/** Tonight's weather for the leak formula, averaged over the hours the heaters burn. */
export function leakWeather(w: NightWeather, n: Night, litAt?: number): Weather {
  const hs = inNight(w, n).filter((h) => h.t >= (litAt ?? n.bedtime))
  if (!hs.length) return TYPICAL_NIGHT
  const mean = (f: (h: NightHour) => number) => hs.reduce((a, h) => a + f(h), 0) / hs.length
  return { dT: Math.max(3, HEATED_ROOM_C - mean((h) => h.temp)), wind: mean((h) => h.wind) }
}

/** The best rate known for a shut room tonight, and where it came from. */
export function roomAir(room: WardRoom, weather: Weather): { ach: number; air: AirFrom } {
  if (room.tonight?.online && room.tonight.ach && room.tonight.ach > 0) return { ach: room.tonight.ach, air: 'box' }
  const d = room.description
  if (d && room.described && room.described > 0) return { ach: (room.described * shutAirChanges(d, weather)) / shutAirChanges(d, TYPICAL_NIGHT), air: 'described' }
  if (d) return { ach: shutAirChanges(d, weather), air: 'formula' }
  return { ach: ACH.sealed, air: 'assumed' }
}

const ORDER: Record<RiskLevel, number> = { now: 0, likely: 1, possible: 2, ok: 3, off: 4 }

/** One room tonight. */
export function roomRisk(room: WardRoom, n: Night, litAt: number | undefined, weather: Weather): RoomRisk {
  const line = room.sensitive ? O2_LOW : O2_CUTOFF
  const { ach, air } = roomAir(room, weather)
  const boxOnline = Boolean(room.box && room.tonight?.online)
  const base = { room, line, ach, air, boxOnline, litAt, lowest: 20.9, call: false, visit: false }
  // its box sees danger now and the alarm chain is already ringing: whoever is nearest should go
  if (room.tonight?.online && room.tonight.dangerNow) return { ...base, level: 'now', dangerAt: room.tonight.updatedAt, lowest: line, visit: true }
  if (room.heater === 'off' || litAt === undefined) return { ...base, level: 'off' }
  const s: OxygenSetup = { heater: room.heater, size: room.size, sleepers: room.sleepers }
  const [, usual, high] = HEATER_KW[room.heater]
  const burn = (n.morning - litAt) / HOUR
  const when = (kw: number) => {
    const h = hoursToOxygen(s, ach, line, 0, kw)
    return h !== undefined && h <= burn ? litAt + h * HOUR : undefined
  }
  let dangerAt = when(high)
  let likelyAt = when(usual)
  // a box online has watched this room: its own forecast replaces the estimate's times
  if (boxOnline && room.tonight?.dangerAt && room.tonight.dangerAt < n.morning) [dangerAt, likelyAt] = [Math.min(room.tonight.dangerAt, dangerAt ?? Infinity), room.tonight.dangerAt]
  if (boxOnline && room.tonight?.safe) [dangerAt, likelyAt] = [undefined, undefined]
  const lowest = Math.round(oxygenAfter(s, ach, burn, 0, high) * 10) / 10
  const level: RiskLevel = likelyAt !== undefined ? 'likely' : dangerAt !== undefined ? 'possible' : 'ok'
  const call = !boxOnline && room.phone && level !== 'ok'
  const visit = !boxOnline && level === 'likely' && (!room.phone || room.sensitive)
  return { ...base, level, dangerAt, likelyAt, lowest, call, visit }
}

/** Most urgent first: danger now, then the earliest time, then the lowest oxygen; a vulnerable sleeper breaks a tie. */
export function rankRooms(rs: RoomRisk[]): RoomRisk[] {
  return [...rs].sort((a, b) => ORDER[a.level] - ORDER[b.level] || (a.dangerAt ?? Infinity) - (b.dangerAt ?? Infinity) || a.lowest - b.lowest || Number(b.room.sensitive) - Number(a.room.sensitive) || a.room.house - b.room.house)
}

/** One area tonight. */
export function areaReport(area: Area, weather: NightWeather, n: Night): AreaReport {
  const { rooms, ...rest } = area
  const night = inNight(weather, n)
  const coldest = night.reduce<NightHour | undefined>((a, h) => (!a || h.temp < a.temp ? h : a), undefined)
  const litAt = heatersOn(weather, n)
  const lw = leakWeather(weather, n, litAt)
  const ranked = rankRooms(rooms.map((r) => roomRisk(r, n, litAt, lw)))
  const likely = ranked.filter((r) => r.level === 'now' || r.level === 'likely')
  const firsts = likely.map((r) => r.dangerAt).filter((t): t is number => t !== undefined)
  return {
    area: rest,
    weather: { source: weather.source, fetchedAt: weather.fetchedAt },
    min: coldest && { temp: coldest.temp, t: coldest.t },
    cold: coldLevel(coldest?.temp),
    litAt,
    leakWeather: { dT: Math.round(lw.dT * 10) / 10, wind: Math.round(lw.wind * 10) / 10 },
    rooms: ranked,
    counts: {
      rooms: rooms.length,
      heaters: rooms.filter((r) => r.heater !== 'off').length,
      likely: likely.length,
      possible: ranked.filter((r) => r.level === 'possible').length,
      firstAt: firsts.length ? Math.min(...firsts) : undefined,
      boxes: rooms.filter((r) => r.box).length,
      boxesOnline: ranked.filter((r) => r.boxOnline).length,
      calls: ranked.filter((r) => r.call).length,
      visits: ranked.filter((r) => r.visit).length,
    },
  }
}

/** Every area tonight, the coldest first. An area with no forecast is left out rather than guessed. */
export function wardReport(areas: Area[], weather: Record<string, NightWeather | undefined>, n: Night): AreaReport[] {
  return areas
    .filter((a) => weather[a.id]?.hours.length)
    .map((a) => areaReport(a, weather[a.id]!, n))
    .sort((a, b) => (a.min?.temp ?? Infinity) - (b.min?.temp ?? Infinity) || b.counts.likely - a.counts.likely)
}

/** What the health worker's page shows: the same from the cloud for a signed-in worker, or from the sample in the browser. */
export interface WardData {
  night: Night
  generatedAt: number
  /** The signed-in worker; absent in the sample view. */
  worker?: string
  /** The air model asked about the described rooms (SageMaker), or the leak formula when it could not be reached. */
  air: { model?: string; described: number; rooms: number }
  /** Whether one sample room is linked to the site's live demo room. */
  demo?: { linked: boolean; online: boolean }
  areas: AreaReport[]
}

/** A live room as the site's API shows it: enough of its state to read a box's report from. */
export interface LiveRoom {
  heater?: Heater
  sensitive?: boolean
  knownAirChanges?: number
  state?: { t: number; updatedAt: number; forecast: Pick<Forecast, 'status' | 'at' | 'window'>; oxygen?: Pick<Oxygen, 'atHigh' | 'window' | 'ach' | 'short' | 'source'> }
  /** A simulated room runs its own night, faster than real time, from 10 PM on its own clock. */
  sim?: { nightStartedAt: number; controls?: { sleepers?: number; size?: number } }
}

/** A box counts as online while its last reading is this fresh. */
export const BOX_FRESH_MS = 5 * 60_000

/**
 * A live room's state as tonight's box report. A simulated room's night runs on its own clock from its own 10 PM, so its
 * times are laid on tonight's from bedtime; a real box's times are tonight's already.
 */
export function boxReportOf(room: LiveRoom, n: Night, now: number): BoxReport {
  const s = room.state
  if (!s || now - s.updatedAt > BOX_FRESH_MS) return { online: false, updatedAt: s?.updatedAt }
  const o = s.oxygen
  // firstDanger reads only the oxygen's times
  const oxy: OxygenForecast | undefined = o?.atHigh !== undefined ? { now: 0, settle: 0, airNeeded: 0, ach: o.ach, atHigh: o.atHigh, window: o.window } : undefined
  const first = firstDanger(s.forecast, oxy)
  const onTonight = (t: number) => (room.sim ? n.bedtime + (t - room.sim.nightStartedAt) : t)
  const learnt = o && (o.source === 'fit' || o.source === 'learned') ? o.ach : room.knownAirChanges
  return {
    online: true,
    updatedAt: s.updatedAt,
    ach: learnt,
    dangerNow: s.forecast.status === 'danger-now' || Boolean(o?.short && oxygenAlarm({ short: o.short, source: o.source })),
    dangerAt: first ? onTonight(first.at) : undefined,
    safe: !first && (s.forecast.status === 'safe' || s.forecast.status === 'clear'),
  }
}

// ── Open-Meteo: the forecast for a few points, free and with no key. Only the areas' coordinates are sent. ──

export const OPEN_METEO = 'https://api.open-meteo.com/v1/forecast'

/** One request for every area: hourly temperature and wind, in IST, from yesterday to tomorrow. */
export function openMeteoUrl(points: { lat: number; lng: number }[]): string {
  const q = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(4)).join(','),
    longitude: points.map((p) => p.lng.toFixed(4)).join(','),
    hourly: 'temperature_2m,wind_speed_10m',
    wind_speed_unit: 'ms',
    timezone: 'Asia/Kolkata',
    past_days: '1',
    forecast_days: '2',
  })
  return `${OPEN_METEO}?${q}`
}

interface OpenMeteoPoint {
  utc_offset_seconds?: number
  hourly?: { time?: string[]; temperature_2m?: (number | null)[]; wind_speed_10m?: (number | null)[] }
}

/** The night's hours (6 PM to 8 AM) for each point, in the order asked; a point the answer lacks is undefined. */
export function parseOpenMeteo(body: unknown, n: Night, fetchedAt: number): (NightWeather | undefined)[] {
  const list = (Array.isArray(body) ? body : [body]) as OpenMeteoPoint[]
  return list.map((p) => {
    const h = p?.hourly
    if (!h?.time || !h.temperature_2m) return undefined
    const offset = (p.utc_offset_seconds ?? 19_800) * 1000
    const hours: NightHour[] = []
    h.time.forEach((s, i) => {
      const [date, clock] = s.split('T')
      const [y, m, d] = date.split('-').map(Number)
      const [hh, mm] = clock.split(':').map(Number)
      const t = Date.UTC(y, m - 1, d, hh, mm) - offset
      const temp = h.temperature_2m![i]
      const wind = h.wind_speed_10m?.[i]
      if (t >= n.bedtime - 4 * HOUR && t <= n.morning + 2 * HOUR && typeof temp === 'number') hours.push({ t, temp, wind: typeof wind === 'number' ? wind : TYPICAL_NIGHT.wind })
    })
    return hours.length ? { hours, source: 'open-meteo', fetchedAt } : undefined
  })
}
