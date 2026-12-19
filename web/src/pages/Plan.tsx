// Plan tonight: anyone can describe their room and heater and watch the night play forward in it.
// It runs the same room model the demo uses (core/room.ts), scores every minute with the same Smoke-Gas Index,
// asks the same forecast engine what it would have said at bedtime, and tries the simple fixes to show which
// one keeps the room safe. Everything runs in the browser, and the plan lives in the link so it can be shared.
import clsx from 'clsx'
import { Link2, Minus, Pause, Play, Plus, RotateCcw, Volume2 } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { toast } from 'sonner'
import { clockEn, clockHi, messages } from '../../../core/src/index.ts'
import { Gauge } from '../Gauge.tsx'
import { Foot, PageHead, Panel, Stat, Tag } from '../kit.tsx'
import { hm as minutes } from '../live.ts'
import { DEFAULT, FIXES, MIN, SIZE, simulate, type Night, type Plan } from '../night.ts'
import { say } from '../speech.ts'
import { Header } from '../TopBar.tsx'

function Choice<T extends string | number | boolean | null>({ label, value, options, onPick }: { label: string; value: T; options: [T, string, string?][]; onPick: (v: T) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mono mb-1.5 text-faint">{label}</legend>
      <div className="flex gap-1 rounded-[12px] bg-surface-2 p-1">
        {options.map(([v, text, note]) => (
          <button
            key={String(v)}
            type="button"
            onClick={() => onPick(v)}
            aria-pressed={v === value}
            className={clsx('min-h-10 flex-1 rounded-[9px] px-1.5 text-[0.9375rem] leading-tight font-semibold whitespace-nowrap transition-colors', v === value ? 'bg-ink text-bg' : 'text-muted hover:bg-surface-3 hover:text-ink')}
          >
            {text}
            {note && <span className={clsx('block text-[0.75rem] font-normal', v === value ? 'text-bg/70' : 'text-faint')}>{note}</span>}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

const tone = (v: number) => (v >= 100 ? 'var(--bad)' : v >= 60 ? 'var(--ember)' : 'var(--ok)')
const hm = (t: number) => new Date(t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase()
const PLOT_LEFT = 40
const PLOT_RIGHT = 8

/** The night as a chart. It only redraws when the plan changes; the moving cursor is a separate line on top. */
const NightPlot = memo(function NightPlot({ night, alt, onPick }: { night: Night; alt?: { label: string; night: Night }; onPick: (minute: number) => void }) {
  const data = night.points.filter((_, k) => k % 3 === 0).map((p, k) => ({ t: p.t, v: p.v, alt: alt?.night.points[k * 3]?.v }))
  const top = Math.max(160, Math.ceil((night.peak + 10) / 20) * 20)
  const tick = { fill: 'var(--faint)', fontSize: 11.5, fontFamily: 'JetBrains Mono, monospace' }
  // whole hours only, every other hour, and none so close to the edge that its label is cut off
  const first = data[0]?.t ?? 0
  const last = data[data.length - 1]?.t ?? 0
  const hours: number[] = []
  const IST = 5.5 * 3_600_000
  for (let h = Math.ceil((first + IST) / 3_600_000) * 3_600_000 - IST; h <= last - 20 * MIN; h += 2 * 3_600_000) hours.push(h)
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
            <stop offset="0%" stopColor="#ff8a3d" stopOpacity={0.5} />
            <stop offset="100%" stopColor="#ff8a3d" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <ReferenceArea y1={100} y2={top} fill="var(--danger)" fillOpacity={0.08} />
        <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} ticks={hours} tickFormatter={(t: number) => hm(t).replace(':00', '')} tick={tick} tickLine={false} axisLine={false} />
        <YAxis domain={[0, top]} tick={tick} tickLine={false} axisLine={false} width={PLOT_LEFT} />
        <Tooltip
          cursor={{ stroke: 'var(--border-strong)' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <div className="rounded-lg border border-line-strong bg-surface-2 px-4 py-2.5 text-[0.9375rem] shadow-xl">
                <p className="text-faint">{hm(payload[0].payload.t)}</p>
                <p className="text-ember">as planned: {Math.round(payload[0].payload.v)}</p>
                {payload[0].payload.alt !== undefined && <p className="text-ok">with the fix: {Math.round(payload[0].payload.alt)}</p>}
              </div>
            ) : null
          }
        />
        <Area type="monotone" dataKey="v" stroke="var(--ember)" strokeWidth={2} fill="url(#plan-fill)" isAnimationActive={false} />
        {alt && <Line type="monotone" dataKey="alt" stroke="var(--ok)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
        <ReferenceLine y={100} stroke="var(--danger)" strokeDasharray="4 4" label={{ value: 'DANGER LINE 100', position: 'insideTopRight', ...tick, fill: 'var(--bad)' }} />
      </ComposedChart>
    </ResponsiveContainer>
  )
})

/** One clock for the dial and the chart: it plays the night, or the reader drags it. */
function useClock(last: number) {
  const [cursor, setCursor] = useState(0)
  const [playing, setPlaying] = useState(false)
  const raf = useRef(0)
  useEffect(() => {
    const id = setTimeout(() => setPlaying(true), 1200)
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

// the plan lives in the link, so a son can set up his parents' room and send it to them
const KEYS: [keyof Plan, string][] = [
  ['heater', 'h'],
  ['size', 's'],
  ['window', 'w'],
  ['door', 'd'],
  ['fan', 'f'],
  ['sleepers', 'p'],
  ['on', 'o'],
  ['hours', 'b'],
]
function readPlan(): Plan {
  const q = new URLSearchParams(window.location.hash.slice(1))
  const p = { ...DEFAULT }
  const pick = <K extends keyof Plan>(k: K, v: unknown, ok: (x: unknown) => boolean) => {
    if (ok(v)) (p as Record<string, unknown>)[k] = v
  }
  pick('heater', q.get('h'), (x) => ['gas-heater', 'angithi', 'off'].includes(String(x)))
  pick('size', q.get('s'), (x) => ['small', 'medium', 'large'].includes(String(x)))
  pick('window', q.get('w'), (x) => ['closed', 'crack', 'open'].includes(String(x)))
  pick('door', q.get('d'), (x) => ['closed', 'ajar'].includes(String(x)))
  if (q.has('f')) p.fan = q.get('f') === '1'
  pick('sleepers', Number(q.get('p')), (x) => Number(x) >= 1 && Number(x) <= 6)
  pick('on', Number(q.get('o')), (x) => [20, 21, 22].includes(Number(x)))
  if (q.has('b')) p.hours = q.get('b') === 'all' ? null : [1, 2].includes(Number(q.get('b'))) ? Number(q.get('b')) : null
  return p
}
function linkOf(p: Plan): string {
  const q = new URLSearchParams()
  for (const [k, short] of KEYS) q.set(short, k === 'fan' ? (p.fan ? '1' : '0') : k === 'hours' ? (p.hours === null ? 'all' : String(p.hours)) : String(p[k]))
  return `${window.location.origin}/plan#${q.toString()}`
}

export function PlanPage() {
  const [plan, setPlan] = useState<Plan>(readPlan)
  const set = (patch: Partial<Plan>) => setPlan((p) => ({ ...p, ...patch }))
  useEffect(() => {
    history.replaceState(null, '', `#${linkOf(plan).split('#')[1]}`)
  }, [plan])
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
  const frac = i / last
  const state = at.v >= 100 ? 'poisonous' : at.v >= 60 ? 'getting heavy' : 'fine'
  const share = async () => {
    const link = linkOf(plan)
    try {
      await navigator.clipboard.writeText(link)
      toast.success('Link copied. Whoever opens it sees this room and this night.')
    } catch {
      toast(link)
    }
  }

  return (
    <div className="min-h-dvh">
      <Header />
      <PageHead
        crumb="Plan tonight"
        title={night.crossAt ? <>Your room turns poisonous by <span className="text-bad">{clockEn(night.crossAt)}</span></> : <span className="text-ok">Your room stays safe till morning</span>}
        hi={night.crossAt ? `हवा लगभग ${clockHi(night.crossAt)} तक ज़हरीली हो जाएगी।` : 'आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए।'}
        right={
          <button type="button" className="btn btn-line" onClick={share}>
            <Link2 size={16} /> Share this plan
          </button>
        }
      >
        Describe the room and the heater. The whole night plays forward with the same room model and forecast the box uses.
      </PageHead>

      <main className="wrap grid gap-4 pb-4">
        <section className="grid gap-4 lg:grid-cols-12">
          <Panel label="The room" right={<button type="button" onClick={() => setPlan(DEFAULT)} className="mono inline-flex items-center gap-1.5 text-faint hover:text-ink"><RotateCcw size={13} /> Start again</button>} className="grid content-start gap-3 lg:col-span-4">
            <Choice label="Heater" value={plan.heater} onPick={(heater) => set({ heater })} options={[['gas-heater', 'LPG heater'], ['angithi', 'Coal angithi'], ['off', 'None']]} />
            <Choice label="Room" value={plan.size} onPick={(size) => set({ size })} options={(Object.keys(SIZE) as Plan['size'][]).map((k) => [k, SIZE[k].label, SIZE[k].note])} />
            <Choice label="Window" value={plan.window} onPick={(window) => set({ window })} options={[['closed', 'Shut'], ['crack', 'A little'], ['open', 'Open']]} />
            <div className="grid grid-cols-2 gap-3">
              <Choice label="Door" value={plan.door} onPick={(door) => set({ door })} options={[['closed', 'Shut'], ['ajar', 'Ajar']]} />
              <Choice label="Exhaust fan" value={plan.fan} onPick={(fan) => set({ fan })} options={[[false, 'Off'], [true, 'On']]} />
            </div>
            <Choice label="Heater goes on at" value={plan.on} onPick={(on) => set({ on })} options={[[20, '8 PM'], [21, '9 PM'], [22, '10 PM']]} />
            <Choice label="and burns for" value={plan.hours} onPick={(hours) => set({ hours })} options={[[null, 'All night'], [2, '2 hours'], [1, '1 hour']]} />
            <div className="flex items-center justify-between pt-1">
              <span className="mono text-faint">People sleeping</span>
              <div className="flex items-center gap-1">
                <button type="button" aria-label="Fewer people" onClick={() => set({ sleepers: Math.max(1, plan.sleepers - 1) })} className="grid h-10 w-10 place-items-center rounded-[10px] bg-surface-2 hover:bg-surface-3">
                  <Minus size={15} />
                </button>
                <span className="tnum w-9 text-center text-[1.25rem] font-bold">{plan.sleepers}</span>
                <button type="button" aria-label="More people" onClick={() => set({ sleepers: Math.min(6, plan.sleepers + 1) })} className="grid h-10 w-10 place-items-center rounded-[10px] bg-surface-2 hover:bg-surface-3">
                  <Plus size={15} />
                </button>
              </div>
            </div>
          </Panel>

          <Panel label="The night, played forward" right={<Tag tone={night.crossAt ? 'danger' : 'good'}>{night.crossAt ? `Crosses ${clockEn(night.crossAt)}` : 'Stays under the line'}</Tag>} className="flex flex-col lg:col-span-8">
            <div className="grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <Gauge value={at.v} className="w-full max-w-[400px] justify-self-center" />
              <div className="grid gap-2.5">
                <Stat value={hm(at.t)} label={`air ${Math.round(at.v)}, ${state}`} tone={at.v >= 100 ? 'bad' : undefined} big />
                <div className="grid grid-cols-2 gap-2.5">
                  <Stat value={Math.round(night.peak)} label="the night's peak" tone={night.peak >= 100 ? 'bad' : 'ok'} />
                  <Stat value={night.minutesAbove ? minutes(night.minutesAbove) : 'Never'} label="above the line" tone={night.minutesAbove ? 'bad' : 'ok'} />
                </div>
              </div>
            </div>
            <div className="relative mt-4 min-h-[230px] flex-1">
              <div className="absolute inset-0">
                <NightPlot night={night} alt={alt} onPick={pick} />
              </div>
              <span className="pointer-events-none absolute top-2 bottom-[30px] w-px bg-ink/70" style={{ left: `calc(${PLOT_LEFT}px + (100% - ${PLOT_LEFT + PLOT_RIGHT}px) * ${frac})` }} aria-hidden />
            </div>
            <div className="mt-3 flex items-center gap-3">
              <button type="button" onClick={toggle} aria-label={playing ? 'Pause the night' : 'Play the night'} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ember text-accent-ink transition hover:brightness-110">
                {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="ml-0.5" />}
              </button>
              <div className="min-w-0 flex-1">
                <input type="range" min={0} max={last} value={i} onChange={(e) => pick(Number(e.target.value))} className="block w-full" aria-label="Time of night" aria-valuetext={hm(at.t)} />
                <div className="mono mt-1 flex justify-between text-faint">
                  <span>{hm(night.points[0].t)}</span>
                  <span>7:00 AM</span>
                </div>
              </div>
            </div>
            <p className="mt-2 flex flex-wrap gap-x-5 text-[0.875rem] text-muted">
              <span>
                <span className="mr-1.5 inline-block h-2 w-3 rounded-sm bg-ember align-middle" />
                as planned
              </span>
              {alt && (
                <span>
                  <span className="mr-1.5 inline-block h-0 w-4 border-t-2 border-dashed border-ok align-middle" />
                  {alt.label.toLowerCase()}
                </span>
              )}
            </p>
          </Panel>
        </section>

        <section className="grid gap-4 lg:grid-cols-12">
          <Panel label="One change at a time" className="lg:col-span-7">
            <p className="title text-[clamp(1.5rem,2.2vw,2rem)]">{night.crossAt ? (best ? `${best.label}. That is enough.` : 'Only taking the heater out is enough.') : 'Nothing more is needed tonight.'}</p>
            <p className="mt-2 max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted">
              {night.crossAt
                ? `As planned, the air peaks at ${Math.round(night.peak)} and stays above the danger line for ${minutes(night.minutesAbove)} while people sleep. Here is the same night with one thing changed.`
                : `The air peaks at ${Math.round(night.peak)}, under the danger line of 100. Here is what one more change would do.`}
            </p>
            <ul className="mt-4">
              {fixes.map((x, k) => (
                <li key={x.label} className="border-t border-line first:border-t-0">
                  <button type="button" onClick={() => setCompare(k)} aria-pressed={k === compare} className="group block w-full py-3 text-left">
                    <span className="flex items-baseline justify-between gap-4">
                      <span className={clsx('font-semibold transition-colors', k === compare ? 'text-ink' : 'text-muted group-hover:text-ink')}>{x.label}</span>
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
                type="button"
                className="btn btn-main mt-4"
                onClick={() => {
                  setPlan(alt.plan)
                  setCompare(0)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
              >
                Use “{alt.label.toLowerCase()}”
              </button>
            )}
          </Panel>
          <Panel label="What the box would say at bedtime" right={<Tag>Polly · Hindi</Tag>} className="flex flex-col lg:col-span-5">
            <p className="text-[0.9375rem] text-muted">
              At {clockEn(night.bedtime)}, a box that has learned this room would say
              {told.status === 'danger-soon' && told.window && clockEn(told.window[0]) !== clockEn(told.window[1]) ? `, for a crossing between ${clockEn(told.window[0])} and ${clockEn(told.window[1])}` : ''}:
            </p>
            <p className="hindi mt-3 text-[1.1875rem] leading-relaxed">{said.hi}</p>
            <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted">{said.en}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-line"
                onClick={async () => {
                  const v = await say(said.hi)
                  if (v === 'none') toast('This browser has no Hindi voice. The box speaks it with Amazon Polly.')
                }}
              >
                <Volume2 size={16} /> Listen
              </button>
              <a className="btn btn-line" href="/night">
                See a whole night play out
              </a>
            </div>
            <p className="mt-auto pt-5 text-[0.8125rem] leading-relaxed text-faint">
              An estimate from a simple well-mixed room model with rough heater strengths and air-change rates for a small Indian bedroom. Real rooms leak differently, which is why the box
              learns each room's own rate from its first nights. This page is for planning; it is not an alarm.
            </p>
          </Panel>
        </section>
      </main>
      <Foot />
    </div>
  )
}

