// Plan tonight: anyone can describe their room and heater and watch the night play forward in it.
// It runs the same room model the demo uses (core/room.ts), scores every minute with the same Smoke-Gas Index,
// follows the oxygen the heater and the sleepers use, asks the same forecast engines what they would have said at
// bedtime, and tries the simple fixes to show which one keeps the room safe on both counts. Everything runs in the
// browser, and the plan lives in the link so it can be shared.
import clsx from 'clsx'
import { Link2, Minus, Pause, Play, Plus, RotateCcw, Volume2 } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { toast } from 'sonner'
import { O2_CUTOFF, O2_LOW, clockEn, clockHi, isRoomDescription, messages, shutAirChanges, type RoomDescription } from '../../../core/src/index.ts'
import { describeRooms } from '../api.ts'
import { Gauge } from '../Gauge.tsx'
import { Foot, PageHead, Panel, Stat, Tag } from '../kit.tsx'
import { hm as minutes } from '../live.ts'
import { BUILT_START, DEFAULT, FIXES, MIN, SIZE, describeRoom, simulate, type Built, type Night, type Plan } from '../night.ts'
import { say } from '../speech.ts'
import { isHi, t } from '../lang.ts'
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

const tone = (v: number, line = 100) => (v >= line ? 'var(--bad)' : v >= line * 0.6 ? 'var(--ember)' : 'var(--ok)')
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
          const at = Number((e as { activeLabel?: number }).activeLabel)
          if (Number.isFinite(at) && at > 0) onPick(Math.round((at - night.points[0].t) / MIN))
        }}
      >
        <defs>
          <linearGradient id="plan-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ff8a3d" stopOpacity={0.5} />
            <stop offset="100%" stopColor="#ff8a3d" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <ReferenceArea y1={night.line} y2={top} fill="var(--danger)" fillOpacity={0.08} />
        <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} ticks={hours} tickFormatter={(at: number) => hm(at).replace(':00', '')} tick={tick} tickLine={false} axisLine={false} />
        <YAxis domain={[0, top]} tick={tick} tickLine={false} axisLine={false} width={PLOT_LEFT} />
        <Tooltip
          cursor={{ stroke: 'var(--border-strong)' }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <div className="rounded-lg border border-line-strong bg-surface-2 px-4 py-2.5 text-[0.9375rem] shadow-xl">
                <p className="text-faint">{hm(payload[0].payload.t)}</p>
                <p className="text-ember">
                  {t('as planned', 'योजना के मुताबिक़')}: {Math.round(payload[0].payload.v)}
                </p>
                {payload[0].payload.alt !== undefined && (
                  <p className="text-ok">
                    {t('with the fix', 'उपाय के साथ')}: {Math.round(payload[0].payload.alt)}
                  </p>
                )}
              </div>
            ) : null
          }
        />
        <Area type="monotone" dataKey="v" stroke="var(--ember)" strokeWidth={2} fill="url(#plan-fill)" isAnimationActive={false} />
        {alt && <Line type="monotone" dataKey="alt" stroke="var(--ok)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
        <ReferenceLine y={night.line} stroke="var(--danger)" strokeDasharray="4 4" label={{ value: t(`DANGER LINE ${night.line}`, `ख़तरे की रेखा ${night.line}`), position: 'insideTopRight', ...tick, fill: 'var(--bad)' }} />
      </ComposedChart>
    </ResponsiveContainer>
  )
})

