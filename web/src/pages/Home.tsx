import { clockEn } from '../../../core/src/index.ts'
import { get, usePoll, type RoomView } from '../api.ts'
import { RoomScene } from '../RoomScene.tsx'
import { STATUS } from '../ui.tsx'

const FACTS = [
  {
    big: '95%',
    text: 'of fatal carbon monoxide cases in an AIIMS New Delhi study happened in winter.',
    href: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5848400/',
  },
  {
    big: '15',
    text: 'people died from angithi smoke in closed rooms in Delhi in a single January.',
    href: 'https://www.siasat.com/deadly-winter-15-died-in-jan-after-inhaling-angithi-smoke-in-delhi-2967280/',
  },
  {
    big: '4',
    text: 'members of one family in Sitapur, UP, died after a gas heater was left on overnight.',
    href: 'https://www.medboundtimes.com/medbound-blog/family-of-four-dies-by-suffocation-after-leaving-gas-heater-on-overnight-in-up',
  },
]

const FLOW: [string, string][] = [
  ['Sensor box · simulated room', 'readings every 2 s'],
  ['AWS IoT Core', 'MQTT, X.509 per box'],
  ['Lambda', 'Smoke-Gas Index + forecast'],
  ['Amazon EventBridge', 'warning · safe · danger'],
  ['AWS Step Functions', 'bedtime flow · night alert chain'],
  ['Amazon Polly · Telegram', 'Hindi voice, family, neighbour'],
]

export function Home() {
  const { data: demo } = usePoll(() => get<RoomView>('/rooms/demo'), 4000)
  const f = demo?.state?.forecast
  const meta = f ? STATUS[f.status] : undefined
  return (
    <main className="night-sky min-h-dvh">
      <div className="mx-auto max-w-5xl space-y-14 px-4 py-10 sm:py-14">
        <header className="grid items-center gap-8 lg:grid-cols-[1.1fr_1fr]">
          <div className="space-y-4">
            <p className="text-sm font-semibold tracking-widest text-ember uppercase">
              Subah Tak <span className="hindi">· सुबह तक</span>
            </p>
            <h1 className="text-4xl leading-tight font-bold text-white sm:text-5xl">A weather forecast for your bedroom tonight.</h1>
            <p className="text-lg text-moon">So your family makes it to morning.</p>
            <p className="text-muted">
              When the power goes out on winter nights, families warm closed bedrooms with an LPG gas heater or a coal angithi. The room slowly fills with gas no one can
              see or smell. Alarms only go off once the air is already poisonous, when people are too drowsy to get up.{' '}
              <b className="text-white">Subah Tak warns them before they sleep.</b>
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <a href="/room/demo" className="rounded-xl bg-ember px-5 py-3 font-semibold text-night">
                Open the room's phone
              </a>
              <a href="/family/demo" className="rounded-xl border border-moon px-5 py-3 font-semibold text-moon">
                Family view
              </a>
            </div>
          </div>
          <figure className="space-y-2">
            <RoomScene
              index={demo?.state?.index ?? 0}
              heater={demo?.sim?.controls.heater ?? 'gas-heater'}
              window={demo?.sim?.controls.window ?? 'closed'}
              fan={Boolean(demo?.sim?.controls.fan)}
              hasFan={demo?.hasFan ?? true}
              sleepers={demo?.sim?.controls.sleepers}
              className="rounded-2xl shadow-2xl shadow-black/50"
            />
            <figcaption className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${meta?.dot ?? 'bg-muted'}`} /> Live demo room
              </span>
              {demo?.state && (
                <span>
                  · {clockEn(demo.state.t)} · {meta?.label}
                  {f?.status === 'danger-soon' && f.at && `, about ${clockEn(f.at)}`} · runs a winter night at {demo.sim?.speed ?? 20}× on AWS
                </span>
              )}
            </figcaption>
          </figure>
        </header>

        <section className="grid gap-4 sm:grid-cols-3">
          {FACTS.map((fact) => (
            <a key={fact.big} href={fact.href} target="_blank" rel="noreferrer" className="rounded-2xl border border-line bg-panel/70 p-5 transition hover:border-moon/50">
              <div className="text-4xl font-bold text-ember">{fact.big}</div>
              <p className="mt-2 text-sm text-moon">{fact.text}</p>
              <span className="mt-2 inline-block text-xs text-muted underline">source</span>
            </a>
          ))}
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-semibold text-white">How it works</h2>
          <ol className="grid gap-4 sm:grid-cols-3">
            {[
              ['At bedtime', 'The box learns how fast the room is filling and how fast it breathes, and forecasts when the air crosses the danger line.'],
              ['Before sleep', 'It says so in Hindi on the room’s phone and tells the family what to change: open the window a little, or take the heater out.'],
              ['If ignored', 'Alarm in the room, exhaust fan on, then family and a neighbour on Telegram, until someone responds and the air is clean.'],
            ].map(([title, text], i) => (
              <li key={title} className="rounded-2xl border border-line bg-panel/70 p-5">
                <div className="text-sm font-semibold text-ember">{i + 1}</div>
                <div className="font-semibold text-white">{title}</div>
                <p className="mt-1 text-sm text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-semibold text-white">Where AWS fits</h2>
          <div className="flex flex-wrap items-stretch gap-2">
            {FLOW.map(([name, role], i) => (
              <div key={name} className="flex items-center gap-2">
                <div className="rounded-xl border border-line bg-panel/80 px-3 py-2">
                  <div className="text-sm font-semibold text-white">{name}</div>
                  <div className="text-xs text-muted">{role}</div>
                </div>
                {i < FLOW.length - 1 && <span className="text-moon">→</span>}
              </div>
            ))}
          </div>
          <p className="text-sm text-muted">
            Every reading is stored in <b className="text-moon">DynamoDB</b>; the pages are served by <b className="text-moon">Amplify Hosting</b> through{' '}
            <b className="text-moon">API Gateway</b>; the fan command goes back to the box over <b className="text-moon">IoT Core</b>;{' '}
            <b className="text-moon">CloudWatch</b> alarms, a dashboard and a <b className="text-moon">Budget</b> watch it run. One AWS CDK command deploys it all.
          </p>
        </section>

        <section className="rounded-2xl border border-line bg-panel/60 p-5 text-sm text-muted">
          <b className="text-white">Honest limits.</b> The Smoke-Gas Index compares low-cost sensors with the room’s own clean air: it estimates how much combustion gas and
          smoke have built up. It does not measure carbon monoxide, and Subah Tak is not a certified CO alarm. Fixed rules make every safety decision; the AI only rewords.
          We test with incense smoke in a sealed box, never with a heater burning indoors.
        </section>
      </div>
    </main>
  )
}
