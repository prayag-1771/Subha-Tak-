// The overview. First the night itself (Story), then what is left to know in daylight: the pages to open, how a
// reading travels, what to do if someone is already unwell, and the questions people ask.
import clsx from 'clsx'
import { useEffect } from 'react'
import { ArrowRight, ArrowUpRight, Phone } from 'lucide-react'
import { clockEn } from '../../../core/src/index.ts'
import { get, usePoll, type RoomView } from '../api.ts'
import { Foot, Reveal } from '../kit.tsx'
import { Story } from '../Story.tsx'

const DOORS: { href: string; name: string; photo: string; at?: string; span: string; text: string }[] = [
  { href: '/family/demo', name: 'Live room', photo: 'live', at: '40% 100%', span: 'lg:col-span-7 lg:row-span-2', text: 'What a daughter in another city would keep open: the air now, where it is heading, how long is left.' },
  { href: '/plan', name: 'Plan tonight', photo: 'coal', at: '60% 100%', span: 'lg:col-span-5', text: 'Set up your own room and heater, watch the whole night before it happens, then try the fixes.' },
  { href: '/system', name: 'How it runs', photo: 'box', at: '60% 90%', span: 'lg:col-span-5', text: 'Every reading from the demo room, moving through AWS as it arrives.' },
  { href: '/room/demo', name: 'Room phone', photo: 'alarm', at: '50% 85%', span: 'lg:col-span-4', text: 'An old phone by the bed becomes the voice of the room. Open it on yours.' },
  { href: '/safety', name: 'Safety', photo: 'window', at: '50% 30%', span: 'lg:col-span-4', text: 'What to do if someone feels unwell. In Hindi and English, ready to print.' },
  { href: '/family/demo#validation', name: 'Test bench', photo: 'morning-floor', at: '40% 60%', span: 'lg:col-span-4', text: 'Each sealed-box run puts the forecast next to the time the air really crossed the line.' },
]

const PATH: [string, string][] = [
  ['The box', 'Smoke, gas and dust sensors on an Arduino Mega. A reading every two seconds.'],
  ['IoT Core', 'Lets in only boxes with their own certificate.'],
  ['Lambda', 'Scores the air, fits the curve, keeps it in DynamoDB.'],
  ['EventBridge', 'Announces a change once: this room will turn dangerous.'],
  ['Step Functions', 'Runs the alert chain and waits for a person to answer.'],
  ['Polly', 'Says it in Hindi on the phone in the room.'],
]

const FIRST: [string, string][] = [
  ['Open everything', 'Doors and windows, wide. Heater off, LPG regulator closed.'],
  ['Get everyone outside', 'Into fresh air, even if they say they are fine. Confusion is a symptom.'],
  ['Call for help', 'If anyone will not wake up or is breathing badly.'],
]

const QUESTIONS: [string, string][] = [
  [
    'Is this a carbon monoxide alarm?',
    'No. It estimates how much combustion gas and smoke have built up, using low-cost sensors. It does not measure carbon monoxide and it is not certified. If you can buy a certified CO alarm, buy one and use both.',
  ],
  ['Then why not just use an alarm?', 'An alarm starts when the air is already bad, and by then people can be too drowsy to get up. Subah Tak speaks at bedtime, while opening a window is still easy.'],
  [
    'How can it know about 1 AM?',
    'A closed room fills along a curve, fast at first and then slower as it leaks. The box fits that curve to the first readings of the evening and reads off when it meets the danger line.',
  ],
  ['Does AI decide if a room is safe?', 'Never. Fixed rules make every safety decision. A language model may only reword one sentence, and its answer is thrown away unless the time and the instruction survive.'],
  ['Do you test with a real heater indoors?', 'No. We use incense smoke in a sealed box, and the box only ever switches a fan.'],
  [
    'Is this built on an earlier project?',
    'The sensor kit comes from our earlier project, BreatheIQ, and the README says so. The forecast, the bedtime flow, the alert chain and this site were built for Winter Hacks.',
  ],
]

const BIG = 'title text-[clamp(2.5rem,4.8vw,4.5rem)]'

