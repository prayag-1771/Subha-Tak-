// Plan tonight: anyone can describe their room and heater and watch the night play forward in the 3D room.
// It runs the same room model the demo uses (core/room.ts), scores every minute with the same Smoke-Gas Index,
// asks the same forecast engine what it would have said at bedtime, and tries the simple fixes to show which
// one keeps the room safe. Everything runs in the browser.
import clsx from 'clsx'
import { Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { clockEn, clockHi, messages } from '../../../core/src/index.ts'
import { DEFAULT, FIXES, HOUR, MIN, SIZE, simulate, type Night, type Plan } from '../night.ts'
import { hourOf, skyAt } from '../Sky.tsx'
import { Stage } from '../Stage.tsx'
import { HeaterArt } from '../Art.tsx'
import { Foot, PageBand } from '../kit.tsx'

function Choice<T extends string | number | boolean | null>({ value, options, onPick }: { value: T; options: [T, string, string?][]; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, label, note]) => (
        <button
          key={String(v)}
          onClick={() => onPick(v)}
          className={clsx(
            'min-h-11 rounded-full px-4 py-1.5 text-[1rem] font-semibold transition-colors',
            v === value ? 'bg-night text-cream' : 'bg-surface-2 text-ink hover:bg-line',
          )}
        >
          {label}
          {note && <span className={clsx('ml-1.5 text-[0.875rem] font-normal', v === value ? 'text-cream/80' : 'text-muted')}>{note}</span>}
        </button>
      ))}
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-3 first:pt-0">
      <p className="mb-2 text-[1rem] font-bold">{label}</p>
      {children}
    </div>
  )
}