/** The oxygen through the same night, as planned and with the chosen fix, on the same clock as the chart above. */
function PlanOxygen({ night, alt, i }: { night: Night; alt?: Night; i: number }) {
  const W = 1000
  const H = 84
  const lo = Math.min(17, Math.floor(Math.min(night.o2Min, alt?.o2Min ?? 21) * 2) / 2 - 0.5)
  const n = night.points.length - 1
  const x = (k: number) => PLOT_LEFT + (k / n) * (W - PLOT_LEFT - PLOT_RIGHT)
  const y = (v: number) => 6 + ((20.9 - Math.max(lo, Math.min(20.9, v))) / (20.9 - lo)) * (H - 12)
  const path = (pts: Night['points']) =>
    pts
      .filter((_, k) => k % 3 === 0)
      .map((p, k) => `${x(k * 3).toFixed(1)},${y(p.o2).toFixed(1)}`)
      .join(' ')
  const now = night.points[i]
  return (
    <div className="mt-3">
      <p className="mono mb-1 flex flex-wrap items-baseline justify-between gap-x-4 text-faint">
        <span>{t('Oxygen, %', 'ऑक्सीजन, %')}</span>
        <span className="tnum">
          {t(`${hm(now.t)} · ${now.o2.toFixed(1)}%`, `${hm(now.t)} · ${now.o2.toFixed(1)}%`)}
          {alt ? t(` · with the fix ${alt.points[i].o2.toFixed(1)}%`, ` · उपाय के साथ ${alt.points[i].o2.toFixed(1)}%`) : ''}
        </span>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t('Oxygen through the night', 'रात भर ऑक्सीजन')}>
        <rect x={PLOT_LEFT} y={y(O2_CUTOFF)} width={W - PLOT_LEFT - PLOT_RIGHT} height={H - y(O2_CUTOFF)} fill="var(--danger)" opacity="0.08" />
        {[O2_LOW, O2_CUTOFF].map((v) => (
          <g key={v}>
            <line x1={PLOT_LEFT} x2={W - PLOT_RIGHT} y1={y(v)} y2={y(v)} stroke={v === O2_CUTOFF ? 'var(--danger)' : 'var(--border-strong)'} strokeDasharray="6 5" />
            <text x={W - PLOT_RIGHT - 4} y={y(v) - 5} textAnchor="end" fontSize="12" fill={v === O2_CUTOFF ? 'var(--bad)' : 'var(--faint)'} fontFamily="JetBrains Mono, monospace">
              {v === O2_CUTOFF ? t(`${v}% · HEATER CUT-OFF`, `${v}% · हीटर कट-ऑफ़`) : t(`${v}% · LOW`, `${v}% · कम`)}
            </text>
          </g>
        ))}
        <polyline points={path(night.points)} fill="none" stroke="var(--ember)" strokeWidth="2.5" strokeLinejoin="round" />
        {alt && <polyline points={path(alt.points)} fill="none" stroke="var(--ok)" strokeWidth="2" strokeDasharray="5 4" />}
        <line x1={x(i)} x2={x(i)} y1={0} y2={H} stroke="var(--text)" strokeOpacity="0.6" />
      </svg>
    </div>
  )
}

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
  ['sensitive', 'v'],
  ['built', 'r'],
]
// how the room is built, in the link as build.windows.frame.vent.gap.floor
const builtOf = (b: Built | null) => (b ? [b.build, b.windows, b.frame, b.vent, b.doorGap ? 1 : 0, b.floor].join('.') : 'no')
function readBuilt(x: string | null): Built | null {
  const [build, windows, frame, vent, gap, floor] = (x ?? '').split('.')
  const b = { build, windows: Number(windows), frame, vent, doorGap: gap === '1', floor }
  return isRoomDescription({ ...b, size: 1 }) ? (b as Built) : null
}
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
  if (q.has('v')) p.sensitive = q.get('v') === '1'
  pick('sleepers', Number(q.get('p')), (x) => Number(x) >= 1 && Number(x) <= 6)
  pick('on', Number(q.get('o')), (x) => [20, 21, 22].includes(Number(x)))
  if (q.has('b')) p.hours = q.get('b') === 'all' ? null : [1, 2].includes(Number(q.get('b'))) ? Number(q.get('b')) : null
  p.built = readBuilt(q.get('r'))
  return p
}
function linkOf(p: Plan): string {
  const q = new URLSearchParams()
  for (const [k, short] of KEYS) q.set(short, k === 'fan' || k === 'sensitive' ? (p[k] ? '1' : '0') : k === 'hours' ? (p.hours === null ? 'all' : String(p.hours)) : k === 'built' ? builtOf(p.built) : String(p[k]))
  return `${window.location.origin}/plan#${q.toString()}`
}

