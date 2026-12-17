import type { ReactNode } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { get, usePoll, type RoomView } from '../api.ts'
import { ArrowRight, Bell, Chip, Cloud, Moon, Phone, Users, WindowOpen } from '../icons.tsx'
import { NightRing, nightBounds } from '../NightRing.tsx'
import { STATUS } from '../ui.tsx'

const FACTS = [
  { big: '95%', text: 'of fatal carbon monoxide cases in an AIIMS New Delhi study happened in winter', href: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5848400/' },
  { big: '15', text: 'people died from angithi smoke in closed rooms in Delhi in a single January', href: 'https://www.siasat.com/deadly-winter-15-died-in-jan-after-inhaling-angithi-smoke-in-delhi-2967280/' },
  { big: '4', text: 'members of one family in Sitapur, UP, died with a gas heater left on overnight', href: 'https://www.medboundtimes.com/medbound-blog/family-of-four-dies-by-suffocation-after-leaving-gas-heater-on-overnight-in-up' },
]

const STEPS: [ReactNode, string, string, string][] = [
  [<Moon width={22} height={22} />, '10 PM · bedtime', 'It forecasts the night', 'The box learns how fast the closed room is filling and how fast it breathes, and works out when the air will cross the danger line.'],
  [<WindowOpen width={22} height={22} />, 'Before sleep', 'It says so, in Hindi', '“The air could turn poisonous by about 1:30 AM. Open the window a little, or take the heater out.” The family hears it too.'],
  [<Bell width={22} height={22} />, 'If ignored', 'It does not stop at a beep', 'Alarm in the room, exhaust fan on, then family and a neighbour on Telegram, until someone responds and the air is clean.'],
]

const PIPE: [ReactNode, string, string][] = [
  [<Chip width={18} height={18} />, 'Sensor box', 'smoke, gas, air, temperature'],
  [<Cloud width={18} height={18} />, 'AWS IoT Core', 'MQTT over TLS, a certificate per box'],
  [<Cloud width={18} height={18} />, 'AWS Lambda', 'Smoke-Gas Index and the forecast'],
  [<Cloud width={18} height={18} />, 'Amazon EventBridge', 'warning · safe · danger'],
  [<Cloud width={18} height={18} />, 'AWS Step Functions', 'bedtime flow and night alert chain'],
  [<Users width={18} height={18} />, 'Amazon Polly · Telegram', 'Hindi voice, family, neighbour'],
]

function PhonePreview({ demo }: { demo?: RoomView }) {
  const now = demo?.state?.t ?? Date.now()
  const f = demo?.state?.forecast
  const [start, end] = nightBounds(now, demo?.sim?.nightStartedAt)
  const status = f?.status ?? 'learning'
  return (
    <a href="/room/demo" className="group block">
      <div className="mx-auto w-[300px] rounded-[2.6rem] bg-gradient-to-b from-white/15 to-white/5 p-2.5 shadow-2xl shadow-black/60">
        <div className="sky overflow-hidden rounded-[2.1rem] px-5 pt-6 pb-7">
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="display text-sm text-cream">Subah Tak</span>
            <span className="tabular rounded-full bg-white/[0.07] px-2 py-0.5 text-cream">{demo?.state ? clockEn(now) : '—'}</span>
          </div>
          <div className="mt-4">
            <NightRing start={start} end={end} now={now} forecast={f} size={230}>
              {status === 'danger-soon' && f?.at ? (
                <>
                  <span className="text-[10px] tracking-widest text-danger uppercase">danger at</span>
                  <span className="display tabular text-4xl leading-none text-cream">{clockEn(f.at).replace(/ (AM|PM)$/, '')}</span>
                </>
              ) : status === 'safe' || status === 'clear' ? (
                <span className="hindi text-xl leading-tight text-safe">सुबह तक सुरक्षित</span>
              ) : status === 'danger-now' ? (
                <span className="hindi text-3xl text-danger">अभी</span>
              ) : (
                <span className="hindi text-base text-cream">कमरे को समझ रहे हैं</span>
              )}
            </NightRing>
          </div>
          <p className="hindi mt-3 text-center text-[1.05rem] leading-snug text-cream">
            {status === 'danger-soon' && f?.at
              ? `हवा आज लगभग ${clockHi(f.at)} तक ज़हरीली हो सकती है`
              : status === 'safe' || status === 'clear'
                ? 'आज रात यह कमरा सुबह तक सुरक्षित है'
                : status === 'danger-now'
                  ? 'जागिए! खिड़की खोलिए'
                  : 'कमरा कितनी तेज़ी से भर रहा है, यह देख रहे हैं'}
          </p>
          {status === 'danger-soon' && (
            <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-white/[0.06] px-3 py-2">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-sunrise/15 text-sunrise">
                <WindowOpen width={16} height={16} />
              </span>
              <span className="hindi text-sm text-cream">खिड़की थोड़ी खोल दीजिए</span>
            </div>
          )}
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-muted group-hover:text-cream">
        <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${STATUS[status].dot}`} />
        Live demo room on AWS · a winter night at {demo?.sim?.speed ?? 20}× · tap to open
      </p>
    </a>
  )
}

export function Home() {
  const { data: demo } = usePoll(() => get<RoomView>('/rooms/demo'), 4000)
  return (
    <main className="sky min-h-dvh">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <nav className="flex items-center justify-between py-6">
          <span className="display text-xl text-cream">
            Subah Tak <span className="hindi text-base text-muted">सुबह तक</span>
          </span>
          <div className="flex items-center gap-1 text-sm">
            <a href="/family/demo" className="rounded-full px-3 py-1.5 text-muted hover:text-cream">
              Family view
            </a>
            <a href="https://github.com/prayag-1771/Subha-Tak-" className="rounded-full px-3 py-1.5 text-muted hover:text-cream">
              Code
            </a>
          </div>
        </nav>

        <header className="grid items-center gap-12 py-8 lg:grid-cols-[1.15fr_1fr] lg:py-14">
          <div className="space-y-6">
            <p className="eyebrow">For homes warmed by gas heaters and angithis</p>
            <h1 className="display text-5xl leading-[1.05] text-cream sm:text-6xl">
              A weather forecast for your bedroom <em className="text-sun">tonight</em>.
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-muted">
              When the power goes out on winter nights, families heat closed bedrooms with an LPG heater or a coal angithi. The room slowly fills with gas no one can see
              or smell, and alarms only sound once people are too drowsy to get up. <span className="text-cream">Subah Tak warns them before they sleep</span>, so the
              whole family makes it to morning.
            </p>
            <div className="flex flex-wrap gap-3">
              <a href="/room/demo" className="inline-flex items-center gap-2 rounded-full bg-sunrise px-6 py-3 font-medium text-night shadow-lg shadow-sunrise/25">
                <Phone width={18} height={18} /> Open the room's phone
              </a>
              <a href="/family/demo" className="inline-flex items-center gap-2 rounded-full bg-white/[0.08] px-6 py-3 font-medium text-cream hover:bg-white/[0.12]">
                Family view <ArrowRight width={18} height={18} />
              </a>
            </div>
          </div>
          <PhonePreview demo={demo} />
        </header>

        <section className="grid gap-px overflow-hidden rounded-2xl bg-white/[0.07] sm:grid-cols-3">
          {FACTS.map((fact) => (
            <a key={fact.big} href={fact.href} target="_blank" rel="noreferrer" className="bg-night/80 p-6 transition hover:bg-night/60">
              <div className="display tabular text-5xl text-sun">{fact.big}</div>
              <p className="mt-3 text-sm leading-relaxed text-muted">{fact.text}</p>
              <span className="mt-3 inline-block text-xs text-faint underline">source</span>
            </a>
          ))}
        </section>

        <section className="py-20">
          <p className="eyebrow">How it works</p>
          <h2 className="display mt-2 max-w-2xl text-4xl text-cream">Warn while people can still act, not after.</h2>
          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {STEPS.map(([icon, when, title, text]) => (
              <li key={title} className="surface p-6">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-sunrise/15 text-sunrise">{icon}</span>
                <p className="eyebrow mt-5">{when}</p>
                <h3 className="display mt-1 text-2xl text-cream">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="pb-20">
          <p className="eyebrow">Where AWS fits</p>
          <h2 className="display mt-2 text-4xl text-cream">One reading, all the way to a knock on the door.</h2>
          <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            {PIPE.map(([icon, name, role], i) => (
              <div key={name} className="surface relative p-4">
                <span className="text-moon">{icon}</span>
                <div className="mt-3 text-sm font-medium text-cream">{name}</div>
                <div className="mt-1 text-xs leading-relaxed text-muted">{role}</div>
                <span className="tabular absolute top-4 right-4 text-xs text-faint">{String(i + 1).padStart(2, '0')}</span>
              </div>
            ))}
          </div>
          <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted">
            Readings and forecasts live in <span className="text-cream">DynamoDB</span>. These pages are served by <span className="text-cream">Amplify Hosting</span>{' '}
            through <span className="text-cream">API Gateway</span>. The fan command goes back to the box over <span className="text-cream">IoT Core</span>.{' '}
            <span className="text-cream">CloudWatch</span> alarms, a dashboard and an <span className="text-cream">AWS Budget</span> watch it run, and one{' '}
            <span className="text-cream">AWS CDK</span> command deploys the lot.
          </p>
        </section>

        <section className="surface mb-16 grid gap-6 p-6 sm:p-8 md:grid-cols-[1fr_2fr]">
          <h2 className="display text-3xl text-cream">Honest about its limits</h2>
          <ul className="space-y-3 text-sm leading-relaxed text-muted">
            <li>The Smoke-Gas Index compares low-cost sensors with the room's own clean air. It estimates how much combustion gas and smoke have built up; it does not measure carbon monoxide, and Subah Tak is not a certified CO alarm.</li>
            <li>Fixed rules make every safety decision. An AI model may only reword a friendly sentence, and its answer is thrown away unless the time and the instruction survive.</li>
            <li>We test with incense smoke in a sealed box and publish every forecast against what really happened. We never burn a heater indoors to test.</li>
          </ul>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] py-8 text-sm text-faint">
          <span>
            <span className="display text-cream">Subah Tak</span> · Team Nimbus · Winter Hacks 2026, WeMakeDevs × AWS
          </span>
          <span className="flex gap-4">
            <a href="/room/demo" className="hover:text-cream">
              Room phone
            </a>
            <a href="/family/demo" className="hover:text-cream">
              Family view
            </a>
            <a href="https://github.com/prayag-1771/Subha-Tak-" className="hover:text-cream">
              Code
            </a>
          </span>
        </footer>
      </div>
    </main>
  )
}
