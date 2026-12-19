// Neighbourhood: sixteen homes on one winter night, each with its own heater, room, window and family, played twice
// by the same engine as the replay: once with nobody watching, once with Subah Tak. A clock runs both nights side by
// side, so you can see which windows turn red, who was warned at bedtime, and who the alarm had to wake.
import clsx from 'clsx'
import { Pause, Play } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { clockEn } from '../../../core/src/index.ts'
import { Foot, PageHead, Panel, Spark, Tag } from '../kit.tsx'
import { hm } from '../live.ts'
import { HOUR, MIN, clock, runNight, type NightRun, type Setup } from '../replay.ts'
import { Header } from '../TopBar.tsx'

type Home = Omit<Setup, 'id' | 'learned' | 'person'> & { name: string }
const H = (name: string, heater: Setup['heater'], size: number, window: Setup['window'], door: Setup['door'], sleepers: number, on: number, hours: number | null, extra: Partial<Home> = {}): Home => ({
  name,
  heater,
  size,
  window,
  door,
  fan: false,
  sleepers,
  on,
  hours,
  hasFan: false,
  heedAfter: 6,
  heed: { window: 'crack' },
  heedText: 'Window opened a crack',
  ...extra,
})
const OUT = { heed: { heater: 'off' as const }, heedText: 'Heater taken out of the room' }
const IGNORE = { heedAfter: undefined, familyAnswers: 1, family: 'Their son', afterAnswer: { after: 2, change: { window: 'open' as const, door: 'ajar' as const, heater: 'off' as const }, text: 'Woken by a call, window opened' } }

// sample homes: names and rooms are made up; every number below them is computed
const HOMES: Home[] = [
  H('Sharma ji', 'gas-heater', 1, 'closed', 'closed', 3, 21, null),
  H('Verma family', 'angithi', 1, 'closed', 'closed', 4, 20, null, OUT),
  H('Gupta ji', 'gas-heater', 1.44, 'closed', 'ajar', 2, 21, null),
  H('Khan sahab', 'angithi', 1.44, 'crack', 'closed', 3, 21, 3),
  H('Yadav family', 'gas-heater', 1, 'closed', 'closed', 5, 22, null, { heed: { window: 'crack', door: 'ajar' }, heedText: 'Window and door opened a little' }),
  H('Singh ji', 'gas-heater', 2.24, 'closed', 'closed', 2, 21, null),
  H('Mishra ji', 'angithi', 1, 'closed', 'closed', 2, 22, null, IGNORE),
  H('Pandey family', 'gas-heater', 1, 'crack', 'closed', 3, 21, null),
  H('Bisht ji', 'angithi', 1, 'closed', 'closed', 3, 20, null, OUT),
  H('Negi family', 'gas-heater', 1.44, 'closed', 'closed', 4, 21, null),
  H('Rawat ji', 'gas-heater', 1, 'closed', 'closed', 2, 21, 2),
  H('Joshi ji', 'angithi', 2.24, 'closed', 'closed', 3, 21, null, { ...IGNORE, neighbourAnswers: 1, familyAnswers: undefined, neighbour: 'The neighbour' }),
  H('Tiwari family', 'gas-heater', 1, 'closed', 'ajar', 3, 21, null),
  H('Chauhan ji', 'angithi', 1, 'closed', 'closed', 4, 21, null, { ...IGNORE, hasFan: true }),
  H('Rana family', 'gas-heater', 1.44, 'crack', 'ajar', 4, 21, null),
  H('Thakur ji', 'angithi', 1.44, 'closed', 'closed', 3, 22, null),
]

interface Pair {
  home: Home
  without: NightRun
  with: NightRun
}

const DAY0 = Date.UTC(2026, 11, 19) - 5.5 * HOUR
const T0 = DAY0 + 20 * HOUR
const T1 = DAY0 + 31 * HOUR

