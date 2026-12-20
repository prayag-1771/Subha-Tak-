import { HEATER_KW, O2_OUTSIDE, oxygenShortfall } from './oxygen.ts'
import { LINES, mqAdcFor } from './risk.ts'
import type { Baseline, Reading } from './types.ts'

/**
 * A simulated bedroom on a winter night, for the always-on demo room and for tests.
 * Same well-mixed box model the forecast assumes: each pollutant settles at source / ventilation.
 * Levels are kept as fractions of each sensor's danger line, then turned into raw sensor
 * values so the simulated room flows through exactly the same code as real hardware.
 */

export type Heater = 'gas-heater' | 'angithi' | 'off'

export interface RoomControls {
  heater: Heater
  window: 'closed' | 'crack' | 'open'
  door: 'closed' | 'ajar'
  fan: boolean
  /** People sleeping in the room (their breath adds CO₂). */
  sleepers: number
  /** Floor area relative to a small 10 × 10 ft bedroom (1). A bigger room dilutes the same heater. */
  size?: number
  /** How fast this room changes its air with the window and door shut (see leak.ts). Undefined: a tight room, ACH.sealed. */
  leak?: number
}

export const DEFAULT_CONTROLS: RoomControls = { heater: 'gas-heater', window: 'closed', door: 'closed', fan: false, sleepers: 3 }

/** Air changes per hour for a small bedroom (rough, documented estimates). */
export const ACH = { sealed: 0.25, crack: 1.5, open: 6, doorAjar: 1, fan: 5 }

/** Source strength per heater: the level (× danger line) it would hold the room at with 1 air change per hour. */
const SOURCE: Record<Heater, { smoke: number; gas: number; air: number; heat: number; moisture: number }> = {
  'gas-heater': { smoke: 0.03, gas: 0.45, air: 0.3, heat: 8, moisture: 12 },
  angithi: { smoke: 0.5, gas: 0.4, air: 0.25, heat: 6, moisture: 2 },
  off: { smoke: 0, gas: 0, air: 0, heat: 0, moisture: 0 },
}

export const DEFAULT_BASELINE: Baseline = { pm25: 35, gas: 180, air: 210 }

export function airChanges(c: RoomControls): number {
  let ach = c.leak ?? ACH.sealed
  if (c.window === 'crack') ach += ACH.crack
  if (c.window === 'open') ach += ACH.open
  if (c.door === 'ajar') ach += ACH.doorAjar
  if (c.fan) ach += ACH.fan
  return ach
}

/** Small seeded PRNG so a simulated night is reproducible. */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface RoomState {
  t: number
  smoke: number
  gas: number
  air: number
  temp: number
  rh: number
  /** Oxygen, %. No sensor in the kit measures it; the simulation keeps the true value so forecasts can be checked. */
  o2: number
}

export class RoomSim {
  state: RoomState
  readonly base: Baseline
  readonly outdoor: { temp: number; rh: number }
  /** The heater's real output in kW, which the forecast is not told (undefined: its typical setting). */
  kw?: number
  private rand: () => number
  constructor(start: number, base: Baseline = DEFAULT_BASELINE, seed = 7, outdoor = { temp: 8, rh: 70 }) {
    this.base = base
    this.outdoor = outdoor
    this.state = { t: start, smoke: 0, gas: 0, air: 0, temp: outdoor.temp + 5, rh: 55, o2: O2_OUTSIDE }
    this.rand = rng(seed)
  }

  private noise(scale: number): number {
    return (this.rand() + this.rand() + this.rand() - 1.5) * scale
  }

  /** Advance the room by dtMs under the given controls and return what the sensors would read. */
  step(dtMs: number, c: RoomControls): Reading {
    const h = dtMs / 3_600_000
    const ach = airChanges(c)
    // a heater turned up burns more fuel: more exhaust and more oxygen used, in step
    const turned = c.heater === 'off' || this.kw === undefined ? 1 : this.kw / HEATER_KW[c.heater][1]
    const src = Object.fromEntries(Object.entries(SOURCE[c.heater]).map(([k, v]) => [k, v * turned])) as (typeof SOURCE)[Heater]
    const decay = Math.exp(-ach * h)
    const settle = (s: number) => s / (ach * (c.size ?? 1))
    const s = this.state
    s.smoke = settle(src.smoke) + (s.smoke - settle(src.smoke)) * decay
    s.gas = settle(src.gas) + (s.gas - settle(src.gas)) * decay
    s.air = settle(src.air + 0.03 * c.sleepers) + (s.air - settle(src.air + 0.03 * c.sleepers)) * decay
    const short = oxygenShortfall(c, ach, this.kw)
    // a stored night from before oxygen was tracked starts from fresh air
    const o2 = Number.isFinite(s.o2) ? s.o2 : O2_OUTSIDE
    s.o2 = O2_OUTSIDE - (short + (O2_OUTSIDE - o2 - short) * decay)
    const tempTarget = this.outdoor.temp + 5 + src.heat / (1 + ach / 2)
    const rhTarget = Math.min(95, 55 + src.moisture / (1 + ach / 2) + 2 * c.sleepers)
    const thermal = Math.exp(-h / 0.7)
    s.temp = tempTarget + (s.temp - tempTarget) * thermal
    s.rh = rhTarget + (s.rh - rhTarget) * thermal
    s.t += dtMs
    const pm25 = Math.max(0, Math.round(this.base.pm25 + s.smoke * LINES.pm25 + this.noise(3)))
    // smoke from a flame is almost all fine particles; the room's own dust is coarser (no extra noise: the same seed must give the same night)
    const smoke = Math.max(0, pm25 - this.base.pm25)
    return {
      t: s.t,
      pm25,
      pm1: Math.round(this.base.pm25 * 0.65 + smoke * 0.8),
      pm10: Math.round(this.base.pm25 * 1.7 + smoke * 1.1),
      gas: Math.round(mqAdcFor(1 + s.gas * (LINES.gasRise - 1), this.base.gas) + this.noise(2.5)),
      air: Math.round(mqAdcFor(1 + s.air * (LINES.airRise - 1), this.base.air) + this.noise(2.5)),
      temp: Math.round(s.temp * 10) / 10,
      rh: Math.round(s.rh),
      fan: c.fan,
    }
  }
}
