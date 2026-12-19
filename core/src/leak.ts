import { ROOM_M3 } from './oxygen.ts'
import { rng } from './room.ts'

/**
 * How fast a shut room changes its air, from how it is built.
 *
 * A shut room still leaks: through the walls and roof, round the window frames, under the door and through a
 * roshandan (the small ventilator high on the wall). The LBL infiltration model (Sherman and Grimsrud, used in
 * the ASHRAE handbook) turns the room's leakage area into a flow: Q = A · √(Cs·ΔT + Cw·U²), driven by the warm
 * room against the cold night (ΔT) and the wind (U). The leakage area of each part below is our own rough
 * assumption, not a measurement. A box on the wall replaces all of it with the rate it learns from the curve.
 */
export interface RoomDescription {
  /** Floor area relative to a small 10 × 10 ft bedroom. */
  size: number
  /** Brick and concrete; brick under a tin or asbestos sheet roof; mud or stone. */
  build: 'pucca' | 'tin-roof' | 'kutcha'
  /** How many windows open to the outside. */
  windows: number
  /** The window frames: old wood, aluminium sliding, or tight glass that seals. */
  frame: 'wood' | 'aluminium' | 'tight'
  /** The roshandan: none, shut or stuffed, or open. */
  vent: 'none' | 'shut' | 'open'
  /** A gap under the door that nothing blocks. */
  doorGap: boolean
  /** Ground floor, or higher up where the wind reaches the room. */
  floor: 'ground' | 'upper'
}

/** Effective leakage area of each part, cm². Our assumptions, for a small room; the walls scale with the room. */
export const LEAK_CM2 = {
  build: { pucca: 14, 'tin-roof': 40, kutcha: 65 },
  frame: { wood: 18, aluminium: 10, tight: 3 },
  vent: { none: 0, shut: 20, open: 300 },
  door: 8,
  doorGap: 45,
} as const

/** Stack coefficient for a one-storey home, (L/s)² per cm⁴ per K. */
export const STACK = 0.000145
/** Wind coefficient: a ground-floor room is sheltered by its neighbours, an upper room less so. (L/s)² per cm⁴ per (m/s)². */
export const WIND = { ground: 0.000193, upper: 0.000319 } as const

/** How far the room is warmer than outside (K) and the wind (m/s). */
export interface Weather {
  dT: number
  wind: number
}
/** A still winter night with a heater on: 15 K warmer inside, a light wind. */
export const TYPICAL_NIGHT: Weather = { dT: 15, wind: 1.5 }

/** The room's effective leakage area, cm². */
export function leakArea(d: RoomDescription): number {
  const walls = LEAK_CM2.build[d.build] * d.size ** 0.75
  return walls + d.windows * LEAK_CM2.frame[d.frame] + LEAK_CM2.vent[d.vent] + (d.doorGap ? LEAK_CM2.doorGap : LEAK_CM2.door)
}

/**
 * Air changes an hour with the window and door shut. `build` scales the whole leakage area for how well this
 * particular room was put together (1: as assumed); a real room is rarely exactly the table above.
 */
export function shutAirChanges(d: RoomDescription, w: Weather = TYPICAL_NIGHT, build = 1): number {
  const litres = leakArea(d) * build * Math.sqrt(STACK * w.dT + WIND[d.floor] * w.wind ** 2)
  return (litres * 3.6) / (ROOM_M3 * d.size)
}

/** The answers in the order the model is trained on: everything a family can tell without a tape measure. */
export const FEATURES = ['size', 'build', 'windows', 'frame', 'vent', 'doorGap', 'floor'] as const

const CODES = {
  build: ['pucca', 'tin-roof', 'kutcha'],
  frame: ['tight', 'aluminium', 'wood'],
  vent: ['none', 'shut', 'open'],
  floor: ['ground', 'upper'],
} as const

/** One row of numbers for the model: categories become their place in the lists above (least leaky first). */
export function featureRow(d: RoomDescription): number[] {
  return [Math.round(d.size * 100) / 100, CODES.build.indexOf(d.build), d.windows, CODES.frame.indexOf(d.frame), CODES.vent.indexOf(d.vent), d.doorGap ? 1 : 0, CODES.floor.indexOf(d.floor)]
}

const SIZES = [1, 1.2, 1.44, 1.8, 2.24]
const weighted = <T>(r: () => number, xs: readonly (readonly [T, number])[]): T => {
  let x = r() * xs.reduce((s, [, w]) => s + w, 0)
  for (const [v, w] of xs) if ((x -= w) < 0) return v
  return xs[xs.length - 1][0]
}

/** A bedroom as they come in a North Indian town in winter: mostly brick, aluminium or wooden windows, gaps stuffed or not. */
export function randomRoom(r: () => number, size?: number): RoomDescription {
  return {
    size: size ?? SIZES[Math.floor(r() * SIZES.length)],
    build: weighted(r, [
      ['pucca', 0.7],
      ['tin-roof', 0.15],
      ['kutcha', 0.15],
    ]),
    windows: weighted(r, [
      [0, 0.1],
      [1, 0.6],
      [2, 0.3],
    ]),
    frame: weighted(r, [
      ['wood', 0.35],
      ['aluminium', 0.45],
      ['tight', 0.2],
    ]),
    vent: weighted(r, [
      ['none', 0.45],
      ['shut', 0.4],
      ['open', 0.15],
    ]),
    doorGap: r() < 0.4,
    floor: r() < 0.6 ? 'ground' : 'upper',
  }
}

/** A night's weather and how well this room was built, drawn the way the training rooms and test nights draw them. */
export function randomNight(r: () => number): { weather: Weather; build: number } {
  const normal = () => {
    const u = Math.max(1e-9, r())
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r())
  }
  return { weather: { dT: 8 + r() * 14, wind: r() * 4 }, build: Math.exp(0.3 * normal()) }
}

/** A described room's shut rate on one night of its life: the same room, a different night's cold and wind. */
export function nightLeak(d: RoomDescription, night: number): number {
  return shutAirChanges(d, randomNight(rng(night * 7_919 + 3)).weather)
}

/** Is this a description the model can take? Guards the public API. */
export function isRoomDescription(x: unknown): x is RoomDescription {
  const d = x as RoomDescription
  return (
    typeof d === 'object' &&
    d !== null &&
    typeof d.size === 'number' &&
    d.size >= 0.5 &&
    d.size <= 4 &&
    (CODES.build as readonly string[]).includes(d.build) &&
    Number.isInteger(d.windows) &&
    d.windows >= 0 &&
    d.windows <= 4 &&
    (CODES.frame as readonly string[]).includes(d.frame) &&
    (CODES.vent as readonly string[]).includes(d.vent) &&
    typeof d.doorGap === 'boolean' &&
    (CODES.floor as readonly string[]).includes(d.floor)
  )
}
