// Tonight on an interactive chart (Recharts): the measured Smoke-Gas Index as a filled area, the fitted
// forecast as a dashed line, the danger zone above 100, and the window in which the room should cross it.
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Forecast } from '../../core/src/index.ts'
import { clockEn } from '../../core/src/index.ts'
import type { ReadingRow } from './api.ts'

const HOUR = 3_600_000
const mono = { fontFamily: 'Geist Mono, monospace', fontSize: 11, fill: 'var(--faint)' }

interface Point {
  t: number
  measured?: number
  forecast?: number
}

function Tip({ active, payload }: { active?: boolean; payload?: { payload: Point }[] }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  const v = p.measured ?? p.forecast
  return (
    <div className="rounded-[6px] border border-line-strong bg-surface-2/95 px-3 py-2 shadow-xl backdrop-blur">
      <p className="font-mono text-[11px] text-muted">{clockEn(p.t)}</p>
      <p className="text-[15px] font-semibold text-ink">
        {v === undefined ? '—' : Math.round(v)} <span className="text-[12px] font-normal text-muted">{p.measured !== undefined ? 'measured' : 'forecast'}</span>
      </p>
      {v !== undefined && v >= 100 && <p className="text-[12px] text-bad">above the danger line</p>}
    </div>
  )
}

export function NightChart({ rows, forecast, now: clock }: { rows: ReadingRow[]; forecast?: Forecast; now: number }) {
  // rows and room state are fetched separately, so the newest row can be ahead of the room clock
  const now = Math.max(clock, rows[rows.length - 1]?.t ?? 0)
  const start = Math.min(rows[0]?.t ?? now - 2 * HOUR, now - 30 * 60_000)
  let end = now + 2 * HOUR
  if (forecast?.window) end = Math.max(end, forecast.window[1] + 30 * 60_000)
  end = Math.min(end, now + 8 * HOUR)

  const data: Point[] = rows.map((r) => ({ t: r.t, measured: Math.round(r.index * 10) / 10 }))
  const k = forecast?.airChangesPerHour
  const A = forecast?.settle
  if (k && A !== undefined && forecast && forecast.status !== 'learning') {
    if (data.length) data[data.length - 1].forecast = data[data.length - 1].measured
    for (let t = now + (end - now) / 60; t <= end; t += (end - now) / 60) data.push({ t, forecast: Math.round((A + (forecast.now - A) * Math.exp((-k * (t - now)) / HOUR)) * 10) / 10 })
  }
  const yMax = Math.ceil(Math.max(130, ...data.map((d) => d.measured ?? d.forecast ?? 0)) * 1.06)
  const ticks: number[] = []
  const step = end - start > 6 * HOUR ? 2 * HOUR : HOUR
  for (let t = Math.ceil(start / step) * step; t <= end; t += step) ticks.push(t)

  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 16, right: 16, bottom: 0, left: -12 }}>
          <defs>
            <linearGradient id="measured" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--line-measured)" stopOpacity={0.45} />
              <stop offset="100%" stopColor="var(--line-measured)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="t" type="number" domain={[start, end]} ticks={ticks} tickFormatter={(t) => clockEn(t)} tick={mono} axisLine={false} tickLine={false} />
          <YAxis domain={[0, yMax]} ticks={[0, 25, 50, 75, 100, 125]} tick={mono} axisLine={false} tickLine={false} />
          <ReferenceArea y1={100} y2={yMax} fill="var(--danger)" fillOpacity={0.07} />
          {forecast?.status === 'danger-soon' && forecast.window && <ReferenceArea x1={forecast.window[0]} x2={Math.max(forecast.window[1], forecast.window[0] + 60_000)} fill="var(--danger)" fillOpacity={0.14} />}
          <ReferenceLine y={100} stroke="var(--danger)" strokeDasharray="6 4" label={{ value: 'DANGER LINE', position: 'insideTopRight', ...mono, fill: 'var(--bad)' }} />
          <ReferenceLine x={now} stroke="var(--text)" strokeOpacity={0.3} label={{ value: 'NOW', position: 'insideTopLeft', ...mono }} />
          <Tooltip content={<Tip />} cursor={{ stroke: 'var(--border-strong)' }} />
          <Area type="monotone" dataKey="measured" stroke="var(--line-measured)" strokeWidth={2.2} fill="url(#measured)" connectNulls isAnimationActive animationDuration={900} dot={false} activeDot={{ r: 4, fill: 'var(--line-measured)', stroke: 'var(--bg)' }} />
          <Line type="monotone" dataKey="forecast" stroke="var(--faint)" strokeWidth={2} strokeDasharray="5 6" dot={false} connectNulls isAnimationActive animationDuration={900} activeDot={{ r: 4, fill: 'var(--faint)' }} />
          {forecast?.status === 'danger-soon' && forecast.at && <ReferenceDot x={forecast.at} y={100} r={6} fill="var(--bg)" stroke="var(--danger)" strokeWidth={2.5} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
