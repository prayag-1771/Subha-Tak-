// One night in a closed room: plays the room model minute by minute from when the heater goes on until 7 AM,
// scores it with the Smoke-Gas Index, follows the oxygen, and asks the forecast engine what it would have said at
// bedtime about both.
import {
  DEFAULT_BASELINE,
  O2_CUTOFF,
  RoomSim,
  airChanges,
  firstDanger,
  forecast,
  oxygenForecast,
  smokeGasIndex,
  type Danger,
  type Forecast,
  type Heater,
  type OxygenForecast,
  type RoomControls,
  type RoomDescription,
} from '../../core/src/index.ts'
import { t } from './lang.ts'

export const HOUR = 3_600_000
export const MIN = 60_000

export interface Plan {
  heater: Heater
  size: 'small' | 'medium' | 'large'
  window: RoomControls['window']
  door: RoomControls['door']
  fan: boolean
  sleepers: number
  on: number // hour of the evening the heater goes on (21 = 9 PM)
  hours: number | null // how long it burns; null = all night
  sensitive: boolean // a baby or an elderly person sleeps here: the danger line is 80, not 100
  /** How the room is built, if the family has said; null plays it as a tight room. Its size comes from `size`. */
  built: Built | null
}

export type Built = Omit<RoomDescription, 'size'>
/** What the panel starts from when a family begins to describe their room: a town bedroom. */
export const BUILT_START: Built = { build: 'pucca', windows: 1, frame: 'aluminium', vent: 'none', doorGap: false, floor: 'ground' }
export const describeRoom = (p: Plan): RoomDescription | undefined => (p.built ? { ...p.built, size: SIZE[p.size].f } : undefined)

export const SIZE = {
  small: { f: 1, label: 'Small', hi: 'छोटा', note: '10 × 10 ft' },
  medium: { f: 1.44, label: 'Medium', hi: 'मझोला', note: '12 × 12 ft' },
  large: { f: 2.24, label: 'Large', hi: 'बड़ा', note: '14 × 16 ft' },
}
export const DEFAULT: Plan = { heater: 'gas-heater', size: 'small', window: 'closed', door: 'closed', fan: false, sleepers: 3, on: 21, hours: null, sensitive: false, built: null }

export interface Point {
  t: number
  v: number
  /** Oxygen in the room model, %. */
  o2: number
}
export interface Night {
  points: Point[]
  crossAt?: number
  /** When the oxygen first reaches the heater cut-off level, 18%. */
  o2At?: number
  o2Min: number
  /** The first danger of the night, whichever it is. */
  dangerAt?: number
  cause?: 'air' | 'oxygen'
  peak: number
  minutesAbove: number
  bedtime: number
  told: Forecast
  toldO2: OxygenForecast
  /** What the box would warn about at bedtime: the earlier of the two forecasts. */
  first?: Danger
  line: number
}

export const clamp = (v: number, a = 0, b = 1) => Math.min(Math.max(v, a), b)

/** The hour on a room's clock, on a 21-to-31 scale (31 is 7 AM). Daytime counts as morning, early evening as 9 PM. */
export function hourOf(t: number): number {
  const d = new Date(t + 5.5 * HOUR)
  const h = d.getUTCHours() + d.getUTCMinutes() / 60
  return h < 12 ? clamp(h + 24, 24, 31) : h < 17 ? 31 : Math.max(h, 21)
}

/** Midnight in India today, so "tonight" lands on real clock times. */
function tonight(): number {
  const ist = 5.5 * HOUR
  return Math.floor((Date.now() + ist) / (24 * HOUR)) * 24 * HOUR - ist
}

/** `leak`: how fast the shut room changes its air (from its description); undefined plays a tight room. */
export function simulate(p: Plan, leak?: number): Night {
  const line = p.sensitive ? 80 : 100
  const day = tonight()
  const start = day + p.on * HOUR
  const end = day + 31 * HOUR // 7 AM
  const off = p.hours === null ? Infinity : start + p.hours * HOUR
  const sim = new RoomSim(start, DEFAULT_BASELINE, 11)
  const points: Point[] = []
  for (let t = start; t < end; t += MIN) {
    const r = sim.step(MIN, { heater: t < off ? p.heater : 'off', window: p.window, door: p.door, fan: p.fan, sleepers: p.sleepers, size: SIZE[p.size].f, leak })
    points.push({ t: r.t, v: Math.max(0, Math.round(smokeGasIndex(r, DEFAULT_BASELINE).value * 10) / 10), o2: sim.state.o2 })
  }
  const o2At = points.find((x) => x.o2 <= O2_CUTOFF)?.t
  const o2Min = Math.min(...points.map((x) => x.o2))
  // a 5-minute rolling mean decides the crossing, so one noisy reading does not
  let crossAt: number | undefined
  let minutesAbove = 0
  for (let i = 0; i < points.length; i++) {
    const w = points.slice(Math.max(0, i - 4), i + 1)
    const m = w.reduce((a, b) => a + b.v, 0) / w.length
    if (m >= line) {
      minutesAbove++
      crossAt ??= points[i].t
    }
  }
  const bedtime = start + 40 * MIN
  // the box learns each room's air-change rate on its first nights; the planner knows it exactly
  const ach = airChanges({ heater: p.heater, window: p.window, door: p.door, fan: p.fan, sleepers: p.sleepers, leak })
  const told = forecast(
    points.filter((x) => x.t <= bedtime),
    { line, knownAirChanges: ach },
  )
  const toldO2 = oxygenForecast({ heater: p.heater, size: SIZE[p.size].f, sleepers: p.sleepers }, { ach, since: start, now: bedtime })
  const first = firstDanger(told, toldO2.atHigh && toldO2.now > O2_CUTOFF ? toldO2 : undefined)
  const dangerAt = crossAt === undefined ? o2At : o2At === undefined ? crossAt : Math.min(crossAt, o2At)
  const cause = dangerAt === undefined ? undefined : dangerAt === o2At ? 'oxygen' : 'air'
  return { points, crossAt, o2At, o2Min, dangerAt, cause, peak: Math.max(...points.map((x) => x.v)), minutesAbove, bedtime, told, toldO2, first, line }
}

export const FIXES = (): { label: string; apply: (p: Plan) => Plan | null }[] => [
  { label: t('Open the window a little', 'खिड़की थोड़ी खोलिए'), apply: (p) => (p.window === 'closed' ? { ...p, window: 'crack' } : null) },
  { label: t('Leave the door ajar', 'दरवाज़ा थोड़ा खुला रखिए'), apply: (p) => (p.door === 'closed' ? { ...p, door: 'ajar' } : null) },
  { label: t('Run the exhaust fan', 'एग्ज़ॉस्ट फ़ैन चलाइए'), apply: (p) => (!p.fan ? { ...p, fan: true } : null) },
  { label: t('Heater off after 1 hour', '1 घंटे बाद हीटर बंद'), apply: (p) => (p.heater !== 'off' && (p.hours === null || p.hours > 1) ? { ...p, hours: 1 } : null) },
  { label: t('Heater out of the room', 'हीटर कमरे से बाहर'), apply: (p) => (p.heater !== 'off' ? { ...p, heater: 'off' } : null) },
]