const at = (r: NightRun, t: number) => {
  const i = Math.floor((t - r.start) / MIN) - 1
  return i < 0 ? undefined : r.frames[Math.min(i, r.frames.length - 1)]
}

function House({ v, alarm, open, off }: { v: number; alarm: boolean; open: boolean; off: boolean }) {
  const glow = alarm ? 'var(--danger)' : v >= 100 ? 'var(--danger)' : v >= 60 ? 'var(--ember)' : off ? 'var(--surface-3)' : '#ffcf8a'
  return (
    <svg viewBox="0 0 64 56" className="h-14 w-16 shrink-0" aria-hidden>
      <path d="M6 26 L32 6 L58 26" fill="none" stroke="var(--border-strong)" strokeWidth="3" strokeLinejoin="round" />
      <rect x="11" y="24" width="42" height="29" rx="2" fill="var(--surface-2)" stroke="var(--border-strong)" strokeWidth="1.5" />
      <rect x="18" y="31" width="16" height="14" rx="1.5" fill={glow} className={alarm ? 'pulse-soft' : undefined} opacity={off ? 1 : 0.92} />
      {open && <rect x="26" y="31" width="8" height="14" fill="var(--bg)" opacity="0.85" />}
      <path d="M26 31v14M18 38h16" stroke="var(--surface-2)" strokeWidth="1.4" />
      <rect x="40" y="35" width="8" height="18" rx="1" fill="var(--surface-3)" />
    </svg>
  )
}

