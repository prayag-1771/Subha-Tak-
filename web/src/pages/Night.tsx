// Play a night: a whole winter night in about a minute, run in the browser by the same room model, forecast and
// alert rules as the cloud (see replay.ts). The player lingers on every moment that matters and says each message
// aloud; the dial, the room phone, the box's screen, the family's Telegram and the alert chain follow minute by minute.
import clsx from 'clsx'
import { FastForward, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { O2_CUTOFF, O2_LOW, clockEn } from '../../../core/src/index.ts'
import { ChainSteps, steps, type ChainStep, type StepState } from '../Chain.tsx'
import { Gauge } from '../Gauge.tsx'
import { Foot, Panel, Stat, Tag } from '../kit.tsx'
import { Lcd, lcdClimate, lcdLines } from '../Lcd.tsx'
import { isHi, t } from '../lang.ts'
import { breath, heaterName, hm } from '../live.ts'
import { PhonePreview, TelegramPreview, type Chat, type PhoneState } from '../Previews.tsx'
import { MorningReport, fromRun } from '../Report.tsx'
import { scenarios, clock, runNight, verdictAt, type Beat, type Frame, type NightRun } from '../replay.ts'
import { siren } from '../siren.ts'
import { say, stop, type Speaker } from '../speech.ts'
import { Shortcuts, type Shortcut } from '../keys.tsx'
import { Header } from '../TopBar.tsx'
import { Waveform } from '../Voice.tsx'

const TONE = { ok: 'text-ok', warn: 'text-warn', bad: 'text-bad', muted: 'text-muted', good: 'text-good' } as const

/** Plays a run: moves through its frames, faster through quiet stretches, and stops on each beat. */
/** How long the room phone's siren sounds in the replay before the Hindi alarm is spoken, ms. */
const SIREN_MS = 2400

function usePlayer(run: NightRun, sound: boolean, speed: number) {
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [beat, setBeat] = useState<Beat | undefined>(run.beats[0])
  const [speaker, setSpeaker] = useState<Speaker>()
  const [talking, setTalking] = useState(false)
  const st = useRef({ idx: 0, next: 0, holdUntil: 0, voiceUntil: 0 })
  const soundRef = useRef(sound)
  soundRef.current = sound
  const sirenTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // silence everything the player started: the voice and the siren
  const hush = () => {
    stop()
    clearTimeout(sirenTimer.current)
    siren.stop()
  }

  const reset = () => {
    hush()
    st.current = { idx: 0, next: 0, holdUntil: 0, voiceUntil: 0 }
    setIdx(0)
    setBeat(run.beats[0])
    setTalking(false)
  }
  useEffect(() => {
    reset()
    setPlaying(false)
    return () => hush()
  }, [run])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let prev = performance.now()
    const last = run.frames.length - 1
    const tick = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - prev))
      prev = now
      const s = st.current
      if (now >= s.holdUntil && now >= s.voiceUntil) {
        const nb = run.beats[s.next]
        if (nb && nb.i <= s.idx) {
          // arrive on the beat: linger, and say it if it is spoken
          s.next++
          setBeat(nb)
          s.holdUntil = now + nb.hold / speed
          if (nb.say && soundRef.current) {
            const line = nb.say.hi
            const speak = () =>
              void say(line, undefined, () => {
                st.current.voiceUntil = 0
                setTalking(false)
              }).then((v) => {
                setSpeaker(v)
                if (v === 'none') {
                  st.current.voiceUntil = 0
                  setTalking(false)
                }
              })
            s.voiceUntil = now + 14_000
            setTalking(true)
            if (nb.kind === 'alarm') {
              // the room phone sounds its siren first, then speaks, as it does on a real night
              s.voiceUntil += SIREN_MS
              siren.unlock()
              siren.start()
              sirenTimer.current = setTimeout(() => {
                siren.stop()
                speak()
              }, SIREN_MS)
            } else speak()
          }
        } else {
          const gap = (nb?.i ?? last) - s.idx
          const fps = (gap > 40 ? 34 : 12) * speed
          s.idx = Math.min(last, s.idx + (dt / 1000) * fps, nb ? nb.i : last)
          setIdx(s.idx)
          if (s.idx >= last && s.next >= run.beats.length) setPlaying(false)
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, run, speed])

  const seek = (i: number) => {
    hush()
    setTalking(false)
    setPlaying(false)
    const s = st.current
    s.idx = i
    s.holdUntil = 0
    s.voiceUntil = 0
    s.next = run.beats.findIndex((b) => b.i > i)
    if (s.next < 0) s.next = run.beats.length
    setIdx(i)
    setBeat([...run.beats].reverse().find((b) => b.i <= i) ?? run.beats[0])
  }
  const toggle = () => {
    if (!playing && st.current.idx >= run.frames.length - 1) reset()
    if (!playing) siren.unlock()
    if (playing) {
      hush()
      setTalking(false)
      st.current.voiceUntil = 0
    }
    setPlaying(!playing)
  }
  return { idx, frame: run.frames[Math.floor(idx)], playing, beat, toggle, seek, reset, speaker, talking }
}

