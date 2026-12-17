import type { Baseline, Reading } from './types.ts'

/**
 * The Smoke-Gas Index (SGI) folds the room's sensors into one number:
 * 0 = the room's own clean air, 100 = our danger line.
 *
 * Cheap MQ sensors drift and differ unit to unit, so each one is compared with its own
 * clean-air baseline instead of being converted to ppm. The index tracks how much
 * combustion gas and smoke have built up. It is an estimate, not a carbon monoxide reading.
 *
 * The danger lines are tuned in our sealed-box runs (see docs/validation.md) and sit well
 * below what the sensors read in a room with a burning heater and no ventilation.
 */
export const LINES = {
  /** PM2.5 rise above baseline, µg/m³ (coal and wood smoke). */
  pm25: 250,
  /** MQ-2 resistance drop, as baseline/now ratio (LPG, CO at high levels, smoke). */
  gasRise: 2.5,
  /** MQ-135 resistance drop, as baseline/now ratio (CO₂ and combustion gases). */
  airRise: 2.0,
}

const ADC_MAX = 1023

/**
 * How far an MQ sensor's resistance has fallen compared with clean air.
 * The module outputs a voltage across a load resistor, so Rs ∝ (1023 / adc − 1);
 * gas lowers Rs, so the ratio baseline/now rises above 1 as gas builds up.
 */
export function mqRise(adc: number, baselineAdc: number): number {
  const a = Math.min(Math.max(adc, 1), ADC_MAX - 1)
  const b = Math.min(Math.max(baselineAdc, 1), ADC_MAX - 1)
  return (ADC_MAX / b - 1) / (ADC_MAX / a - 1)
}

/** Inverse of {@link mqRise}: the ADC value an MQ sensor shows for a given rise. Used by the simulator. */
export function mqAdcFor(rise: number, baselineAdc: number): number {
  const r = Math.max(rise, 1e-6)
  return ADC_MAX / (1 + (ADC_MAX / baselineAdc - 1) / r)
}

export interface Index {
  value: number
  driver: 'smoke' | 'gas' | 'air'
  parts: { smoke: number; gas: number; air: number }
}

export function smokeGasIndex(r: Reading, base: Baseline): Index {
  const parts = {
    smoke: Math.max(0, r.pm25 - base.pm25) / LINES.pm25,
    gas: Math.max(0, mqRise(r.gas, base.gas) - 1) / (LINES.gasRise - 1),
    air: Math.max(0, mqRise(r.air, base.air) - 1) / (LINES.airRise - 1),
  }
  const driver = (Object.keys(parts) as Array<keyof typeof parts>).reduce((a, b) => (parts[b] > parts[a] ? b : a))
  return { value: 100 * parts[driver], driver, parts }
}

/** Median of each field over clean-air readings: the room's own reference. */
export function baselineFrom(readings: Reading[]): Baseline {
  const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b)
    const m = s.length >> 1
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
  }
  if (!readings.length) throw new Error('baseline needs at least one reading')
  return {
    pm25: median(readings.map((r) => r.pm25)),
    gas: median(readings.map((r) => r.gas)),
    air: median(readings.map((r) => r.air)),
  }
}
