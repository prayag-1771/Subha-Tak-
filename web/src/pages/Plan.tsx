// Plan tonight: anyone can describe their room and heater and watch the night play forward in it.
// It runs the same room model the demo uses (core/room.ts), scores every minute with the same Smoke-Gas Index,
// asks the same forecast engine what it would have said at bedtime, and tries the simple fixes to show which
// one keeps the room safe. Everything runs in the browser.
import clsx from 'clsx'
import { Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { clockEn, clockHi, messages } from '../../../core/src/index.ts'
import { Film } from '../Film.tsx'
import { Foot, Reveal, Rise } from '../kit.tsx'
import { DEFAULT, FIXES, HOUR, MIN, SIZE, hourOf, simulate, type Night, type Plan } from '../night.ts'
import { TopBar } from '../TopBar.tsx'

function Choice<T extends string | number | boolean | null>({ label, value, options, onPick }: { label: string; value: T; options: [T, string, string?][]; onPick: (v: T) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-[0.875rem] text-cream/70">{label}</legend>
      <div className="flex gap-1 rounded-[10px] bg-cream/9 p-1">
        {options.map(([v, text, note]) => (
          <button
            key={String(v)}
            onClick={() => onPick(v)}
            aria-pressed={v === value}
            className={clsx('min-h-9 flex-1 rounded-[7px] px-1.5 text-[0.9375rem] leading-tight font-medium whitespace-nowrap transition-colors', v === value ? 'bg-cream text-[#14161d]' : 'text-cream hover:bg-cream/10')}
          >
            {text}
            {note && <span className={clsx('block text-[0.75rem] font-normal', v === value ? 'text-[#14161d]/70' : 'text-cream/60')}>{note}</span>}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

const tone = (v: number) => (v >= 100 ? 'var(--bad)' : v >= 60 ? 'var(--ember)' : 'var(--ok)')
const hm = (t: number) => new Date(t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase()
const hours = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`)

/** The night as a chart. It only redraws when the plan changes; the moving cursor is a separate line on top. */
const NightPlot = memo(function NightPlot({ night, alt, onPick }: { night: Night; alt?: { label: string; night: Night }; onPick: (minute: number) => void }) {
  const data = night.points.filter((_, k) => k % 3 === 0).map((p, k) => ({ t: p.t, v: p.v, alt: alt?.night.points[k * 3]?.v }))
  const top = Math.max(160, Math.ceil((night.peak + 10) / 20) * 20)
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart
        data={data}
        margin={{ top: 8, right: PLOT_RIGHT, bottom: 0, left: 0 }}
        onClick={(e) => {
          const t = Number((e as { activeLabel?: number }).activeLabel)
          if (Number.isFinite(t) && t > 0) onPick(Math.round((t - night.points[0].t) / MIN))
        }}
      >
        <defs>
          <linearGradient id="plan-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ff9a4d" stopOpacity={0.5} />
            <stop offset="100%" stopColor="#ff9a4d" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <ReferenceArea y1={100} y2={top} fill="var(--danger)" fillOpacity={0.08} />
        <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={hm} tick={{ fill: 'var(--faint)', fontSize: 13 }} tickLine={false} axisLine={false} minTickGap={40} />
        <YAxis domain={[0, top]} tick={{ fill: 'var(--faint)', fontSize: 13 }} tickLine={false} axisLine={false} width={PLOT_LEFT} />
        <Tooltip
          cursor={{ stroke: 'var(--border-strong)' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <div className="rounded-lg bg-surface-2 px-4 py-2.5 text-[0.9375rem] shadow-xl">
                <p className="text-faint">{hm(payload[0].payload.t)}</p>
                <p className="text-ember">as planned: {Math.round(payload[0].payload.v)}</p>
                {payload[0].payload.alt !== undefined && <p className="text-ok">with the fix: {Math.round(payload[0].payload.alt)}</p>}
              </div>
            ) : null
          }
        />
        <Area type="monotone" dataKey="v" stroke="var(--ember)" strokeWidth={2} fill="url(#plan-fill)" isAnimationActive={false} />
        {alt && <Line type="monotone" dataKey="alt" stroke="var(--ok)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
        <ReferenceLine y={100} stroke="var(--danger)" strokeDasharray="4 4" label={{ value: 'danger line', position: 'insideTopRight', fill: 'var(--bad)', fontSize: 13 }} />
      </ComposedChart>
    </ResponsiveContainer>
  )
})
const PLOT_LEFT = 40
const PLOT_RIGHT = 8

/** One clock for the room and the chart: it plays the night, or the reader drags it. */
function useClock(last: number) {
  const [cursor, setCursor] = useState(0)
  const [playing, setPlaying] = useState(false)
  const raf = useRef(0)
  useEffect(() => {
    const id = setTimeout(() => setPlaying(true), 2200)
    return () => clearTimeout(id)
  }, [])
  useEffect(() => {
    if (!playing) return
    let prev = performance.now()
    const tick = (now: number) => {
      // the first frame's timestamp can be earlier than the moment this effect ran
      const step = (Math.max(0, now - prev) / 16_000) * last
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
  const toggle = () => {
    if (!playing && cursor >= last) setCursor(0)
    setPlaying(!playing)
  }
  return { i: Math.max(0, Math.min(Math.round(cursor), last)), playing, pick, toggle }
}

export function PlanPage() {
  const [plan, setPlan] = useState<Plan>(DEFAULT)
  const set = (patch: Partial<Plan>) => setPlan((p) => ({ ...p, ...patch }))
  const night = useMemo(() => simulate(plan), [plan])
  const fixes = useMemo(
    () =>
      FIXES.flatMap((f) => {
        const p = f.apply(plan)
        return p ? [{ label: f.label, plan: p, night: simulate(p) }] : []
      }),
    [plan],
  )
  const [compare, setCompare] = useState(0)
  const alt = fixes[Math.min(compare, fixes.length - 1)]
  const told = night.told
  const said = told.status === 'danger-soon' && told.at ? messages.bedtimeWarning(told.at, plan.heater) : told.status === 'danger-now' ? messages.alarm(plan.heater) : messages.safeTonight()
  const best = fixes.find((x) => x.night.crossAt === undefined)

  const last = night.points.length - 1
  const { i, playing, pick, toggle } = useClock(last)
  const at = night.points[i]
  const hour = hourOf(at.t)
  const burning = plan.hours === null || at.t < night.points[0].t + plan.hours * HOUR
  const frac = i / last
  const state = at.v >= 100 ? 'poisonous' : at.v >= 60 ? 'getting bad' : 'fine'

  return (
    <div className="min-h-dvh bg-bg">
      <section className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-night text-cream" aria-label="Your room tonight, played forward">
        <Film
          className="-z-10 max-lg:bottom-auto max-lg:h-[68vh]"
          hour={hour}
          index={at.v}
          heater={burning ? plan.heater : 'off'}
          window={plan.window}
          up={hour > 30.5 && night.crossAt === undefined}
          scrim="light"
          framing={FRAMING}
        />
        <TopBar live={false} />
        <div className="wrap grid flex-1 gap-x-10 gap-y-6 pb-6 lg:grid-cols-[372px_minmax(0,1fr)]">
          <Rise className="glass grid content-start gap-2.5 self-center p-4 max-lg:order-last max-lg:self-auto">
            <Choice label="Heater" value={plan.heater} onPick={(heater) => set({ heater })} options={[['gas-heater', 'LPG heater'], ['angithi', 'Coal angithi'], ['off', 'None']]} />
            <Choice label="Room" value={plan.size} onPick={(size) => set({ size })} options={(Object.keys(SIZE) as Plan['size'][]).map((k) => [k, SIZE[k].label, SIZE[k].note])} />
            <Choice label="Window" value={plan.window} onPick={(window) => set({ window })} options={[['closed', 'Shut'], ['crack', 'A little open'], ['open', 'Open']]} />
            <div className="grid grid-cols-2 gap-3">
              <Choice label="Door" value={plan.door} onPick={(door) => set({ door })} options={[['closed', 'Shut'], ['ajar', 'Ajar']]} />
              <Choice label="Exhaust fan" value={plan.fan} onPick={(fan) => set({ fan })} options={[[false, 'Off'], [true, 'On']]} />
            </div>
            <Choice label="Heater goes on at" value={plan.on} onPick={(on) => set({ on })} options={[[20, '8 PM'], [21, '9 PM'], [22, '10 PM']]} />
            <Choice label="and burns for" value={plan.hours} onPick={(hours) => set({ hours })} options={[[null, 'All night'], [2, '2 hours'], [1, '1 hour']]} />
            <div className="flex items-center justify-between pt-1">
              <span className="text-[0.9375rem] text-cream/80">People sleeping</span>
              <div className="flex items-center gap-1">
                <button aria-label="Fewer people" onClick={() => set({ sleepers: Math.max(1, plan.sleepers - 1) })} className="grid h-9 w-9 place-items-center rounded-[8px] bg-cream/9 hover:bg-cream/18">
                  <Minus size={15} />
                </button>
                <span className="tnum w-8 text-center text-[1.125rem]">{plan.sleepers}</span>
                <button aria-label="More people" onClick={() => set({ sleepers: Math.min(6, plan.sleepers + 1) })} className="grid h-9 w-9 place-items-center rounded-[8px] bg-cream/9 hover:bg-cream/18">
                  <Plus size={15} />
                </button>
                <button onClick={() => setPlan(DEFAULT)} className="ml-1 grid h-9 w-9 place-items-center rounded-[8px] text-cream/70 hover:bg-cream/10 hover:text-cream" aria-label="Start again" title="Start again">
                  <RotateCcw size={15} />
                </button>
              </div>
            </div>
          </Rise>

          <div className="flex min-h-[62vh] flex-col justify-between gap-6 lg:min-h-0">
            <Rise delay={0.1} className="max-w-[620px] pt-2 lg:pt-5">
              <p className="text-[1.0625rem] text-ember">Your room, tonight</p>
              <h1 className="title mt-1 text-[clamp(2.4rem,min(4.6vw,9vh),4.25rem)]" aria-live="polite">
                {night.crossAt ? <>Poisonous by {clockEn(night.crossAt)}</> : 'Safe till morning'}
              </h1>
              <p className="hindi mt-2 text-[1.1875rem] text-cream/90">{night.crossAt ? `हवा लगभग ${clockHi(night.crossAt)} तक ज़हरीली हो जाएगी।` : 'आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए।'}</p>
            </Rise>

            <div className="glass flex items-center gap-4 p-3 pr-5">
              <button onClick={toggle} aria-label={playing ? 'Pause the night' : 'Play the night'} className="grid h-12 w-12 shrink-0 place-items-center rounded-[10px] bg-cream text-[#14161d] transition hover:bg-white">
                {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="ml-0.5" />}
              </button>
              <div className="w-[7.5rem] shrink-0">
                <p className="title tnum text-[1.5rem] leading-none whitespace-nowrap">{hm(at.t)}</p>
                <p className="tnum mt-1 text-[0.875rem] leading-tight whitespace-nowrap text-cream/80">
                  Air {Math.round(at.v)}, {state}
                </p>
              </div>
              <div className="min-w-0 flex-1">
                <input id="night-scrub" type="range" min={0} max={last} value={i} onChange={(e) => pick(Number(e.target.value))} className="block w-full" aria-label="Time of night" aria-valuetext={hm(at.t)} />
                <div className="mt-1 flex justify-between text-[0.8125rem] text-cream/65">
                  <span>{hm(night.points[0].t)}</span>
                  <span>7:00 AM</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="wrap pt-20 pb-24 lg:pt-28">
        <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <Reveal>
            <h2 className="title text-[clamp(2.1rem,3.6vw,3.25rem)]">{night.crossAt ? (best ? `${best.label}. That is enough.` : 'Only taking the heater out is enough.') : 'Nothing more is needed tonight.'}</h2>
            <p className="mt-4 max-w-[46ch] leading-relaxed text-muted">
              {night.crossAt
                ? `As planned, the air peaks at ${Math.round(night.peak)} and stays above the danger line of 100 for ${hours(night.minutesAbove)} while people sleep. Here is the same night with one thing changed.`
                : `The air peaks at ${Math.round(night.peak)}, under the danger line of 100. Here is what one more change would do.`}
            </p>
            <ul className="mt-7">
              {fixes.map((x, k) => (
                <li key={x.label} className="border-t border-line first:border-t-0">
                  <button onClick={() => setCompare(k)} aria-pressed={k === compare} className="group block w-full py-3 text-left">
                    <span className="flex items-baseline justify-between gap-4">
                      <span className={clsx('transition-colors', k === compare ? 'text-ink' : 'text-muted group-hover:text-ink')}>{x.label}</span>
                      <span className="tnum shrink-0 text-[0.9375rem]" style={{ color: tone(x.night.crossAt ? 100 : Math.min(x.night.peak, 99)) }}>
                        {x.night.crossAt ? `still crosses at ${clockEn(x.night.crossAt)}` : `safe, peaks at ${Math.round(x.night.peak)}`}
                      </span>
                    </span>
                    <span className="relative mt-2 block h-1.5 rounded-full bg-surface-2">
                      <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(x.night.peak, 180) / 1.8}%`, background: tone(x.night.crossAt ? 100 : Math.min(x.night.peak, 99)), opacity: k === compare ? 1 : 0.55 }} />
                      <span className="absolute -top-1 h-3.5 w-px bg-danger" style={{ left: `${100 / 1.8}%` }} aria-hidden />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {alt && (
              <button
                className="btn btn-line mt-5"
                onClick={() => {
                  setPlan(alt.plan)
                  setCompare(0)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
              >
                Try it in the room
              </button>
            )}
          </Reveal>

          <Reveal delay={0.08} className="flex flex-col gap-4">
            <section className="panel flex flex-1 flex-col p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 className="title text-[1.5rem]">The whole night</h2>
                <p className="text-[0.9375rem] text-muted">
                  <span className="mr-1.5 inline-block h-2 w-3 rounded-sm bg-ember align-middle" />
                  as planned
                  {alt && (
                    <>
                      <span className="mr-1.5 ml-4 inline-block h-0 w-4 border-t-2 border-dashed border-ok align-middle" />
                      {alt.label.toLowerCase()}
                    </>
                  )}
                </p>
              </div>
              <div className="relative mt-4 min-h-[260px] flex-1">
                <div className="absolute inset-0">
                  <NightPlot night={night} alt={alt} onPick={pick} />
                </div>
                <span
                  className="pointer-events-none absolute top-2 bottom-[30px] w-px bg-ink/70"
                  style={{ left: `calc(${PLOT_LEFT}px + (100% - ${PLOT_LEFT + PLOT_RIGHT}px) * ${frac})` }}
                  aria-hidden
                />
              </div>
            </section>
            <section className="panel p-5 sm:p-6">
              <p className="text-[0.9375rem] text-muted">
                At {clockEn(night.bedtime)}, a box that has learned this room would say
                {told.status === 'danger-soon' && told.window ? `, for a crossing between ${clockEn(told.window[0])} and ${clockEn(told.window[1])}` : ''}:
              </p>
              <p className="hindi mt-2 text-[1.1875rem] leading-relaxed">{said.hi}</p>
              <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted">{said.en}</p>
            </section>
          </Reveal>
        </div>

        <p className="mt-14 max-w-[90ch] text-[0.9375rem] leading-relaxed text-faint">
          An estimate from a simple well-mixed room model with rough heater strengths and air-change rates for a small Indian bedroom. Real rooms leak differently, which is why the box
          learns each room's own rate from its first nights. This page is for planning; it is not an alarm.
        </p>
      </main>
      <Foot />
    </div>
  )
}

// the controls cover the dark side of the picture, so keep the heater and the bed to their right
const FRAMING = { x: 0.5, y: 0.62 }
