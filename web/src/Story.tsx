// One night, scrolled. The page holds still while the hours pass in one bedroom: the heater burns, the air thickens,
// the moon moves off and the sun comes up. The same simulated night is run twice, with the window shut and a little
// open, and the reader can switch between them at any hour. Every number here comes from the model in night.ts.
import clsx from 'clsx'
import { ArrowDown, ArrowRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { clockEn } from '../../core/src/index.ts'
import type { RoomView } from './api.ts'
import { Film, type Framing, type Shot } from './Film.tsx'
import { clamp, DEFAULT, simulate, type Night } from './night.ts'
import { scrollToY } from './scroll.ts'
import { TopBar } from './TopBar.tsx'

const START = 21
const END = 31

// the cuts: from which point of the scroll, which camera, and how it moves until the next one
const CUTS: { from: number; shot: Shot; side: 'words' | 'right'; a: Framing; b: Framing }[] = [
  { from: 0, shot: 'wide', side: 'words', a: { x: 0.5, y: 0.6, zoom: 1 }, b: { x: 0.54, y: 0.68, zoom: 1.12 } },
  { from: 0.125, shot: 'box', side: 'words', a: { x: 0.5, y: 0.5, zoom: 1 }, b: { x: 0.54, y: 0.52, zoom: 1.08 } },
  { from: 0.325, shot: 'floor', side: 'words', a: { x: 0.36, y: 0.5, zoom: 1.16 }, b: { x: 0.4, y: 0.62, zoom: 1.06 } },
  { from: 0.495, shot: 'wide', side: 'words', a: { x: 0.54, y: 0.56, zoom: 1.14 }, b: { x: 0.5, y: 0.64, zoom: 1.04 } },
  { from: 0.66, shot: 'box', side: 'words', a: { x: 0.54, y: 0.52, zoom: 1.08 }, b: { x: 0.5, y: 0.5, zoom: 1 } },
  { from: 0.835, shot: 'wide', side: 'words', a: { x: 0.54, y: 0.6, zoom: 1.1 }, b: { x: 0.5, y: 0.65, zoom: 1 } },
]
const PRELOAD = ['box', 'floor']
// with everybody up, the last shot looks up at the window instead of down at the chappals
const UP = { x: 0.5, y: 0.46, zoom: 1 }

/** Reads a list of [scroll, hour] points in either direction. */
function along(track: [number, number][], x: number, from: 0 | 1) {
  const to = from === 0 ? 1 : 0
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1]
    const b = track[i]
    if (x <= b[from]) return b[from] === a[from] ? b[to] : a[to] + ((x - a[from]) / (b[from] - a[from])) * (b[to] - a[to])
  }
  return track[track.length - 1][to]
}

/** A block of words that is on screen for part of the scroll. */
function Scene({ p, from, to, right, children }: { p: number; from: number; to: number; right?: boolean; children: ReactNode }) {
  const inn = from <= 0 ? 1 : clamp((p - from) / 0.025)
  const out = to >= 1 ? 1 : clamp((to - p) / 0.025)
  const a = Math.min(inn, out)
  return (
    <div
      inert={a < 0.5}
      className="absolute inset-x-0 top-0 lg:top-1/2"
      style={{ opacity: a, visibility: a <= 0 ? 'hidden' : 'visible', transform: `translateY(${(1 - inn) * 46 - (1 - out) * 46}px)` }}
    >
      <div className={clsx('max-w-[560px] lg:-translate-y-1/2', right && 'lg:ml-auto lg:max-w-[450px]')}>{children}</div>
    </div>
  )
}

