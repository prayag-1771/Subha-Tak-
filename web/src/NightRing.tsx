// The Night Ring: tonight drawn as an arc from bedtime (moon) to 7 AM (sun). The part already lived
// is quiet; the part ahead is calm green when the room should last till morning, or amber up to the
// forecast crossing and red after it. The name, Subah Tak, means "till morning".
import type { ReactNode } from 'react'
import type { Forecast } from '../../core/src/index.ts'
import { Moon, Sun } from './icons.tsx'

const HOUR = 3_600_000
const IST = 5.5 * HOUR

/** Bedtime (10 PM IST) and 7 AM for the night that contains `now`. */
export function nightBounds(now: number, startedAt?: number): [number, number] {
  const ist = new Date(now + IST)
  const evening = ist.getUTCHours() >= 12 ? 0 : -1
  const tenPm = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + evening, 22) - IST
  const start = startedAt && startedAt <= now && now - startedAt < 12 * HOUR ? Math.min(startedAt, tenPm) : tenPm
  return [start, tenPm + 9 * HOUR]
}

const C = 160
const R = 128
const SPAN = 270 // degrees, from bottom-left round the top to bottom-right

function angle(t: number, start: number, end: number) {
  const f = Math.min(Math.max((t - start) / (end - start), 0), 1)
  return -SPAN / 2 + f * SPAN
}
function point(a: number, r = R) {
  const rad = (a * Math.PI) / 180
  return [C + r * Math.sin(rad), C - r * Math.cos(rad)] as const
}
function arc(a1: number, a2: number, r = R) {
  if (a2 - a1 < 0.3) return ''
  const [x1, y1] = point(a1, r)
  const [x2, y2] = point(a2, r)
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 ${a2 - a1 > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}

const shortHour = (t: number) => {
  const h = new Date(t + IST).getUTCHours()
  return h === 0 ? '12' : h > 12 ? `${h - 12}` : `${h}`
}

export function NightRing({
  start,
  end,
  now,
  forecast,
  size = 320,
  children,
}: {
  start: number
  end: number
  now: number
  forecast?: Forecast
  size?: number
  children?: ReactNode
}) {
  const a0 = -SPAN / 2
  const aEnd = SPAN / 2
  const aNow = angle(now, start, end)
  const status = forecast?.status ?? 'learning'
  const aAt = forecast?.at ? angle(forecast.at, start, end) : undefined
  const win = forecast?.window && status === 'danger-soon' ? [angle(forecast.window[0], start, end), angle(forecast.window[1], start, end)] : undefined

  const ticks: number[] = []
  for (let t = Math.ceil(start / HOUR) * HOUR; t <= end; t += HOUR) ticks.push(t)

  const ahead =
    status === 'danger-soon' && aAt !== undefined ? (
      <>
        <path d={arc(aNow, aAt)} stroke="var(--color-sunrise)" strokeWidth="10" strokeLinecap="round" fill="none" />
        <path d={arc(aAt, aEnd)} stroke="var(--color-danger)" strokeWidth="10" strokeLinecap="round" fill="none" opacity="0.9" />
      </>
    ) : status === 'danger-now' ? (
      <path d={arc(aNow, aEnd)} stroke="var(--color-danger)" strokeWidth="10" strokeLinecap="round" fill="none" />
    ) : status === 'safe' || status === 'clear' ? (
      <path d={arc(aNow, aEnd)} stroke="var(--color-safe)" strokeWidth="10" strokeLinecap="round" fill="none" opacity="0.85" />
    ) : (
      <path d={arc(aNow, aEnd)} stroke="var(--color-moon)" strokeWidth="10" strokeLinecap="round" fill="none" opacity="0.25" strokeDasharray="2 14" />
    )

  const [nx, ny] = point(aNow)
  const [mx, my] = point(a0, R)
  const [sx, sy] = point(aEnd, R)
  return (
    <div className="relative mx-auto" style={{ width: size, maxWidth: '100%', aspectRatio: '1' }}>
      <svg viewBox="0 0 320 320" className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label="Tonight from bedtime to morning">
        <defs>
          <radialGradient id="ring-glow" cx="50%" cy="50%" r="50%">
            <stop offset="60%" stopColor="#1b2462" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#070b1f" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx={C} cy={C} r={R + 26} fill="url(#ring-glow)" />
        <path d={arc(a0, aEnd)} stroke="white" strokeOpacity="0.08" strokeWidth="10" strokeLinecap="round" fill="none" />
        {ticks.map((t) => {
          const a = angle(t, start, end)
          const [x1, y1] = point(a, R - 16)
          const [x2, y2] = point(a, R - 22)
          const [lx, ly] = point(a, R - 36)
          return (
            <g key={t}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="white" strokeOpacity="0.25" strokeWidth="1.5" strokeLinecap="round" />
              <text x={lx} y={ly + 3.5} textAnchor="middle" fontSize="10" fill="var(--color-faint)" className="tabular">
                {shortHour(t)}
              </text>
            </g>
          )
        })}
        {win && <path d={arc(win[0], Math.max(win[1], win[0] + 1), R + 15)} stroke="var(--color-danger)" strokeOpacity="0.35" strokeWidth="4" strokeLinecap="round" fill="none" />}
        <path d={arc(a0, aNow)} stroke="var(--color-moon)" strokeOpacity="0.45" strokeWidth="10" strokeLinecap="round" fill="none" />
        {ahead}
        {aAt !== undefined && status === 'danger-soon' && (
          <g>
            <circle cx={point(aAt)[0]} cy={point(aAt)[1]} r="9" fill="var(--color-night)" stroke="var(--color-danger)" strokeWidth="3" />
          </g>
        )}
        <circle cx={nx} cy={ny} r="13" fill="white" opacity="0.15" className="breathe" />
        <circle cx={nx} cy={ny} r="7" fill="white" />
        <g transform={`translate(${mx - 10} ${my + 6})`} className="text-moon">
          <Moon width={20} height={20} />
        </g>
        <g transform={`translate(${sx - 10} ${sy + 6})`} className="text-sun">
          <Sun width={20} height={20} />
        </g>
      </svg>
      <div className="absolute inset-[18%] flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}
