// Plan tonight: anyone can describe their room and heater and watch the night play forward in the 3D room.
// It runs the same room model the demo uses (core/room.ts), scores every minute with the same Smoke-Gas Index,
// asks the same forecast engine what it would have said at bedtime, and tries the simple fixes to show which
// one keeps the room safe. Everything runs in the browser.
import clsx from 'clsx'
import { Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react'
import { motion } from 'motion/react'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  DEFAULT_BASELINE,
  RoomSim,
  airChanges,
  clockEn,
  clockHi,
  forecast,
  messages,
  smokeGasIndex,
  type Forecast,
  type Heater,
  type RoomControls,
} from '../../../core/src/index.ts'
import { Room3D } from '../Room3DLazy.tsx'
import { TopBar } from '../TopBar.tsx'

const HOUR = 3_600_000
const MIN = 60_000

interface Plan {
  heater: Heater
  size: 'small' | 'medium' | 'large'
  window: RoomControls['window']
  door: RoomControls['door']
  fan: boolean
  sleepers: number
  on: number // hour of the evening the heater goes on (21 = 9 PM)
  hours: number | null // how long it burns; null = all night
}

const SIZE = { small: { f: 1, label: 'Small', note: '10 × 10 ft' }, medium: { f: 1.44, label: 'Medium', note: '12 × 12 ft' }, large: { f: 2.24, label: 'Large', note: '14 × 16 ft' } }
const DEFAULT: Plan = { heater: 'gas-heater', size: 'small', window: 'closed', door: 'closed', fan: false, sleepers: 3, on: 21, hours: null }

interface Point {
  t: number
  v: number
}
interface Night {
  points: Point[]
  crossAt?: number
  peak: number
  minutesAbove: number
  bedtime: number
  told: Forecast
}

/** Midnight in India today, so "tonight" lands on real clock times. */
function tonight(): number {
  const ist = 5.5 * HOUR
  return Math.floor((Date.now() + ist) / (24 * HOUR)) * 24 * HOUR - ist
}

function simulate(p: Plan): Night {
  const day = tonight()
  const start = day + p.on * HOUR
  const end = day + 31 * HOUR // 7 AM
  const off = p.hours === null ? Infinity : start + p.hours * HOUR
  const sim = new RoomSim(start, DEFAULT_BASELINE, 11)
  const points: Point[] = []
  for (let t = start; t < end; t += MIN) {
    const r = sim.step(MIN, { heater: t < off ? p.heater : 'off', window: p.window, door: p.door, fan: p.fan, sleepers: p.sleepers, size: SIZE[p.size].f })
    points.push({ t: r.t, v: Math.max(0, Math.round(smokeGasIndex(r, DEFAULT_BASELINE).value * 10) / 10) })
  }
  // a 5-minute rolling mean decides the crossing, so one noisy reading does not
  let crossAt: number | undefined
  let minutesAbove = 0
  for (let i = 0; i < points.length; i++) {
    const w = points.slice(Math.max(0, i - 4), i + 1)
    const m = w.reduce((a, b) => a + b.v, 0) / w.length
    if (m >= 100) {
      minutesAbove++
      crossAt ??= points[i].t
    }
  }
  const bedtime = start + 40 * MIN
  const told = forecast(
    points.filter((x) => x.t <= bedtime),
    // the box learns each room's air-change rate on its first nights; the planner knows it exactly
    { line: 100, knownAirChanges: airChanges({ heater: p.heater, window: p.window, door: p.door, fan: p.fan, sleepers: p.sleepers }) },
  )
  return { points, crossAt, peak: Math.max(...points.map((x) => x.v)), minutesAbove, bedtime, told }
}

const FIXES: { label: string; apply: (p: Plan) => Plan | null }[] = [
  { label: 'Open the window a little', apply: (p) => (p.window === 'closed' ? { ...p, window: 'crack' } : null) },
  { label: 'Leave the door ajar', apply: (p) => (p.door === 'closed' ? { ...p, door: 'ajar' } : null) },
  { label: 'Run the exhaust fan', apply: (p) => (!p.fan ? { ...p, fan: true } : null) },
  { label: 'Heater off after 1 hour', apply: (p) => (p.heater !== 'off' && (p.hours === null || p.hours > 1) ? { ...p, hours: 1 } : null) },
  { label: 'Heater out of the room', apply: (p) => (p.heater !== 'off' ? { ...p, heater: 'off' } : null) },
]