const H = ({ children }: { children: ReactNode }) => <h2 className="title text-[clamp(2.4rem,4.8vw,4.5rem)] lg:text-[clamp(2.4rem,min(4.6vw,9vh),4.5rem)]">{children}</h2>
const P = ({ children }: { children: ReactNode }) => <p className="mt-4 max-w-[44ch] text-[1.0625rem] leading-relaxed text-cream/85 sm:text-[1.1875rem] lg:mt-[min(1.5rem,2.2vh)] lg:text-[clamp(1rem,2.45vh,1.1875rem)]">{children}</p>
const Time = ({ children }: { children: ReactNode }) => <p className="tnum mb-2 text-[1.125rem] text-ember lg:mb-[min(0.75rem,1.4vh)] lg:text-[1.1875rem]">{children}</p>
const Src = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="link text-cream">
    {children}
  </a>
)

const CHAIN: [string, string][] = [
  ['Right away', 'The alarm rings in the room, a Hindi voice says what to do, the exhaust fan starts.'],
  ['1 minute later', 'The family gets a voice message.'],
  ['3 minutes', 'A neighbour is asked to knock.'],
  ['6 minutes', 'Everyone, again, until the air is clean.'],
]

const airColour = (v: number) => (v >= 100 ? '#ff5546' : v >= 60 ? '#ff9a4d' : '#8fcbd3')
const label = (h: number) => `${((h - 1) % 12) + 1} ${h < 24 ? 'PM' : 'AM'}`

/** The night as a ridge of smoke you can drag along: height is how bad the air is, colour says when it turns. */
function Ruler({ night, i, onPick }: { night: Night; i: number; onPick: (hour: number) => void }) {
  const last = night.points.length - 1
  const W = 1000
  const h = 64
  const y = (v: number) => h - 4 - (Math.min(v, 170) / 170) * (h - 8)
  const { area, stops } = useMemo(() => {
    const line: string[] = []
    const stops: [number, string][] = []
    night.points.forEach((p, k) => {
      if (k % 5 === 0 || k === last) line.push(`L${((k / last) * W).toFixed(1)} ${y(p.v).toFixed(1)}`)
      if (k % 20 === 0) stops.push([k / last, airColour(p.v)])
    })
    return { area: `M0 ${h} ${line.join(' ')} L${W} ${h}Z`, stops }
  }, [night, last])
  const x = i / last
  return (
    <div className="relative min-w-0 flex-1 pb-6">
      <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" className="block h-12 w-full lg:h-16" aria-hidden>
        <defs>
          <linearGradient id="air-by-hour">
            {stops.map(([o, c]) => (
              <stop key={o} offset={o} stopColor={c} />
            ))}
          </linearGradient>
          <clipPath id="so-far">
            <rect width={x * W} height={h} />
          </clipPath>
        </defs>
        <path d={area} fill="currentColor" opacity="0.18" />
        <path d={area} fill="url(#air-by-hour)" clipPath="url(#so-far)" />
        <path d={`M0 ${y(100)}H${W}`} stroke="currentColor" strokeWidth="1" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" opacity="0.6" />
        <path d={`M0 ${h - 1}H${W}`} stroke="currentColor" strokeWidth="1" opacity="0.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="pointer-events-none absolute top-[-8px] bottom-6 w-[2px] -translate-x-1/2 bg-cream" style={{ left: `${x * 100}%` }} aria-hidden>
        <span className="absolute -top-1.5 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-cream" />
      </span>
      {[21, 23, 25, 27, 29, 31].map((hr, k, all) => (
        <span
          key={hr}
          className={clsx('absolute bottom-0 text-[0.8125rem] whitespace-nowrap opacity-75', k === all.length - 1 ? '-translate-x-full' : k > 0 && '-translate-x-1/2 max-sm:hidden')}
          style={{ left: `${((hr - START) / (END - START)) * 100}%` }}
        >
          {label(hr)}
        </span>
      ))}
      <input
        id="hour"
        type="range"
        min={START}
        max={END}
        step={0.05}
        value={START + i / 60}
        onChange={(e) => onPick(Number(e.target.value))}
        aria-label="Hour of the night"
        aria-valuetext={clockEn(night.points[i].t)}
        className="absolute inset-x-0 top-0 h-14 w-full cursor-pointer opacity-0 focus-visible:opacity-40"
      />
    </div>
  )
}