const glass = 'panel'
const tone = (v: number) => (v >= 100 ? '#c4202f' : v >= 60 ? '#a55a00' : '#0f6b63')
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
          if (Number.isFinite(t) && t > 0) onPick(Math.round((t - night.points[0].t) / MIN))
        }}
      >
        <defs>
          <linearGradient id="plan-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffb52e" stopOpacity={0.55} />
            <stop offset="100%" stopColor="#ffb52e" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#e7ddf5" vertical={false} />
        <ReferenceArea y1={100} y2={top} fill="#c4202f" fillOpacity={0.06} />
        <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={hm} tick={{ fill: '#75659a', fontSize: 13 }} tickLine={false} axisLine={false} minTickGap={40} />
        <YAxis domain={[0, top]} tick={{ fill: '#75659a', fontSize: 13 }} tickLine={false} axisLine={false} width={PLOT_LEFT} />
        <Tooltip
          cursor={{ stroke: '#b9a5d8' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <div className="rounded-xl bg-white px-4 py-2.5 text-[0.9375rem] shadow-xl">
                <p className="text-faint">{hm(payload[0].payload.t)}</p>
                <p className="text-ink">as planned · {Math.round(payload[0].payload.v)}</p>
                {payload[0].payload.alt !== undefined && <p className="text-[#0f6b63]">with the fix · {Math.round(payload[0].payload.alt)}</p>}
              </div>
            ) : null
          }
        />
        <Area type="monotone" dataKey="v" stroke="#e0742a" strokeWidth={2} fill="url(#plan-fill)" isAnimationActive={false} />
        {alt && <Line type="monotone" dataKey="alt" stroke="#0f6b63" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
        <ReferenceLine y={100} stroke="#c4202f" strokeDasharray="4 4" label={{ value: 'danger line', position: 'insideTopRight', fill: '#c4202f', fontSize: 13 }} />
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
      // the first frame's timestamp can be earlier than the moment this effect ran
      const step = (Math.max(0, now - prev) / 14_000) * last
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

  const i = Math.max(0, Math.min(Math.round(cursor), last))
  const at = night.points[i]
  const heaterOnNow = plan.hours === null || at.t < night.points[0].t + plan.hours * HOUR
  const frac = i / last
  const hour = hourOf(at.t)
  const day = skyAt(hour).day
  return (
    <div className="grid gap-5">
      <section className="relative isolate min-h-[500px] overflow-hidden rounded-2xl transition-colors duration-500 lg:min-h-[640px]" style={{ color: day ? '#24104a' : '#fff1de' }} aria-label="The night, played forward">
        <Stage
          hour={hour}
          progress={frac}
          response={5}
          veil={false}
          frame="inset-x-[-3%] top-[17%] bottom-[17%] lg:top-[9%] lg:bottom-[12%] lg:left-[6%]"
          state={{ index: at.v, heater: heaterOnNow ? plan.heater : 'off', window: plan.window, fan: plan.fan, hasFan: true, sleepers: plan.sleepers, time: at.t }}
        />
        <div className="pointer-events-none absolute top-5 left-5 flex items-start gap-6">
          <div>
            <p className="text-[1rem] font-semibold">Room clock</p>
            <p className="title tnum text-[2.5rem] leading-none">{hm(at.t)}</p>
          </div>
          <div>
            <p className="text-[1rem] font-semibold">Air{at.v >= 100 ? ', poisonous' : at.v >= 60 ? ', getting bad' : ', fine'}</p>
            <p className="title tnum text-[2.5rem] leading-none">{Math.round(at.v)}</p>
          </div>
        </div>
        <div className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-2xl bg-[#24104a]/85 text-[#fff1de] px-3 py-2.5 backdrop-blur-xl">
          <button
            onClick={() => {
              if (!playing && cursor >= last) setCursor(0)
              setPlaying(!playing)
            }}
            aria-label={playing ? 'Pause the night' : 'Play the night'}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-sun text-[#24104a] transition hover:bg-[#ffc75c]"
          >
            {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
          </button>
          <div className="min-w-0 flex-1">
            <input id="night-scrub" type="range" min={0} max={last} value={i} onChange={(e) => pick(Number(e.target.value))} className="w-full accent-[#ffb52e]" aria-label="Time of night" />
            <div className="flex justify-between text-[0.875rem] text-[#cdbde8]">
              <span>{hm(night.points[0].t)}</span>
              {night.crossAt && <span className="text-[#ff9a90]">danger at {clockEn(night.crossAt)}</span>}
              <span>7:00 AM</span>
            </div>
          </div>
        </div>
      </section>

      <section className={`p-5 ${glass}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-[1.0625rem] font-semibold">The whole night</h2>
          <p className="text-[0.9375rem] text-muted">
            <span className="mr-1 inline-block h-2 w-3 rounded-sm bg-[#e0742a] align-middle" /> as planned
            {alt && (
              <>
                <span className="mr-1 ml-4 inline-block h-0.5 w-4 bg-[#0f6b63] align-middle" /> {alt.label.toLowerCase()}
              </>
            )}
          </p>
        </div>
        <div className="relative mt-3 h-[220px]">
          <NightPlot night={night} alt={alt} onPick={pick} />
          <span
            className="pointer-events-none absolute top-2 bottom-[30px] w-px bg-ink/60"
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
      <PageBand field="#ffb52e" ink="#24104a" title="What will tonight do to your room?" hi="आज रात आपके कमरे में क्या होगा?" art={<HeaterArt />}>
        Describe the room and the heater. The model behind the Subah Tak box plays the night forward minute by minute, then tries the simple fixes to find one that keeps it safe.
      </PageBand>
      <main className="wrap pt-12 pb-24">
        <div className="grid items-start gap-6 lg:grid-cols-[370px_minmax(0,1fr)]">
          <section className={`p-5 lg:sticky lg:top-6 ${glass}`} aria-label="Your room tonight">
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
                <button aria-label="Fewer people" onClick={() => set({ sleepers: Math.max(1, plan.sleepers - 1) })} className="grid h-11 w-11 place-items-center rounded-full bg-surface-2 hover:bg-line">
                  <Minus size={16} />
                </button>
                <span className="tnum w-6 text-center text-[1.25rem] font-semibold">{plan.sleepers}</span>
                <button aria-label="More people" onClick={() => set({ sleepers: Math.min(6, plan.sleepers + 1) })} className="grid h-11 w-11 place-items-center rounded-full bg-surface-2 hover:bg-line">
                  <Plus size={16} />
                </button>
              </div>
            </Field>
            <button onClick={() => setPlan(DEFAULT)} className="mt-1 inline-flex items-center gap-1.5 text-[0.9375rem] text-faint hover:text-ink">
              <RotateCcw size={13} /> Start again
            </button>
          </section>

          <Player plan={plan} night={night} alt={alt} />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <section className={`p-6 ${glass}`}>
            <p className="text-[0.875rem] text-muted">If nothing changes</p>
            {night.crossAt ? (
              <>
                <h2 className="title mt-2 text-[2.25rem]">
                  Poisonous by <span className="text-[#c4202f]">{clockEn(night.crossAt)}</span>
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
                <h2 className="title mt-2 text-[2.25rem] text-[#0f6b63]">Safe till morning</h2>
                <p className="hindi mt-1 text-[1.0625rem] text-ink/85">आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए।</p>
                <p className="mt-3 text-[0.9375rem] text-muted">
                  The air peaks at <span className="text-ink">{Math.round(night.peak)}</span>, under the danger line of 100.
                </p>
              </>
            )}
            <div className="mt-6 rounded-xl bg-[#ffe6b4] p-5">
              <p className="text-[0.9375rem] text-muted">
                At {clockEn(night.bedtime)}, forty minutes after the heater goes on, a box that has learned this room would say
                {told.status === 'danger-soon' && told.window ? ` (forecast window ${clockEn(told.window[0])}–${clockEn(told.window[1])})` : ''}:
              </p>
              <p className="hindi mt-2 text-[1.0625rem] leading-relaxed text-ink">{said.hi}</p>
              <p className="mt-1 text-[0.875rem] leading-relaxed text-muted">{said.en}</p>
            </div>
          </section>

          <section className={`p-6 ${glass}`}>
            <p className="text-[0.875rem] text-muted">What keeps it safe</p>
            <h2 className="title mt-2 text-[1.625rem]">
              {night.crossAt ? (best ? `${best.label}: that is enough.` : 'Only taking the heater out is enough.') : 'Nothing more is needed tonight.'}
            </h2>
            <ul className="mt-5 space-y-2">
              {fixes.map((x, k) => (
                <li key={x.label}>
                  <button onClick={() => setCompare(k)} className={clsx('w-full rounded-xl px-4 py-3 text-left transition-colors', k === compare ? 'bg-surface-2 ring-2 ring-night' : 'bg-surface hover:bg-surface-2')}>
                    <span className="flex items-baseline justify-between gap-3 text-[0.9375rem]">
                      <span className="text-ink">{x.label}</span>
                      <span className="shrink-0 text-[0.9375rem]" style={{ color: tone(x.night.peak) }}>
                        {x.night.crossAt ? `still crosses at ${clockEn(x.night.crossAt)}` : `safe · peaks at ${Math.round(x.night.peak)}`}
                      </span>
                    </span>
                    <span className="mt-2 block h-2 overflow-hidden rounded-full bg-white">
                      <span className="block h-full transition-all duration-500" style={{ width: `${Math.min(x.night.peak, 150) / 1.5}%`, background: tone(x.night.peak) }} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[0.875rem] text-faint">Bars show the highest the air reaches overnight; 100 is the danger line. Pick one to compare it on the chart.</p>
          </section>
        </div>

        <p className="mt-6 text-[0.9375rem] leading-relaxed text-faint">
          An estimate from a simple well-mixed room model with rough heater strengths and air-change rates for a small Indian bedroom. Real rooms leak differently, which is why the
          box learns each room's own rate from its first nights. This page is for planning; it is not an alarm.
        </p>
      </main>
      <Foot />
    </div>
  )
}
