// The overview. First the night itself (Story), then what is left to know in daylight: the pages to open, how a
// reading travels, what to do if someone is already unwell, and the questions people ask.
import { ArrowRight, Phone } from 'lucide-react'
import type { ReactNode } from 'react'
import { get, usePoll, type RoomView } from '../api.ts'
import { BenchArt, HeaterArt, HoseArt, MatchArt, Matchbox, MorningArt, PhoneArt, WindowArt } from '../Art.tsx'
import { Foot } from '../kit.tsx'
import { Story } from '../Story.tsx'

const BOXES: { href: string; name: string; hi: string; field: string; art: ReactNode; text: string }[] = [
  { href: '/family/demo', name: 'Live room', hi: 'अभी', field: '#3a1d72', art: <WindowArt />, text: 'What a daughter in another city would keep open: the air now, where it is heading, how long is left.' },
  { href: '/plan', name: 'Plan tonight', hi: 'आज रात', field: '#8f1220', art: <HeaterArt />, text: 'Describe your own room and heater and watch the whole night before it happens. Then try the five fixes.' },
  { href: '/system', name: 'How it runs', hi: 'कैसे', field: '#0a4d47', art: <HoseArt />, text: 'The AWS pipeline as a live map. Every reading from the demo room runs along it as it arrives.' },
  { href: '/safety', name: 'Safety', hi: 'सुरक्षा', field: '#c4202f', art: <MorningArt />, text: 'What to do if someone feels unwell, and three myths that cost lives. In Hindi and English, ready to print.' },
  { href: '/room/demo', name: 'Room phone', hi: 'आवाज़', field: '#a52f57', art: <PhoneArt />, text: 'An old phone by the bed becomes the voice of the room. Open it on yours and turn the sound on.' },
  { href: '/family/demo#validation', name: 'Test bench', hi: 'परख', field: '#a0440e', art: <BenchArt />, text: 'Each sealed-box run puts the bedtime forecast next to the time the air really crossed the line.' },
]

