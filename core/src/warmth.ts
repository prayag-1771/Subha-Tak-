// When the heater burned, from the box's thermometer (the DHT11). It plays no part in the Smoke-Gas Index or in
// any alarm: it only tells the family, and the morning report, when the room warmed and when it cooled again.
//
// A room that warms STEP degrees or more above its coldest reading has a heater going; it went on at that coldest
// moment, where the rise began. A room that then falls STEP degrees or more from its warmest has had the heater
// turned off, or been aired (an open window and the fan look the same to a thermometer); that began at its
// warmest moment. If it warms STEP again, the heater is back on. The DHT11 reads whole degrees and wobbles by one,
// so the step is two degrees and each reading is the median of the five around it.

export const WARMTH_STEP = 2

export interface Warmth {
  /** When the room began to warm: the heater going on. */
  onAt?: number
  /** When the room began to cool after warming, if it has not warmed again since. */
  offAt?: number
  /** The temperature when the heater went on, and the warmest the room got (°C). */
  from?: number
  peak?: number
  /** The relative humidity when the heater went on and at its warmest (%): a gas heater's flame makes water vapour. */
  rhFrom?: number
  rhPeak?: number
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

export function warmthOf(rows: { t: number; temp: number; rh?: number }[], step = WARMTH_STEP): Warmth {
  // a failed DHT read comes through as -99
  const ok = rows.filter((r) => Number.isFinite(r.temp) && r.temp > -50)
  if (ok.length < 5) return {}
  const smooth = ok.map((r, i) => {
    const near = ok.slice(Math.max(0, i - 2), i + 3)
    return { t: r.t, temp: median(near.map((x) => x.temp)), rh: r.rh === undefined ? undefined : median(near.map((x) => x.rh ?? r.rh!)) }
  })
  const out: Warmth = {}
  let low = smooth[0]
  let high = smooth[0]
  let warm = false
  for (const r of smooth) {
    if (!warm) {
      if (r.temp <= low.temp) low = r
      if (r.temp - low.temp >= step) {
        warm = true
        if (out.onAt === undefined) {
          out.onAt = low.t
          out.from = low.temp
          out.rhFrom = low.rh
        }
        out.offAt = undefined
        high = r
      }
    } else {
      if (r.temp >= high.temp) high = r
      if (out.peak === undefined || high.temp > out.peak) {
        out.peak = high.temp
        out.rhPeak = high.rh
      }
      if (high.temp - r.temp >= step) {
        warm = false
        out.offAt = high.t
        low = r
      }
    }
  }
  return out
}