export function StreetPage() {
  const [pairs, setPairs] = useState<Pair[]>([])
  const [mode, setMode] = useState<'with' | 'without'>('with')
  const [t, setT] = useState(DAY0 + 25.5 * HOUR)
  const [playing, setPlaying] = useState(false)

  // sixteen homes, two nights each: computed one home at a time so the page stays responsive
  useEffect(() => {
    let k = 0
    let id = 0
    const out: Pair[] = []
    const next = () => {
      const home = HOMES[k++]
      if (!home) return
      const base: Setup = { ...home, id: `home${k}`, person: home.name, learned: true }
      out.push({ home, without: runNight({ ...base, unwatched: true }), with: runNight(base, { every: 2 }) })
      setPairs([...out])
      id = window.setTimeout(next, 0)
    }
    id = window.setTimeout(next, 30)
    return () => clearTimeout(id)
  }, [])

  const raf = useRef(0)
  useEffect(() => {
    if (!playing) return
    let prev = performance.now()
    const tick = (now: number) => {
      const dt = now - prev
      prev = now
      setT((x) => {
        const n = x + (dt / 1000) * 12 * MIN
        if (n >= T1) {
          setPlaying(false)
          return T1
        }
        return n
      })
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [playing])

  const ready = pairs.length === HOMES.length
  const totals = useMemo(() => {
    const crossWithout = pairs.filter((p) => p.without.crossAt).length
    const hoursWithout = pairs.reduce((a, p) => a + p.without.minutesAbove, 0)
    const crossWith = pairs.filter((p) => p.with.minutesAbove > 0).length
    const minutesWith = pairs.reduce((a, p) => a + p.with.minutesAbove, 0)
    const warned = pairs.filter((p) => p.with.warnedAt).length
    const fixed = pairs.filter((p) => p.with.warnedAt && !p.with.alarmAt).length
    const woken = pairs.filter((p) => p.with.alarmAt).length
    const quiet = pairs.filter((p) => !p.with.warnedAt && !p.with.alarmAt).length
    return { crossWithout, hoursWithout, crossWith, minutesWith, warned, fixed, woken, quiet }
  }, [pairs])

  // homes above the line through the night, both ways
  const curve = useMemo(() => {
    const out: { t: number; without: number; with: number }[] = []
    for (let x = T0; x <= T1; x += 10 * MIN)
      out.push({ t: x, without: pairs.filter((p) => (at(p.without, x)?.v ?? 0) >= 100).length, with: pairs.filter((p) => (at(p.with, x)?.v ?? 0) >= 100 || at(p.with, x)?.alarm).length })
    return out
  }, [pairs])
  const W = 1000
  const CH = 170
  const cx = (x: number) => ((x - T0) / (T1 - T0)) * W
  const cy = (n: number) => CH - (n / Math.max(4, ...curve.map((c) => c.without))) * (CH - 14)
  const pathOf = (key: 'with' | 'without') => curve.map((c, i) => `${i ? 'L' : 'M'}${cx(c.t).toFixed(1)},${cy(c[key]).toFixed(1)}`).join(' ')

  const nowAbove = pairs.filter((p) => {
    const fr = at(mode === 'with' ? p.with : p.without, t)
    return (fr?.v ?? 0) >= 100
  }).length

  return (
    <div className="min-h-dvh">
      <Header />
      <PageHead
        crumb="Neighbourhood"
        title="One winter night, sixteen homes"
        hi="एक सर्द रात, सोलह घर"
        right={
          <div className="panel w-full p-4 lg:w-[500px]" aria-label="The street right now">
            <p className="mono flex justify-between text-faint">
              <span>The street at {clock(t)}</span>
              <span className={mode === 'with' ? 'text-good' : 'text-bad'}>{mode === 'with' ? 'With Subah Tak' : 'Nobody watching'}</span>
            </p>
            <div className="mt-3 grid grid-cols-4 gap-x-2 gap-y-1">
              {(pairs.length ? pairs : HOMES.map((home) => ({ home }) as Pick<Pair, 'home'> & Partial<Pair>)).map((p) => {
                const r = p.with && (mode === 'with' ? p.with : p.without)
                const fr = r && at(r, t)
                const v = fr?.v ?? 0
                return (
                  <div key={p.home.name} className="grid justify-items-center" title={`${p.home.name}: ${r ? Math.round(v) : 'computing'}`}>
                    <House v={v} alarm={Boolean(fr?.alarm)} open={fr ? fr.c.window !== p.home.window || fr.c.heater === 'off' : false} off={!r || t < r.start} />
                    <span className={clsx('max-w-full truncate text-[0.75rem]', v >= 100 || fr?.alarm ? 'text-bad' : 'text-faint')}>{p.home.name.replace(/ (ji|family|sahab)$/, '')}</span>
                  </div>
                )
              })}
            </div>
          </div>
        }
      >
        Each home has its own heater, room, window and family. The same engine as the replay plays every night twice: once with nobody watching, once with Subah Tak warning at bedtime and the alarm
        chain behind it.
      </PageHead>
      <main className="wrap grid gap-4 pb-4">
        <section className="grid gap-4 lg:grid-cols-2">
          <Panel label="Without Subah Tak" right={<Tag tone="danger">Nobody watching</Tag>}>
            <div className="grid grid-cols-2 gap-3">
              <div className="tile px-4 py-3">
                <p className="tnum text-[2.25rem] leading-none font-extrabold text-bad">{ready ? totals.crossWithout : '…'}</p>
                <p className="mt-1 text-[0.875rem] text-muted">homes cross the danger line while people sleep</p>
              </div>
              <div className="tile px-4 py-3">
                <p className="tnum text-[2.25rem] leading-none font-extrabold text-bad">{ready ? `${Math.round(totals.hoursWithout / 60)} h` : '…'}</p>
                <p className="mt-1 text-[0.875rem] text-muted">of poisoned air in bedrooms, added up</p>
              </div>
            </div>
          </Panel>
          <Panel label="With Subah Tak" right={<Tag tone="good">Same sixteen homes</Tag>}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  [totals.warned, 'warned at bedtime', 'text-warn'],
                  [totals.fixed, 'fixed it before sleep', 'text-good'],
                  [totals.woken, 'woken by the alarm chain', 'text-bad'],
                  [totals.minutesWith ? hm(totals.minutesWith) : '0 h', 'above the line, added up', 'text-good'],
                ] as [string | number, string, string][]
              ).map(([v, l, c]) => (
                <div key={l} className="tile px-4 py-3">
                  <p className={clsx('tnum text-[2.25rem] leading-none font-extrabold', c)}>{ready ? v : '…'}</p>
                  <p className="mt-1 text-[0.875rem] text-muted">{l}</p>
                </div>
              ))}
            </div>
          </Panel>
        </section>

        <section className="panel sticky top-14 z-20 flex flex-wrap items-center gap-4 p-3 pr-5 lg:top-[60px]" aria-label="Night clock">
          <div className="flex rounded-full bg-surface-2 p-1">
            {(['without', 'with'] as const).map((k) => (
              <button key={k} type="button" onClick={() => setMode(k)} aria-pressed={mode === k} className={clsx('rounded-full px-4 py-2 text-[0.9375rem] font-semibold transition', mode === k ? (k === 'with' ? 'bg-good text-bg' : 'bg-danger text-white') : 'text-muted hover:text-ink')}>
                {k === 'with' ? 'With Subah Tak' : 'Without'}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => (t >= T1 && setT(T0), setPlaying(!playing))} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ember text-accent-ink" aria-label={playing ? 'Pause the night' : 'Play the night'}>
            {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="translate-x-px" />}
          </button>
          <p className="tnum w-[7.25rem] font-mono text-[1.375rem] font-medium whitespace-nowrap">{clock(t)}</p>
          <input type="range" min={T0} max={T1} step={MIN} value={t} onChange={(e) => (setPlaying(false), setT(Number(e.target.value)))} className="min-w-[160px] flex-1" aria-label="Time of night" aria-valuetext={clock(t)} />
          <p className="text-[0.9375rem] whitespace-nowrap">
            <span className={clsx('tnum font-bold', nowAbove ? 'text-bad' : 'text-good')}>{nowAbove}</span> <span className="text-muted">above the line now</span>
          </p>
        </section>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy={!ready}>
          {pairs.map((p) => {
            const r = mode === 'with' ? p.with : p.without
            const fr = at(r, t)
            const v = fr?.v ?? 0
            const lit = t >= r.start
            const opened = fr ? fr.c.window !== p.home.window || fr.c.heater === 'off' : false
            const status =
              !lit
                ? `Heater on at ${clock(r.start)}`
                : fr?.alarm
                  ? 'Alarm sounding'
                  : v >= 100
                    ? mode === 'without'
                      ? 'Poisoned air, everyone asleep'
                      : 'Above the line'
                    : r.answeredAt && r.answeredAt <= t
                      ? `Woken at ${clock(r.alarmAt!)}, ${r.answeredBy?.toLowerCase()} answered`
                      : r.actions[0] && r.actions[0].t <= t
                        ? r.warnedAt && r.warnedAt <= r.actions[0].t
                          ? `Warned ${clock(r.warnedAt)} · ${r.actions[0].text.toLowerCase()}`
                          : `${r.actions[0].text} at ${clock(r.actions[0].t)}`
                        : r.warnedAt && r.warnedAt <= t
                          ? `Warned ${clock(r.warnedAt)}: poisonous by ${clockEn(r.warnedFor!)}`
                          : mode === 'without' && p.without.crossAt && p.without.crossAt > t
                            ? 'Asleep. Nobody knows what is coming'
                            : v >= 60
                              ? 'Air getting heavy'
                              : 'Fine'
            const points = r.frames.filter((x) => x.t <= t).map((x) => x.v)
            return (
              <article key={p.home.name} className={clsx('panel flex flex-col p-4 transition-colors', (v >= 100 || fr?.alarm) && 'border-danger/60')}>
                <div className="flex items-start gap-3">
                  <House v={lit ? v : 0} alarm={Boolean(fr?.alarm)} open={opened} off={!lit} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-bold">{p.home.name}</span>
                      <span className={clsx('tnum font-mono text-[1.25rem] font-medium', v >= 100 ? 'text-bad' : v >= 60 ? 'text-ember' : 'text-ink')}>{lit ? Math.round(v) : '—'}</span>
                    </p>
                    <p className="text-[0.8125rem] leading-snug text-faint">
                      {p.home.heater === 'angithi' ? 'Angithi' : 'Gas heater'} · {p.home.size > 1.8 ? 'large' : p.home.size > 1.2 ? 'medium' : 'small'} room · {p.home.sleepers} people
                      {p.home.window !== 'closed' && ' · window a crack'}
                      {p.home.door === 'ajar' && ' · door ajar'}
                      {p.home.hours && ` · ${p.home.hours} h`}
                    </p>
                  </div>
                </div>
                <Spark values={points.length > 1 ? points : [0, 0]} line={100} className="mt-3 h-10 w-full" stroke={v >= 100 ? 'var(--danger)' : 'var(--ember)'} />
                <p className={clsx('mt-2 text-[0.875rem] leading-snug', fr?.alarm || v >= 100 ? 'text-bad' : r.warnedAt && r.warnedAt <= t ? 'text-ink' : 'text-muted')}>{status}</p>
              </article>
            )
          })}
          {!ready &&
            Array.from({ length: HOMES.length - pairs.length }, (_, k) => (
              <div key={k} className="panel grid h-[164px] place-items-center p-4 text-[0.875rem] text-faint">
                Playing a night…
              </div>
            ))}
        </section>

        <Panel label="Homes above the danger line, through the night" right={<Tag>Computed, not drawn</Tag>}>
          <svg viewBox={`0 -10 ${W} ${CH + 40}`} className="w-full" role="img" aria-label="How many homes are above the danger line, with and without Subah Tak">
            {[21, 23, 25, 27, 29, 31].map((h) => {
              const x = cx(DAY0 + h * HOUR)
              return (
                <g key={h}>
                  <line x1={x} x2={x} y1={-10} y2={CH} stroke="var(--border)" />
                  <text x={x} y={CH + 20} textAnchor="middle" fontSize="12" fill="var(--faint)" fontFamily="JetBrains Mono, monospace">
                    {clock(DAY0 + h * HOUR).replace(':00', '')}
                  </text>
                </g>
              )
            })}
            <line x1="0" x2={W} y1={CH} y2={CH} stroke="var(--border-strong)" />
            {ready && (
              <>
                <path d={`${pathOf('without')} L${W},${CH} L0,${CH} Z`} fill="var(--danger)" opacity="0.14" />
                <path d={pathOf('without')} fill="none" stroke="var(--danger)" strokeWidth="2.5" />
                <path d={pathOf('with')} fill="none" stroke="var(--good)" strokeWidth="2.5" />
                <line x1={cx(t)} x2={cx(t)} y1={-10} y2={CH} stroke="var(--text)" strokeOpacity="0.5" />
              </>
            )}
          </svg>
          <p className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[0.875rem] text-muted">
            <span>
              <span className="mr-2 inline-block h-0.5 w-5 bg-danger align-middle" />
              without Subah Tak
            </span>
            <span>
              <span className="mr-2 inline-block h-0.5 w-5 bg-good align-middle" />
              with it: only the few minutes before the alarm chain wakes the room
            </span>
          </p>
        </Panel>

        <p className="max-w-[95ch] text-[0.875rem] leading-relaxed text-faint">
          The homes and families are made-up examples. Their nights are computed by the same room model and forecast as the rest of the site. With Subah Tak, most homes act on the bedtime
          warning within a few minutes; three are written to ignore it so the alarm chain has to wake them. A real neighbourhood would be messier; the shape is the point.
        </p>
      </main>
      <Foot />
    </div>
  )
}
