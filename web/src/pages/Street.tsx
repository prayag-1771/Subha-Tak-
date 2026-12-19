// Neighbourhood: sixteen homes on one winter night, each with its own heater, room, window and family, played twice
// by the same engine as the replay: once with nobody watching, once with Subah Tak. A clock runs both nights side by
// side, so you can see which windows turn red, who was warned at bedtime, and who the alarm had to wake.
import clsx from 'clsx'
import { Pause, Play } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { O2_CUTOFF, clockEn } from '../../../core/src/index.ts'
import { Foot, PageHead, Panel, Spark, Tag } from '../kit.tsx'
import { hm } from '../live.ts'
import { HOUR, MIN, clock, runNight, type NightRun, type Setup } from '../replay.ts'
import { Header } from '../TopBar.tsx'
import { t as tr } from '../lang.ts'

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
  heedText: tr('Window opened a crack', 'खिड़की थोड़ी खोली'),
  ...extra,
})
// sample homes: names and rooms are made up; every number below them is computed. Built when the page opens, in its language.
function homes(): Home[] {
  const OUT = { heed: { heater: 'off' as const }, heedText: tr('Heater taken out of the room', 'हीटर कमरे से बाहर किया') }
  const IGNORE = {
    heedAfter: undefined,
    familyAnswers: 1,
    family: tr('Their son', 'उनके बेटे'),
    afterAnswer: { after: 2, change: { window: 'open' as const, door: 'ajar' as const, heater: 'off' as const }, text: tr('Woken by a call, window opened', 'फ़ोन से जागे, खिड़की खोली') },
  }
  const n = (en: string, hi: string) => tr(en, hi)
  return [
    H(n('Sharma ji', 'शर्मा जी'), 'gas-heater', 1, 'closed', 'closed', 3, 21, null),
    H(n('Verma family', 'वर्मा परिवार'), 'angithi', 1, 'closed', 'closed', 4, 20, null, OUT),
    H(n('Gupta ji', 'गुप्ता जी'), 'gas-heater', 1.44, 'closed', 'ajar', 2, 21, null),
    H(n('Khan sahab', 'ख़ान साहब'), 'angithi', 1.44, 'crack', 'closed', 3, 21, 3),
    H(n('Yadav family', 'यादव परिवार'), 'gas-heater', 1, 'closed', 'closed', 5, 22, null, { heed: { window: 'crack', door: 'ajar' }, heedText: tr('Window and door opened a little', 'खिड़की और दरवाज़ा थोड़ा खोला') }),
    H(n('Singh ji', 'सिंह जी'), 'gas-heater', 2.24, 'closed', 'closed', 2, 21, null),
    H(n('Mishra ji', 'मिश्रा जी'), 'angithi', 1, 'closed', 'closed', 2, 22, null, IGNORE),
    H(n('Pandey family', 'पांडे परिवार'), 'gas-heater', 1, 'crack', 'closed', 3, 21, null),
    H(n('Bisht ji', 'बिष्ट जी'), 'angithi', 1, 'closed', 'closed', 3, 20, null, OUT),
    H(n('Negi family', 'नेगी परिवार'), 'gas-heater', 1.44, 'closed', 'closed', 4, 21, null),
    H(n('Rawat ji', 'रावत जी'), 'gas-heater', 1, 'closed', 'closed', 2, 21, 2),
    H(n('Joshi ji', 'जोशी जी'), 'angithi', 2.24, 'closed', 'closed', 3, 21, null, { ...IGNORE, neighbourAnswers: 1, familyAnswers: undefined, neighbour: tr('The neighbour', 'पड़ोसी') }),
    H(n('Tiwari family', 'तिवारी परिवार'), 'gas-heater', 1, 'closed', 'ajar', 3, 21, null),
    H(n('Chauhan ji', 'चौहान जी'), 'angithi', 1, 'closed', 'closed', 4, 21, null, { ...IGNORE, hasFan: true }),
    H(n('Rana family', 'राणा परिवार'), 'gas-heater', 1.44, 'crack', 'ajar', 4, 21, null),
    H(n('Thakur ji', 'ठाकुर जी'), 'angithi', 1.44, 'closed', 'closed', 3, 22, null),
  ]
}

interface Pair {
  home: Home
  without: NightRun
  with: NightRun
}

const DAY0 = Date.UTC(2026, 11, 19) - 5.5 * HOUR
const T0 = DAY0 + 20 * HOUR
const T1 = DAY0 + 31 * HOUR

