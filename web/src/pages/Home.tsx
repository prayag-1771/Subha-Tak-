import { ArrowRight, BellRing, Clock3, Cpu, Megaphone } from 'lucide-react'
import type { ReactNode } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { get, usePoll, type RoomView } from '../api.ts'
import { Room3D } from '../Room3DLazy.tsx'
import { TopBar } from '../TopBar.tsx'
import { Card, Pill, Section, ServiceChip, StatusPill, duration } from '../ui.tsx'

const FACTS = [
  { big: '95%', text: 'of fatal carbon monoxide cases in an AIIMS New Delhi study happened in winter.', src: 'AIIMS study, PMC', href: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5848400/' },
  { big: '15', text: 'people died from angithi smoke in closed rooms in Delhi in a single January.', src: 'IANS via Siasat', href: 'https://www.siasat.com/deadly-winter-15-died-in-jan-after-inhaling-angithi-smoke-in-delhi-2967280/' },
  { big: '4', text: 'members of one family in Sitapur, UP, died with an LPG heater left on overnight.', src: 'MedBound Times', href: 'https://www.medboundtimes.com/medbound-blog/family-of-four-dies-by-suffocation-after-leaving-gas-heater-on-overnight-in-up' },
]

const STEPS: [ReactNode, string, string, string, string[]][] = [
  [<Clock3 size={18} />, '22:00 · bedtime', 'It forecasts the night', 'The box learns how fast the closed room is filling and how fast it breathes, then fits the curve and works out when the air will cross the danger line.', ['IoT Core', 'Lambda']],
  [<Megaphone size={18} />, 'Before sleep', 'It says so, in Hindi', '"The air could turn poisonous by about 1:30 AM. Open the window a little, or take the heater out." On the room\'s phone, and to the family.', ['Step Functions', 'Polly']],
  [<BellRing size={18} />, 'If ignored', 'It does not stop at a beep', 'Alarm and voice in the room, the exhaust fan switched on, then family and a neighbour on Telegram, until someone responds and the air is clean.', ['Step Functions', 'Telegram']],
]

const FLOW: [string, string, string][] = [
  ['Room box', 'Arduino Mega · MQ-2 · MQ-135 · PMS7003 · DHT11', 'readings every 2 s'],
  ['IoT Core', 'MQTT over TLS, an X.509 certificate per box', 'topic rule → ingest'],
  ['Lambda', 'Smoke-Gas Index, then the bedtime forecast', 'fits C(t) = A + B·e^(−kt)'],
  ['EventBridge', 'BedtimeWarning · ForecastSafe · AirDangerous', 'one event per change'],
  ['Step Functions', 'bedtime flow · night alert chain', 'waits on a task token'],
  ['Polly · Telegram', 'Hindi voice in the room, family, neighbour', 'until someone responds'],
]

function LiveWidget({ demo }: { demo?: RoomView }) {
  const f = demo?.state?.forecast
  const t = demo?.state?.t ?? Date.now()
  return (
    <Card title="Live demo room · running on AWS" service={['IoT Core', 'Lambda']} source="SIM">
      <div>
        <div className="-m-4 mb-0 overflow-hidden rounded-t-card sm:col-span-2">
          <Room3D
            height={330}
            state={{ index: demo?.state?.index ?? 0, heater: demo?.sim?.controls.heater ?? 'gas-heater', window: demo?.sim?.controls.window ?? 'closed', fan: Boolean(demo?.sim?.controls.fan), hasFan: demo?.hasFan ?? true, sleepers: demo?.sim?.controls.sleepers }}
          />
        </div>
        <div className="space-y-3 pt-4">
          {f && <StatusPill status={f.status} />}
          {f?.status === 'danger-soon' && f.at ? (
            <>
              <p className="micro text-bad">Danger line at</p>
              <p className="tnum text-[3rem] leading-none font-semibold tracking-[-0.03em]">
                {clockEn(f.at).replace(/ (AM|PM)$/, '')}
                <span className="ml-1.5 text-lg text-muted">{clockEn(f.at).slice(-2)}</span>
              </p>
              <p className="text-[0.8125rem] text-muted">in {duration(f.at - t).en} on the room's clock</p>
              <p className="hindi text-[0.9375rem] text-ink">हवा आज लगभग {clockHi(f.at)} तक ज़हरीली हो सकती है</p>
            </>
          ) : f?.status === 'safe' || f?.status === 'clear' ? (
            <p className="hindi text-[1.75rem] leading-tight font-semibold text-ok">सुबह तक सुरक्षित</p>
          ) : (
            <p className="text-[0.875rem] text-muted">{f?.status === 'danger-now' ? 'Above the danger line: the alert chain is running.' : 'Learning how fast the room fills.'}</p>
          )}
          <p className="micro text-faint">room clock {demo?.state ? clockEn(t) : '—'} · {demo?.sim?.speed ?? 20}× night</p>
        </div>
      </div>
    </Card>
  )
}

export function Home() {
  const { data: demo } = usePoll(() => get<RoomView>('/rooms/demo'), 4000)
  return (
    <div className="min-h-dvh">
      <TopBar room={demo} />
      <div className="bg-ruled border-b border-line">
        <header className="mx-auto grid max-w-[1400px] items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:py-20">
          <div>
            <p className="micro text-accent">Winter Hacks 2026 · Team Nimbus</p>
            <h1 className="mt-4 text-[2.5rem] leading-[1.03] font-semibold tracking-[-0.035em] text-balance sm:text-[3.75rem]">A forecast for your bedroom tonight.</h1>
            <p className="mt-5 max-w-xl text-[1.0625rem] leading-relaxed text-pretty text-muted">
              When the power goes out on winter nights, families warm closed bedrooms with an LPG heater or a coal angithi. The room fills with gas no one can see or smell, and
              an alarm only sounds once people are too drowsy to get up. <span className="text-ink">Subah Tak warns them at bedtime</span>, while they can still open a window.
            </p>
            <div className="mt-7 flex flex-wrap gap-2.5">
              <a href="/family/demo" className="micro inline-flex items-center gap-2 rounded-[4px] bg-accent px-4 py-3 text-accent-ink">
                Open the family view <ArrowRight size={13} />
              </a>
              <a href="/room/demo" className="micro inline-flex items-center gap-2 rounded-[4px] border border-line-strong px-4 py-3 text-ink hover:border-accent/60">
                The phone in the room
              </a>
            </div>
          </div>
          <LiveWidget demo={demo} />
        </header>
      </div>

      <main className="mx-auto max-w-[1400px] px-4 sm:px-6">
        <Section num="01" label="The problem" title="Every winter, families do not wake up." lead="It happens in small towns, villages and the hills, where night power cuts mean a fuel heater in a closed room. The gas has no smell; the people at risk are asleep.">
          <div className="grid gap-4 md:grid-cols-3">
            {FACTS.map((f) => (
              <a key={f.big} href={f.href} target="_blank" rel="noreferrer" className="group rounded-card border border-line bg-surface p-5 hover:border-line-strong">
                <p className="tnum text-[3rem] leading-none font-semibold tracking-[-0.03em] text-accent">{f.big}</p>
                <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink">{f.text}</p>
                <p className="micro mt-4 text-faint group-hover:text-muted">source · {f.src} ↗</p>
              </a>
            ))}
          </div>
        </Section>

        <Section num="02" label="How it works" title="Warn while people can still act, not after." lead="Alarms react once the air is already poisonous. Subah Tak forecasts the night at bedtime, and keeps an alert chain as the safety net.">
          <div className="grid gap-4 md:grid-cols-3">
            {STEPS.map(([icon, when, title, text, services]) => (
              <article key={title} className="flex flex-col rounded-card border border-line bg-surface p-5">
                <span className="grid h-9 w-9 place-items-center rounded-[6px] border border-accent/40 bg-accent/10 text-accent">{icon}</span>
                <p className="micro mt-5 text-faint">{when}</p>
                <h3 className="mt-1 text-[1.25rem] font-semibold tracking-[-0.02em]">{title}</h3>
                <p className="mt-2 flex-1 text-[0.875rem] leading-relaxed text-muted">{text}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {services.map((s) => (
                    <ServiceChip key={s} name={s} />
                  ))}
                </div>
              </article>
            ))}
          </div>
        </Section>

        <Section num="03" label="On AWS" title="One reading, all the way to a knock on the door." lead="Every box (and the simulated demo room) goes through the same pipeline. One AWS CDK command deploys all of it.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            {FLOW.map(([name, what, how], i) => (
              <div key={name} className="relative rounded-card border border-line bg-surface p-4">
                <div className="flex items-center justify-between">
                  {i === 0 ? <Pill tone="accent" icon={<Cpu size={10} />}>Sensor</Pill> : <ServiceChip name={name.split(' · ')[0]} />}
                  <span className="micro text-faint">{String(i + 1).padStart(2, '0')}</span>
                </div>
                <p className="mt-3 text-[0.9375rem] font-semibold">{name}</p>
                <p className="mt-1 text-[0.8125rem] leading-snug text-muted">{what}</p>
                <p className="mt-2 font-mono text-[0.6875rem] text-faint">{how}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <span className="micro mr-1 text-faint">also</span>
            {['DynamoDB', 'S3', 'API Gateway', 'Amplify', 'CloudWatch', 'Bedrock'].map((s) => (
              <ServiceChip key={s} name={s} />
            ))}
          </div>
        </Section>

        <Section num="04" label="Proof" title="Every number says where it came from." lead="Last time judges asked for real-world validation and verified sensors. These are built in, and shown live on the family view.">
          <div className="grid gap-4 md:grid-cols-3">
            {[
              ['Forecast vs reality', 'A test run locks the bedtime forecast, then records when the sealed box really crosses the danger line. Error and warning lead for every run.'],
              ['Sensor vs reference', 'The dust sensor next to a reference monitor, both readings saved together, with the difference shown.'],
              ['Measured · estimate · learned', 'Every figure on the page is labelled, so nobody mistakes a fitted forecast for a measurement.'],
            ].map(([title, text]) => (
              <div key={title} className="rounded-card border border-line bg-surface p-5">
                <h3 className="text-[1.0625rem] font-semibold">{title}</h3>
                <p className="mt-2 text-[0.875rem] leading-relaxed text-muted">{text}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section num="05" label="Honest limits" title="What it is, and what it is not.">
          <ul className="grid gap-4 text-[0.875rem] leading-relaxed text-muted md:grid-cols-3">
            <li className="rounded-card border border-line bg-surface p-5">The Smoke-Gas Index estimates how much combustion gas and smoke have built up from low-cost sensors. It does not measure carbon monoxide; Subah Tak is not a certified CO alarm.</li>
            <li className="rounded-card border border-line bg-surface p-5">Fixed rules make every safety decision. An AI model may only reword one friendly sentence, and its answer is thrown away unless the time and the instruction survive.</li>
            <li className="rounded-card border border-line bg-surface p-5">We test with incense smoke in a sealed box, never with a heater burning indoors. The box's ozone relays stay off in firmware; it only switches a fan.</li>
          </ul>
        </Section>
      </main>

      <footer className="border-t border-line">
        <div className="micro mx-auto flex max-w-[1400px] flex-wrap justify-between gap-3 px-4 py-6 text-faint sm:px-6">
          <span>Subah Tak · सुबह तक · till morning</span>
          <a href="https://github.com/prayag-1771/Subha-Tak-" className="hover:text-ink">
            Source on GitHub ↗
          </a>
        </div>
      </footer>
    </div>
  )
}