export function Story({ demo }: { demo?: RoomView }) {
  const shut = useMemo(() => simulate(DEFAULT), [])
  const ajar = useMemo(() => simulate({ ...DEFAULT, window: 'crack' }), [])
  const [open, setOpen] = useState(false)
  const night = open ? ajar : shut
  const crossing = START + ((shut.crossAt ?? shut.points[200].t) - shut.points[0].t) / 3_600_000

  // scroll position to hour: time waits while there is something to read
  const track = useMemo<[number, number][]>(
    () => [
      [0, 21],
      [0.08, 21.05],
      [0.16, 21.67],
      [0.3, 21.7],
      [0.35, 22.5],
      [0.47, 22.75],
      [0.53, crossing + 0.005],
      [0.63, crossing + 0.03],
      [0.69, 26.4],
      [0.79, 27],
      [0.9, 31],
      [1, 31],
    ],
    [crossing],
  )
  const box = useRef<HTMLElement>(null)
  const [p, setP] = useState(0)
  useEffect(() => {
    const read = () => {
      const el = box.current
      if (!el) return
      const r = el.getBoundingClientRect()
      setP(Math.round(clamp(-r.top / (r.height - window.innerHeight)) * 2000) / 2000)
    }
    read()
    window.addEventListener('scroll', read, { passive: true })
    window.addEventListener('resize', read)
    return () => {
      window.removeEventListener('scroll', read)
      window.removeEventListener('resize', read)
    }
  }, [])
  const goTo = (pos: number, seconds?: number) => {
    const el = box.current
    if (el) scrollToY(el.offsetTop + pos * (el.offsetHeight - window.innerHeight), seconds)
  }

  const hour = along(track, p, 0)
  const i = clamp(Math.round((hour - START) * 60), 0, night.points.length - 1)
  const at = night.points[i]
  const cut = CUTS.findLast((c) => p >= c.from) ?? CUTS[0]
  const until = CUTS[CUTS.indexOf(cut) + 1]?.from ?? 1
  const k = clamp((p - cut.from) / (until - cut.from))
  const framing = useMemo(() => {
    const b = open && cut === CUTS[CUTS.length - 1] ? UP : cut.b
    return { x: cut.a.x + (b.x - cut.a.x) * k, y: cut.a.y + (b.y - cut.a.y) * k, zoom: cut.a.zoom! + (b.zoom! - cut.a.zoom!) * k }
  }, [cut, k, open])
  const w = shut.told.window
  const early = Math.round((crossing - START) * 60 - 40)
  const bad = `${Math.floor(shut.minutesAbove / 60)} h ${shut.minutesAbove % 60} min`
  const f = demo?.state?.forecast
  const tonight =
    f?.status === 'danger-soon' && f.at
      ? `poisonous by ${clockEn(f.at)}`
      : f?.status === 'danger-now'
        ? 'dangerous right now'
        : f?.status === 'safe' || f?.status === 'clear'
          ? 'safe till morning'
          : undefined

  return (
    <section ref={box} className="relative h-[560vh] lg:h-[680vh]">
      <div className="sticky top-0 isolate flex h-dvh flex-col overflow-hidden bg-night text-cream">
        <Film
          className="-z-10"
          shot={cut.shot}
          framing={framing}
          scrim={cut.side}
          hour={hour}
          index={at.v}
          heater="gas-heater"
          window={open ? 'crack' : 'closed'}
          alarm={!open && p > 0.495 && hour < 29.6}
          up={open && hour > 30.4}
          safe={open}
          preload={PRELOAD}
        />
        <TopBar room={demo} />
        <div className="wrap relative min-h-0 flex-1">
          <div className="relative h-full">
            <Scene p={p} from={0} to={0.11}>
              <h1>
                <span className="title block text-[clamp(4.75rem,10.4vw,9.5rem)] leading-[1.22]! whitespace-nowrap lg:text-[clamp(4.75rem,min(10.4vw,20vh),9.5rem)]">सुबह तक</span>
                <span className="title block text-[clamp(1.5rem,2.4vw,2.25rem)]">Subah Tak: till morning</span>
              </h1>
              <P>
                On winter nights families shut the bedroom and light a gas heater or a coal angithi. The air turns poisonous while they sleep. We tell them at bedtime{' '}
                <strong className="font-semibold text-cream">what time that will happen</strong>, while they can still open a window.
              </P>
              <div className="mt-6 flex flex-wrap items-center gap-3 lg:mt-[min(2rem,3vh)]">
                <button className="btn btn-main" onClick={() => goTo(0.2, 2.4)}>
                  See one night <ArrowDown size={18} className="nudge" />
                </button>
                <a className="btn btn-line max-sm:hidden" href="/plan">
                  Check your own room
                </a>
              </div>
              {tonight && (
                <a href="/family/demo" className="mt-6 link inline-flex items-center gap-2 text-[1.0625rem] max-lg:hidden [@media(max-height:700px)]:hidden">
                  In the demo room tonight: {tonight} <ArrowRight size={17} />
                </a>
              )}
            </Scene>

            <Scene p={p} from={0.14} to={0.31}>
              <Time>9:40 PM, before anyone sleeps</Time>
              {open ? (
                <>
                  <H>The box says: safe till morning.</H>
                  <P>The window is open by the width of a hand. Fresh air leaks in as fast as the heater spoils it, so the curve flattens out below the danger line.</P>
                </>
              ) : (
                <>
                  <H>The box by the bed already knows.</H>
                  <P>
                    From forty minutes of readings it works out that this air will likely turn poisonous{' '}
                    {w ? (
                      <strong className="font-semibold text-cream">
                        between {clockEn(w[0])} and {clockEn(w[1])}
                      </strong>
                    ) : (
                      'tonight'
                    )}
                    . So it says, out loud, in Hindi:
                  </P>
                  <p className="title mt-4 text-[clamp(1.625rem,2.7vw,2.5rem)] leading-[1.35]! lg:mt-[min(1.5rem,2.6vh)] lg:text-[clamp(1.625rem,min(2.7vw,5vh),2.5rem)]">“सोने से पहले खिड़की थोड़ी खोल दीजिए।”</p>
                  <p className="mt-1.5 text-[1.0625rem] text-cream/80">Open the window a little before you sleep.</p>
                </>
              )}
            </Scene>

            <Scene p={p} from={0.34} to={0.48}>
              <Time>Everyone is in bed</Time>
              <H>They sleep. The heater does not.</H>
              <P>
                In an AIIMS New Delhi study, 95% of carbon monoxide deaths came in <Src href="https://pmc.ncbi.nlm.nih.gov/articles/PMC5848400/">the winter months</Src>. One January, angithi smoke in
                closed rooms killed <Src href="https://www.siasat.com/deadly-winter-15-died-in-jan-after-inhaling-angithi-smoke-in-delhi-2967280/">15 people in Delhi</Src>. In Sitapur, a gas heater
                left on overnight killed{' '}
                <Src href="https://www.medboundtimes.com/medbound-blog/family-of-four-dies-by-suffocation-after-leaving-gas-heater-on-overnight-in-up">a family of four</Src>.
              </P>
            </Scene>

            <Scene p={p} from={0.51} to={0.645}>
              <Time>{shut.crossAt ? clockEn(shut.crossAt) : ''}</Time>
              {open ? (
                <>
                  <H>Nothing happens.</H>
                  <P>With the window shut, this is the minute the air turns. With it a little open, the air never gets past {Math.round(ajar.peak)} on a scale where 100 is dangerous.</P>
                </>
              ) : (
                <>
                  <H>Now the air is poisonous.</H>
                  <P>
                    An ordinary alarm would start here, with everyone asleep and already drowsy. Subah Tak said it{' '}
                    <strong className="font-semibold text-cream">
                      {Math.floor(early / 60)} hours {early % 60 ? `${early % 60} minutes ` : ''}ago
                    </strong>
                    .
                  </P>
                </>
              )}
            </Scene>

            <Scene p={p} from={0.675} to={0.8}>
              <Time>{open ? 'All night' : 'If nobody opened the window'}</Time>
              {open ? (
                <>
                  <H>The box keeps listening.</H>
                  <P>A reading every two seconds. If someone shuts the window at 3 AM, the forecast changes with it.</P>
                </>
              ) : (
                <>
                  <H>It does not stop at a beep.</H>
                  <ol className="mt-5 grid gap-3 lg:mt-[min(1.75rem,2.6vh)] lg:gap-[min(1rem,1.6vh)]">
                    {CHAIN.map(([when, what]) => (
                      <li key={when} className="grid grid-cols-[7.5rem_1fr] gap-4 text-[1rem] leading-snug sm:text-[1.125rem]">
                        <span className="text-ember">{when}</span>
                        <span className="text-cream/90">{what}</span>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </Scene>

            <Scene p={p} from={0.885} to={1}>
              <Time>7:00 AM</Time>
              {open ? (
                <>
                  <H>The bed is empty. The chappals are gone.</H>
                  <P>Everyone woke up. Same room, same heater, same cold night. One window, open by the width of a hand.</P>
                  <div className="mt-6 flex flex-wrap gap-3 lg:mt-8">
                    <a className="btn btn-main" href="/plan">
                      Now check your own room <ArrowRight size={18} />
                    </a>
                  </div>
                </>
              ) : (
                <>
                  <H>Nobody has come for their chappals.</H>
                  <P>The sun is up and the air is still poison: {bad} above the danger line, with three people breathing it. Now the same night with the window open by the width of a hand.</P>
                  <div className="mt-6 flex flex-wrap gap-3 lg:mt-8">
                    <button
                      className="btn btn-main"
                      onClick={() => {
                        setOpen(true)
                        goTo(0.2, 4)
                      }}
                    >
                      Open the window and run it again
                    </button>
                  </div>
                </>
              )}
              <p className="mt-5 text-[0.9375rem] text-cream/70">This is a simulated night, from the same room model as the demo.</p>
            </Scene>
          </div>
        </div>

        <div className="wrap relative flex items-end gap-x-2 gap-y-3 pb-4 lg:gap-x-8 max-lg:flex-wrap lg:pb-6">
          <div className="shrink-0 lg:w-[8.5rem] lg:pb-5">
            <p className="title tnum text-[1.625rem] leading-none whitespace-nowrap lg:text-[2rem]">{clockEn(at.t)}</p>
            <p className="tnum mt-1.5 text-[0.9375rem] leading-tight whitespace-nowrap text-cream/85">
              Air {Math.round(at.v)}
              {at.v >= 100 ? ', poisonous' : at.v >= 60 ? ', getting bad' : ', fine'}
            </p>
          </div>
          <div className="flex shrink-0 gap-1 rounded-[10px] bg-cream/12 p-1 backdrop-blur-md max-lg:ml-auto lg:order-last lg:mb-6" role="group" aria-label="Window">
            {(
              [
                [false, 'Window shut'],
                [true, 'A little open'],
              ] as const
            ).map(([v, text]) => (
              <button
                key={text}
                onClick={() => setOpen(v)}
                aria-pressed={open === v}
                className={clsx('min-h-10 rounded-[7px] px-2.5 text-[0.875rem] font-semibold whitespace-nowrap transition-colors sm:px-4 sm:text-[0.9375rem]', open === v ? 'bg-cream text-[#14161d]' : 'hover:bg-cream/10')}
              >
                {text}
              </button>
            ))}
          </div>
          <div className="flex min-w-0 max-lg:w-full lg:flex-1">
            <Ruler night={night} i={i} onPick={(hr) => goTo(along(track, hr, 1), 0.8)} />
          </div>
        </div>
      </div>
    </section>
  )
}