function chainOf(f: Frame): ChainStep[] {
  const over = f.chain.clear === 'done'
  const state = (s: StepState): StepState => (s === 'waiting' && (over || Object.values(f.chain).includes('answered')) ? 'skipped' : s)
  const fired = f.chain.room !== 'waiting'
  const STEPS = steps()
  return [
    { ...STEPS[0], state: fired ? 'done' : 'waiting' },
    { ...STEPS[1], state: state(f.chain.room) },
    { ...STEPS[2], state: state(f.chain.family) },
    { ...STEPS[3], state: state(f.chain.neighbour) },
    { ...STEPS[4], state: state(f.chain.everyone) },
    { ...STEPS[5], state: f.chain.clear === 'done' ? 'done' : fired && !over ? 'waiting' : 'waiting' },
  ]
}

function phoneOf(f: Frame): PhoneState {
  if (!f.online) return { kind: 'offline' }
  if (f.alarm) return { kind: 'alarm' }
  if (f.said?.kind === 'all-clear') return { kind: 'clear' }
  const v = verdictAt(f)
  if (v.status === 'danger-soon' && v.at) return { kind: 'soon', at: v.at, oxygen: v.cause === 'oxygen' }
  if (v.status === 'safe') return { kind: 'safe' }
  return { kind: 'learning' }
}

/** Oxygen through the night: the cloud's estimate (dashed) against the simulated room's true value, with the cut-off. */
function OxygenStrip({ run, idx }: { run: NightRun; idx: number }) {
  const W = 1000
  const H = 96
  const lo = Math.min(16.5, Math.floor(run.o2Min * 2) / 2)
  const x = (t: number) => ((t - run.start) / (run.end - run.start)) * W
  const y = (v: number) => 6 + ((20.9 - Math.max(lo, Math.min(20.9, v))) / (20.9 - lo)) * (H - 12)
  const seen = run.frames.slice(0, Math.floor(idx) + 1).filter((_, i) => i % 2 === 0)
  const truth = seen.map((p) => `${x(p.t).toFixed(1)},${y(p.o2).toFixed(1)}`).join(' ')
  const est = seen.filter((p) => p.o).map((p) => `${x(p.t).toFixed(1)},${y(p.o!.now).toFixed(1)}`)
  const now = run.frames[Math.floor(idx)]
  return (
    <div className="mt-4">
      <p className="mono mb-1 flex flex-wrap items-baseline justify-between gap-x-4 text-faint">
        <span>{t('Oxygen, %', 'ऑक्सीजन, %')}</span>
        <span className="tnum">
          {now.o
            ? t(`estimate ${now.o.now.toFixed(1)} · true ${now.o2.toFixed(1)}`, `अनुमान ${now.o.now.toFixed(1)} · असली ${now.o2.toFixed(1)}`)
            : t(`true ${now.o2.toFixed(1)} · no estimate offline`, `असली ${now.o2.toFixed(1)} · ऑफ़लाइन, अनुमान नहीं`)}
        </span>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t('Oxygen through the night, estimated and true', 'रात भर ऑक्सीजन, अनुमान और असली')}>
        <rect x="0" y={y(O2_CUTOFF)} width={W} height={H - y(O2_CUTOFF)} fill="var(--danger)" opacity="0.07" />
        {[O2_LOW, O2_CUTOFF].map((v) => (
          <g key={v}>
            <line x1="0" x2={W} y1={y(v)} y2={y(v)} stroke={v === O2_CUTOFF ? 'var(--danger)' : 'var(--border-strong)'} strokeDasharray="6 5" />
            <text x={W - 6} y={y(v) - 5} textAnchor="end" fontSize="12" fill={v === O2_CUTOFF ? 'var(--bad)' : 'var(--faint)'} fontFamily="JetBrains Mono, monospace">
              {v === O2_CUTOFF ? t(`${v}% · HEATER CUT-OFF`, `${v}% · हीटर कट-ऑफ़`) : t(`${v}% · LOW`, `${v}% · कम`)}
            </text>
          </g>
        ))}
        <polyline points={truth} fill="none" stroke="var(--ok)" strokeWidth="2.5" strokeLinejoin="round" />
        {est.length > 1 && <polyline points={est.join(' ')} fill="none" stroke="var(--text)" strokeWidth="2" strokeDasharray="5 6" opacity="0.8" />}
        <line x1={x(now.t)} x2={x(now.t)} y1={0} y2={H} stroke="var(--text)" strokeOpacity="0.5" />
      </svg>
      <p className="mt-1 text-[0.8125rem] text-faint">
        {t(
          "Solid: the simulated room's true oxygen. Dashed: the cloud's estimate, from the heater, the room and the air-change rate in the sensors' curve.",
          'ठोस रेखा: नकली कमरे की असली ऑक्सीजन। टूटी रेखा: क्लाउड का अनुमान, हीटर, कमरे और सेंसर के वक्र में छिपे हवा-बदलाव से।',
        )}
      </p>
    </div>
  )
}