function now(demo?: RoomView): string | undefined {
  const f = demo?.state?.forecast
  if (!demo?.state || !f) return undefined
  const clock = clockEn(demo.state.t)
  if (f.status === 'danger-soon' && f.at) return `${clock} in the demo room. Poisonous by ${clockEn(f.at)}.`
  if (f.status === 'danger-now') return `${clock} in the demo room. The alarm is sounding.`
  if (f.status === 'safe' || f.status === 'clear') return `${clock} in the demo room. Safe till morning.`
  return `${clock} in the demo room. Still learning how it breathes.`
}

// The photographs below the story cost a few hundred milliseconds to decode the first time they are drawn, which
// lands as one hitch just as the story ends. Decoding them while the visitor is still reading the night spreads it out.
const held: HTMLImageElement[] = []
function warm() {
  if (held.length) return
  const names = [...DOORS.map((d) => d.photo), 'razai']
  const next = () => {
    const name = names.shift()
    if (!name) return
    const img = new Image()
    img.src = `/film/${name}.webp`
    held.push(img)
    img.decode().catch(() => {}).finally(() => setTimeout(next, 120))
  }
  next()
}

export function Home() {
  const { data: demo } = usePoll(() => get<RoomView>('/rooms/demo'), 4000)
  const live = now(demo)
  useEffect(() => {
    const id = setTimeout(() => (window.requestIdleCallback ?? setTimeout)(warm), 2500)
    return () => clearTimeout(id)
  }, [])
  return (
    <div>
      <Story demo={demo} />

      {/* the limewashed half of the wall, in daylight */}
      <section className="day">
        <div className="wrap pt-20 pb-20 lg:pt-28 lg:pb-28">
          <Reveal className="flex flex-wrap items-end justify-between gap-x-16 gap-y-5">
            <h2 className={clsx(BIG, 'max-w-[15ch]')}>That night is running right now.</h2>
            <p className="max-w-[40ch] text-[1.125rem] leading-relaxed text-muted">A demo room lives through it again and again on AWS. Open any part of it. No sign-in, nothing to install.</p>
          </Reveal>
          <div className="mt-12 grid auto-rows-[260px] gap-3 sm:grid-cols-2 lg:mt-14 lg:grid-cols-12 lg:gap-4">
            {DOORS.map((d, k) => (
              <Reveal key={d.name} delay={(k % 3) * 0.06} className={clsx('h-full max-lg:first:sm:col-span-2', d.span)}>
                <a href={d.href} className="group relative isolate flex h-full flex-col justify-end overflow-hidden rounded-[14px] bg-night p-6 text-cream">
                  <img
                    src={`/film/${d.photo}.webp`}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 -z-10 h-full w-full object-cover transition-transform duration-[1200ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] group-hover:scale-[1.045]"
                    style={{ objectPosition: d.at }}
                  />
                  <div className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(11,12,17,0.92)_0%,rgba(11,12,17,0.6)_30%,transparent_65%)]" />
                  <h3 className={clsx('title flex items-center gap-2', k === 0 ? 'text-[2.25rem] lg:text-[3rem]' : 'text-[1.75rem]')}>
                    {d.name}
                    <ArrowUpRight size={k === 0 ? 30 : 22} className="opacity-60 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                  </h3>
                  <p className={clsx('mt-1 max-w-[46ch] leading-snug text-cream/85', k === 0 && 'text-[1.125rem]')}>{d.text}</p>
                  {k === 0 && live && <p className="tnum mt-3 text-[1rem] text-[#ff9a4d]">{live}</p>}
                </a>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* the painted half, under the red line */}
      <section className="border-t-[6px] border-razai bg-wall text-cream">
        <div className="wrap pt-20 pb-20 lg:pt-28 lg:pb-28">
          <Reveal className="flex flex-wrap items-end justify-between gap-x-16 gap-y-5">
            <h2 className={clsx(BIG, 'max-w-[16ch]')}>From a heater to a voice in the room</h2>
            <div className="max-w-[44ch]">
              <p className="text-[1.125rem] leading-relaxed text-cream/85">One box by the bed, the rest on AWS, put up with a single CDK command. The demo room goes through exactly the same steps as the real box.</p>
              <a href="/system" className="link mt-4 inline-flex items-center gap-2 text-[1.0625rem]">
                Watch readings arrive <ArrowRight size={17} />
              </a>
            </div>
          </Reveal>
          <Reveal className="mt-14 lg:mt-20">
            <ol className="grid gap-y-9 lg:grid-cols-6 lg:gap-x-8">
              {PATH.map(([name, text], k) => (
                <li key={name} className="relative max-lg:pl-8 lg:pt-9">
                  <span className={clsx('absolute bg-cream/35 max-lg:top-3 max-lg:left-[5px] max-lg:w-px lg:top-[5px] lg:left-0 lg:h-px', k === PATH.length - 1 ? 'hidden' : 'max-lg:-bottom-12 lg:-right-8')} aria-hidden />
                  <span className="absolute top-[7px] left-0 h-[11px] w-[11px] rounded-full bg-[#ff9a4d] lg:top-0" aria-hidden />
                  <h3 className="title text-[1.625rem]">{name}</h3>
                  <p className="mt-2 text-[1.0625rem] leading-snug text-cream/80">{text}</p>
                </li>
              ))}
            </ol>
          </Reveal>
        </div>
      </section>

      {/* the razai, pulled back */}
      <section className="relative isolate overflow-hidden bg-[#4d0d11] text-cream">
        <img src="/film/razai.webp" alt="" loading="lazy" decoding="async" className="absolute inset-0 -z-10 h-full w-full object-cover" />
        <div className="absolute inset-0 -z-10 bg-[#3a080c]/72" />
        <div className="wrap grid gap-12 py-20 lg:grid-cols-[1fr_1fr] lg:gap-20 lg:py-28">
          <Reveal>
            <h2 className={BIG}>Dizzy near a heater? Get out first.</h2>
            <p className="mt-5 max-w-[44ch] text-[1.1875rem] leading-relaxed">A headache, dizziness or odd sleepiness near a flame can be carbon monoxide. It has no smell, and it does not pass on its own.</p>
            <div className="mt-9 flex flex-wrap gap-3">
              {[
                ['112', 'Emergency'],
                ['108', 'Ambulance'],
              ].map(([n, what]) => (
                <a key={n} href={`tel:${n}`} className="inline-flex items-center gap-4 rounded-[12px] bg-cream px-5 py-3.5 text-[#5f1216] transition-colors hover:bg-white">
                  <Phone size={22} />
                  <span className="title tnum text-[2.25rem] leading-none">{n}</span>
                  <span className="text-[1rem]">{what}</span>
                </a>
              ))}
            </div>
          </Reveal>
          <Reveal delay={0.08} className="self-center">
            <ol>
              {FIRST.map(([t, d]) => (
                <li key={t} className="border-t border-cream/25 py-5 first:border-t-0 first:pt-0">
                  <h3 className="title text-[1.75rem]">{t}</h3>
                  <p className="mt-1 max-w-[44ch] text-[1.125rem] leading-relaxed text-cream/90">{d}</p>
                </li>
              ))}
            </ol>
            <a href="/safety" className="link mt-3 inline-flex items-center gap-2 text-[1.0625rem]">
              The full guide, in Hindi and English <ArrowRight size={17} />
            </a>
          </Reveal>
        </div>
      </section>

      <section className="day">
        <div className="wrap grid gap-x-16 gap-y-12 py-20 lg:grid-cols-[1fr_2fr] lg:py-28">
          <Reveal>
            <h2 className={clsx(BIG, 'lg:sticky lg:top-16')}>Fair questions</h2>
          </Reveal>
          <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
            {QUESTIONS.map(([q, a]) => (
              <Reveal key={q} className="border-t border-line-strong pt-5">
                <h3 className="title text-[1.5rem]">{q}</h3>
                <p className="mt-2.5 leading-relaxed text-muted">{a}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>
      <Foot />
    </div>
  )
}
