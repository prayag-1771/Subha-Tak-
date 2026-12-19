import type { Forecast } from './types.ts'

/**
 * Bedtime forecast for a closed room.
 *
 * A room with a steady source (a gas heater or an angithi) and a steady trickle of fresh air
 * fills up along one curve, the well-mixed box model:
 *
 *     C(t) = A + B·e^(−k·t)
 *
 * k is how fast the room swaps its air with outside (air changes per hour), A is the level the
 * room settles at if nothing changes, and B is how far the room still is from A. The same curve
 * describes a room clearing after a window opens (B > 0), so one fit covers both.
 *
 * We fit it by trying many values of k and solving A and B exactly for each (ordinary least
 * squares on e^(−k·t)), keep the best, and report every fit that explains the data almost as
 * well as a time window instead of a single falsely precise minute.
 */

export interface Sample {
  t: number
  v: number
  driver?: Forecast['driver']
}

export interface ForecastOptions {
  /** Danger line on the index. */
  line?: number
  /** Minutes of build-up needed before we forecast. */
  minMinutes?: number
  /** Most recent minutes used for the fit. */
  windowMinutes?: number
  /** Bucket width for de-noising, ms. */
  bucketMs?: number
  /**
   * How fast this room swaps its air (air changes per hour), learned earlier from a calibration
   * run or a previous night. Early in a build-up the data alone barely pins this down, so a
   * learned value turns a wide guess into a tight forecast. The fit may still move it by ±40%.
   */
  knownAirChanges?: number
}

export const CLEAN = 5 // index below this counts as clean air
const HOUR = 3_600_000
// 0.08 … 120 air changes per hour. Even a "sealed" bedroom leaks (around 0.1–0.5 per hour), so slower
// values are not physical; allowing them only lets an early, nearly straight curve wander.
const K_GRID = Array.from({ length: 90 }, (_, i) => 0.08 * Math.pow(120 / 0.08, i / 89))

