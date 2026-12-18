// Safety: what to do, in Hindi and English. Emergency numbers first, then what to do if someone in a heated room
// is drowsy or confused, what to do if you smell gas, a bedtime checklist, and the myths that cost lives.
import clsx from 'clsx'
import { Check, MessageCircle, Phone, Printer } from 'lucide-react'
import type { ReactNode } from 'react'
import { Foot, Opening, Reveal, Still } from '../kit.tsx'

const NUMBERS = [
  { n: '112', hi: 'हर आपात स्थिति', en: 'Any emergency' },
  { n: '108', hi: 'एम्बुलेंस', en: 'Ambulance (most states)' },
  { n: '1906', hi: 'एलपीजी गैस रिसाव', en: 'LPG gas leak' },
]

const UNWELL: [string, string][] = [
  ['दरवाज़े और खिड़कियाँ तुरंत पूरी खोल दीजिए।', 'Open the doors and windows wide, right away.'],
  ['हीटर या अंगीठी बंद कीजिए; गैस सिलेंडर का रेगुलेटर बंद कीजिए।', 'Switch the heater off or put the angithi out; close the LPG regulator.'],
  ['सबको कमरे से बाहर खुली हवा में ले जाइए।', 'Take everyone out of the room into fresh air.'],
  ['जो जाग न रहा हो या ठीक से साँस न ले रहा हो, उसके लिए तुरंत 108 या 112 पर फ़ोन कीजिए।', 'If anyone will not wake up or is breathing badly, call 108 or 112 now.'],
  ['सिरदर्द या चक्कर ठीक हो जाने पर भी डॉक्टर को दिखाइए।', 'See a doctor even if the headache or dizziness passes.'],
]

const GAS: [string, string][] = [
  ['कोई बिजली का स्विच, मोबाइल या माचिस मत चलाइए।', 'Do not touch electric switches, light a match or use a phone inside.'],
  ['रेगुलेटर बंद कीजिए और खिड़कियाँ खोलिए।', 'Close the regulator and open the windows.'],
  ['बाहर जाकर 1906 पर फ़ोन कीजिए।', 'Go outside, then call 1906.'],
]

const BEDTIME: [string, string][] = [
  ['सोने से पहले हीटर बंद करके कमरे से बाहर रख दीजिए।', 'Before sleeping, switch the heater off and take it out of the room.'],
  ['अंगीठी या कोयला कभी भी बंद कमरे में जलता न छोड़िए।', 'Never leave an angithi or coal burning in a closed room.'],
  ['हीटर चल रहा हो तो खिड़की थोड़ी खुली और दरवाज़ा अधखुला रखिए।', 'If a heater must run, keep a window a little open and the door ajar.'],
  ['गैस का पाइप फटा या ढीला तो नहीं, देख लीजिए।', 'Check the gas hose for cracks and loose clips.'],
  ['बुज़ुर्गों और बच्चों वाले कमरे का ख़ास ध्यान रखिए।', 'Take extra care in rooms where old people or children sleep.'],
]

const MYTHS: [string, string, string][] = [
  ['गैस हीटर से धुआँ नहीं निकलता, तो ख़तरा नहीं।', '"A gas heater makes no smoke, so it is safe."', 'Any flame in a closed room uses up the oxygen and can make carbon monoxide, which has no smell and no colour.'],
  ['कोयला लाल हो गया तो अंदर लाना ठीक है।', '"Once the coals glow red, they are safe to bring in."', 'Glowing coal keeps giving off carbon monoxide long after the smoke stops.'],
  ['ख़राब हुआ तो नींद खुल जाएगी।', '"If it gets bad, we will wake up."', 'Carbon monoxide makes people drowsy and confused first. That is why families do not wake up.'],
]

function Step({ i, hi, en }: { i: number; hi: string; en: string }) {
  return (
    <li className="flex gap-5 border-t border-current/15 py-3.5 first:border-t-0 first:pt-0">
      <span className="title tnum w-6 shrink-0 text-[1.875rem] leading-[1.15] opacity-60">{i}</span>
      <span>
        <span className="block text-[1.1875rem] leading-snug font-semibold">{hi}</span>
        <span className="mt-0.5 block text-[1rem] leading-snug opacity-75">{en}</span>
      </span>
    </li>
  )
}

function Panel({ title, hi, children, className }: { title: string; hi: string; children: ReactNode; className?: string }) {
  return (
    <Reveal className={clsx('rounded-[14px] p-6 sm:p-8', className ?? 'bg-surface')}>
      <h2 className="title text-[clamp(1.75rem,2.3vw,2.125rem)]">{title}</h2>
      <p className="mt-1.5 text-[1.1875rem]">{hi}</p>
      <div className="mt-6">{children}</div>
    </Reveal>
  )
}

const SHARE = [
  'सोने से पहले हीटर या अंगीठी बंद करके कमरे से बाहर रख दीजिए।',
  'हीटर चल रहा हो तो खिड़की थोड़ी खुली रखिए।',
  'चक्कर या सिरदर्द हो तो तुरंत बाहर खुली हवा में जाइए और 112 पर फ़ोन कीजिए।',
].join('\n')