/** The whole night: what has been measured so far, the forecast from here, and the moments that mattered. */
function ReplayChart({ run, ghost, idx }: { run: NightRun; ghost?: NightRun; idx: number }) {
  const W = 1000
  const H = 230
  const top = Math.max(150, run.peak * 1.08, (ghost?.peak ?? 0) * 1.08)
  const x = (t: number) => ((t - run.start) / (run.end - run.start)) * W
  const y = (v: number) => H - (Math.min(v, top) / top) * (H - 10)
  const now = run.frames[Math.floor(idx)]
  const seen = run.frames.slice(0, Math.floor(idx) + 1).filter((_, i) => i % 2 === 0)
  const line = seen.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
  const area = seen.length > 1 ? `M${x(seen[0].t)},${H} L${line.replaceAll(' ', ' L')} L${x(seen[seen.length - 1].t)},${H} Z` : ''
  const ghostLine = ghost
    ? ghost.frames
        .slice(0, Math.floor(idx) + 1)
        .filter((_, i) => i % 3 === 0)
        .map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`)
        .join(' ')
    : ''
  const f = now.f
  const fc: string[] = []
  if (f?.airChangesPerHour && f.settle !== undefined && f.status !== 'learning') {
    for (let m = 0; m <= 180; m += 6) {
      const t = now.t + m * 60_000
      if (t > run.end) break
      fc.push(`${x(t).toFixed(1)},${y(f.settle + (now.v - f.settle) * Math.exp((-f.airChangesPerHour * m) / 60)).toFixed(1)}`)
    }
  }
  const hours = [22, 23, 24, 25, 26, 27, 28, 29, 30].map((h) => run.start + (h - run.setup.on) * 3_600_000)
  const marks = run.beats.filter((b) => b.i <= idx && ['warning', 'alarm', 'action', 'answer', 'clear', 'local', 'safe'].includes(b.kind))
  return (
    <svg viewBox={`0 -20 ${W} ${H + 44}`} className="w-full" role="img" aria-label={t('The night so far', 'अब तक की रात')}>
      <defs>
        <linearGradient id="night-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--ember)" stopOpacity="0.5" />
          <stop offset="100%" stopColor="var(--ember)" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <rect x="0" y="-20" width={W} height={y(100) + 20} fill="var(--danger)" opacity="0.07" />
      <line x1="0" x2={W} y1={y(100)} y2={y(100)} stroke="var(--danger)" strokeDasharray="6 5" />
      <text x={W - 6} y={y(100) - 7} textAnchor="end" fontSize="12" fill="var(--bad)" fontFamily="JetBrains Mono, monospace">
        {t('DANGER LINE 100', 'ख़तरे की रेखा 100')}
      </text>
      {hours.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={-20} y2={H} stroke="var(--border)" />
          <text x={x(t)} y={H + 18} textAnchor="middle" fontSize="12" fill="var(--faint)" fontFamily="JetBrains Mono, monospace">
            {clock(t).replace(':00', '')}
          </text>
        </g>
      ))}
      {ghostLine && <polyline points={ghostLine} fill="none" stroke="var(--bad)" strokeWidth="1.5" strokeDasharray="2 4" opacity="0.7" />}
      <path d={area} fill="url(#night-fill)" />
      <polyline points={line} fill="none" stroke="var(--ember)" strokeWidth="2.5" strokeLinejoin="round" />
      {fc.length > 1 && <polyline points={fc.join(' ')} fill="none" stroke="var(--text)" strokeWidth="2" strokeDasharray="5 7" opacity="0.75" />}
      {marks.map((b) => (
        <g key={`${b.kind}${b.i}`}>
          <circle cx={x(b.t)} cy={y(run.frames[b.i].v)} r="6" fill="var(--bg)" stroke={b.tone === 'bad' ? 'var(--danger)' : b.tone === 'warn' ? 'var(--warn)' : 'var(--good)'} strokeWidth="2.5" />
        </g>
      ))}
      <line x1={x(now.t)} x2={x(now.t)} y1={-20} y2={H} stroke="var(--text)" strokeOpacity="0.5" />
      <line x1="0" x2={W} y1={H} y2={H} stroke="var(--border-strong)" />
    </svg>
  )
}

export function NightPage() {
  // read once: a language switch redraws the page from the top
  const SCENARIOS = useMemo(scenarios, [])
  const initial = SCENARIOS.findIndex((s) => s.id === window.location.hash.slice(1))
  const [pick, setPick] = useState(Math.max(0, initial))
  const [sound, setSound] = useState(true)
  const [speed, setSpeed] = useState(1)
  const scenario = SCENARIOS[pick]
  const run = useMemo(() => runNight(scenario.setup), [scenario])
  // the same room on the same night with nobody watching: no warning, no alarm, no fan from the cloud
  const ghost = useMemo(() => runNight({ ...scenario.setup, unwatched: true }), [scenario])
  const { idx, frame, playing, beat, toggle, seek, reset, speaker, talking } = usePlayer(run, sound, speed)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null
      if (el?.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === ' ') {
        if (el?.closest('button')) return
        e.preventDefault()
        toggle()
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const here = Math.floor(idx)
        const b = e.key === 'ArrowRight' ? run.beats.find((x) => x.i > here) : [...run.beats].reverse().find((x) => x.i < Math.min(here, beat?.i ?? here))
        if (b) {
          e.preventDefault()
          seek(b.i)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const choose = (k: number) => {
    setPick(k)
    history.replaceState(null, '', `#${SCENARIOS[k].id}`)
  }

  const keys: Shortcut[] = [
    ...SCENARIOS.map((sc, k) => ({ key: String(k + 1), label: sc.name, run: () => choose(k) })),
    { key: ' ', shows: 'Space', label: t('Play or pause', 'चलाइए या रोकिए'), run: () => undefined, listOnly: true },
    { key: 'ArrowRight', shows: '← →', label: t('Previous or next moment', 'पिछला या अगला पल'), run: () => undefined, listOnly: true },
  ]
  const f = frame.f
  const v = verdictAt(frame)
  const chats = useMemo(() => {
    const out: { i: number; chat: Chat }[] = []
    let last: unknown
    run.frames.forEach((fr, i) => {
      if (fr.telegram && fr.telegram !== last) {
        last = fr.telegram
        out.push({ i, chat: { hi: fr.telegram.hi, en: fr.telegram.en, alert: fr.telegram.kind === 'family' || fr.telegram.kind === 'neighbour', time: clock(fr.t) } })
      }
    })
    return out
  }, [run])
  const shown = chats.filter((c) => c.i <= idx).map((c) => c.chat)
  const past = run.beats.filter((b) => b.i <= idx || b === beat)
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    // keep the current moment in view inside the list, without moving the page
    const ol = list.current
    const li = ol?.querySelector<HTMLElement>('[data-now]')
    if (!ol || !li) return
    const top = li.offsetTop
    if (top < ol.scrollTop || top + li.offsetHeight > ol.scrollTop + ol.clientHeight) ol.scrollTo({ top: top - ol.clientHeight / 3, behavior: 'smooth' })
  }, [beat])
  const done = idx >= run.frames.length - 1
  const c = frame.c

  return (
    <div className="min-h-dvh">
      <Header />
      <main className="wrap">
        <section className="grid grid-cols-2 gap-2 pt-4 lg:grid-cols-4" aria-label={t('Choose a night', 'एक रात चुनिए')}>
          {SCENARIOS.map((s, k) => (
            <button
              key={s.id}
              type="button"
              onClick={() => choose(k)}
              aria-pressed={k === pick}
              className={clsx('rounded-[14px] border px-4 py-3 text-left transition', k === pick ? 'border-ember bg-ember/10' : 'border-line bg-surface hover:border-line-strong')}
            >
              <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="text-[1rem] font-bold">{s.name}</span>
                {!isHi() && <span className="hindi text-[0.875rem] text-muted">{s.hi}</span>}
              </span>
              <span className="mt-0.5 line-clamp-2 hidden text-[0.8125rem] leading-snug text-muted sm:block">{s.blurb}</span>
            </button>
          ))}
        </section>

        <section className="grid gap-4 py-4 lg:grid-cols-12">
          <section className="panel flex flex-col rounded-[18px] p-5 lg:col-span-7">
            <header className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[1.0625rem] font-semibold">{t(`${scenario.setup.person}'s room · a replayed night`, `${scenario.setup.person} का कमरा · दोहराई गई एक रात`)}</p>
                <p className="mono mt-1 text-faint">{t('Same room model, forecast and alert rules as the cloud · in your browser', 'क्लाउड वाला ही कमरे का मॉडल, पूर्वानुमान और अलर्ट के नियम · आपके ब्राउज़र में')}</p>
              </div>
              <p className="tnum shrink-0 font-mono text-[1.25rem] leading-none font-medium whitespace-nowrap sm:text-[1.75rem]">{clock(frame.t)}</p>
            </header>
            <div className="grid items-center gap-4 pt-2 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <Gauge value={frame.v} settle={f?.settle} className="w-full max-w-[440px] justify-self-center" />
              <div className="grid gap-2.5">
                <Stat
                  value={
                    !frame.online
                      ? t('Offline', 'ऑफ़लाइन')
                      : v.status === 'danger-soon' && v.at
                        ? clockEn(v.at)
                        : v.status === 'danger-now'
                          ? t('Now', 'अभी')
                          : f?.status === 'safe'
                            ? t('Safe', 'सुरक्षित')
                            : f?.status === 'clear'
                              ? t('Clean', 'साफ़')
                              : t('Learning', 'समझ रहे हैं')
                  }
                  label={
                    !frame.online
                      ? t('the cloud hears nothing', 'क्लाउड तक कुछ नहीं पहुँच रहा')
                      : v.status === 'danger-soon' && v.cause === 'oxygen'
                        ? t(`oxygen could be ${O2_CUTOFF}% from, in ${hm(Math.round(((v.at ?? frame.t) - frame.t) / 60_000))}`, `से ऑक्सीजन ${O2_CUTOFF}% हो सकती है, ${hm(Math.round(((v.at ?? frame.t) - frame.t) / 60_000))} में`)
                        : v.status === 'danger-soon'
                          ? t(`poisonous by, in ${hm(Math.round(((v.at ?? frame.t) - frame.t) / 60_000))}`, `तक ज़हरीली, ${hm(Math.round(((v.at ?? frame.t) - frame.t) / 60_000))} में`)
                          : v.status === 'danger-now'
                            ? v.cause === 'oxygen'
                              ? t(`oxygen at ${O2_CUTOFF}% or under`, `ऑक्सीजन ${O2_CUTOFF}% या कम`)
                              : t('above the danger line', 'ख़तरे की रेखा के ऊपर')
                            : f?.status === 'safe'
                              ? t('no crossing before morning', 'सुबह तक रेखा पार नहीं होगी')
                              : f?.status === 'clear'
                                ? t('the air is clean so far', 'अब तक हवा साफ़ है')
                                : t('the forecast needs a few minutes', 'पूर्वानुमान को कुछ मिनट चाहिए')
                  }
                  tone={!frame.online ? 'ember' : v.status.startsWith('danger') ? 'bad' : v.status === 'safe' ? 'good' : v.status === 'clear' ? 'ok' : undefined}
                />
                <div className="grid grid-cols-3 gap-2.5">
                  <Stat value={f?.settle !== undefined ? Math.round(f.settle) : '—'} label={t('where it settles', 'कहाँ थमेगी')} />
                  <Stat value={breath(f?.airChangesPerHour)} label={t('how it breathes', 'कैसे साँस लेता है')} />
                  <Stat value={frame.o ? `${frame.o.now.toFixed(1)}%` : '—'} label={t('oxygen, estimated', 'ऑक्सीजन, अनुमान')} tone={frame.o && frame.o.now < O2_LOW ? 'bad' : undefined} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Tag tone={c.heater === 'off' ? 'muted' : 'ember'}>{heaterName(c.heater)}</Tag>
                  <Tag tone={c.window === 'closed' ? 'danger' : 'ok'}>{c.window === 'closed' ? t('Window shut', 'खिड़की बंद') : c.window === 'crack' ? t('Window a crack', 'खिड़की थोड़ी खुली') : t('Window open', 'खिड़की खुली')}</Tag>
                  <Tag tone={c.door === 'ajar' ? 'ok' : 'muted'}>{c.door === 'ajar' ? t('Door ajar', 'दरवाज़ा थोड़ा खुला') : t('Door shut', 'दरवाज़ा बंद')}</Tag>
                  <Tag tone={c.fan ? 'ok' : 'muted'}>{c.fan ? t('Fan on', 'पंखा चालू') : t('Fan off', 'पंखा बंद')}</Tag>
                  {!frame.online && <Tag tone="ember">{t('No internet', 'इंटरनेट नहीं')}</Tag>}
                </div>
              </div>
            </div>

            <div
              className={clsx(
                'mt-4 rounded-[14px] border p-4 transition-colors',
                beat?.tone === 'bad' ? 'border-danger/50 bg-danger/8' : beat?.tone === 'warn' ? 'border-warn/40 bg-warn/6' : beat?.tone === 'good' ? 'border-good/40 bg-good/6' : 'border-line bg-surface-2',
              )}
              aria-live="polite"
            >
              {beat && (
                <>
                  <p className="mono flex flex-wrap items-center gap-x-3 text-faint">
                    <span className={TONE[beat.tone]}>{clock(beat.t)}</span> {beat.service}
                    {talking && (
                      <span className="inline-flex items-center gap-1.5 text-ember">
                        <Volume2 size={13} /> {t('speaking', 'बोल रहा है')}
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-[1.375rem] leading-tight font-bold">{beat.title}</p>
                  <p className="mt-1 text-[0.9375rem] leading-snug text-muted">{beat.text}</p>
                  {beat.say && <p className="hindi mt-2 text-[1.0625rem] leading-snug">{beat.say.hi}</p>}
                </>
              )}
            </div>

            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={toggle}
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-ember text-accent-ink transition hover:brightness-110"
                aria-label={playing ? t('Pause', 'रोकिए') : done ? t('Play again', 'फिर से चलाइए') : t('Play the night', 'रात चलाइए')}
              >
                {playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" className="translate-x-px" />}
              </button>
              <div className="relative min-w-0 flex-1">
                <input
                  type="range"
                  min={0}
                  max={run.frames.length - 1}
                  step={1}
                  value={Math.floor(idx)}
                  onChange={(e) => seek(Number(e.target.value))}
                  className="block w-full"
                  aria-label={t('Time of night', 'रात का समय')}
                  aria-valuetext={clock(frame.t)}
                />
                <div className="pointer-events-none absolute inset-x-[7px] -bottom-2 h-1.5" aria-hidden>
                  {run.beats
                    .filter((b) => ['warning', 'alarm', 'answer', 'clear', 'local', 'action', 'safe'].includes(b.kind))
                    .map((b) => (
                      <span
                        key={`${b.kind}${b.i}`}
                        className={clsx('absolute top-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full', b.tone === 'bad' ? 'bg-danger' : b.tone === 'warn' ? 'bg-warn' : 'bg-good')}
                        style={{ left: `${(b.i / (run.frames.length - 1)) * 100}%` }}
                      />
                    ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSpeed(speed === 1 ? 2 : 1)}
                className={clsx('grid h-10 min-w-10 place-items-center rounded-full border px-2.5 font-mono text-[0.8125rem]', speed === 2 ? 'border-ember text-ember' : 'border-line-strong text-muted')}
                aria-label={t('Speed', 'रफ़्तार')}
                title={t('Speed', 'रफ़्तार')}
              >
                {speed === 2 ? '2×' : <FastForward size={15} />}
              </button>
              <button
                type="button"
                onClick={() => (setSound(!sound), stop())}
                className="grid h-10 w-10 place-items-center rounded-full border border-line-strong text-muted hover:text-ink"
                aria-label={sound ? t('Mute the voice', 'आवाज़ बंद कीजिए') : t('Turn the voice on', 'आवाज़ चालू कीजिए')}
                title={sound ? t('Voice on', 'आवाज़ चालू') : t('Voice off', 'आवाज़ बंद')}
              >
                {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
              <button
                type="button"
                onClick={() => reset()}
                className="grid h-10 w-10 place-items-center rounded-full border border-line-strong text-muted hover:text-ink"
                aria-label={t('Back to 9 PM', 'वापस रात 9 बजे')}
                title={t('Back to 9 PM', 'वापस रात 9 बजे')}
              >
                <RotateCcw size={16} />
              </button>
            </div>
            {!playing && idx === 0 && (
              <p className="mt-2 text-[0.8125rem] text-faint">
                {t(
                  `Press play. It stops on each moment that matters and reads every message aloud${speaker === 'none' ? '' : ' in Hindi'}. Keys: space plays and pauses, ← → jump between moments, 1 to 4 pick the night, ? lists them.`,
                  'चलाइए। यह हर ज़रूरी पल पर रुकता है और हर संदेश हिन्दी में बोलकर सुनाता है। कुंजियाँ: स्पेस से चलाइए या रोकिए, ← → से पलों के बीच जाइए, 1 से 4 से रात चुनिए, ? से पूरी सूची।',
                )}
              </p>
            )}
            {speaker === 'browser' && (
              <p className="mt-2 text-[0.8125rem] text-faint">{t("The voice is your browser's Hindi voice; the live room uses Amazon Polly.", 'यह आवाज़ आपके ब्राउज़र की हिन्दी आवाज़ है; लाइव कमरा Amazon Polly इस्तेमाल करता है।')}</p>
            )}
          </section>

          <Panel
            label={t('What happened, minute by minute', 'मिनट-दर-मिनट क्या हुआ')}
            right={<Tag>{t(`${past.length} of ${run.beats.length} · tap to jump`, `${run.beats.length} में से ${past.length} · टैप करके जाइए`)}</Tag>}
            className="flex flex-col lg:col-span-5"
          >
            <div className="relative min-h-[320px] flex-1">
              <ol ref={list} className="absolute inset-0 -mr-2 grid content-start gap-1 overflow-y-auto pr-2">
                {run.beats.map((b) => (
                  <li key={`${b.kind}${b.i}`} data-now={b === beat || undefined}>
                    <button
                      type="button"
                      onClick={() => seek(b.i)}
                      title={t('Jump to this moment', 'इस पल पर जाइए')}
                      className={clsx('flex w-full gap-3 rounded-[10px] px-3 py-2 text-left transition hover:bg-surface-2', b === beat && 'bg-surface-2 ring-1 ring-line-strong', b.i > idx && b !== beat && 'opacity-40 hover:opacity-80')}
                    >
                      <span className={clsx('tnum w-[4.6rem] shrink-0 font-mono text-[0.8125rem]', TONE[b.tone])}>{clock(b.t)}</span>
                      <span className="min-w-0">
                        <span className="block text-[0.9375rem] leading-snug font-semibold">{b.title}</span>
                        <span className="mono text-faint">{b.service}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </Panel>
        </section>

        <section className="pb-4">
          <Panel
            label={t('The alert chain, as it climbs', 'अलर्ट की कड़ी, जैसे-जैसे आगे बढ़ती है')}
            right={<Tag>{frame.chain.room === 'waiting' ? t('Not started', 'शुरू नहीं हुई') : frame.chain.clear === 'done' ? t('Closed', 'बंद') : t('Running', 'चल रही है')}</Tag>}
          >
            <ChainSteps steps={chainOf(frame)} />
          </Panel>
        </section>

        <section className="grid gap-4 pb-4 lg:grid-cols-12">
          <Panel label={t('The phone by the bed', 'बिस्तर के पास का फ़ोन')} right={<Tag>Polly</Tag>} className="lg:col-span-3">
            <PhonePreview state={phoneOf(frame)} index={frame.v} time={clock(frame.t)} />
          </Panel>
          <Panel label={t(`${scenario.setup.family?.split(' (')[0] ?? 'The family'}'s Telegram`, `${scenario.setup.family?.split(' (')[0] ?? 'परिवार'} का टेलीग्राम`)} right={<Tag tone="tg">Telegram</Tag>} className="lg:col-span-5">
            <TelegramPreview
              chats={shown}
              person={scenario.setup.person}
              note={scenario.setup.family ? t('Nothing yet. The bot only writes when something needs doing.', 'अभी कुछ नहीं। बॉट तभी लिखता है जब कुछ करना ज़रूरी हो।') : t('No family linked in this room.', 'इस कमरे से कोई परिवार नहीं जुड़ा।')}
            />
          </Panel>
          <div className="grid content-start gap-4 lg:col-span-4">
            <Panel label={t('The box on the wall', 'दीवार पर लगा बॉक्स')} right={<Tag>{frame.online ? 'IoT Core' : t('Offline', 'ऑफ़लाइन')}</Tag>}>
              <Lcd lines={lcdLines(frame.pm25, c.fan, frame.said?.kind, frame.local)} alt={lcdClimate(frame.temp, frame.rh, c.fan)} />
              <dl className="mt-4 grid grid-cols-2 gap-2 text-[0.875rem]">
                <div className="tile px-3 py-2">
                  <dt className="text-faint">PM2.5</dt>
                  <dd className="tnum font-semibold">{frame.pm25} µg/m³</dd>
                </div>
                <div className="tile px-3 py-2">
                  <dt className="text-faint">{t('Room', 'कमरा')}</dt>
                  <dd className="tnum font-semibold">
                    {frame.temp} °C · {frame.rh}%
                  </dd>
                </div>
              </dl>
            </Panel>
            <Panel label={t('Last thing said in the room', 'कमरे में आख़िरी बार क्या कहा गया')}>
              {frame.said ? (
                <>
                  <p className="hindi text-[1rem] leading-snug">{frame.said.hi}</p>
                  {!isHi() && <p className="mt-1 text-[0.8125rem] text-muted">{frame.said.en}</p>}
                  <Waveform playing={talking} bars={40} className="mt-3" />
                </>
              ) : (
                <p className="text-muted">{t('Nothing yet.', 'अभी कुछ नहीं।')}</p>
              )}
            </Panel>
          </div>
        </section>

        <section className="grid gap-4 pb-4">
          <Panel label={t('The night so far · measured, and the forecast from here', 'अब तक की रात · नापी गई हवा, और यहाँ से आगे का अनुमान')} right={<Tag>{t('Smoke-Gas Index', 'स्मोक-गैस इंडेक्स')}</Tag>}>
            <ReplayChart run={run} ghost={ghost} idx={idx} />
            <p className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[0.875rem] text-muted">
              <span>
                <span className="mr-2 inline-block h-0.5 w-5 bg-ember align-middle" />
                {t('with Subah Tak', 'सुबह तक के साथ')}
              </span>
              <span>
                <span className="mr-2 inline-block w-5 border-t-2 border-dotted border-bad align-middle" />
                {ghost.crossAt
                  ? t(
                      `the same room with nobody watching: crosses the line at ${clock(ghost.crossAt)} and peaks at ${Math.round(ghost.peak)}`,
                      `वही कमरा, बिना किसी निगरानी के: ${clock(ghost.crossAt)} पर रेखा पार, ${Math.round(ghost.peak)} तक`,
                    )
                  : t(`the same room with nobody watching: peaks at ${Math.round(ghost.peak)}`, `वही कमरा, बिना किसी निगरानी के: ${Math.round(ghost.peak)} तक`)}
                {ghost.o2At !== undefined &&
                  t(`; its oxygen is down to ${O2_CUTOFF}% by ${clock(ghost.o2At)} and to ${ghost.o2Min.toFixed(1)}% by morning`, `; उसकी ऑक्सीजन ${clock(ghost.o2At)} तक ${O2_CUTOFF}% और सुबह तक ${ghost.o2Min.toFixed(1)}% रह जाती है`)}
                {ghost.o2At !== undefined &&
                  scenario.setup.heater === 'gas-heater' &&
                  t(' (a gas heater with no working oxygen cut-off; one that has it switches itself off near 18%)', ' (बिना चालू ऑक्सीजन कट-ऑफ़ वाला गैस हीटर; जिसमें यह हो, वह लगभग 18% पर ख़ुद बंद हो जाता है)')}
              </span>
              <span>
                <span className="mr-2 inline-block w-5 border-t-2 border-dashed border-ink/70 align-middle" />
                {t('the forecast from this minute', 'इस मिनट से आगे का अनुमान')}
              </span>
            </p>
            <OxygenStrip run={run} idx={idx} />
          </Panel>
        </section>

        <section className="grid gap-4 pb-4 lg:grid-cols-12">
          <MorningReport d={fromRun(run, Math.floor(idx))} className="lg:col-span-7" />
          <Panel label={t('How this replay is made', 'यह रात कैसे चलाई जाती है')} className="lg:col-span-5">
            <ul className="grid gap-3 text-[0.9375rem] leading-relaxed text-muted">
              {(
                [
                  [
                    t('The room', 'कमरा'),
                    t(
                      "is the same well-mixed box model that drives the live demo room in the cloud (core/room.ts): heater strength, air changes per hour, people's breath.",
                      'वही मॉडल है जो क्लाउड में लाइव डेमो कमरा चलाता है (core/room.ts): हीटर की ताक़त, हर घंटे हवा कितनी बदलती है, लोगों की साँस।',
                    ),
                  ],
                  [
                    t('The forecast', 'पूर्वानुमान'),
                    t('is the same engine the ingest Lambda runs (core/forecast.ts), fitted every minute to what the box has sent.', 'वही इंजन है जो ingest Lambda चलाता है (core/forecast.ts), हर मिनट बॉक्स की भेजी रीडिंग पर बैठाया जाता है।'),
                  ],
                  [
                    t('The decisions', 'फ़ैसले'),
                    t(
                      "follow the Lambda's rules: warn after four agreeing forecasts, of the air (r² ≥ 0.9) or of the oxygen, whichever danger comes first; call it safe after six calm ones once the air has stopped climbing and the oxygen settles above 19.5%; alarm at 100 or when the oxygen estimate reaches 18%.",
                      'Lambda के नियमों पर चलते हैं: लगातार चार एक जैसे पूर्वानुमानों के बाद चेतावनी, हवा (r² ≥ 0.9) या ऑक्सीजन, जिसका ख़तरा पहले आए; हवा का चढ़ना रुकने और ऑक्सीजन के 19.5% से ऊपर थमने पर छह शांत पूर्वानुमानों के बाद सुरक्षित; 100 पर या ऑक्सीजन का अनुमान 18% होने पर अलार्म।',
                    ),
                  ],
                  [
                    t('The oxygen', 'ऑक्सीजन'),
                    t(
                      "is estimated as the cloud does (core/oxygen.ts), from the heater, the room's size, the sleepers and the air-change rate in tonight's curve. The room model keeps the true value, and the heater's real output, to itself.",
                      'का अनुमान वैसे ही लगता है जैसे क्लाउड में (core/oxygen.ts): हीटर, कमरे के आकार, सोने वालों और आज रात के वक्र में छिपे हवा-बदलाव से। असली मान, और हीटर की असली ताक़त, कमरे का मॉडल अपने पास रखता है।',
                    ),
                  ],
                  [
                    t('The chain', 'कड़ी'),
                    t('waits as the Step Functions workflow does: 1 minute for the room, 2 for the family, 3 for the neighbour.', 'वैसे ही इंतज़ार करती है जैसे Step Functions: कमरे के लिए 1 मिनट, परिवार के लिए 2, पड़ोसी के लिए 3।'),
                  ],
                  [t('The box offline', 'बिना इंटरनेट के बॉक्स'), t('does what its firmware does: fan on at 100, off once under 50 for two minutes.', 'वही करता है जो उसका फ़र्मवेयर करता है: 100 पर पंखा चालू, दो मिनट तक 50 से नीचे रहने पर बंद।')],
                ] as const
              ).map(([k, v]) => (
                <li key={k}>
                  <b className="text-ink">{k}</b> {v}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[0.8125rem] text-faint">
              {t(
                'Change the room and the times change with it: nothing on this page is drawn by hand. The people and their replies are a scripted example.',
                'कमरा बदलिए और समय भी बदल जाएगा: इस पन्ने पर कुछ भी हाथ से नहीं बनाया गया। लोग और उनके जवाब एक लिखा हुआ उदाहरण हैं।',
              )}
            </p>
          </Panel>
        </section>
      </main>
      <Foot />
      <Shortcuts keys={keys} />
    </div>
  )
}
