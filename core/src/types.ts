/** One reading from a room node (real hardware or the cloud simulator). */
export interface Reading {
  /** Epoch milliseconds. For the simulated room this is simulated clock time. */
  t: number
  /** PM2.5 in µg/m³ from the PMS7003. */
  pm25: number
  /** PM1 and PM10 in µg/m³, from the same PMS7003 frame. Shown and stored; the index uses PM2.5. */
  pm1?: number
  pm10?: number
  /** MQ-2 analog output, 0–1023 (combustible gas, LPG, smoke). */
  gas: number
  /** MQ-135 analog output, 0–1023 (combustion gases and stale air). */
  air: number
  /** Temperature in °C (DHT11). */
  temp: number
  /** Relative humidity in % (DHT11). */
  rh: number
  /** Whether the exhaust fan relay is on. */
  fan?: boolean
}

/** Clean-air reference for one room, measured when the room is known to be fresh. */
export interface Baseline {
  pm25: number
  gas: number
  air: number
}

/** What the forecast engine concludes about the room right now. */
export type ForecastStatus =
  | 'learning' //   not enough build-up data yet
  | 'clear' //      nothing is building up
  | 'safe' //       it is building up, but will settle below the danger line
  | 'danger-soon' // it will cross the danger line, and we know roughly when
  | 'danger-now' //  it is above the danger line

export interface Forecast {
  status: ForecastStatus
  /** Smoke-Gas Index now (0 = clean air, 100 = danger line). */
  now: number
  /** Which sensor is driving the index. */
  driver: 'smoke' | 'gas' | 'air'
  /** Level the room is heading towards if nothing changes. */
  settle?: number
  /** Milliseconds from now until the danger line is crossed. */
  etaMs?: number
  /** Earliest and latest crossing time (epoch ms) among fits that explain the data about as well. */
  window?: [number, number]
  /** Best estimate of the crossing time (epoch ms). */
  at?: number
  /** How fast the room swaps its air with outside, in air changes per hour (estimate). */
  airChangesPerHour?: number
  /** Lowest and highest air-change rate among fits that explain the data about as well. */
  kRange?: [number, number]
  /** How many times more fresh air the room needs to stay below 80% of the danger line. */
  freshAirNeeded?: number
  /** Fit quality, so every number can be labelled honestly. */
  fit?: { r2: number; minutes: number; points: number }
}
