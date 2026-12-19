// The home page is the instrument: the demo room live on the first screen, everything it does one scroll below,
// then the other pages, what to do if someone is already unwell, and the questions people ask.
import { ArrowRight, Box, Map, MessagesSquare, Network, Phone, PlayCircle, ShieldAlert, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Dashboard } from '../Dashboard.tsx'
import { Foot, Panel, Reveal, Tag } from '../kit.tsx'
import { useRoom } from '../live.ts'
import { Header } from '../TopBar.tsx'
import { Tour, type TourStep } from '../Tour.tsx'

const PAGES: [string, string, string, LucideIcon][] = [
  ['/night', 'Play a night', 'Four whole nights in about a minute each: the warning heard, ignored, a Wi-Fi cut, a safe room. Same code as the cloud.', PlayCircle],
  ['/street', 'Neighbourhood', 'Sixteen homes on one winter night. How many cross the line without Subah Tak, and with it.', Map],
  ['/plan', 'Plan tonight', 'Describe your own room and heater and watch the whole night before it happens, then try the fixes.', SlidersHorizontal],
  ['/system', 'How it works', 'Every reading from the demo room moving through IoT Core, Lambda, EventBridge, Step Functions and Polly.', Network],
  ['/box', 'The box', 'The sensors, the wiring, what the screen says, and how it protects the room when the internet is down.', Box],
  ['/safety', 'Safety', 'What to do if someone feels unwell, in Hindi and English, ready to print or send to the family group.', ShieldAlert],
]

const FIRST: [string, string][] = [
  ['Open everything', 'Doors and windows, wide. Heater off, LPG regulator closed.'],
  ['Get everyone outside', 'Into fresh air, even if they say they are fine. Confusion is a symptom.'],
  ['Call for help', 'If anyone will not wake up or is breathing badly: 108 or 112.'],
]

const QUESTIONS: [string, string][] = [
  ['Is this a carbon monoxide alarm?', 'No. It estimates how much combustion gas and smoke have built up, using low-cost sensors. It does not measure carbon monoxide and it is not certified. If you can buy a certified CO alarm, buy one and use both.'],
  ['Then why not just use an alarm?', 'An alarm starts when the air is already bad, and by then people can be too drowsy to get up. Subah Tak speaks at bedtime, while opening a window is still easy.'],
  ['How can it know about 1 AM?', 'A closed room fills along a curve, fast at first and then slower as it leaks. The box fits that curve to the first readings of the evening and reads off when it meets the danger line.'],
  ['Does AI decide if a room is safe?', 'Never. Fixed rules make every safety decision. A language model may only reword one sentence, and its answer is thrown away unless the time and the instruction survive.'],
  ['What if the internet goes down?', 'The box keeps its own danger line. If the air crosses it, it switches the exhaust fan on and shows a warning on its screen, with or without the cloud.'],
  ['Is this built on an earlier project?', 'The sensor kit comes from our earlier project, BreatheIQ, and the README says so. The forecast, the bedtime flow, the alert chain and this site were built for Winter Hacks.'],
]

const TOUR: TourStep[] = [
  {
    target: 'gauge',
    title: 'A bedroom with a gas heater, live',
    service: 'IoT Core',
    text: 'A simulated bedroom plays a winter night at 20× speed and sends its readings into the real AWS pipeline, exactly like a box on a wall. 100 on the dial is the danger line.',
  },
  { target: 'forecast', title: 'When the air will turn poisonous', service: 'Lambda', text: 'Every reading re-fits how the room is filling and says when it will cross the line, as a window of times. This is the warning people get at bedtime.' },
  { target: 'controls', title: 'Change the room yourself', text: 'Open the window or switch the heater off. Everyone watching sees it, and the forecast bends within a minute on the room’s clock.' },
  { target: 'voice', title: 'Said in Hindi, by the bed', service: 'Polly', text: 'Amazon Polly speaks the warning on an old phone kept by the bed, while opening a window is still easy. Press play.' },
  { target: 'chart', title: 'Tonight on one chart', service: 'DynamoDB', text: 'Measured air in orange, the fitted forecast dashed, the danger zone in red.' },
  { target: 'chain', title: 'If nobody acts on the warning', service: 'Step Functions', text: 'The room, then the family, then a neighbour, then everyone, until someone answers and the air is clean. One tap stops it.' },
  { target: 'telegram', title: 'What the family gets', service: 'Telegram', text: 'A Hindi voice note and one button. A daughter in Bengaluru can wake her mother in Bareilly.' },
  { target: 'aws', title: 'AWS, as it happens', text: 'Each line is something AWS just did with this room. The How it works page draws it on the full map.' },
  { target: 'report', title: 'The morning report', text: 'The night in one sentence and one chart, ready to send to the family group.' },
  {
    title: 'Now watch a whole night',
    text: (
      <>
        <a href="/night" className="link text-ink">
          Play a night
        </a>{' '}
        shows four nights in about a minute each, including the alarm and the family alert. The{' '}
        <a href="/street" className="link text-ink">
          Neighbourhood
        </a>{' '}
        shows what it does for sixteen homes.
      </>
    ),
  },
]

