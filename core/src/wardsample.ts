import { randomRoom, shutAirChanges, TYPICAL_NIGHT } from './leak.ts'
import { rng, type Heater } from './room.ts'
import type { Area, Night, NightWeather, WardRoom } from './ward.ts'

/**
 * Sample areas for the health-worker view. The cities and their coordinates are real, for the weather only; every room
 * in them is made up here, from a seed, so the same list comes back every time. No names, no addresses, no numbers:
 * a room is a house and a lane number in a sample area.
 */

const HOUR = 3_600_000

export const SAMPLE_AREAS = [
  { id: 'lko', city: 'Lucknow', cityHi: 'लखनऊ', lat: 26.8467, lng: 80.9462, rooms: 14 },
  { id: 'knp', city: 'Kanpur', cityHi: 'कानपुर', lat: 26.4499, lng: 80.3319, rooms: 12 },
  { id: 'pat', city: 'Patna', cityHi: 'पटना', lat: 25.5941, lng: 85.1376, rooms: 12 },
  { id: 'del', city: 'Delhi', cityHi: 'दिल्ली', lat: 28.6139, lng: 77.209, rooms: 14 },
  { id: 'asr', city: 'Amritsar', cityHi: 'अमृतसर', lat: 31.634, lng: 74.8723, rooms: 10 },
] as const

/** The room linked to the site's live demo room, when the cloud can read it. */
export const DEMO_ROOM_ID = 'lko-01'

const pick = <T>(r: () => number, xs: readonly (readonly [T, number])[]): T => {
  let x = r() * xs.reduce((s, [, w]) => s + w, 0)
  for (const [v, w] of xs) if ((x -= w) < 0) return v
  return xs[xs.length - 1][0]
}
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r())

/** The sample areas with their rooms. Rooms with a box that is online report the rate it learned on earlier nights. */
export function sampleAreas(seed = 1): Area[] {
  return SAMPLE_AREAS.map((a, ai) => {
    const r = rng(seed * 1_009 + ai * 97 + 11)
    const rooms = Array.from({ length: a.rooms }, (_, i): WardRoom => {
      const heater = pick<Heater>(r, [
        ['gas-heater', 0.5],
        ['angithi', 0.4],
        ['off', 0.1],
      ])
      const room = randomRoom(r)
      const told = r() < 0.7
      const box = r() < 0.22
      const online = r() < 0.8
      // how well this particular room was put together, which only a box's own curve finds out
      const build = Math.exp(0.3 * normal(r))
      return {
        id: `${a.id}-${String(i + 1).padStart(2, '0')}`,
        house: i + 1,
        lane: 1 + Math.floor(r() * 4),
        heater,
        sleepers: 1 + Math.floor(r() * 5),
        sensitive: r() < 0.3,
        size: room.size,
        description: told || box ? room : undefined,
        box,
        phone: box || r() < 0.8,
        tonight: box ? (online ? { online, ach: Math.round(shutAirChanges(room, TYPICAL_NIGHT, build) * 1000) / 1000, from: 'sample' } : { online, from: 'sample' }) : undefined,
        lat: Math.round((a.lat + (r() - 0.5) * 0.014) * 1e5) / 1e5,
        lng: Math.round((a.lng + (r() - 0.5) * 0.016) * 1e5) / 1e5,
      }
    })
    return { id: a.id, city: a.city, cityHi: a.cityHi, lat: a.lat, lng: a.lng, rooms }
  })
}

/**
 * Open-Meteo's forecast for the night of 20 to 21 December 2026, 6 PM to 8 AM IST, as fetched for each area that
 * evening: the fallback when the forecast cannot be fetched, and the demo's night. Temperature °C, wind m/s.
 */
export const SAVED_NIGHT = {
  date: '2026-12-20',
  areas: {
    lko: { temp: [17.4, 16.3, 15.4, 14.4, 13.7, 13.3, 12.7, 12.1, 11.7, 11.3, 10.8, 10.3, 9.9, 10.2, 12.9], wind: [0.14, 0.32, 0.25, 0.36, 0.46, 0.3, 0.82, 0.76, 0.39, 0.15, 0.39, 0.58, 0.51, 0.25, 0.28] },
    knp: { temp: [18.6, 17.6, 16.6, 15.8, 15.2, 14.7, 14.2, 13.6, 13, 12.4, 11.9, 11.6, 11.2, 11.4, 13.6], wind: [0.78, 0.67, 1.27, 1.67, 1.42, 1.6, 1.72, 1.66, 1.6, 1.49, 1.34, 1.53, 1.05, 0.83, 0.56] },
    pat: { temp: [16.2, 15.9, 15.2, 14.5, 13.9, 13.6, 13.3, 12.9, 12.5, 12.3, 12, 11.7, 11.4, 12, 13.7], wind: [2.16, 2.11, 1.9, 1.51, 1.4, 1.24, 0.88, 0.97, 1.35, 1.65, 1.56, 1.74, 1.98, 2.07, 1.7] },
    del: { temp: [17.1, 16.4, 15.6, 14.9, 14.3, 14.1, 13.8, 13.6, 13.5, 13.1, 12.3, 12, 11.6, 11.5, 12.9], wind: [0.62, 0.92, 1.21, 1.39, 1.5, 1.57, 1.52, 1.1, 0.25, 0.21, 1.32, 1.26, 1.27, 1.4, 1.66] },
    asr: { temp: [16.1, 15.3, 14.2, 13.6, 13.3, 13.6, 13.1, 11.8, 11.1, 10.7, 10.7, 10.4, 10.1, 10.1, 11.4], wind: [0.25, 0.27, 0.51, 0.47, 1.08, 1.95, 1.21, 1.05, 1.08, 2.27, 2.69, 2.61, 2.36, 1.46, 1.77] },
  } as Record<string, { temp: number[]; wind: number[] }>,
}

/** The saved night laid on night `n`'s clock (6 PM onwards), labelled as what it is. */
export function savedNight(n: Night, areaId: string, source: NightWeather['source'] = 'fallback'): NightWeather | undefined {
  const s = SAVED_NIGHT.areas[areaId]
  if (!s) return undefined
  const start = n.bedtime - 4 * HOUR
  return { hours: s.temp.map((temp, i) => ({ t: start + i * HOUR, temp, wind: s.wind[i] })), source }
}