const HOSE: { name: string; text: string }[] = [
  { name: 'The box', text: 'Smoke, gas and dust sensors on an Arduino Mega. A reading every two seconds.' },
  { name: 'IoT Core', text: 'Lets in only boxes with their own certificate.' },
  { name: 'Lambda', text: 'Scores the air, fits the curve, keeps it in DynamoDB.' },
  { name: 'EventBridge', text: 'Announces a change once: this room will turn dangerous.' },
  { name: 'Step Functions', text: 'Runs the alert chain and waits for a person to answer.' },
  { name: 'Polly', text: 'Says it in Hindi on the phone in the room.' },
]
// where each clamp sits on the hose, in pixels from the top
const DIP = [70, 168, 70, 168, 70, 168]
const HOSE_PATH = 'M-20 120C40 120 40 70 100 70S240 168 300 168 440 70 500 70 640 168 700 168 840 70 900 70 1040 168 1100 168 1160 120 1220 120'
const HOSE_INKS: { stroke: string; width: number; dy: number; flow?: boolean }[] = [
  { stroke: '#0a4d47', width: 26, dy: 9 },
  { stroke: '#c4202f', width: 24, dy: 0 },
  { stroke: '#f08a9a', width: 4, dy: -6 },
  { stroke: '#ffd98a', width: 9, dy: 0, flow: true },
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

const BIG = 'title text-[clamp(2.5rem,5.4vw,4.75rem)]'

export function Home() {
  const { data: demo } = usePoll(() => get<RoomView>('/rooms/demo'), 4000)
  return (
    <div>
      <Story demo={demo} />

      {/* the sun is up: marigold light, edge to edge */}
      <section className="relative isolate overflow-hidden bg-[#ffe6b4] text-night">
        <MatchArt className="absolute top-14 right-[-60px] -z-10 w-[620px] max-lg:hidden" />
        <div className="wrap pt-20 pb-24 lg:pt-28 lg:pb-32">
          <h2 className="title max-w-[16ch] text-[clamp(2.5rem,6vw,5.25rem)]">It all starts with a match.</h2>
          <p className="mt-5 max-w-[50ch] text-[1.1875rem] leading-relaxed">Six boxes, all live. No sign-in, nothing to install.</p>
          <div className="mt-12 grid gap-x-10 gap-y-14 sm:grid-cols-2 lg:mt-16 lg:grid-cols-3">
            {BOXES.map((b) => (
              <Matchbox key={b.name} {...b}>
                {b.text}
              </Matchbox>
            ))}
          </div>
        </div>
      </section>

      {/* the heater's own red hose, carrying readings */}
      <section className="overflow-hidden bg-[#0f6b63] pt-20 pb-24 text-cream lg:pt-28 lg:pb-32">
        <div className="wrap grid items-end gap-6 lg:grid-cols-[1.2fr_1fr]">
          <h2 className={BIG}>From the heater to a voice in the room</h2>
          <div>
            <p className="max-w-[46ch] text-[1.125rem] leading-relaxed">
              One box by the bed, the rest on AWS, put up with a single CDK command. The demo room goes through exactly the same pipe as the real box.
            </p>
            <a href="/system" className="btn btn-sun mt-6">
              Watch it live <ArrowRight size={18} />
            </a>
          </div>
        </div>

        <div className="relative mt-14 hidden lg:block">
          <svg viewBox="0 0 1200 240" preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-[240px] w-full" fill="none" aria-hidden>
            {HOSE_INKS.map((k) => (
              <path key={k.stroke} className={k.flow ? 'hose-flow' : undefined} transform={`translate(0 ${k.dy})`} d={HOSE_PATH} stroke={k.stroke} strokeWidth={k.width} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <ol className="relative grid grid-cols-6">
            {HOSE.map((s, k) => (
              <li key={s.name} className="relative px-4 text-center" style={{ paddingTop: DIP[k] + 46 }}>
                <span className="absolute left-1/2 h-12 w-7 -translate-x-1/2 -translate-y-1/2 rounded-md bg-gradient-to-b from-[#fff8ea] via-[#e9d6b6] to-[#b79b70]" style={{ top: DIP[k] }} aria-hidden />
                <h3 className="title text-[1.5rem]">{s.name}</h3>
                <p className="mx-auto mt-2 max-w-[24ch] text-[1rem] leading-snug text-[#d3efe9]">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
        <ol className="wrap mt-12 grid gap-10 lg:hidden">
          {HOSE.map((s, k) => (
            <li key={s.name} className="relative pl-14">
              <span className="absolute top-0 left-3 w-4 rounded-full bg-[#c4202f]" style={{ bottom: k === HOSE.length - 1 ? 0 : '-2.75rem' }} aria-hidden />
              <span className="absolute top-2 left-1 h-5 w-8 rounded bg-[#f3e2c4]" aria-hidden />
              <h3 className="title text-[1.5rem]">{s.name}</h3>
              <p className="mt-1 text-[1.0625rem] leading-snug text-[#d3efe9]">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-[#c4202f] text-white">
        <div className="wrap grid gap-12 py-20 lg:grid-cols-[1fr_1.15fr] lg:gap-20 lg:py-28">
          <div>
            <h2 className={BIG}>Dizzy near a heater? Get out first.</h2>
            <p className="mt-5 max-w-[44ch] text-[1.1875rem] leading-relaxed">A headache, dizziness or odd sleepiness near a flame can be carbon monoxide. It has no smell, and it does not pass on its own.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              {['112', '108'].map((n) => (
                <a key={n} href={`tel:${n}`} className="title tnum inline-flex items-center gap-3 rounded-2xl bg-white px-6 py-3 text-[2.5rem] leading-none text-[#c4202f] transition-colors hover:bg-[#ffe6b4]">
                  <Phone size={26} /> {n}
                </a>
              ))}
            </div>
          </div>
          <div className="grid content-center gap-8">
            <ol className="grid gap-8">
              {FIRST.map(([t, d]) => (
                <li key={t}>
                  <h3 className="title text-[1.875rem]">{t}</h3>
                  <p className="mt-1.5 max-w-[44ch] text-[1.125rem] leading-relaxed">{d}</p>
                </li>
              ))}
            </ol>
            <a href="/safety" className="inline-flex items-center gap-2 text-[1.125rem] font-bold underline decoration-2 underline-offset-6 hover:text-sun">
              The full guide, in Hindi and English <ArrowRight size={18} />
            </a>
          </div>
        </div>
      </section>

      <section className="bg-bg">
        <div className="wrap py-20 lg:py-28">
          <h2 className={BIG}>Fair questions</h2>
          <div className="mt-12 grid gap-x-16 gap-y-12 md:grid-cols-2 lg:mt-16">
            {QUESTIONS.map(([q, a]) => (
              <div key={q}>
                <h3 className="title text-[1.625rem]">{q}</h3>
                <p className="mt-3 max-w-[52ch] leading-relaxed text-muted">{a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <Foot />
    </div>
  )
}