/** How the room is built: six answers a family knows without a tape measure, and SageMaker's estimate of how fast the shut room changes its air. */
function BuiltPanel({ built, air, leak, onChange }: { built: Built | null; air: ReturnType<typeof useAir>; leak?: number; onChange: (b: Built | null) => void }) {
  const b = built ?? BUILT_START
  const put =
    <K extends keyof Built>(k: K) =>
    (v: Built[K]) =>
      onChange({ ...b, [k]: v })
  const status =
    air.by === 'asking'
      ? t(
          'Asking SageMaker. It sleeps when nobody asks, so the first answer can take a few seconds; until then the leakage rules give this figure.',
          'SageMaker से पूछ रहे हैं। कोई न पूछे तो यह सो जाता है, इसलिए पहला जवाब आने में कुछ सेकंड लग सकते हैं; तब तक यह आँकड़ा रिसाव के नियमों से है।',
        )
      : air.by === 'rules'
        ? t('SageMaker could not be reached, so the leakage rules give this figure.', 'SageMaker तक पहुँच नहीं हो पाई, इसलिए यह आँकड़ा रिसाव के नियमों से है।')
        : t(
            'From the room air model on a SageMaker serverless endpoint, learned from 17,640 simulated rooms. The night above now plays at this rate.',
            'SageMaker के serverless endpoint पर चल रहे कमरे की हवा के मॉडल से, जिसने 17,640 सिम्युलेटेड कमरों से सीखा है। ऊपर की रात अब इसी दर से चल रही है।',
          )
  return (
    <Panel
      label={t('How the room is built', 'कमरा कैसे बना है')}
      right={
        built ? <Tag tone={air.by === 'sagemaker' ? 'ember' : 'muted'}>{air.by === 'sagemaker' ? 'SageMaker' : air.by === 'asking' ? t('asking SageMaker…', 'SageMaker से पूछ रहे हैं…') : t('leakage rules', 'रिसाव के नियम')}</Tag> : undefined
      }
    >
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="grid content-start gap-3 lg:col-span-4">
          {built ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="title tnum text-[2.5rem] leading-none text-ember">{leak?.toFixed(2)}</span>
                <span className="text-[0.9375rem] text-muted">{t('air changes an hour, shut', 'बार हवा बदलती है हर घंटे, बंद कमरे में')}</span>
              </p>
              <p className="text-[0.875rem] leading-relaxed text-muted">{status}</p>
              <button type="button" className="btn btn-line justify-self-start" onClick={() => onChange(null)}>
                {t('Forget it, play a tight room', 'रहने दीजिए, बंद-चुस्त कमरा मानिए')}
              </button>
            </>
          ) : (
            <>
              <p className="title text-[clamp(1.375rem,2vw,1.75rem)] leading-snug">{t('Played as a tight room: 0.25 air changes an hour.', 'अभी इसे चुस्त बंद कमरा माना है: हर घंटे 0.25 बार हवा बदलती है।')}</p>
              <p className="text-[0.9375rem] leading-relaxed text-muted">
                {t(
                  'Most rooms leak more, through the window frames, a roshandan, the gap under the door. Say how yours is built and SageMaker estimates how fast it changes its air, the way a box would learn it from its first night.',
                  'ज़्यादातर कमरों से हवा इससे ज़्यादा आती-जाती है: खिड़की के फ़्रेम से, रोशनदान से, दरवाज़े के नीचे की दरार से। बताइए आपका कमरा कैसे बना है, और SageMaker अंदाज़ा लगाएगा कि उसकी हवा कितनी तेज़ी से बदलती है, जैसे बॉक्स पहली रात में सीखता है।',
                )}
              </p>
              <button type="button" className="btn btn-main justify-self-start" onClick={() => onChange(BUILT_START)}>
                {t('Describe my room', 'मेरे कमरे का ब्योरा दीजिए')}
              </button>
            </>
          )}
        </div>
        <div className={clsx('grid content-start gap-3 sm:grid-cols-2 lg:col-span-8 xl:grid-cols-3', !built && 'opacity-55')}>
          <Choice
            label={t('Walls and roof', 'दीवारें और छत')}
            value={b.build}
            onPick={put('build')}
            options={[
              ['pucca', t('Brick', 'पक्की')],
              ['tin-roof', t('Tin roof', 'टीन की छत')],
              ['kutcha', t('Mud', 'कच्ची')],
            ]}
          />
          <Choice
            label={t('Windows', 'खिड़कियाँ')}
            value={b.windows}
            onPick={put('windows')}
            options={[
              [0, t('None', 'कोई नहीं')],
              [1, t('One', 'एक')],
              [2, t('Two', 'दो')],
            ]}
          />
          <Choice
            label={t('Window frames', 'खिड़की के फ़्रेम')}
            value={b.frame}
            onPick={put('frame')}
            options={[
              ['tight', t('Sealed', 'सील वाले')],
              ['aluminium', t('Aluminium', 'एल्युमिनियम')],
              ['wood', t('Old wood', 'पुरानी लकड़ी')],
            ]}
          />
          <Choice
            label={t('Roshandan', 'रोशनदान')}
            value={b.vent}
            onPick={put('vent')}
            options={[
              ['none', t('None', 'नहीं है')],
              ['shut', t('Stuffed', 'बंद किया')],
              ['open', t('Open', 'खुला')],
            ]}
          />
          <Choice
            label={t('Gap under the door', 'दरवाज़े के नीचे दरार')}
            value={b.doorGap}
            onPick={put('doorGap')}
            options={[
              [false, t('No', 'नहीं')],
              [true, t('Yes', 'हाँ')],
            ]}
          />
          <Choice
            label={t('Floor', 'मंज़िल')}
            value={b.floor}
            onPick={put('floor')}
            options={[
              ['ground', t('Ground', 'नीचे की')],
              ['upper', t('Upper', 'ऊपर की')],
            ]}
          />
        </div>
      </div>
    </Panel>
  )
}