interface Fit {
  k: number
  A: number
  B: number
  sse: number
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Median per bucket: one spike from a sensor hiccup cannot move the forecast. */
function bucketise(samples: Sample[], bucketMs: number): Sample[] {
  const groups = new Map<number, Sample[]>()
  for (const s of samples) {
    const key = Math.floor(s.t / bucketMs)
    const g = groups.get(key)
    if (g) g.push(s)
    else groups.set(key, [s])
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => ({ t: median(g.map((s) => s.t)), v: median(g.map((s) => s.v)), driver: g[g.length - 1].driver }))
}

function gridFor(known?: number): number[] {
  if (!known || !(known > 0)) return K_GRID
  return Array.from({ length: 41 }, (_, i) => known * Math.pow(1.4, (i - 20) / 20)) // known ÷1.4 … ×1.4
}

function fitAll(pts: Sample[], grid: number[]): Fit[] {
  const t0 = pts[0].t
  const h = pts.map((p) => (p.t - t0) / HOUR)
  const v = pts.map((p) => p.v)
  const n = pts.length
  const vMean = v.reduce((a, b) => a + b, 0) / n
  const fits: Fit[] = []
  for (const k of grid) {
    const x = h.map((hh) => Math.exp(-k * hh))
    const xMean = x.reduce((a, b) => a + b, 0) / n
    let sxx = 0
    let sxv = 0
    for (let i = 0; i < n; i++) {
      sxx += (x[i] - xMean) ** 2
      sxv += (x[i] - xMean) * (v[i] - vMean)
    }
    if (sxx < 1e-12) continue
    const B = sxv / sxx
    const A = vMean - B * xMean
    let sse = 0
    for (let i = 0; i < n; i++) sse += (v[i] - A - B * x[i]) ** 2
    fits.push({ k, A, B, sse })
  }
  return fits
}

/** Epoch ms at which a fit crosses the line, or undefined if it never does. */
function crossing(f: Fit, line: number, t0: number): number | undefined {
  if (!(f.A > line) || !(f.B < 0)) return undefined
  const ratio = (line - f.A) / f.B
  if (!(ratio > 0 && ratio <= 1)) return undefined
  return t0 + (-Math.log(ratio) / f.k) * HOUR
}

/**
 * Learn how fast a room swaps its air from one long, clean curve: a whole night of build-up,
 * or the room clearing with the window shut after the heater goes off. Returns undefined
 * unless the curve pins the value down well.
 */
export function learnAirChanges(samples: Sample[], opts: { bucketMs?: number; minMinutes?: number } = {}): { airChangesPerHour: number; r2: number; minutes: number } | undefined {
  const pts = bucketise(samples, opts.bucketMs ?? 30_000)
  if (pts.length < 20) return undefined
  const minutes = (pts[pts.length - 1].t - pts[0].t) / 60_000
  if (minutes < (opts.minMinutes ?? 60)) return undefined
  const vs = pts.map((p) => p.v)
  if (Math.max(...vs) - Math.min(...vs) < 20) return undefined
  const vMean = vs.reduce((a, b) => a + b, 0) / vs.length
  const sst = vs.reduce((a, v) => a + (v - vMean) ** 2, 0)
  const fits = fitAll(pts, K_GRID)
  if (!fits.length) return undefined
  const best = fits.reduce((a, b) => (b.sse < a.sse ? b : a))
  const r2 = 1 - best.sse / sst
  if (r2 < 0.95 || best.k === K_GRID[0] || best.k === K_GRID[K_GRID.length - 1]) return undefined
  return { airChangesPerHour: best.k, r2, minutes }
}

export function forecast(samples: Sample[], opts: ForecastOptions = {}): Forecast {
  const line = opts.line ?? 100
  const minMinutes = opts.minMinutes ?? 8
  const windowMs = (opts.windowMinutes ?? 25) * 60_000
  const all = bucketise(samples, opts.bucketMs ?? 30_000)
  if (!all.length) return { status: 'learning', now: 0, driver: 'gas' }

  const last = all[all.length - 1]
  const now = last.v
  const driver = last.driver ?? 'gas'
  let pts = all.filter((p) => p.t >= last.t - windowMs)

  // A window opened or the fan came on: the curve turned. Fit only what came after the peak.
  let peak = 0
  pts.forEach((p, i) => {
    if (p.v > pts[peak].v) peak = i
  })
  const clearing = peak < pts.length - 4 && now < 0.9 * pts[peak].v
  if (clearing) pts = pts.slice(peak)
  else {
    // Fit only the current build-up: start at the last moment the room was clean.
    let start = 0
    for (let i = pts.length - 1; i >= 0; i--) {
      if (pts[i].v < CLEAN) {
        start = i
        break
      }
    }
    pts = pts.slice(start)
  }

  const minutes = (last.t - pts[0].t) / 60_000
  const base: Forecast = { status: 'learning', now, driver }

  if (now >= line) base.status = 'danger-now'
  if (pts.length < 8 || minutes < minMinutes) {
    if (base.status !== 'danger-now' && now < CLEAN && Math.max(...pts.map((p) => p.v)) < CLEAN) base.status = 'clear'
    return base
  }

  const vMean = pts.reduce((a, p) => a + p.v, 0) / pts.length
  const sst = pts.reduce((a, p) => a + (p.v - vMean) ** 2, 0)
  // A room clearing after a window opens breathes faster than it did sealed, so the learned
  // sealed-room value only applies while it is filling up.
  const fits = fitAll(pts, gridFor(clearing ? undefined : opts.knownAirChanges))
  if (!fits.length || sst < 1e-9) {
    if (base.status !== 'danger-now') base.status = now < CLEAN ? 'clear' : now < line ? 'safe' : 'danger-now'
    return { ...base, settle: now }
  }
  const best = fits.reduce((a, b) => (b.sse < a.sse ? b : a))
  const r2 = Math.max(0, 1 - best.sse / sst)
  const t0 = pts[0].t
  const settle = Math.max(0, best.A)

  const near = fits.filter((f) => f.sse <= best.sse * 1.25)
  const out: Forecast = {
    ...base,
    settle,
    airChangesPerHour: best.k,
    kRange: [Math.min(...near.map((f) => f.k)), Math.max(...near.map((f) => f.k))],
    fit: { r2, minutes, points: pts.length },
  }
  if (settle > 80 && best.B < 0) out.freshAirNeeded = settle / 80

  if (base.status === 'danger-now') return out
  if (settle < CLEAN && now < CLEAN) return { ...out, status: 'clear' }
  if (settle < line) return { ...out, status: 'safe' }

  const at = crossing(best, line, t0)
  if (at === undefined) return { ...out, status: 'safe' }
  const crossings = near.map((f) => crossing(f, line, t0)).filter((x): x is number => x !== undefined)
  const window: [number, number] = crossings.length ? [Math.min(...crossings), Math.max(...crossings)] : [at, at]
  return { ...out, status: 'danger-soon', at, etaMs: Math.max(0, at - last.t), window }
}

/**
 * May a room that was warned tonight now be told it is safe after all? Only when the forecast is calm and
 * settles clearly under the line AND the air has stopped climbing. Early in a build-up a curve fit can dip
 * under the line for a few minutes while a shut room is still filling; a room that someone actually fixed
 * (window open, heater out) stops rising. Measured in minutes of room time, so it works at any reading rate.
 */
export function safeAfterWarning(f: Forecast, samples: Sample[], line = 100, margin = 30): boolean {
  if (f.status !== 'safe' && f.status !== 'clear') return false
  if ((f.settle ?? 0) >= line - margin || !samples.length) return false
  const end = samples[samples.length - 1].t
  const mean = (from: number, to: number) => {
    const xs = samples.filter((p) => p.t > end - from * 60_000 && p.t <= end - to * 60_000)
    return xs.length ? xs.reduce((a, p) => a + p.v, 0) / xs.length : undefined
  }
  if (end - samples[0].t < 12 * 60_000) return false
  const now = mean(3, 0)
  const before = mean(13, 8)
  return now !== undefined && before !== undefined && now - before <= 1
}