/** In danger at this frame: the air over its line, or the oxygen at the cut-off or under. */
const bad = (fr?: { v: number; o2: number }) => Boolean(fr && (fr.v >= 100 || fr.o2 <= O2_CUTOFF))
/** Minutes of the night in danger, either way. */
const dangerMinutes = (r: NightRun) => r.frames.reduce((a, fr, i) => a + (bad(fr) ? (i ? (fr.t - r.frames[i - 1].t) / MIN : 1) : 0), 0)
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
  const HOMES = useMemo(homes, [])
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
  }, [HOMES])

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
    const crossWithout = pairs.filter((p) => p.without.crossAt || p.without.o2At).length
    const oxygenWithout = pairs.filter((p) => p.without.o2At).length
    const hoursWithout = pairs.reduce((a, p) => a + dangerMinutes(p.without), 0)
    const crossWith = pairs.filter((p) => dangerMinutes(p.with) > 0).length
    const minutesWith = Math.round(pairs.reduce((a, p) => a + dangerMinutes(p.with), 0))
    const warned = pairs.filter((p) => p.with.warnedAt).length
    const fixed = pairs.filter((p) => p.with.warnedAt && !p.with.alarmAt).length
    const woken = pairs.filter((p) => p.with.alarmAt).length
    const quiet = pairs.filter((p) => !p.with.warnedAt && !p.with.alarmAt).length
    return { crossWithout, oxygenWithout, hoursWithout, crossWith, minutesWith, warned, fixed, woken, quiet }
  }, [pairs])

  // homes above the line through the night, both ways
  const curve = useMemo(() => {
    const out: { t: number; without: number; with: number }[] = []
    for (let x = T0; x <= T1; x += 10 * MIN) out.push({ t: x, without: pairs.filter((p) => bad(at(p.without, x))).length, with: pairs.filter((p) => bad(at(p.with, x)) || at(p.with, x)?.alarm).length })
    return out
  }, [pairs])
  const W = 1000
  const CH = 170
  const cx = (x: number) => ((x - T0) / (T1 - T0)) * W
  const cy = (n: number) => CH - (n / Math.max(4, ...curve.map((c) => c.without))) * (CH - 14)
  const pathOf = (key: 'with' | 'without') => curve.map((c, i) => `${i ? 'L' : 'M'}${cx(c.t).toFixed(1)},${cy(c[key]).toFixed(1)}`).join(' ')

  const nowAbove = pairs.filter((p) => bad(at(mode === 'with' ? p.with : p.without, t))).length

  return (
    <div className="min-h-dvh">
      <Header />
      <PageHead
        crumb={tr('Neighbourhood', 'मोहल्ला')}
        title={tr('One winter night, sixteen homes', 'एक सर्द रात, सोलह घर')}
        hi="एक सर्द रात, सोलह घर"
        right={
          <div className="panel w-full p-4 lg:w-[500px]" aria-label={tr('The street right now', 'गली अभी')}>
            <p className="mono flex justify-between text-faint">
              <span>{tr(`The street at ${clock(t)}`, `${clock(t)} पर गली`)}</span>
              <span className={mode === 'with' ? 'text-good' : 'text-bad'}>{mode === 'with' ? tr('With Subah Tak', 'सुबह तक के साथ') : tr('Nobody watching', 'कोई नहीं देख रहा')}</span>
            </p>
            <div className="mt-3 grid grid-cols-4 gap-x-2 gap-y-1">
              {(pairs.length ? pairs : HOMES.map((home) => ({ home }) as Pick<Pair, 'home'> & Partial<Pair>)).map((p) => {
                const r = p.with && (mode === 'with' ? p.with : p.without)
                const fr = r && at(r, t)
                const v = fr?.v ?? 0
                const danger = bad(fr)
                return (
                  <div
                    key={p.home.name}
                    className="grid justify-items-center"
                    title={`${p.home.name}: ${fr ? tr(`air ${Math.round(v)} · oxygen ${fr.o2.toFixed(1)}%`, `हवा ${Math.round(v)} · ऑक्सीजन ${fr.o2.toFixed(1)}%`) : tr('computing', 'गिनती जारी')}`}
                  >
                    <House v={danger ? Math.max(v, 100) : v} alarm={Boolean(fr?.alarm)} open={fr ? fr.c.window !== p.home.window || fr.c.heater === 'off' : false} off={!r || t < r.start} />
                    <span className={clsx('max-w-full truncate text-[0.75rem]', danger || fr?.alarm ? 'text-bad' : 'text-faint')}>{p.home.name.replace(/ (ji|family|sahab|जी|परिवार|साहब)$/, '')}</span>
                  </div>
                )
              })}
            </div>
          </div>
        }
      >
        {tr(
          'Each home has its own heater, room, window and family. The same engine as the replay plays every night twice: once with nobody watching, once with Subah Tak warning at bedtime and the alarm chain behind it.',
          'हर घर का अपना हीटर, कमरा, खिड़की और परिवार है। रीप्ले वाला वही इंजन हर रात दो बार चलाता है: एक बार जब कोई नहीं देख रहा, और एक बार जब सुबह तक सोने से पहले चेतावनी देता है और उसके पीछे अलार्म की कड़ी तैयार है।',
        )}
      </PageHead>
      <main className="wrap grid gap-4 pb-4">
        <section className="grid gap-4 lg:grid-cols-2">
          <Panel label={tr('Without Subah Tak', 'सुबह तक के बिना')} right={<Tag tone="danger">{tr('Nobody watching', 'कोई नहीं देख रहा')}</Tag>}>
            <div className="grid grid-cols-2 gap-3">
              <div className="tile px-4 py-3">
                <p className="tnum text-[2.25rem] leading-none font-extrabold text-bad">{ready ? totals.crossWithout : '…'}</p>
                <p className="mt-1 text-[0.875rem] text-muted">
                  {totals.oxygenWithout === totals.crossWithout
                    ? tr(`homes reach a danger while people sleep; in every one the oxygen falls to ${O2_CUTOFF}%`, `घरों में सोते हुए ख़तरा आता है; हर एक में ऑक्सीजन ${O2_CUTOFF}% तक गिरती है`)
                    : tr(`homes reach a danger while people sleep; in ${totals.oxygenWithout} the oxygen falls to ${O2_CUTOFF}%`, `घरों में सोते हुए ख़तरा आता है; ${totals.oxygenWithout} में ऑक्सीजन ${O2_CUTOFF}% तक गिरती है`)}
                </p>
              </div>
              <div className="tile px-4 py-3">
                <p className="tnum text-[2.25rem] leading-none font-extrabold text-bad">{ready ? tr(`${Math.round(totals.hoursWithout / 60)} h`, `${Math.round(totals.hoursWithout / 60)} घंटे`) : '…'}</p>
                <p className="mt-1 text-[0.875rem] text-muted">{tr('of danger in bedrooms, added up: poisoned air or too little oxygen', 'सब कमरों में मिलाकर ख़तरा: ज़हरीली हवा या बहुत कम ऑक्सीजन')}</p>
              </div>
            </div>
          </Panel>
          <Panel label={tr('With Subah Tak', 'सुबह तक के साथ')} right={<Tag tone="good">{tr('Same sixteen homes', 'वही सोलह घर')}</Tag>}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  [totals.warned, tr('warned at bedtime', 'सोने से पहले चेताए गए'), 'text-warn'],
                  [totals.fixed, tr('fixed it before sleep', 'सोने से पहले ठीक किया'), 'text-good'],
                  [totals.woken, tr('woken by the alarm chain', 'अलार्म की कड़ी ने जगाया'), 'text-bad'],
                  [totals.minutesWith ? hm(totals.minutesWith) : tr('0 h', '0 घंटे'), tr('in danger, added up', 'ख़तरे में, सब मिलाकर'), 'text-good'],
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

        <section className="panel sticky top-14 z-20 flex flex-wrap items-center gap-4 p-3 pr-5 lg:top-[60px]" aria-label={tr('Night clock', 'रात की घड़ी')}>
          <div className="flex rounded-full bg-surface-2 p-1">
            {(['without', 'with'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                aria-pressed={mode === k}
                className={clsx('rounded-full px-4 py-2 text-[0.9375rem] font-semibold transition', mode === k ? (k === 'with' ? 'bg-good text-bg' : 'bg-danger text-white') : 'text-muted hover:text-ink')}
              >
                {k === 'with' ? tr('With Subah Tak', 'सुबह तक के साथ') : tr('Without', 'बिना')}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => (t >= T1 && setT(T0), setPlaying(!playing))}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ember text-accent-ink"
            aria-label={playing ? tr('Pause the night', 'रात रोकिए') : tr('Play the night', 'रात चलाइए')}
          >
            {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="translate-x-px" />}
          </button>
          <p className="tnum w-[7.25rem] font-mono text-[1.375rem] font-medium whitespace-nowrap">{clock(t)}</p>
          <input
            type="range"
            min={T0}
            max={T1}
            step={MIN}
            value={t}
            onChange={(e) => (setPlaying(false), setT(Number(e.target.value)))}
            className="min-w-[160px] flex-1"
            aria-label={tr('Time of night', 'रात का समय')}
            aria-valuetext={clock(t)}
          />
          <p className="text-[0.9375rem] whitespace-nowrap">
            <span className={clsx('tnum font-bold', nowAbove ? 'text-bad' : 'text-good')}>{nowAbove}</span> <span className="text-muted">{tr('in danger now', 'अभी ख़तरे में')}</span>
          </p>
        </section>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy={!ready}>
          {pairs.map((p) => {
            const r = mode === 'with' ? p.with : p.without
            const fr = at(r, t)
            const v = fr?.v ?? 0
            const o2 = fr?.o2 ?? 20.9
            const danger = bad(fr)
            const lit = t >= r.start
            const opened = fr ? fr.c.window !== p.home.window || fr.c.heater === 'off' : false
            const status = !lit
              ? tr(`Heater on at ${clock(r.start)}`, `हीटर ${clock(r.start)} पर जलेगा`)
              : fr?.alarm
                ? tr('Alarm sounding', 'अलार्म बज रहा है')
                : danger
                  ? v >= 100
                    ? mode === 'without'
                      ? tr('Poisoned air, everyone asleep', 'ज़हरीली हवा, सब सो रहे हैं')
                      : tr('Above the line', 'रेखा से ऊपर')
                    : mode === 'without'
                      ? tr(`Oxygen down to ${o2.toFixed(1)}%, everyone asleep`, `ऑक्सीजन ${o2.toFixed(1)}% तक, सब सो रहे हैं`)
                      : tr(`Oxygen down to ${o2.toFixed(1)}%`, `ऑक्सीजन ${o2.toFixed(1)}% तक`)
                  : r.answeredAt && r.answeredAt <= t
                    ? tr(`Woken at ${clock(r.alarmAt!)}, ${r.answeredBy?.toLowerCase()} answered`, `${clock(r.alarmAt!)} पर जगाया, ${r.answeredBy} ने जवाब दिया`)
                    : r.actions[0] && r.actions[0].t <= t
                      ? r.warnedAt && r.warnedAt <= r.actions[0].t
                        ? tr(`Warned ${clock(r.warnedAt)} · ${r.actions[0].text.toLowerCase()}`, `${clock(r.warnedAt)} पर चेताया · ${r.actions[0].text}`)
                        : tr(`${r.actions[0].text} at ${clock(r.actions[0].t)}`, `${clock(r.actions[0].t)} पर: ${r.actions[0].text}`)
                      : r.warnedAt && r.warnedAt <= t
                        ? r.warnedCause === 'oxygen'
                          ? tr(`Warned ${clock(r.warnedAt)}: oxygen low from ${clockEn(r.warnedFor!)}`, `${clock(r.warnedAt)} पर चेताया: ${clockEn(r.warnedFor!)} से ऑक्सीजन कम`)
                          : tr(`Warned ${clock(r.warnedAt)}: poisonous by ${clockEn(r.warnedFor!)}`, `${clock(r.warnedAt)} पर चेताया: ${clockEn(r.warnedFor!)} तक ज़हरीली`)
                        : mode === 'without' && ((p.without.crossAt && p.without.crossAt > t) || (p.without.o2At && p.without.o2At > t))
                          ? tr('Asleep. Nobody knows what is coming', 'सो रहे हैं। किसी को नहीं पता क्या आने वाला है')
                          : v >= 60
                            ? tr('Air getting heavy', 'हवा भारी हो रही है')
                            : tr('Fine', 'ठीक है')
            const points = r.frames.filter((x) => x.t <= t).map((x) => x.v)
            return (
              <article key={p.home.name} className={clsx('panel flex flex-col p-4 transition-colors', (danger || fr?.alarm) && 'border-danger/60')}>
                <div className="flex items-start gap-3">
                  <House v={lit ? (danger ? Math.max(v, 100) : v) : 0} alarm={Boolean(fr?.alarm)} open={opened} off={!lit} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-bold">{p.home.name}</span>
                      <span className={clsx('tnum font-mono text-[1.25rem] font-medium', v >= 100 ? 'text-bad' : v >= 60 ? 'text-ember' : 'text-ink')}>{lit ? Math.round(v) : '—'}</span>
                    </p>
                    <p className="text-[0.8125rem] leading-snug text-faint">
                      {p.home.heater === 'angithi' ? tr('Angithi', 'अंगीठी') : tr('Gas heater', 'गैस हीटर')} ·{' '}
                      {p.home.size > 1.8 ? tr('large room', 'बड़ा कमरा') : p.home.size > 1.2 ? tr('medium room', 'मंझला कमरा') : tr('small room', 'छोटा कमरा')} · {tr(`${p.home.sleepers} people`, `${p.home.sleepers} लोग`)}
                      {p.home.window !== 'closed' && tr(' · window a crack', ' · खिड़की थोड़ी खुली')}
                      {p.home.door === 'ajar' && tr(' · door ajar', ' · दरवाज़ा थोड़ा खुला')}
                      {p.home.hours && tr(` · ${p.home.hours} h`, ` · ${p.home.hours} घंटे`)}
                    </p>
                  </div>
                </div>
                <Spark values={points.length > 1 ? points : [0, 0]} line={100} className="mt-3 h-10 w-full" stroke={v >= 100 ? 'var(--danger)' : 'var(--ember)'} />
                {lit && <p className={clsx('tnum mt-1 text-right font-mono text-[0.75rem]', o2 <= O2_CUTOFF ? 'text-bad' : 'text-faint')}>{tr(`oxygen ${o2.toFixed(1)}%`, `ऑक्सीजन ${o2.toFixed(1)}%`)}</p>}
                <p className={clsx('mt-2 text-[0.875rem] leading-snug', fr?.alarm || danger ? 'text-bad' : r.warnedAt && r.warnedAt <= t ? 'text-ink' : 'text-muted')}>{status}</p>
              </article>
            )
          })}
          {!ready &&
            Array.from({ length: HOMES.length - pairs.length }, (_, k) => (
              <div key={k} className="panel grid h-[164px] place-items-center p-4 text-[0.875rem] text-faint">
                {tr('Playing a night…', 'रात चल रही है…')}
              </div>
            ))}
        </section>

        <Panel label={tr('Homes in danger, through the night: air over its line or oxygen at 18%', 'रात भर, ख़तरे वाले घर: हवा रेखा के ऊपर या ऑक्सीजन 18%')} right={<Tag>{tr('Computed, not drawn', 'गणना से, हाथ से नहीं बनाया')}</Tag>}>
          <svg viewBox={`0 -10 ${W} ${CH + 40}`} className="w-full" role="img" aria-label={tr('How many homes are in danger, with and without Subah Tak', 'सुबह तक के साथ और बिना, कितने घर ख़तरे में हैं')}>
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
              {tr('without Subah Tak', 'सुबह तक के बिना')}
            </span>
            <span>
              <span className="mr-2 inline-block h-0.5 w-5 bg-good align-middle" />
              {tr('with it: only the few minutes before the alarm chain wakes the room', 'साथ में: बस वे कुछ मिनट, जब तक अलार्म की कड़ी कमरे को जगा न दे')}
            </span>
          </p>
        </Panel>

        <p className="max-w-[95ch] text-[0.875rem] leading-relaxed text-faint">
          {tr(
            'The homes and families are made-up examples. Their nights are computed by the same room model, forecast and oxygen estimate as the rest of the site; the oxygen shown is the room model’s own. With Subah Tak, most homes act on the bedtime warning within a few minutes; three are written to ignore it so the alarm chain has to wake them. A real neighbourhood would be messier; the shape is the point.',
            'ये घर और परिवार गढ़े हुए उदाहरण हैं। उनकी रातें उसी कमरे के मॉडल, अनुमान और ऑक्सीजन के अंदाज़े से गिनी गई हैं जो बाकी साइट में है; दिखाई गई ऑक्सीजन कमरे के मॉडल की अपनी है। सुबह तक के साथ, ज़्यादातर घर सोने से पहले की चेतावनी पर कुछ ही मिनटों में कदम उठाते हैं; तीन घर जानबूझकर उसे अनसुना करते हैं, ताकि अलार्म की कड़ी को उन्हें जगाना पड़े। असली मोहल्ला इससे ज़्यादा उलझा होगा; यहाँ बात तस्वीर की है।',
          )}
        </p>
      </main>
      <Foot />
    </div>
  )
}