function Choice<T extends string | number | boolean | null>({ value, options, onPick }: { value: T; options: [T, string, string?][]; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, label, note]) => (
        <button
          key={String(v)}
          onClick={() => onPick(v)}
          className={clsx(
            'rounded-full px-3.5 py-2 text-[0.875rem] transition',
            v === value ? 'bg-white text-[#0b0d14] shadow-[0_6px_24px_-8px_rgba(255,255,255,0.5)]' : 'bg-white/[0.06] text-muted hover:bg-white/[0.1] hover:text-ink',
          )}
        >
          {label}
          {note && <span className={clsx('ml-1.5 text-[0.75rem]', v === value ? 'text-[#0b0d14]/60' : 'text-faint')}>{note}</span>}
        </button>
      ))}
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-t border-white/[0.06] py-4 first:border-t-0 first:pt-0">
      <p className="mb-2.5 text-[0.8125rem] text-muted">{label}</p>
      {children}
    </div>
  )
}

const glass = 'rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.015] backdrop-blur-xl'
const tone = (v: number) => (v >= 100 ? '#ff5a4f' : v >= 60 ? '#ffb020' : '#3ddc97')
const hm = (t: number) => new Date(t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase()

/** The night as a chart. It only redraws when the plan changes; the moving cursor is a separate line on top. */
const NightPlot = memo(function NightPlot({ night, alt, onPick }: { night: Night; alt?: { label: string; night: Night }; onPick: (minute: number) => void }) {
  const data = night.points.filter((_, k) => k % 3 === 0).map((p, k) => ({ t: p.t, v: p.v, alt: alt?.night.points[k * 3]?.v }))
  const top = Math.max(160, Math.ceil((night.peak + 10) / 20) * 20)
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart
        data={data}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        onClick={(e) => {
          const t = Number((e as { activeLabel?: number }).activeLabel)
          if (Number.isFinite(t)) onPick(Math.round((t - night.points[0].t) / MIN))
        }}
      >
        <defs>
          <linearGradient id="plan-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ff8a3d" stopOpacity={0.55} />
            <stop offset="100%" stopColor="#ff8a3d" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
        <ReferenceArea y1={100} y2={top} fill="#ff4d4d" fillOpacity={0.06} />
        <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={hm} tick={{ fill: '#6b7a8d', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={40} />
        <YAxis domain={[0, top]} tick={{ fill: '#6b7a8d', fontSize: 11 }} tickLine={false} axisLine={false} width={PLOT_LEFT} />
        <Tooltip
          cursor={{ stroke: 'rgba(255,255,255,0.2)' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <div className="rounded-lg border border-white/10 bg-[#0c111c]/95 px-3 py-2 text-[0.8125rem] shadow-xl">
                <p className="text-faint">{hm(payload[0].payload.t)}</p>
                <p className="text-ink">as planned · {Math.round(payload[0].payload.v)}</p>
                {payload[0].payload.alt !== undefined && <p className="text-[#5eead4]">with the fix · {Math.round(payload[0].payload.alt)}</p>}
              </div>
            ) : null
          }
        />
        <Area type="monotone" dataKey="v" stroke="#ffb020" strokeWidth={2} fill="url(#plan-fill)" isAnimationActive={false} />
        {alt && <Line type="monotone" dataKey="alt" stroke="#5eead4" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
        <ReferenceLine y={100} stroke="#ff5a4f" strokeDasharray="4 4" label={{ value: 'danger line', position: 'insideTopRight', fill: '#ff7a70', fontSize: 11 }} />
      </ComposedChart>
    </ResponsiveContainer>
  )
})
const PLOT_LEFT = 40
const PLOT_RIGHT = 8

/** The 3D room and the chart, driven by one clock that can play the night or be scrubbed. */
function Player({ plan, night, alt }: { plan: Plan; night: Night; alt?: { label: string; night: Night } }) {
  const [cursor, setCursor] = useState(0)
  const [playing, setPlaying] = useState(false)
  const raf = useRef(0)
  const last = night.points.length - 1
  useEffect(() => {
    const id = setTimeout(() => setPlaying(true), 1600)
    return () => clearTimeout(id)
  }, [])
  useEffect(() => {
    if (!playing) return
    let prev = performance.now()
    const tick = (now: number) => {
      const step = ((now - prev) / 14_000) * last
      prev = now
      setCursor((c) => {
        const n = Math.min(c + step, last)
        if (n >= last) setPlaying(false)
        return n
      })
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [playing, last])
  const pick = useCallback((minute: number) => {
    setPlaying(false)
    setCursor(minute)
  }, [])

  const i = Math.min(Math.round(cursor), last)
  const at = night.points[i]
  const heaterOnNow = plan.hours === null || at.t < night.points[0].t + plan.hours * HOUR
  const frac = i / last
  return (
    <div className="grid gap-5">
      <section className="relative min-h-[440px] overflow-hidden rounded-3xl border border-white/[0.07] lg:min-h-[520px]" aria-label="The night, played forward">
        <div className="absolute inset-0">
          <Room3D
            mode="cinematic"
            height="100%"
            scrollTurn={false}
            response={5}
            state={{ index: at.v, heater: heaterOnNow ? plan.heater : 'off', window: plan.window, fan: plan.fan, hasFan: true, sleepers: plan.sleepers, time: at.t }}
          />
        </div>
        <div className="pointer-events-none absolute top-5 left-5 flex items-start gap-6">
          <div>
            <p className="text-[0.75rem] text-muted">Room clock</p>
            <p className="tnum text-[2rem] leading-none font-semibold tracking-[-0.03em]">{hm(at.t)}</p>
          </div>
          <div>
            <p className="text-[0.75rem] text-muted">Air</p>
            <p className="tnum text-[2rem] leading-none font-semibold tracking-[-0.03em] transition-colors duration-500" style={{ color: tone(at.v) }}>
              {Math.round(at.v)}
            </p>
          </div>
        </div>
        <div className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-black/45 px-3 py-2.5 backdrop-blur-xl">
          <button
            onClick={() => {
              if (!playing && cursor >= last) setCursor(0)
              setPlaying(!playing)
            }}
            aria-label={playing ? 'Pause the night' : 'Play the night'}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-[#0b0d14] transition hover:scale-105"
          >
            {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
          </button>
          <div className="min-w-0 flex-1">
            <input id="night-scrub" type="range" min={0} max={last} value={i} onChange={(e) => pick(Number(e.target.value))} className="w-full accent-[var(--accent)]" aria-label="Time of night" />
            <div className="flex justify-between text-[0.6875rem] text-faint">
              <span>{hm(night.points[0].t)}</span>
              {night.crossAt && <span className="text-[#ff7a70]">danger at {clockEn(night.crossAt)}</span>}
              <span>7:00 AM</span>
            </div>
          </div>
        </div>
      </section>

      <section className={`p-5 ${glass}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-[1rem] font-semibold">The whole night</h2>
          <p className="text-[0.8125rem] text-muted">
            <span className="mr-1 inline-block h-2 w-3 rounded-sm bg-[#ffb020] align-middle" /> as planned
            {alt && (
              <>
                <span className="mr-1 ml-4 inline-block h-0.5 w-4 bg-[#5eead4] align-middle" /> {alt.label.toLowerCase()}
              </>
            )}
          </p>
        </div>
        <div className="relative mt-3 h-[220px]">
          <NightPlot night={night} alt={alt} onPick={pick} />
          <span
            className="pointer-events-none absolute top-2 bottom-[30px] w-px bg-white/70"
            style={{ left: `calc(${PLOT_LEFT}px + (100% - ${PLOT_LEFT + PLOT_RIGHT}px) * ${frac})` }}
            aria-hidden
          />
        </div>
      </section>
    </div>
  )
}

export function PlanPage() {
  const [plan, setPlan] = useState<Plan>(DEFAULT)
  const set = (patch: Partial<Plan>) => setPlan((p) => ({ ...p, ...patch }))
  const night = useMemo(() => simulate(plan), [plan])
  const fixes = useMemo(
    () =>
      FIXES.flatMap((f) => {
        const p = f.apply(plan)
        return p ? [{ label: f.label, night: simulate(p) }] : []
      }),
    [plan],
  )
  const [compare, setCompare] = useState(0)
  const alt = fixes[Math.min(compare, fixes.length - 1)]
  const told = night.told
  const said = told.status === 'danger-soon' && told.at ? messages.bedtimeWarning(told.at, plan.heater) : told.status === 'danger-now' ? messages.alarm(plan.heater) : messages.safeTonight()
  const best = fixes.find((x) => x.night.crossAt === undefined)

  return (
    <div className="min-h-dvh bg-bg">
      <TopBar live={false} />
      <main className="mx-auto max-w-[1400px] px-5 pt-10 pb-20 sm:px-8">
        <motion.header initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }} className="max-w-3xl">
          <p className="text-[0.875rem] font-medium text-accent">Plan tonight</p>
          <h1 className="mt-2 text-[clamp(2.2rem,4vw,3.5rem)] leading-[1.02] font-semibold tracking-[-0.035em]">What will tonight do to your room?</h1>
          <p className="mt-4 text-[1.0625rem] leading-relaxed text-muted">
            Describe the room and the heater. The same model the Subah Tak box uses plays the night forward minute by minute, then tries the simple fixes to find one that keeps it
            safe.
          </p>
        </motion.header>

        <div className="mt-9 grid items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
          <section className={`p-5 lg:sticky lg:top-20 ${glass}`} aria-label="Your room tonight">
            <Field label="Heater">
              <Choice value={plan.heater} onPick={(heater) => set({ heater })} options={[['gas-heater', 'LPG gas heater'], ['angithi', 'Coal angithi'], ['off', 'No heater']]} />
            </Field>
            <Field label="Room">
              <Choice value={plan.size} onPick={(size) => set({ size })} options={(Object.keys(SIZE) as Plan['size'][]).map((k) => [k, SIZE[k].label, SIZE[k].note])} />
            </Field>
            <Field label="Window">
              <Choice value={plan.window} onPick={(window) => set({ window })} options={[['closed', 'Shut'], ['crack', 'A little open'], ['open', 'Open']]} />
            </Field>
            <Field label="Door and exhaust fan">
              <div className="flex flex-wrap gap-4">
                <Choice value={plan.door} onPick={(door) => set({ door })} options={[['closed', 'Door shut'], ['ajar', 'Ajar']]} />
                <Choice value={plan.fan} onPick={(fan) => set({ fan })} options={[[false, 'Fan off'], [true, 'Fan on']]} />
              </div>
            </Field>
            <Field label="Heater on, and for how long">
              <div className="space-y-2">
                <Choice value={plan.on} onPick={(on) => set({ on })} options={[[20, '8 PM'], [21, '9 PM'], [22, '10 PM']]} />
                <Choice value={plan.hours} onPick={(hours) => set({ hours })} options={[[null, 'All night'], [2, '2 hours'], [1, '1 hour']]} />
              </div>
            </Field>
            <Field label="People sleeping in the room">
              <div className="flex items-center gap-3">
                <button aria-label="Fewer people" onClick={() => set({ sleepers: Math.max(1, plan.sleepers - 1) })} className="grid h-10 w-10 place-items-center rounded-full bg-white/[0.06] hover:bg-white/[0.1]">
                  <Minus size={16} />
                </button>
                <span className="tnum w-6 text-center text-[1.25rem] font-semibold">{plan.sleepers}</span>
                <button aria-label="More people" onClick={() => set({ sleepers: Math.min(6, plan.sleepers + 1) })} className="grid h-10 w-10 place-items-center rounded-full bg-white/[0.06] hover:bg-white/[0.1]">
                  <Plus size={16} />
                </button>
              </div>
            </Field>
            <button onClick={() => setPlan(DEFAULT)} className="mt-1 inline-flex items-center gap-1.5 text-[0.8125rem] text-faint hover:text-ink">
              <RotateCcw size={13} /> Start again
            </button>
          </section>

          <Player plan={plan} night={night} alt={alt} />
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <section className={`p-6 ${glass}`}>
            <p className="text-[0.875rem] text-muted">If nothing changes</p>
            {night.crossAt ? (
              <>
                <h2 className="mt-1 text-[2.25rem] leading-tight font-semibold tracking-[-0.03em]">
                  Poisonous by <span className="text-[#ff7a5c]">{clockEn(night.crossAt)}</span>
                </h2>
                <p className="hindi mt-1 text-[1.0625rem] text-ink/85">हवा लगभग {clockHi(night.crossAt)} तक ज़हरीली हो जाएगी।</p>
                <p className="mt-3 text-[0.9375rem] text-muted">
                  Peaks at <span className="text-ink">{Math.round(night.peak)}</span> and stays above the danger line for{' '}
                  <span className="text-ink">{night.minutesAbove >= 60 ? `${Math.floor(night.minutesAbove / 60)} h ${night.minutesAbove % 60} min` : `${night.minutesAbove} min`}</span> while
                  people sleep.
                </p>
              </>
            ) : (
              <>
                <h2 className="mt-1 text-[2.25rem] leading-tight font-semibold tracking-[-0.03em] text-[#5eead4]">Safe till morning</h2>
                <p className="hindi mt-1 text-[1.0625rem] text-ink/85">आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए।</p>
                <p className="mt-3 text-[0.9375rem] text-muted">
                  The air peaks at <span className="text-ink">{Math.round(night.peak)}</span>, under the danger line of 100.
                </p>
              </>
            )}
            <div className="mt-6 rounded-xl border border-white/[0.07] bg-black/25 p-4">
              <p className="text-[0.8125rem] text-muted">
                At {clockEn(night.bedtime)}, forty minutes after the heater goes on, a box that has learned this room would say
                {told.status === 'danger-soon' && told.window ? ` (forecast window ${clockEn(told.window[0])}–${clockEn(told.window[1])})` : ''}:
              </p>
              <p className="hindi mt-2 text-[1.0625rem] leading-relaxed text-ink">{said.hi}</p>
              <p className="mt-1 text-[0.875rem] leading-relaxed text-muted">{said.en}</p>
            </div>
          </section>

          <section className={`p-6 ${glass}`}>
            <p className="text-[0.875rem] text-muted">What keeps it safe</p>
            <h2 className="mt-1 text-[1.5rem] leading-tight font-semibold tracking-[-0.02em]">
              {night.crossAt ? (best ? `${best.label}: that is enough.` : 'Only taking the heater out is enough.') : 'Nothing more is needed tonight.'}
            </h2>
            <ul className="mt-5 space-y-2">
              {fixes.map((x, k) => (
                <li key={x.label}>
                  <button onClick={() => setCompare(k)} className={clsx('w-full rounded-xl px-3 py-2.5 text-left transition', k === compare ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]')}>
                    <span className="flex items-baseline justify-between gap-3 text-[0.9375rem]">
                      <span className="text-ink">{x.label}</span>
                      <span className="shrink-0 text-[0.8125rem]" style={{ color: tone(x.night.peak) }}>
                        {x.night.crossAt ? `still crosses at ${clockEn(x.night.crossAt)}` : `safe · peaks at ${Math.round(x.night.peak)}`}
                      </span>
                    </span>
                    <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                      <span className="block h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(x.night.peak, 150) / 1.5}%`, background: tone(x.night.peak) }} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[0.75rem] text-faint">Bars show the highest the air reaches overnight; 100 is the danger line. Pick one to compare it on the chart.</p>
          </section>
        </div>

        <p className="mt-6 text-[0.8125rem] leading-relaxed text-faint">
          An estimate from a simple well-mixed room model with rough heater strengths and air-change rates for a small Indian bedroom. Real rooms leak differently, which is why the
          box learns each room's own rate from its first nights. This page is for planning; it is not an alarm.
        </p>
      </main>
    </div>
  )
}
