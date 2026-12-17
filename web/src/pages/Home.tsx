// The overview: the live demo room as a model you can see filling with smoke, then the problem, how Subah Tak
// works, the AWS pipeline, the proof and the honest limits.
import { ArrowRight, BellRing, ChevronRight, Clock3, Megaphone } from 'lucide-react'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { clockEn } from '../../../core/src/index.ts'
import { get, usePoll, type RoomView } from '../api.ts'
import { Room3D } from '../Room3DLazy.tsx'
import { TopBar } from '../TopBar.tsx'
import { StatusPill } from '../ui.tsx'

const FACTS = [
  { big: '95%', text: 'of fatal carbon monoxide cases in an AIIMS New Delhi study happened in winter.', src: 'AIIMS study, PMC', href: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5848400/' },
  { big: '15', text: 'people died from angithi smoke in closed rooms in Delhi in a single January.', src: 'IANS via Siasat', href: 'https://www.siasat.com/deadly-winter-15-died-in-jan-after-inhaling-angithi-smoke-in-delhi-2967280/' },
  { big: '4', text: 'members of one family in Sitapur, UP, died with an LPG heater left on overnight.', src: 'MedBound Times', href: 'https://www.medboundtimes.com/medbound-blog/family-of-four-dies-by-suffocation-after-leaving-gas-heater-on-overnight-in-up' },
]

const STEPS: [ReactNode, string, string, string, string][] = [
  [<Clock3 size={20} />, 'At bedtime', 'It forecasts the night', 'The box learns how fast the closed room is filling and how fast it breathes, fits the curve, and works out when the air will cross the danger line.', 'IoT Core · Lambda'],
  [<Megaphone size={20} />, 'Before sleep', 'It says so, in Hindi', '"The air could turn poisonous by about 1:30 AM. Open the window a little, or take the heater out." On the room\'s phone, and to the family.', 'Step Functions · Polly'],
  [<BellRing size={20} />, 'If ignored', 'It does not stop at a beep', 'Alarm and voice in the room, the exhaust fan switched on, then family and a neighbour on Telegram, until someone responds and the air is clean.', 'Step Functions · Telegram'],
]

const FLOW: [string, string, string][] = [
  ['Room box', 'Arduino Mega with MQ-2, MQ-135, PMS7003 and DHT11', 'a reading every 2 s'],
  ['IoT Core', 'MQTT over TLS, one X.509 certificate per box', 'topic rule to ingest'],
  ['Lambda', 'Smoke-Gas Index, then the bedtime forecast', 'fits C(t) = A + B·e^(−kt)'],
  ['EventBridge', 'BedtimeWarning, ForecastSafe, AirDangerous', 'one event per change'],
  ['Step Functions', 'The bedtime flow and the night alert chain', 'waits on a task token'],
  ['Polly · Telegram', 'Hindi voice in the room, family, neighbour', 'until someone responds'],
]

const rise = { initial: { opacity: 0, y: 18 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.6, ease: [0.2, 0.8, 0.2, 1] as const } }

function Block({ label, title, lead, children }: { label: string; title: ReactNode; lead?: ReactNode; children: ReactNode }) {
  return (
    <motion.section {...rise} className="py-14 sm:py-20">
      <div className="mb-9 max-w-3xl">
        <p className="text-[0.875rem] font-medium text-accent">{label}</p>
        <h2 className="mt-2 text-[2rem] leading-[1.06] font-semibold tracking-[-0.03em] text-balance sm:text-[2.75rem]">{title}</h2>
        {lead && <p className="mt-4 max-w-2xl text-[1.0625rem] leading-relaxed text-pretty text-muted">{lead}</p>}
      </div>
      {children}
    </motion.section>
  )
}

const glass = 'rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.015] backdrop-blur-xl'

export function Home() {
  const { data: demo } = usePoll(() => get<RoomView>('/rooms/demo'), 4000)
  const f = demo?.state?.forecast
  const t = demo?.state?.t ?? Date.now()
  const danger = f?.status === 'danger-soon' || f?.status === 'danger-now'
  const glow = f?.status === 'danger-now' ? 'rgba(255,64,64,0.2)' : danger ? 'rgba(255,128,48,0.18)' : 'rgba(80,140,255,0.15)'
  return (
    <div className="min-h-dvh bg-bg">
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 transition-[background] duration-1000" style={{ background: `radial-gradient(55% 65% at 70% 50%, ${glow} 0%, transparent 72%)` }} />
        <TopBar room={demo} overlay />
        <div className="relative mx-auto grid max-w-[1400px] items-center gap-4 px-5 pt-16 pb-10 sm:px-8 lg:min-h-[min(100dvh,900px)] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <motion.div
            className="relative order-1 h-[420px] sm:h-[540px] lg:order-2 lg:h-[min(74dvh,690px)]"
            initial={{ opacity: 0, scale: 0.94, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 1.2, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <Room3D
              mode="cinematic"
              height="100%"
              state={{
                index: demo?.state?.index ?? 0,
                heater: demo?.sim?.controls.heater ?? 'gas-heater',
                window: demo?.sim?.controls.window ?? 'closed',
                fan: Boolean(demo?.sim?.controls.fan),
                hasFan: demo?.hasFan ?? true,
                sleepers: demo?.sim?.controls.sleepers,
                time: t,
              }}
            />
            <a
              href="/family/demo"
              className={`group absolute bottom-2 left-1/2 flex w-max max-w-[92%] -translate-x-1/2 items-center gap-3 px-4 py-2.5 text-[0.875rem] shadow-2xl hover:border-white/20 ${glass}`}
            >
              {f && <StatusPill status={f.status} />}
              <span className="truncate text-muted">
                Live demo room ·{' '}
                <span className="text-ink">
                  {f?.status === 'danger-soon' && f.at ? `poisonous at ${clockEn(f.at)}` : f?.status === 'danger-now' ? 'alert chain running' : f?.status === 'safe' || f?.status === 'clear' ? 'safe till morning' : 'learning the room'}
                </span>{' '}
                · room clock <span className="tnum">{demo?.state ? clockEn(t) : '—'}</span>
              </span>
              <ArrowRight size={14} className="shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-ink" />
            </a>
          </motion.div>

          <motion.div className="order-2 lg:order-1" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: [0.2, 0.8, 0.2, 1] }}>
            <p className="text-[0.9375rem] text-muted">
              Subah Tak <span className="hindi text-ink">सुबह तक</span> · till morning
            </p>
            <h1 className="mt-4 text-[clamp(2.6rem,4.6vw,4.5rem)] leading-[0.98] font-semibold tracking-[-0.04em] text-balance text-white">A forecast for your bedroom tonight.</h1>
            <p className="mt-6 max-w-xl text-[1.0625rem] leading-relaxed text-pretty text-muted">
              On winter nights, families warm closed bedrooms with an LPG heater or a coal angithi. The room fills with gas no one can see or smell, and an alarm only sounds once
              people are too drowsy to get up. <span className="text-ink">Subah Tak warns them at bedtime</span>, while they can still open a window.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="/family/demo" className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-3 text-[0.9375rem] font-semibold text-accent-ink shadow-[0_8px_30px_-8px_rgba(245,181,68,0.6)] hover:brightness-105">
                Open the family view <ArrowRight size={16} />
              </a>
              <a href="/room/demo" className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-5 py-3 text-[0.9375rem] font-medium text-ink hover:bg-white/[0.08]">
                The phone in the room
              </a>
            </div>
            <p className="mt-8 text-[0.8125rem] text-faint">Running live on AWS IoT Core, Lambda, EventBridge, Step Functions, Polly and DynamoDB.</p>
          </motion.div>
        </div>
      </section>

      <main className="mx-auto max-w-[1400px] px-5 sm:px-8">
        <Block label="The problem" title="Every winter, families do not wake up." lead="It happens in small towns, villages and the hills, where night power cuts mean a fuel heater in a closed room. The gas has no smell; the people at risk are asleep.">
          <div className="grid gap-4 md:grid-cols-3">
            {FACTS.map((x) => (
              <a key={x.big} href={x.href} target="_blank" rel="noreferrer" className={`group p-6 transition hover:border-white/15 ${glass}`}>
                <p className="tnum bg-gradient-to-br from-[#ffd58a] to-[#ff7b45] bg-clip-text text-[3.5rem] leading-none font-semibold tracking-[-0.04em] text-transparent">{x.big}</p>
                <p className="mt-4 text-[1rem] leading-relaxed text-ink">{x.text}</p>
                <p className="mt-5 text-[0.8125rem] text-faint group-hover:text-muted">Source: {x.src} ↗</p>
              </a>
            ))}
          </div>
        </Block>

        <Block label="How it works" title="Warn while people can still act, not after." lead="Alarms react once the air is already poisonous. Subah Tak forecasts the night at bedtime, and keeps an alert chain as the safety net.">
          <div className="grid gap-4 md:grid-cols-3">
            {STEPS.map(([icon, when, title, text, services], i) => (
              <article key={title} className={`relative flex flex-col overflow-hidden p-6 ${glass}`}>
                <span
                  className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full opacity-40 blur-3xl"
                  style={{ background: ['#5b8cff', '#f5b544', '#ff5a4f'][i] }}
                  aria-hidden
                />
                <span className="relative grid h-11 w-11 place-items-center rounded-xl bg-white/[0.07] text-ink">{icon}</span>
                <p className="relative mt-6 text-[0.875rem] text-muted">{when}</p>
                <h3 className="relative mt-1 text-[1.375rem] font-semibold tracking-[-0.02em]">{title}</h3>
                <p className="relative mt-3 flex-1 text-[0.9375rem] leading-relaxed text-muted">{text}</p>
                <p className="relative mt-5 text-[0.8125rem] text-faint">{services}</p>
              </article>
            ))}
          </div>
        </Block>

        <Block label="On AWS" title="One reading, all the way to a knock on the door." lead="Every box, and the simulated demo room, goes through the same pipeline. One AWS CDK command deploys all of it.">
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            {FLOW.map(([name, what, how], i) => (
              <li key={name} className={`relative p-5 ${glass}`}>
                <span className="text-[0.8125rem] text-accent">Step {i + 1}</span>
                <p className="mt-2 text-[1rem] font-semibold">{name}</p>
                <p className="mt-1.5 text-[0.875rem] leading-snug text-muted">{what}</p>
                <p className="mt-3 font-mono text-[0.75rem] text-faint">{how}</p>
                {i < FLOW.length - 1 && <ChevronRight size={18} className="absolute top-1/2 -right-[15px] z-10 hidden -translate-y-1/2 text-white/30 lg:block" aria-hidden />}
              </li>
            ))}
          </ol>
          <p className="mt-5 text-[0.875rem] text-faint">Also: DynamoDB, S3, API Gateway, Amplify, CloudWatch and Bedrock.</p>
        </Block>

        <Block label="Proof" title="Every number says where it came from." lead="Last time judges asked for real-world validation and verified sensors. Both are built in, and shown live on the family view.">
          <div className="grid gap-4 md:grid-cols-3">
            {[
              ['Forecast against reality', 'A test run locks the bedtime forecast, then records when the sealed box really crosses the danger line. The error and the warning lead are saved for every run.'],
              ['Sensor against a reference', 'The dust sensor sits next to a reference monitor; both readings are saved together, with the difference shown.'],
              ['Measured, estimate or learned', 'Every figure on the page is labelled, so nobody mistakes a fitted forecast for a measurement.'],
            ].map(([title, text]) => (
              <div key={title} className={`p-6 ${glass}`}>
                <h3 className="text-[1.125rem] font-semibold">{title}</h3>
                <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{text}</p>
              </div>
            ))}
          </div>
        </Block>

        <Block label="Honest limits" title="What it is, and what it is not.">
          <ul className="grid gap-4 text-[0.9375rem] leading-relaxed text-muted md:grid-cols-3">
            <li className={`p-6 ${glass}`}>
              The Smoke-Gas Index estimates how much combustion gas and smoke have built up, from low-cost sensors. It does not measure carbon monoxide; Subah Tak is not a
              certified CO alarm.
            </li>
            <li className={`p-6 ${glass}`}>Fixed rules make every safety decision. An AI model may only reword one friendly sentence, and its answer is thrown away unless the time and the instruction survive.</li>
            <li className={`p-6 ${glass}`}>We test with incense smoke in a sealed box, never with a heater burning indoors. The box's ozone relays stay off in firmware; it only switches a fan.</li>
          </ul>
        </Block>
      </main>

      <footer className="border-t border-white/[0.06]">
        <div className="mx-auto flex max-w-[1400px] flex-wrap justify-between gap-3 px-5 py-8 text-[0.8125rem] text-faint sm:px-8">
          <span>
            Subah Tak · <span className="hindi">सुबह तक</span> · till morning
          </span>
          <a href="https://github.com/prayag-1771/Subha-Tak-" className="hover:text-ink">
            Source on GitHub ↗
          </a>
        </div>
      </footer>
    </div>
  )
}
