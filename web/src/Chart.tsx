import type { Forecast } from '../../core/src/index.ts'
import { clockEn } from '../../core/src/index.ts'
import type { ReadingRow } from './api.ts'

const W = 900
const H = 280
const PAD = { l: 40, r: 18, t: 16, b: 30 }
const HOUR = 3_600_000
const mono = 'Geist Mono, monospace'

/**
 * Tonight on one chart: the Smoke-Gas Index so far (measured), the fitted curve ahead (estimate),
 * the danger zone above the line, and the window in which the room is expected to cross it.
 */
export function NightChart({ rows, forecast, now }: { rows: ReadingRow[]; forecast?: Forecast; now: number }) {
  const start = Math.min(rows[0]?.t ?? now - 2 * HOUR, now - 30 * 60_000)
  let end = now + 2 * HOUR
  if (forecast?.window) end = Math.max(end, forecast.window[1] + 30 * 60_000)
  end = Math.min(end, now + 8 * HOUR)

  const proj: { t: number; v: number }[] = []
  const k = forecast?.airChangesPerHour
  const A = forecast?.settle
  if (k && A !== undefined && forecast && forecast.status !== 'learning') {
    for (let t = now; t <= end; t += (end - now) / 90) proj.push({ t, v: A + (forecast.now - A) * Math.exp((-k * (t - now)) / HOUR) })
  }
  const yMax = Math.max(130, ...rows.map((r) => r.index), ...proj.map((p) => p.v)) * 1.06
  const x = (t: number) => PAD.l + ((t - start) / (end - start)) * (W - PAD.l - PAD.r)
  const y = (v: number) => H - PAD.b - (Math.max(0, v) / yMax) * (H - PAD.t - PAD.b)
  const path = (pts: { t: number; v: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('')
  const measured = rows.map((r) => ({ t: r.t, v: r.index }))
  const area = measured.length > 1 ? `${path(measured)}L${x(measured[measured.length - 1].t)},${y(0)}L${x(measured[0].t)},${y(0)}Z` : ''

  const ticks: number[] = []
  const step = end - start > 6 * HOUR ? 2 * HOUR : HOUR
  for (let t = Math.ceil(start / step) * step; t <= end; t += step) ticks.push(t)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Smoke-Gas Index tonight with the forecast">
      <defs>
        <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#f5b544" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#f5b544" stopOpacity="0" />
        </linearGradient>
        <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="8" stroke="#ef4444" strokeOpacity="0.14" strokeWidth="3" />
        </pattern>
      </defs>
      <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={y(100) - PAD.t} fill="url(#hatch)" />
      {forecast?.status === 'danger-soon' && forecast.window && (
        <rect x={x(forecast.window[0])} width={Math.max(2, x(forecast.window[1]) - x(forecast.window[0]))} y={PAD.t} height={H - PAD.t - PAD.b} fill="#ef4444" opacity="0.1" />
      )}
      {[0, 25, 50, 75, 100, 125].filter((v) => v < yMax).map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke={v === 100 ? '#ef4444' : '#8693a4'} strokeOpacity={v === 100 ? 0.9 : 0.08} strokeDasharray={v === 100 ? '6 4' : undefined} />
          <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#566375" fontFamily={mono}>
            {v}
          </text>
        </g>
      ))}
      <text x={W - PAD.r - 4} y={y(100) - 7} textAnchor="end" fontSize="10.5" fill="#f87171" fontFamily={mono} letterSpacing="1">
        DANGER LINE
      </text>
      {ticks.map((t) => (
        <text key={t} x={x(t)} y={H - 9} textAnchor="middle" fontSize="11" fill="#566375" fontFamily={mono}>
          {clockEn(t)}
        </text>
      ))}
      <line x1={x(now)} x2={x(now)} y1={PAD.t} y2={H - PAD.b} stroke="#e8edf2" strokeOpacity="0.25" />
      <text x={x(now) + 5} y={PAD.t + 10} fontSize="10.5" fill="#8693a4" fontFamily={mono} letterSpacing="1">
        NOW
      </text>
      {area && <path d={area} fill="url(#area)" />}
      {proj.length > 1 && <path d={path(proj)} fill="none" stroke="#c8d3e0" strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" />}
      {measured.length > 1 && <path d={path(measured)} fill="none" stroke="#f5b544" strokeWidth="2.2" strokeLinejoin="round" />}
      {measured.length > 0 && <circle cx={x(now)} cy={y(forecast?.now ?? measured[measured.length - 1].v)} r="4.5" fill="#e8edf2" />}
      {forecast?.status === 'danger-soon' && forecast.at && (
        <g>
          <circle cx={x(forecast.at)} cy={y(100)} r="6" fill="#0f151c" stroke="#ef4444" strokeWidth="2.5" />
          <text x={x(forecast.at)} y={y(100) + 22} textAnchor="middle" fontSize="11" fill="#f87171" fontFamily={mono}>
            {clockEn(forecast.at)}
          </text>
        </g>
      )}
      {!measured.length && (
        <text x={W / 2} y={H / 2} textAnchor="middle" fontSize="12" fill="#566375" fontFamily={mono}>
          WAITING FOR THE FIRST READINGS
        </text>
      )}
    </svg>
  )
}