export function Home() {
  const live = useRoom('demo')
  const [tour, setTour] = useState(false)
  return (
    <div className="min-h-dvh">
      <Header room={live.room} onTour={() => setTour(true)} />
      <main className="wrap">
        <Dashboard live={live} />

        <Reveal className="grid gap-4 pt-10 pb-4 md:grid-cols-2 lg:grid-cols-3">
          {PAGES.map(([href, name, text, Icon]) => (
            <a key={href} href={href} className="panel group flex gap-4 p-5 transition hover:border-line-strong hover:bg-surface-2">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] bg-ember/12 text-ember">
                <Icon size={20} />
              </span>
              <span className="min-w-0">
                <span className="flex items-center justify-between text-[1.125rem] font-bold">
                  {name} <ArrowRight size={17} className="text-muted transition group-hover:translate-x-1 group-hover:text-ink" />
                </span>
                <span className="mt-1 block text-[0.9375rem] leading-snug text-muted">{text}</span>
              </span>
            </a>
          ))}
        </Reveal>

        <Reveal className="grid gap-4 py-4 lg:grid-cols-12">
          <section className="panel flex flex-col justify-between gap-6 p-6 lg:col-span-5">
            <div>
              <p className="mono text-ember">Why it exists</p>
              <p className="title mt-3 text-[clamp(1.75rem,2.6vw,2.5rem)]">Alarms ring when the air is already bad. By then people are too drowsy to get up.</p>
              <p className="mt-4 leading-relaxed text-muted">
                Every winter in North India families warm closed bedrooms with an LPG heater or a coal angithi, often because the power goes out at night. The room fills with gas nobody can
                see or smell. An AIIMS New Delhi study found 95% of fatal carbon monoxide cases happen in winter.
              </p>
            </div>
            <p className="text-[1.0625rem] font-semibold">Subah Tak speaks at bedtime, while opening a window is still easy.</p>
          </section>
          <section className="panel p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="mono text-bad">If someone feels unwell right now</p>
              <Tag tone="danger">Act first, read later</Tag>
            </div>
            <ol className="mt-4 grid gap-3 sm:grid-cols-3">
              {FIRST.map(([t, d], k) => (
                <li key={t} className="tile p-4">
                  <p className="tnum font-mono text-[1.5rem] font-medium text-bad">{k + 1}</p>
                  <p className="mt-1 font-bold">{t}</p>
                  <p className="mt-1 text-[0.9375rem] leading-snug text-muted">{d}</p>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="tel:112" className="btn bg-danger text-white hover:brightness-110">
                <Phone size={16} /> Call 112
              </a>
              <a href="tel:108" className="btn btn-line">
                <Phone size={16} /> Ambulance 108
              </a>
              <a href="/safety" className="btn btn-line">
                Full safety guide <ArrowRight size={16} />
              </a>
            </div>
          </section>
        </Reveal>

        <Reveal className="py-4">
          <Panel label="Questions people ask" right={<MessagesSquare size={16} className="text-faint" />}>
            <dl className="grid gap-x-8 gap-y-6 md:grid-cols-2 lg:grid-cols-3">
              {QUESTIONS.map(([q, a]) => (
                <div key={q}>
                  <dt className="text-[1.0625rem] font-bold">{q}</dt>
                  <dd className="mt-1.5 text-[0.9375rem] leading-relaxed text-muted">{a}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        </Reveal>
      </main>
      <Foot />
      <Tour steps={TOUR} open={tour} onClose={() => setTour(false)} />
    </div>
  )
}