/**
 * How fast the described room changes its air when shut. SageMaker answers it (POST /air); until it does, or if it
 * cannot be reached, the leakage rules give the figure, so the page never waits on the network.
 */
function useAir(d?: RoomDescription): { ach?: number; by: 'none' | 'asking' | 'sagemaker' | 'rules' } {
  const key = d ? JSON.stringify(d) : ''
  const [got, setGot] = useState<Record<string, number>>({})
  const have = got[key] !== undefined
  useEffect(() => {
    if (!d || have) return
    let live = true
    const wait = setTimeout(async () => {
      const r = await describeRooms([d])
      if (live) setGot((g) => ({ ...g, [key]: r?.ach[0] ?? NaN }))
    }, 300)
    return () => {
      live = false
      clearTimeout(wait)
    }
  }, [key, have])
  if (!d) return { by: 'none' }
  const v = got[key]
  return v === undefined ? { ach: shutAirChanges(d), by: 'asking' } : Number.isNaN(v) ? { ach: shutAirChanges(d), by: 'rules' } : { ach: v, by: 'sagemaker' }
}

export function PlanPage() {
  const [plan, setPlan] = useState<Plan>(readPlan)
  const set = (patch: Partial<Plan>) => setPlan((p) => ({ ...p, ...patch }))
  useEffect(() => {
    history.replaceState(null, '', `#${linkOf(plan).split('#')[1]}`)
  }, [plan])
  const air = useAir(describeRoom(plan))
  const leak = air.ach === undefined ? undefined : Math.round(air.ach * 100) / 100
  const night = useMemo(() => simulate(plan, leak), [plan, leak])
  const fixes = useMemo(
    () =>
      FIXES().flatMap((f) => {
        const p = f.apply(plan)
        return p ? [{ label: f.label, plan: p, night: simulate(p, leak) }] : []
      }),
    [plan, leak],
  )
  const [compare, setCompare] = useState(0)
  const alt = fixes[Math.min(compare, fixes.length - 1)]
  const told = night.told
  const first = night.first
  const said = first ? (first.cause === 'oxygen' ? messages.oxygenWarning(first.at, plan.heater) : messages.bedtimeWarning(first.at, plan.heater)) : told.status === 'danger-now' ? messages.alarm(plan.heater) : messages.safeTonight()
  const best = fixes.find((x) => x.night.dangerAt === undefined)
  const oxy = night.cause === 'oxygen'

  const last = night.points.length - 1
  const { i, playing, pick, toggle } = useClock(last)
  const at = night.points[i]
  const frac = i / last
  const line = night.line
  const state = at.v >= line ? t('poisonous', 'ज़हरीली') : at.v >= line * 0.6 ? t('getting heavy', 'भारी हो रही है') : t('fine', 'ठीक')
  const share = async () => {
    const link = linkOf(plan)
    try {
      await navigator.clipboard.writeText(link)
      toast.success(t('Link copied. Whoever opens it sees this room and this night.', 'लिंक कॉपी हो गया। जो भी इसे खोलेगा, उसे यही कमरा और यही रात दिखेगी।'))
    } catch {
      toast(link)
    }
  }

  return (
    <div className="min-h-dvh">
      <Header />
      <PageHead
        crumb={t('Plan tonight', 'आज रात की योजना')}
        title={
          night.dangerAt ? (
            isHi() ? (
              oxy ? (
                <>
                  आपके कमरे में <span className="text-bad">{clockEn(night.dangerAt)}</span> तक ऑक्सीजन ख़तरनाक हद तक कम हो जाएगी
                </>
              ) : (
                <>
                  आपके कमरे की हवा <span className="text-bad">{clockEn(night.dangerAt)}</span> तक ज़हरीली हो जाएगी
                </>
              )
            ) : oxy ? (
              <>
                Your room runs low on oxygen by <span className="text-bad">{clockEn(night.dangerAt)}</span>
              </>
            ) : (
              <>
                Your room turns poisonous by <span className="text-bad">{clockEn(night.dangerAt)}</span>
              </>
            )
          ) : (
            <span className="text-ok">{t('Your room stays safe till morning', 'आपका कमरा सुबह तक सुरक्षित रहेगा')}</span>
          )
        }
        hi={night.dangerAt ? (oxy ? `लगभग ${clockHi(night.dangerAt)} तक कमरे की ऑक्सीजन ख़तरनाक हद तक कम हो जाएगी।` : `हवा लगभग ${clockHi(night.dangerAt)} तक ज़हरीली हो जाएगी।`) : 'आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए।'}
        right={
          <button type="button" className="btn btn-line" onClick={share}>
            <Link2 size={16} /> {t('Share this plan', 'यह योजना भेजिए')}
          </button>
        }
      >
        {t('Describe the room and the heater. The whole night plays forward with the same room model and forecast the box uses.', 'कमरा और हीटर चुनिए। पूरी रात उसी कमरे के मॉडल और पूर्वानुमान से आगे चलती है जो बॉक्स इस्तेमाल करता है।')}
      </PageHead>

      <main className="wrap grid gap-4 pb-4">
        <section className="grid gap-4 lg:grid-cols-12">
          <Panel
            label={t('The room', 'कमरा')}
            right={
              <button type="button" onClick={() => setPlan(DEFAULT)} className="mono inline-flex items-center gap-1.5 text-faint hover:text-ink">
                <RotateCcw size={13} /> {t('Start again', 'फिर से शुरू')}
              </button>
            }
            className="grid content-start gap-3 lg:col-span-4"
          >
            <Choice
              label={t('Heater', 'हीटर')}
              value={plan.heater}
              onPick={(heater) => set({ heater })}
              options={[
                ['gas-heater', t('LPG heater', 'एलपीजी हीटर')],
                ['angithi', t('Coal angithi', 'अंगीठी')],
                ['off', t('None', 'कोई नहीं')],
              ]}
            />
            <Choice label={t('Room', 'कमरा')} value={plan.size} onPick={(size) => set({ size })} options={(Object.keys(SIZE) as Plan['size'][]).map((k) => [k, t(SIZE[k].label, SIZE[k].hi), SIZE[k].note])} />
            <Choice
              label={t('Window', 'खिड़की')}
              value={plan.window}
              onPick={(window) => set({ window })}
              options={[
                ['closed', t('Shut', 'बंद')],
                ['crack', t('A little', 'थोड़ी')],
                ['open', t('Open', 'खुली')],
              ]}
            />
            <div className="grid grid-cols-2 gap-3">
              <Choice
                label={t('Door', 'दरवाज़ा')}
                value={plan.door}
                onPick={(door) => set({ door })}
                options={[
                  ['closed', t('Shut', 'बंद')],
                  ['ajar', t('Ajar', 'थोड़ा खुला')],
                ]}
              />
              <Choice
                label={t('Exhaust fan', 'एग्ज़ॉस्ट फ़ैन')}
                value={plan.fan}
                onPick={(fan) => set({ fan })}
                options={[
                  [false, t('Off', 'बंद')],
                  [true, t('On', 'चालू')],
                ]}
              />
            </div>
            <Choice
              label={t('Heater goes on at', 'हीटर कब जलेगा')}
              value={plan.on}
              onPick={(on) => set({ on })}
              options={[
                [20, '8 PM'],
                [21, '9 PM'],
                [22, '10 PM'],
              ]}
            />
            <Choice
              label={t('and burns for', 'और कितनी देर')}
              value={plan.hours}
              onPick={(hours) => set({ hours })}
              options={[
                [null, t('All night', 'पूरी रात')],
                [2, t('2 hours', '2 घंटे')],
                [1, t('1 hour', '1 घंटा')],
              ]}
            />
            <Choice
              label={t('Who sleeps here', 'यहाँ कौन सोता है')}
              value={plan.sensitive}
              onPick={(sensitive) => set({ sensitive })}
              options={[
                [false, t('Adults', 'बड़े लोग')],
                [true, t('A baby or elderly', 'बच्चा या बुज़ुर्ग'), t('warned at 80', '80 पर चेतावनी')],
              ]}
            />
            <div className="flex items-center justify-between pt-1">
              <span className="mono text-faint">{t('People sleeping', 'सोने वाले लोग')}</span>
              <div className="flex items-center gap-1">
                <button type="button" aria-label={t('Fewer people', 'कम लोग')} onClick={() => set({ sleepers: Math.max(1, plan.sleepers - 1) })} className="grid h-10 w-10 place-items-center rounded-[10px] bg-surface-2 hover:bg-surface-3">
                  <Minus size={15} />
                </button>
                <span className="tnum w-9 text-center text-[1.25rem] font-bold">{plan.sleepers}</span>
                <button type="button" aria-label={t('More people', 'ज़्यादा लोग')} onClick={() => set({ sleepers: Math.min(6, plan.sleepers + 1) })} className="grid h-10 w-10 place-items-center rounded-[10px] bg-surface-2 hover:bg-surface-3">
                  <Plus size={15} />
                </button>
              </div>
            </div>
          </Panel>

          <Panel
            label={t('The night, played forward', 'आगे चलती हुई रात')}
            right={
              <Tag tone={night.dangerAt ? 'danger' : 'good'}>
                {night.dangerAt
                  ? oxy
                    ? t(`Oxygen ${O2_CUTOFF}% at ${clockEn(night.dangerAt)}`, `${clockEn(night.dangerAt)} पर ऑक्सीजन ${O2_CUTOFF}%`)
                    : t(`Crosses ${clockEn(night.dangerAt)}`, `${clockEn(night.dangerAt)} पर रेखा पार`)
                  : t('Stays safe', 'सुरक्षित रहता है')}
              </Tag>
            }
            className="flex flex-col lg:col-span-8"
          >
            <div className="grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <Gauge value={at.v} line={line} className="w-full max-w-[400px] justify-self-center" />
              <div className="grid gap-2.5">
                <Stat value={hm(at.t)} label={t(`air ${Math.round(at.v)}, ${state}`, `हवा ${Math.round(at.v)}, ${state}`)} tone={at.v >= line ? 'bad' : undefined} big />
                <div className="grid grid-cols-3 gap-2.5">
                  <Stat value={Math.round(night.peak)} label={t("the night's peak", 'रात में सबसे ज़्यादा')} tone={night.peak >= line ? 'bad' : 'ok'} />
                  <Stat value={night.minutesAbove ? minutes(night.minutesAbove) : t('Never', 'कभी नहीं')} label={t('above the line', 'रेखा के ऊपर')} tone={night.minutesAbove ? 'bad' : 'ok'} />
                  <Stat value={`${night.o2Min.toFixed(1)}%`} label={t('lowest oxygen', 'सबसे कम ऑक्सीजन')} tone={night.o2Min <= O2_CUTOFF ? 'bad' : night.o2Min < O2_LOW ? undefined : 'ok'} />
                </div>
              </div>
            </div>
            <div className="relative mt-4 min-h-[230px] flex-1">
              <div className="absolute inset-0">
                <NightPlot night={night} alt={alt} onPick={pick} />
              </div>
              <span className="pointer-events-none absolute top-2 bottom-[30px] w-px bg-ink/70" style={{ left: `calc(${PLOT_LEFT}px + (100% - ${PLOT_LEFT + PLOT_RIGHT}px) * ${frac})` }} aria-hidden />
            </div>
            <PlanOxygen night={night} alt={alt?.night} i={i} />
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={toggle}
                aria-label={playing ? t('Pause the night', 'रात रोकिए') : t('Play the night', 'रात चलाइए')}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ember text-accent-ink transition hover:brightness-110"
              >
                {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="ml-0.5" />}
              </button>
              <div className="min-w-0 flex-1">
                <input type="range" min={0} max={last} value={i} onChange={(e) => pick(Number(e.target.value))} className="block w-full" aria-label={t('Time of night', 'रात का समय')} aria-valuetext={hm(at.t)} />
                <div className="mono mt-1 flex justify-between text-faint">
                  <span>{hm(night.points[0].t)}</span>
                  <span>7:00 AM</span>
                </div>
              </div>
            </div>
            <p className="mt-2 flex flex-wrap gap-x-5 text-[0.875rem] text-muted">
              <span>
                <span className="mr-1.5 inline-block h-2 w-3 rounded-sm bg-ember align-middle" />
                {t('as planned', 'योजना के मुताबिक़')}
              </span>
              {alt && (
                <span>
                  <span className="mr-1.5 inline-block h-0 w-4 border-t-2 border-dashed border-ok align-middle" />
                  {isHi() ? alt.label : alt.label.toLowerCase()}
                </span>
              )}
            </p>
          </Panel>
        </section>

        <BuiltPanel built={plan.built} air={air} leak={leak} onChange={(built) => set({ built })} />

        <section className="grid gap-4 lg:grid-cols-12">
          <Panel label={t('One change at a time', 'एक बार में एक बदलाव')} className="lg:col-span-7">
            <p className="title text-[clamp(1.5rem,2.2vw,2rem)]">
              {night.dangerAt
                ? best
                  ? t(`${best.label}. That is enough.`, `${best.label}। इतना काफ़ी है।`)
                  : t('Only taking the heater out is enough.', 'सिर्फ़ हीटर बाहर रखना ही काफ़ी है।')
                : t('Nothing more is needed tonight.', 'आज रात और कुछ करने की ज़रूरत नहीं।')}
            </p>
            <p className="mt-2 max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted">
              {night.dangerAt
                ? t(
                    `As planned, the air peaks at ${Math.round(night.peak)}${night.minutesAbove ? ` and stays above the danger line for ${minutes(night.minutesAbove)}` : ''}, and the oxygen falls to ${night.o2Min.toFixed(1)}%${night.o2At ? `, under the ${O2_CUTOFF}% cut-off from ${clockEn(night.o2At)}` : ''}, while people sleep. Here is the same night with one thing changed.`,
                    `योजना के मुताबिक़, हवा ${Math.round(night.peak)} तक जाती है${night.minutesAbove ? ` और ${minutes(night.minutesAbove)} तक ख़तरे की रेखा के ऊपर रहती है` : ''}, और ऑक्सीजन ${night.o2Min.toFixed(1)}% तक गिरती है${night.o2At ? `, ${clockEn(night.o2At)} से ${O2_CUTOFF}% के कट-ऑफ़ के नीचे` : ''}, जब लोग सो रहे होते हैं। यह वही रात है, बस एक चीज़ बदली हुई।`,
                  )
                : t(
                    `The air peaks at ${Math.round(night.peak)}, under the danger line of ${line}, and the oxygen stays at ${night.o2Min.toFixed(1)}% or more. Here is what one more change would do.`,
                    `हवा ज़्यादा से ज़्यादा ${Math.round(night.peak)} तक जाती है, ${line} की ख़तरे की रेखा से नीचे, और ऑक्सीजन ${night.o2Min.toFixed(1)}% या उससे ऊपर रहती है। एक और बदलाव से क्या होगा, यह देखिए।`,
                  )}
            </p>
            <ul className="mt-4">
              {fixes.map((x, k) => (
                <li key={x.label} className="border-t border-line first:border-t-0">
                  <button type="button" onClick={() => setCompare(k)} aria-pressed={k === compare} className="group block w-full py-3 text-left">
                    <span className="flex items-baseline justify-between gap-4">
                      <span className={clsx('font-semibold transition-colors', k === compare ? 'text-ink' : 'text-muted group-hover:text-ink')}>{x.label}</span>
                      <span className="tnum shrink-0 text-[0.9375rem]" style={{ color: tone(x.night.dangerAt ? line : Math.min(x.night.peak, line - 1), line) }}>
                        {x.night.dangerAt
                          ? x.night.cause === 'oxygen'
                            ? t(`oxygen still ${O2_CUTOFF}% at ${clockEn(x.night.dangerAt)}`, `फिर भी ${clockEn(x.night.dangerAt)} पर ऑक्सीजन ${O2_CUTOFF}%`)
                            : t(`still crosses at ${clockEn(x.night.dangerAt)}`, `फिर भी ${clockEn(x.night.dangerAt)} पर पार`)
                          : t(`safe, peaks at ${Math.round(x.night.peak)} · oxygen ${x.night.o2Min.toFixed(1)}%`, `सुरक्षित, ${Math.round(x.night.peak)} तक · ऑक्सीजन ${x.night.o2Min.toFixed(1)}%`)}
                      </span>
                    </span>
                    <span className="relative mt-2 block h-1.5 rounded-full bg-surface-2">
                      <span
                        className="block h-full rounded-full transition-[width] duration-500"
                        style={{ width: `${Math.min(x.night.peak, 180) / 1.8}%`, background: tone(x.night.dangerAt ? line : Math.min(x.night.peak, line - 1), line), opacity: k === compare ? 1 : 0.55 }}
                      />
                      <span className="absolute -top-1 h-3.5 w-px bg-danger" style={{ left: `${line / 1.8}%` }} aria-hidden />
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
                {t(`Use “${alt.label.toLowerCase()}”`, `“${alt.label}” अपनाइए`)}
              </button>
            )}
          </Panel>
          <Panel label={t('What the box would say at bedtime', 'सोने से पहले बॉक्स क्या कहेगा')} right={<Tag>{t('Polly · Hindi', 'Polly · हिन्दी')}</Tag>} className="flex flex-col lg:col-span-5">
            <p className="text-[0.9375rem] text-muted">
              {first?.cause === 'oxygen'
                ? first.window[1] === undefined
                  ? t(
                      `At ${clockEn(night.bedtime)}, a box that has learned this room would say, for oxygen at ${O2_CUTOFF}% any time after ${clockEn(first.window[0])}, depending on how high the heater is turned:`,
                      `${clockEn(night.bedtime)} पर, इस कमरे को समझ चुका बॉक्स, हीटर की आँच के हिसाब से ${clockEn(first.window[0])} के बाद कभी भी ऑक्सीजन ${O2_CUTOFF}% होने के लिए यह कहेगा:`,
                    )
                  : t(
                      `At ${clockEn(night.bedtime)}, a box that has learned this room would say, for oxygen at ${O2_CUTOFF}% between ${clockEn(first.window[0])} and ${clockEn(first.window[1])}, depending on how high the heater is turned:`,
                      `${clockEn(night.bedtime)} पर, इस कमरे को समझ चुका बॉक्स, हीटर की आँच के हिसाब से ${clockEn(first.window[0])} से ${clockEn(first.window[1])} के बीच ऑक्सीजन ${O2_CUTOFF}% होने के लिए यह कहेगा:`,
                    )
                : first && first.window[1] !== undefined && clockEn(first.window[0]) !== clockEn(first.window[1])
                  ? t(
                      `At ${clockEn(night.bedtime)}, a box that has learned this room would say, for a crossing between ${clockEn(first.window[0])} and ${clockEn(first.window[1])}:`,
                      `${clockEn(night.bedtime)} पर, इस कमरे को समझ चुका बॉक्स ${clockEn(first.window[0])} से ${clockEn(first.window[1])} के बीच रेखा पार होने के लिए यह कहेगा:`,
                    )
                  : t(`At ${clockEn(night.bedtime)}, a box that has learned this room would say:`, `${clockEn(night.bedtime)} पर, इस कमरे को समझ चुका बॉक्स यह कहेगा:`)}
            </p>
            <p className="hindi mt-3 text-[1.1875rem] leading-relaxed">{said.hi}</p>
            {!isHi() && <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted">{said.en}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-line"
                onClick={async () => {
                  const v = await say(said.hi)
                  if (v === 'none') toast(t('This browser has no Hindi voice. The box speaks it with Amazon Polly.', 'इस ब्राउज़र में हिन्दी आवाज़ नहीं है। बॉक्स इसे Amazon Polly से बोलता है।'))
                }}
              >
                <Volume2 size={16} /> {t('Listen', 'सुनिए')}
              </button>
              <a className="btn btn-line" href="/night">
                {t('See a whole night play out', 'पूरी रात चलती देखिए')}
              </a>
            </div>
            <p className="mt-auto pt-5 text-[0.8125rem] leading-relaxed text-faint">
              {t(
                `An estimate from a simple well-mixed room model with rough heater strengths and air-change rates for a small Indian bedroom. The oxygen follows the heater's burn (about 0.2 m³ for every kWh) and the sleepers' breath against the air coming in; ${O2_CUTOFF}% is where gas codes make an unvented heater's oxygen cut-off stop the flame, and air under ${O2_LOW}% counts as oxygen-deficient. Real rooms leak differently: describe how yours is built for SageMaker's estimate, and a box learns each room's own rate from its first nights. This page is for planning; it is not an alarm.`,
                `यह एक सीधे-सादे कमरे के मॉडल से लगाया गया अनुमान है, जिसमें छोटे भारतीय कमरे के लिए हीटर की ताक़त और हवा बदलने की दर मोटे तौर पर ली गई है। ऑक्सीजन हीटर की खपत (हर kWh पर लगभग 0.2 m³) और सोने वालों की साँस से घटती है, और अंदर आती हवा से लौटती है; ${O2_CUTOFF}% वह स्तर है जहाँ गैस के नियम बिना चिमनी वाले हीटर का ऑक्सीजन कट-ऑफ़ लौ बुझाने को कहते हैं, और ${O2_LOW}% से कम ऑक्सीजन वाली हवा कमी वाली मानी जाती है। असली कमरों से हवा अलग तरह से निकलती है: अपने कमरे का ब्योरा देकर SageMaker का अंदाज़ा देखिए, और बॉक्स पहली कुछ रातों में हर कमरे की अपनी दर सीखता है। यह पन्ना योजना के लिए है; यह अलार्म नहीं है।`,
              )}
            </p>
          </Panel>
        </section>
      </main>
      <Foot />
    </div>
  )
}
