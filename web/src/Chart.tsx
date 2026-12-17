import type { Forecast } from '../../core/src/index.ts'
import { clockEn } from '../../core/src/index.ts'
import type { ReadingRow } from './api.ts'

const W = 720
const H = 260
const PAD = { l: 36, r: 12, t: 14, b: 26 }

/**
 * Tonight's chart: the Smoke-Gas Index so far (measured), where the room is heading (the fitted
 * curve, an estimate), the danger line, and the window in which it is expected to cross it.
 */
export function NightChart({ rows, forecast, now }: { rows: ReadingRow[]; forecast?: Forecast; now: number }) {
  const HOUR = 3_600_000
  const start = Math.min(rows[0]?.t ?? now - 2 * HOUR, now - 30 * 60_000)
  let end = now + 2 * HOUR
  if (forecast?.window) end = Math.max(end, forecast.window[1] + 30 * 60_000)
  end = Math.min(end, now + 8 * HOUR)

  // projected curve from now: C(t) = A + (C_now − A)·e^(−k·Δt)
  const proj: { t: number; v: number }[] = []
  const k = forecast?.airChangesPerHour
  const A = forecast?.settle
  if (k && A !== undefined && forecast && forecast.status !== 'learning') {
    for (let t = now; t <= end; t += (end - now) / 60) proj.push({ t, v: A + (forecast.now - A) * Math.exp((-k * (t - now)) / HOUR) })
  }
  const yMax = Math.max(140, ...rows.map((r) => r.index), ...proj.map((p) => p.v)) * 1.05
  const x = (t: number) => PAD.l + ((t - start) / (end - start)) * (W - PAD.l - PAD.r)
  const y = (v: number) => H - PAD.b - (Math.max(0, v) / yMax) * (H - PAD.t - PAD.b)
  const line = (pts: { t: number; v: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('')

  const ticks: number[] = []
  const step = end - start > 6 * HOUR ? 2 * HOUR : HOUR
  for (let t = Math.ceil(start / step) * step; t <= end; t += step) ticks.push(t)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Smoke-Gas Index tonight with forecast">
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke={v === 100 ? '#ff5a5f' : '#263161'} strokeDasharray={v === 100 ? '6 5' : undefined} />
          <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#8f99c2">
            {v}
          </text>
        </g>
      ))}
      <text x={W - PAD.r} y={y(100) - 6} textAnchor="end" fontSize="11" fill="#ff5a5f">
        danger line
      </text>
      {forecast?.status === 'danger-soon' && forecast.window && (
        <rect x={x(forecast.window[0])} width={Math.max(2, x(forecast.window[1]) - x(forecast.window[0]))} y={PAD.t} height={H - PAD.t - PAD.b} fill="#ff5a5f" opacity="0.12" />
      )}
      {ticks.map((t) => (
        <text key={t} x={x(t)} y={H - 8} textAnchor="middle" fontSize="11" fill="#8f99c2">
          {clockEn(t)}
        </text>
      ))}
      <line x1={x(now)} x2={x(now)} y1={PAD.t} y2={H - PAD.b} stroke="#c9d4ff" opacity="0.35" />
      <text x={x(now) + 4} y={PAD.t + 10} fontSize="11" fill="#c9d4ff">
        now
      </text>
      {proj.length > 1 && <path d={line(proj)} fill="none" stroke="#c9d4ff" strokeWidth="2" strokeDasharray="5 5" />}
      {rows.length > 1 && <path d={line(rows.map((r) => ({ t: r.t, v: r.index })))} fill="none" stroke="#f6b94a" strokeWidth="2.5" strokeLinejoin="round" />}
      {forecast?.status === 'danger-soon' && forecast.at && <circle cx={x(forecast.at)} cy={y(100)} r="5" fill="#ff5a5f" />}
    </svg>
  )
}
