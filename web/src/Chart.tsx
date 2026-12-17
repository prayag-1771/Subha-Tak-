import type { Forecast } from '../../core/src/index.ts'
import { clockEn } from '../../core/src/index.ts'
import type { ReadingRow } from './api.ts'

const W = 760
const H = 280
const PAD = { l: 34, r: 16, t: 18, b: 30 }

/**
 * Tonight's chart: the Smoke-Gas Index so far (measured), where the room is heading (the fitted
 * curve, an estimate), the danger zone above the line, and the window in which it should cross.
 */
export function NightChart({ rows, forecast, now }: { rows: ReadingRow[]; forecast?: Forecast; now: number }) {
  const HOUR = 3_600_000
  const start = Math.min(rows[0]?.t ?? now - 2 * HOUR, now - 30 * 60_000)
  let end = now + 2 * HOUR
  if (forecast?.window) end = Math.max(end, forecast.window[1] + 30 * 60_000)
  end = Math.min(end, now + 8 * HOUR)

  const proj: { t: number; v: number }[] = []
  const k = forecast?.airChangesPerHour
  const A = forecast?.settle
  if (k && A !== undefined && forecast && forecast.status !== 'learning') {
    for (let t = now; t <= end; t += (end - now) / 80) proj.push({ t, v: A + (forecast.now - A) * Math.exp((-k * (t - now)) / HOUR) })
  }
  const yMax = Math.max(130, ...rows.map((r) => r.index), ...proj.map((p) => p.v)) * 1.06
  const x = (t: number) => PAD.l + ((t - start) / (end - start)) * (W - PAD.l - PAD.r)
  const y = (v: number) => H - PAD.b - (Math.max(0, v) / yMax) * (H - PAD.t - PAD.b)
  const line = (pts: { t: number; v: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('')
  const measured = rows.map((r) => ({ t: r.t, v: r.index }))
  const area = measured.length > 1 ? `${line(measured)}L${x(measured[measured.length - 1].t)},${y(0)}L${x(measured[0].t)},${y(0)}Z` : ''

  const ticks: number[] = []
  const step = end - start > 6 * HOUR ? 2 * HOUR : HOUR
  for (let t = Math.ceil(start / step) * step; t <= end; t += step) ticks.push(t)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Smoke-Gas Index tonight with forecast">
      <defs>
        <linearGradient id="measured-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#ff9f43" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ff9f43" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={y(100) - PAD.t} fill="#ff4d5e" opacity="0.06" />
      {forecast?.status === 'danger-soon' && forecast.window && (
        <rect x={x(forecast.window[0])} width={Math.max(2, x(forecast.window[1]) - x(forecast.window[0]))} y={PAD.t} height={H - PAD.t - PAD.b} fill="#ff4d5e" opacity="0.1" rx="4" />
      )}
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke={v === 100 ? '#ff4d5e' : '#ffffff'} strokeOpacity={v === 100 ? 0.8 : 0.06} strokeDasharray={v === 100 ? '5 5' : undefined} />
          <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#5d6690" className="tabular">
            {v}
          </text>
        </g>
      ))}
      <text x={W - PAD.r} y={y(100) - 8} textAnchor="end" fontSize="11" fill="#ff4d5e">
        danger line
      </text>
      {ticks.map((t) => (
        <text key={t} x={x(t)} y={H - 8} textAnchor="middle" fontSize="11" fill="#5d6690" className="tabular">
          {clockEn(t)}
        </text>
      ))}
      <line x1={x(now)} x2={x(now)} y1={PAD.t} y2={H - PAD.b} stroke="#ffffff" strokeOpacity="0.18" />
      {area && <path d={area} fill="url(#measured-fill)" />}
      {proj.length > 1 && <path d={line(proj)} fill="none" stroke="#c7d2fe" strokeWidth="2" strokeDasharray="4 6" strokeLinecap="round" />}
      {measured.length > 1 && <path d={line(measured)} fill="none" stroke="#ff9f43" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
      {measured.length > 0 && <circle cx={x(now)} cy={y(forecast?.now ?? measured[measured.length - 1].v)} r="5" fill="#ffffff" />}
      {forecast?.status === 'danger-soon' && forecast.at && <circle cx={x(forecast.at)} cy={y(100)} r="6" fill="#070b1f" stroke="#ff4d5e" strokeWidth="3" />}
      {!measured.length && (
        <text x={W / 2} y={H / 2} textAnchor="middle" fontSize="13" fill="#5d6690">
          The night has just started
        </text>
      )}
    </svg>
  )
}