/** The three rules in Hindi, ready to send to the family group or to print and stick by the bed. */
function Share() {
  const text = `${SHARE}\n\n${window.location.origin}/safety`
  return (
    <section className="flex flex-1 flex-col justify-center rounded-[14px] bg-wall p-6 text-cream sm:p-8">
      <h2 className="title text-[1.75rem]">Send this to your family group</h2>
      <p className="hindi mt-3 text-[1.0625rem] leading-relaxed whitespace-pre-line">{SHARE}</p>
      <div className="mt-5 flex flex-wrap gap-2.5 print:hidden">
        <a className="btn bg-cream text-[#14161d] hover:bg-white" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          <MessageCircle size={16} /> Share on WhatsApp
        </a>
        <button className="btn btn-line" onClick={() => window.print()}>
          <Printer size={16} /> Print for the wall
        </button>
      </div>
    </section>
  )
}

export function SafetyPage() {
  return (
    <div className="min-h-dvh bg-bg">
      <Opening title="Do this first" hi="बंद कमरा, जलता हीटर, और नींद: यह मेल जानलेवा है।" picture={<Still name="window" at="50% 35%" />}>
        A closed room, a burning heater and sleep are a deadly mix. Share this with anyone who heats a bedroom in winter.
      </Opening>
      <section className="bg-razai text-cream print:bg-white print:text-black" aria-label="Emergency numbers in India">
        <div className="wrap grid gap-x-10 gap-y-6 py-8 sm:grid-cols-3">
          {NUMBERS.map((x) => (
            <a key={x.n} href={`tel:${x.n}`} className="group flex items-center gap-5">
              <span className="title tnum text-[clamp(3rem,5.4vw,4.75rem)] leading-none underline-offset-8 group-hover:underline">{x.n}</span>
              <span className="leading-snug">
                <span className="block text-[1.1875rem] font-semibold">{x.hi}</span>
                <span className="inline-flex items-center gap-1.5 text-[1rem] text-cream/85">
                  <Phone size={14} /> {x.en}
                </span>
              </span>
            </a>
          ))}
        </div>
      </section>
      <main className="day">
        <div className="wrap pt-16 pb-24 lg:pt-20">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <Panel title="Someone is drowsy, confused or has a headache in a heated room" hi="गरम कमरे में कोई सुस्त, उलझन में है या सिरदर्द है">
            <p className="mb-5 max-w-[60ch] text-muted">Headache, dizziness, feeling sick, tiredness and confusion are the first signs of carbon monoxide poisoning. Act at once:</p>
            <ol>
              {UNWELL.map(([hi, en], i) => (
                <Step key={en} i={i + 1} hi={hi} en={en} />
              ))}
            </ol>
          </Panel>
          <div className="flex flex-col gap-4">
            <Panel title="You smell gas" hi="गैस की गंध आए तो" className="bg-[#e7b27f] text-[#2b1606]">
              <ol>
                {GAS.map(([hi, en], i) => (
                  <Step key={en} i={i + 1} hi={hi} en={en} />
                ))}
              </ol>
            </Panel>
            <Share />
          </div>
        </div>
        <Panel title="Before you sleep" hi="सोने से पहले" className="mt-4 bg-surface">
          <ul className="grid gap-x-12 md:grid-cols-2">
            {BEDTIME.map(([hi, en]) => (
              <li key={en} className="flex gap-3.5 py-3">
                <Check size={18} className="mt-1 shrink-0 text-ok" />
                <span>
                  <span className="block text-[1.125rem] leading-snug font-semibold">{hi}</span>
                  <span className="block text-[1rem] text-muted">{en}</span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        <Reveal>
          <h2 className="title mt-24 text-[clamp(2.5rem,4.8vw,4.5rem)]">Myths that cost lives</h2>
        </Reveal>
        <div className="mt-10 grid gap-x-12 gap-y-10 md:grid-cols-3">
          {MYTHS.map(([hi, en, truth], k) => (
            <Reveal key={en} delay={k * 0.07} className="border-t-2 border-danger pt-5">
              <p className="title text-[1.625rem] leading-[1.35]!">{hi}</p>
              <p className="mt-2 text-muted">{en}</p>
              <p className="mt-4 text-[1.0625rem] leading-relaxed">{truth}</p>
            </Reveal>
          ))}
        </div>

        <p className="mt-14 text-[0.875rem] leading-relaxed text-faint">
          Symptoms follow the{' '}
          <a className="underline hover:text-muted" href="https://www.nhs.uk/conditions/carbon-monoxide-poisoning/" target="_blank" rel="noreferrer">
            NHS guidance on carbon monoxide poisoning
          </a>
          . This page is general safety advice, not medical advice; in an emergency, call 112.
        </p>
        </div>
      </main>
      <Foot />
    </div>
  )
}
