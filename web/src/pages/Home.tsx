// The overview, in the spirit of the Winter Hacks page: a snowy sky with the live 3D room standing in it, then plain
// white sections: what to do first, one night hour by hour, how it works, where it runs, things to try, questions.
import { ArrowRight, ArrowUpRight, Clock3, Plus, TriangleAlert, Wind } from 'lucide-react'
import type { ReactNode } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { get, usePoll, type RoomView } from '../api.ts'
import { Hero, Rise } from '../Hero.tsx'
import { NightStrip } from '../NightStrip.tsx'
import { TopBar } from '../TopBar.tsx'
import { Band, Flake, Heading, SnowCap, SnowGround, SnowTitle, Snowfall } from '../winter.tsx'

const FACTS = [
  { big: '95%', text: 'of fatal carbon monoxide cases in an AIIMS New Delhi study happened in winter.', src: 'AIIMS study, PMC', href: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5848400/' },
  { big: '15', text: 'people died from angithi smoke in closed rooms in Delhi in a single January.', src: 'IANS via Siasat', href: 'https://www.siasat.com/deadly-winter-15-died-in-jan-after-inhaling-angithi-smoke-in-delhi-2967280/' },
  { big: '4', text: 'members of one family in Sitapur, UP, died with an LPG heater left on overnight.', src: 'MedBound Times', href: 'https://www.medboundtimes.com/medbound-blog/family-of-four-dies-by-suffocation-after-leaving-gas-heater-on-overnight-in-up' },
]

const NOW_STEPS: [string, string][] = [
  ['Open everything', 'Doors and windows, wide. Switch the heater off and close the LPG regulator.'],
  ['Get everyone outside', 'Into fresh air, even if they say they are fine. Confusion is a symptom.'],
  ['Call 112 or 108', 'If anyone will not wake up or is breathing badly.'],
]

const CHAIN: [string, string, string][] = [
  ['Room alarm, Hindi voice, exhaust fan', 'Straight away. 60 seconds for someone to answer.', 'IoT Core'],
  ['Family', 'A voice message. Two more minutes.', 'Step Functions'],
  ['A neighbour', 'Three more minutes.', 'Polly'],
  ['Everyone, again', 'Checked every 20 seconds until the air is clean.', 'EventBridge'],
]

const ON_THE_BOX = ['Arduino Mega', 'MQ-2', 'MQ-135', 'PMS7003', 'DHT11', 'ESP8266', 'Exhaust fan', 'LCD']
const ON_AWS = ['IoT Core', 'Lambda', 'DynamoDB', 'EventBridge', 'Step Functions', 'Polly', 'S3', 'API Gateway', 'Amplify', 'CloudWatch', 'SNS', 'CDK']

const TRY: { title: string; text: string; hint: string; tags: string[]; href: string }[] = [
  { title: 'Live room', text: 'The page a son or daughter in another city would keep open: the air now, where it is heading, and how long is left.', hint: 'Watch the minutes left count down while the forecast updates.', tags: ['DynamoDB', 'Lambda'], href: '/family/demo' },
  { title: 'Plan tonight', text: 'Describe your own room and heater, and watch the whole night play out in 3D before it happens.', hint: 'Shut the window, pick angithi, then compare the five fixes.', tags: ['Room model', 'Forecast'], href: '/plan' },
  { title: 'System', text: 'The AWS pipeline as a live map. Every reading from the demo room runs along the wires as it arrives.', hint: 'Click any service to see what it does for the family.', tags: ['IoT Core', 'Step Functions'], href: '/system' },
  { title: 'Safety', text: 'What to do if someone feels unwell, if you smell gas, and before you sleep. In Hindi and English.', hint: 'Read the three myths. One of them is probably yours.', tags: ['हिन्दी', 'English'], href: '/safety' },
  { title: 'Room phone', text: 'An old phone by the bed becomes the voice of the room: it speaks the warning and rings the alarm.', hint: 'Open it on your phone and tap once to allow sound.', tags: ['Polly', 'S3'], href: '/room/demo' },
  { title: 'The test bench', text: 'Every sealed-box run keeps the bedtime forecast next to the time the air really crossed the line.', hint: 'Scroll to "Forecast against reality" in the live room.', tags: ['DynamoDB'], href: '/family/demo#validation' },
]

const QUESTIONS: [string, ReactNode][] = [
  ['Is this a carbon monoxide alarm?', 'No. The Smoke-Gas Index estimates how much combustion gas and smoke have built up, from low-cost sensors. It does not measure carbon monoxide and it is not certified. If you can buy a certified CO alarm, buy one and use both.'],
  ['Then why not just use an alarm?', 'An alarm starts when the air is already bad, and by then people can be too drowsy to get up. Subah Tak speaks at bedtime, while opening a window is still easy. The alarm chain is the backup.'],
  ['How does it know what will happen at 1 AM?', 'A closed room fills along a curve: fast at first, then slower as it leaks. The box fits that curve to the first readings of the evening, works out how fast this room breathes, and reads off when it meets the danger line.'],
  ['Does AI decide if a room is safe?', 'Never. Fixed rules make every safety decision. A language model may only reword one friendly sentence, and its answer is thrown away unless the time and the instruction survive.'],
  ['Do you test with a real heater indoors?', 'No. We use incense smoke in a sealed box. The ozone relays on our older kit stay off in firmware; the box only ever switches a fan.'],
  ['Is this built on an earlier project?', <>The sensor kit comes from our earlier project, BreatheIQ, and the README says so. The forecast, the bedtime flow, the alert chain and this site were built for Winter Hacks.</>],
]

const tag = 'rounded-[3px] border border-line bg-white px-2 py-1 text-[0.75rem] text-ink'

export function Home() {
  const { data: demo } = usePoll(() => get<RoomView>('/rooms/demo'), 4000)
  const f = demo?.state?.forecast
  const t = demo?.state?.t ?? Date.now()
  const air = demo?.state?.index
  const tonight =
    f?.status === 'danger-soon' && f.at
      ? { big: `Poisonous by ${clockEn(f.at)}`, hi: `आज रात लगभग ${clockHi(f.at)} तक हवा ज़हरीली हो सकती है।` }
      : f?.status === 'danger-now'
        ? { big: 'Dangerous right now', hi: 'हवा अभी ख़तरनाक है। अलार्म चल रहा है।' }
        : f?.status === 'safe' || f?.status === 'clear'
          ? { big: 'Safe till morning', hi: 'यह कमरा सुबह तक सुरक्षित है।' }
          : { big: 'Learning the room', hi: 'कमरे को समझ रहे हैं।' }
  return (
    <div className="min-h-dvh bg-bg">
      <TopBar room={demo} />
      <Hero
        state={{
          index: air ?? 0,
          heater: demo?.sim?.controls.heater ?? 'gas-heater',
          window: demo?.sim?.controls.window ?? 'closed',
          fan: Boolean(demo?.sim?.controls.fan),
          hasFan: demo?.hasFan ?? true,
          sleepers: demo?.sim?.controls.sleepers,
          time: t,
        }}
        aside={
          <Rise delay={0.5} className="relative">
            <SnowCap seed={9} />
            <a href="/family/demo" className="frost group block rounded-lg p-6">
              <span className="eyebrow">Demo room, tonight</span>
              <span className="title mt-3 block text-[1.75rem] text-ink">{tonight.big}</span>
              <span className="hindi mt-2 block text-[0.9375rem] text-muted">{tonight.hi}</span>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[0.875rem] font-semibold text-accent">
                Open the live room <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
              </span>
            </a>
          </Rise>
        }
      >
        <Rise className="flex flex-wrap gap-2">
          <span className="chip">Winter Hacks · AWS</span>
          <span className="chip">
            <Clock3 size={13} className="text-accent" /> Room clock <span className="tnum text-accent">{demo?.state ? clockEn(t) : '--:--'}</span>
          </span>
        </Rise>
        <Rise delay={0.08}>
          <SnowTitle lines={['SUBAH', 'TAK']} className="mt-12 text-[clamp(4.5rem,10.4vw,9.25rem)]" />
        </Rise>
        <Rise delay={0.16} className="mt-7 flex items-center gap-4 font-mono text-[0.875rem] tracking-[0.12em] text-muted uppercase">
          <span className="hindi text-[1.0625rem] font-semibold tracking-normal text-ink normal-case">सुबह तक</span> Till morning <span className="h-px flex-1 bg-ink/30" />
        </Rise>
        <Rise delay={0.24}>
          <p className="mt-5 text-[1.125rem] leading-[1.65] text-pretty text-[#2b3a57]">
            On winter nights, families shut the bedroom and light a gas heater or a coal angithi. The air turns poisonous while they sleep.{' '}
            <strong className="font-semibold text-ink">Subah Tak tells them at bedtime what time that will happen,</strong> in Hindi, while they can still open a window.
          </p>
        </Rise>
        <Rise delay={0.32} className="mt-8 flex flex-wrap items-center gap-3">
          <a href="/plan" className="btn btn-primary">
            Check your room tonight <ArrowRight size={16} />
          </a>
          <a href="#night" className="btn btn-ghost">
            See one night
          </a>
        </Rise>
      </Hero>

      <Band className="!border-t-0 sm:!py-16">
        <div className="border-2 border-bad">
          <p className="flex flex-wrap justify-between gap-2 bg-bad px-6 py-2.5 font-mono text-[0.8125rem] font-medium tracking-[0.08em] text-white uppercase sm:px-10">
            <span className="inline-flex items-center gap-2">
              <TriangleAlert size={14} /> Feeling dizzy in a heated room?
            </span>
            <a href="tel:112" className="underline-offset-4 hover:underline">
              Call 112
            </a>
          </p>
          <div className="grid gap-10 p-6 sm:p-10 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
            <div>
              <h2 className="title text-[clamp(1.75rem,3.2vw,2.75rem)] text-balance text-ink">Get out first. Read this later.</h2>
              <p className="mt-5 text-[1.0625rem] leading-relaxed text-muted">
                A headache, dizziness or odd sleepiness near a burning heater can be carbon monoxide. It has no smell. You cannot wait for it to pass.
              </p>
              <p className="mt-4 text-[0.9375rem] leading-relaxed font-semibold text-ink">Subah Tak is a warning before sleep. It is not a certified carbon monoxide alarm.</p>
              <a href="/safety" className="btn btn-primary mt-7">
                Safety guide in Hindi <ArrowRight size={16} />
              </a>
            </div>
            <ol>
              {NOW_STEPS.map(([title, text], i) => (
                <li key={title} className="flex gap-5 border-t border-line py-5 first:border-t-0 first:pt-0">
                  <span className="title text-[1.5rem] text-bad">{i + 1}</span>
                  <span>
                    <span className="block font-semibold text-ink">{title}</span>
                    <span className="mt-1 block text-[0.9375rem] leading-relaxed text-muted">{text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </Band>

      <Band id="night" tint>
        <Heading
          label="One night"
          title={
            <>
              The room fills up while <span className="marker">everyone sleeps</span>
            </>
          }
          lead="Ten hours in a small bedroom with the door shut. Each house shows how far the smoke has come down from the ceiling."
        />
        <NightStrip />
      </Band>

      <Band>
        <Heading label="The problem" title="It happens every winter" aside="Small towns, villages and the hills, where power cuts mean fuel heaters in closed rooms." />
        <div className="panel grid divide-line max-md:divide-y md:grid-cols-3 md:divide-x">
          {FACTS.map((x) => (
            <a key={x.big} href={x.href} target="_blank" rel="noreferrer" className="group flex flex-col p-7 transition-colors hover:bg-surface">
              <span className="display text-[4rem] text-ink">{x.big}</span>
              <span className="mt-5 flex-1 text-[1rem] leading-relaxed text-muted">{x.text}</span>
              <span className="mt-6 inline-flex items-center gap-1 text-[0.8125rem] font-medium text-accent">
                {x.src} <ArrowUpRight size={13} />
              </span>
            </a>
          ))}
        </div>
      </Band>

      <Band tint>
        <Heading
          label="How it works"
          title="A forecast at bedtime, a chain until morning"
          aside="One reading every two seconds, from the box in the room to the family's phones."
        />
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="panel p-6 sm:p-8">
            <h3 className="text-[1.375rem] font-semibold tracking-[-0.02em] text-ink">If they sleep anyway</h3>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">The bedtime warning is the main thing. If the air still reaches the danger line, it does not stop at a beep.</p>
            <ol className="mt-6 grid gap-2">
              {CHAIN.map(([who, what, service], i) => (
                <li key={who} className="flex items-center gap-4 border border-line bg-white px-4 py-3.5">
                  <span className="title tnum w-5 text-[1.125rem] text-accent">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.9375rem] font-semibold text-ink">{who}</span>
                    <span className="block text-[0.8125rem] text-muted">{what}</span>
                  </span>
                  <span className="rounded-[3px] bg-accent/10 px-2 py-1 font-mono text-[0.6875rem] tracking-[0.04em] text-accent uppercase max-sm:hidden">{service}</span>
                </li>
              ))}
            </ol>
            <p className="mt-5 text-[0.875rem] text-muted">Anyone can stop the chain by answering. It closes by itself only when the air is clean.</p>
          </div>
          <div className="flex flex-col border-2 border-accent bg-white">
            <p className="bg-accent px-6 py-2.5 font-mono text-[0.8125rem] font-medium tracking-[0.08em] text-white uppercase sm:px-8">Where it runs</p>
            <div className="flex flex-1 flex-col p-6 sm:p-8">
              <h3 className="text-[1.375rem] font-semibold tracking-[-0.02em] text-ink">A box by the bed, the rest on AWS</h3>
              <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">One CDK command deploys all of it. The demo room on this site goes through the same pipeline as the box.</p>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <div className="border border-line bg-surface p-4">
                  <p className="text-[0.875rem] font-semibold text-ink">In the room</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {ON_THE_BOX.map((x) => (
                      <span key={x} className={tag}>
                        {x}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="border border-line bg-surface p-4">
                  <p className="text-[0.875rem] font-semibold text-ink">AWS services</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {ON_AWS.map((x) => (
                      <span key={x} className={tag}>
                        {x}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-1 flex-col justify-center border border-[#ecd9a4] bg-[#fff7e2] p-5">
                <p className="font-semibold text-ink">See it running</p>
                <p className="mt-1 text-[0.875rem] leading-relaxed text-[#5d5236]">The system page shows every message moving between services, live.</p>
                <a href="/system" className="btn btn-primary mt-4 w-max !py-2.5 !text-[0.875rem]">
                  Open the system map <ArrowRight size={15} />
                </a>
              </div>
            </div>
          </div>
        </div>
      </Band>

      <Band>
        <Heading label="Look around" title="Six things you can open right now" aside="Everything here is live. No sign-in, nothing to install." />
        <div className="panel grid sm:grid-cols-2 lg:grid-cols-3">
          {TRY.map((x) => (
            <a key={x.title} href={x.href} className="group -mt-px -ml-px flex flex-col border border-line p-6 transition-colors hover:bg-surface sm:p-7">
              <span className="flex items-center justify-between text-[1.1875rem] font-semibold tracking-[-0.015em] text-ink">
                {x.title}
                <ArrowRight size={17} className="text-faint transition group-hover:translate-x-0.5 group-hover:text-accent" />
              </span>
              <span className="mt-3 flex-1 text-[0.9375rem] leading-relaxed text-muted">{x.text}</span>
              <span className="mt-5 border border-line bg-white p-3.5 text-[0.875rem] leading-relaxed text-muted">
                <strong className="font-semibold text-ink">Try this:</strong> {x.hint}
              </span>
              <span className="mt-4 flex flex-wrap gap-1.5">
                {x.tags.map((y) => (
                  <span key={y} className={tag}>
                    {y}
                  </span>
                ))}
              </span>
            </a>
          ))}
        </div>
      </Band>

      <Band tint>
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <Heading label="Questions" title="Fair things to ask" lead="Short answers, including the ones that do not flatter us." className="!mb-0 content-start" />
          <div className="panel">
            {QUESTIONS.map(([q, a]) => (
              <details key={q} className="group border-t border-line first:border-t-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 px-6 py-5 text-[1.0625rem] font-semibold text-ink hover:bg-surface">
                  {q}
                  <Plus size={18} className="shrink-0 text-accent transition-transform group-open:rotate-45" />
                </summary>
                <p className="max-w-prose px-6 pb-6 text-[0.9875rem] leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </Band>

      <Morning />
    </div>
  )
}

/** The page ends where the product's name points: the sun is up and everyone woke. */
export function Morning() {
  return (
    <footer className="relative isolate overflow-hidden border-t border-line bg-gradient-to-b from-[#bfdff7] via-[#ffe6bf] to-[#ffc98a]">
      <span className="absolute bottom-6 left-1/2 -z-10 h-[300px] w-[300px] -translate-x-1/2 rounded-full bg-[#fff3cf] shadow-[0_0_120px_60px_rgba(255,236,176,0.9)] sm:h-[420px] sm:w-[420px]" aria-hidden />
      <Snowfall className="absolute inset-0 -z-10 h-full w-full" count={40} />
      <Flake size={38} className="drift absolute top-16 left-[12%] max-sm:hidden" />
      <Flake size={28} className="drift absolute top-40 right-[14%] max-sm:hidden" />
      <div className="mx-auto flex max-w-[1300px] flex-col items-center px-5 pt-20 pb-44 text-center sm:pt-28">
        <p className="hindi text-[1.375rem] font-semibold text-ink">सुप्रभात</p>
        <SnowTitle lines={['GOOD MORNING']} className="mt-5 text-[clamp(2.25rem,8vw,7rem)]" />
        <p className="mt-6 max-w-md text-[1.0625rem] leading-relaxed text-[#4b4232]">Everyone woke up. That is the whole idea.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a href="/plan" className="btn btn-primary">
            <Wind size={16} /> Check your room tonight
          </a>
          <a href="https://github.com/prayag-1771/Subha-Tak-" className="btn btn-ghost">
            Source on GitHub <ArrowUpRight size={15} />
          </a>
        </div>
      </div>
      <SnowGround className="absolute inset-x-0 -bottom-px h-[110px] w-full" seed={29} />
      <p className="absolute inset-x-0 bottom-3 text-center text-[0.8125rem] text-muted">Subah Tak · built for AWS Winter Hacks 2026 · not a certified CO alarm</p>
    </footer>
  )
}
