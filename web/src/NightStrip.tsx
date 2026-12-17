// One night in one closed bedroom, hour by hour, as a row of 8-bit houses. The smoke in each house is the real
// output of the room model (night.ts), so opening the window in the strip changes the whole night.
import clsx from 'clsx'
import { Flame, MoonStar, Wind } from 'lucide-react'
import { useMemo, useState } from 'react'
import { clockEn } from '../../core/src/index.ts'
import { DEFAULT, HOUR, MIN, simulate, type Plan } from './night.ts'

// s snow · r roof · w wall · . sky · room cells are drawn from the smoke level
const HOUSE = [
  '.......ss.......',
  '......ssss......',
  '.....ssrrss.....',
  '....ssrrrrss....',
  '...ssrrrrrrss...',
  '..ssrrrrrrrrss..',
  '.ssrrrrrrrrrrss.',
  '.wwwwwwwwwwwwww.',
  ...Array<string>(7).fill('.w            w.'),
  '.wwwwwwwwwwwwww.',
]
const ROOM_TOP = 8
const ROOM_ROWS = 7

/** A cut-away pixel house: smoke fills it from the ceiling down; at 100 it has reached the pillow. */
export function PixelHouse({ level, window: win, size = 64 }: { level: number; window: 'closed' | 'crack' | 'open'; size?: number }) {
  const danger = level >= 100
  const rows = Math.min(ROOM_ROWS, Math.round((level / 100) * 4.3))
  const smoke = danger ? '#8c2f2c' : level >= 60 ? '#a8683a' : '#8d95a6'
  const px: [number, number, number, number, string][] = []
  HOUSE.forEach((line, y) =>
    [...line].forEach((c, x) => {
      if (c === 's') px.push([x, y, 1, 1, '#ffffff'])
      if (c === 'r') px.push([x, y, 1, 1, danger ? '#b3261e' : '#1b5fd6'])
      if (c === 'w') px.push([x, y, 1, 1, '#14264f'])
    }),
  )
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden className="max-w-full">
      {px.map(([x, y, w, h, f], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill={f} />
      ))}
      {/* the lit room */}
      <rect x={2} y={ROOM_TOP} width={12} height={ROOM_ROWS} fill="#ffe9b8" />
      {/* window in the left wall */}
      <rect x={1} y={9} width={1} height={3} fill={win === 'closed' ? '#7fb1ea' : '#e8f4ff'} />
      {win !== 'closed' && <rect x={0} y={9} width={1} height={3} fill="#1b5fd6" />}
      {/* bed, quilt, pillow and sleeper */}
      <rect x={7} y={13} width={7} height={2} fill="#6a4430" />
      <rect x={7} y={12} width={5} height={1} fill="#d0352b" />
      <rect x={12} y={12} width={2} height={1} fill="#fff" />
      <rect x={12} y={11} width={1} height={1} fill="#b9774a" />
      {/* heater */}
      <rect x={3} y={12} width={2} height={3} fill="#3a4663" />
      <rect x={3} y={13} width={2} height={1} fill="#ff7a1a" />
      {/* smoke, over everything it has reached */}
      {Array.from({ length: rows }, (_, i) => (
        <rect key={`k${i}`} x={2} y={ROOM_TOP + i} width={12} height={1} fill={smoke} opacity={i === rows - 1 ? 0.6 : 0.86} />
      ))}
    </svg>
  )
}

const WINDOWS: [Plan['window'], string][] = [
  ['closed', 'Window shut'],
  ['crack', 'Open a little'],
]

export function NightStrip() {
  const [win, setWin] = useState<Plan['window']>('closed')
  const [heater, setHeater] = useState<Plan['heater']>('gas-heater')
  const night = useMemo(() => simulate({ ...DEFAULT, heater, window: win }), [heater, win])
  const start = night.points[0].t
  const hours = Array.from({ length: 10 }, (_, i) => {
    const t = start + (i + 0.5) * HOUR
    const around = night.points.filter((p) => Math.abs(p.t - t) < 4 * MIN)
    return { t: start + i * HOUR, v: around.reduce((a, p) => a + p.v, 0) / Math.max(around.length, 1) }
  })
  const told = night.told.status === 'danger-soon' ? (night.told.window ?? (night.told.at ? [night.told.at, night.told.at] : undefined)) : undefined
  const toggle = 'rounded-[3px] px-3 py-2 text-[0.8125rem] font-medium transition-colors'
  return (
    <div>
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-md border border-line bg-white p-1" role="group" aria-label="Heater">
          {(
            [
              ['gas-heater', 'LPG gas heater'],
              ['angithi', 'Coal angithi'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} aria-pressed={heater === v} onClick={() => setHeater(v)} className={clsx(toggle, heater === v ? 'bg-ink text-white' : 'text-muted hover:text-ink')}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-1 rounded-md border border-line bg-white p-1" role="group" aria-label="Window">
          {WINDOWS.map(([v, label]) => (
            <button key={v} aria-pressed={win === v} onClick={() => setWin(v)} className={clsx(toggle, win === v ? 'bg-ink text-white' : 'text-muted hover:text-ink')}>
              {label}
            </button>
          ))}
        </div>
        <p className="text-[0.875rem] text-faint">Try it: the night is simulated again.</p>
      </div>

      <div className="relative">
        <ol className="sky grid grid-cols-5 gap-y-6 rounded-md border border-line px-3 py-6 sm:px-6 lg:grid-cols-10">
          {hours.map((h) => (
            <li key={h.t} className="flex flex-col items-center gap-2.5">
              <PixelHouse level={h.v} window={win} size={72} />
              <p className="text-center font-mono text-[0.75rem] text-muted">{clockEn(h.t).replace(':00', '')}</p>
              <p className={clsx('tnum -mt-1.5 text-[0.9375rem] font-semibold', h.v >= 100 ? 'text-bad' : h.v >= 60 ? 'text-warn' : 'text-ok')}>{Math.round(h.v)}</p>
            </li>
          ))}
        </ol>
      </div>

      <dl className="panel mt-3 grid divide-line max-md:divide-y md:grid-cols-3 md:divide-x">
        {[
          [<Flame size={15} key="f" />, 'Heater goes on', clockEn(start), 'Family of three, small bedroom, door shut.'],
          [
            <MoonStar size={15} key="m" />,
            'Subah Tak speaks',
            clockEn(night.bedtime),
            told ? `Forecast at bedtime: poisonous between ${clockEn(told[0])} and ${clockEn(told[1])}.` : 'Forecast at bedtime: this room should stay safe tonight.',
          ],
          [
            <Wind size={15} key="w" />,
            'The air crosses the line',
            night.crossAt ? clockEn(night.crossAt) : 'Never',
            night.crossAt ? 'Everyone is asleep. An ordinary alarm would only start now.' : 'Fresh air keeps it under 100 until morning.',
          ],
        ].map(([icon, label, value, note], i) => (
          <div key={i} className="p-6">
            <dt className="eyebrow flex items-center gap-2">
              {icon}
              {label}
            </dt>
            <dd className={clsx('title tnum mt-3 text-[1.875rem]', i === 2 && (night.crossAt ? 'text-bad' : 'text-ok'))}>{value}</dd>
            <dd className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{note}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-[0.8125rem] text-faint">Numbers are the Smoke-Gas Index from our room model, not a measurement. 100 is the danger line.</p>
    </div>
  )
}
