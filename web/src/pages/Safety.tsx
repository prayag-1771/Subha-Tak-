// Safety: what to do, in Hindi and English. Emergency numbers first, then what to do if someone in a heated room
// is drowsy or confused, what to do if you smell gas, a bedtime checklist, and the myths that cost lives.
import { AlertTriangle, Ban, Check, Flame, MessageCircle, Phone, Printer, Wind } from 'lucide-react'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { TopBar } from '../TopBar.tsx'
import { PixelHouse } from '../NightStrip.tsx'
import { FRAME, Foot, PageHead } from '../winter.tsx'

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
    <li className="flex gap-4 border-t border-line py-3.5 first:border-t-0">
      <span className="tnum grid h-8 w-8 shrink-0 place-items-center rounded-[4px] bg-ink text-[0.875rem] font-semibold text-white">{i}</span>
      <span>
        <span className="hindi block text-[1.0625rem] leading-snug text-ink">{hi}</span>
        <span className="mt-0.5 block text-[0.875rem] text-muted">{en}</span>
      </span>
    </li>
  )
}

function Panel({ icon, title, hi, children, tone = 'plain' }: { icon: ReactNode; title: string; hi: string; children: ReactNode; tone?: 'plain' | 'warn' }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.6 }}
      className={`rounded-md border p-6 ${tone === 'warn' ? 'border-[#ecd9a4] bg-[#fff9e9]' : 'border-line bg-white'}`}
    >
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-[4px] bg-ink/[0.06]">{icon}</span>
        <div>
          <h2 className="text-[1.125rem] font-semibold">{title}</h2>
          <p className="hindi text-[0.9375rem] text-muted">{hi}</p>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </motion.section>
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
    <section className="flex flex-1 flex-col justify-center rounded-md border-2 border-accent bg-white p-6">
      <h2 className="text-[1.125rem] font-semibold">Send this to your family group</h2>
      <p className="hindi mt-3 text-[0.9375rem] leading-relaxed whitespace-pre-line text-muted">{SHARE}</p>
      <div className="mt-5 flex flex-wrap gap-2.5 print:hidden">
        <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          <MessageCircle size={16} /> Share on WhatsApp
        </a>
        <button className="btn btn-ghost" onClick={() => window.print()}>
          <Printer size={16} /> Print for the wall
        </button>
      </div>
    </section>
  )
}

export function SafetyPage() {
  return (
    <div className="min-h-dvh bg-bg">
      <TopBar live={false} />
      <PageHead label="Safety" title="Do this first" hi="बंद कमरा, जलता हीटर, और नींद: यह मेल जानलेवा है।" art={<PixelHouse level={0} window="crack" size={176} />}>
        A closed room, a burning heater and sleep are a deadly mix. Share this with anyone who heats a bedroom in winter.
      </PageHead>
      <main className={`${FRAME} pt-10 pb-20`}>

        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.15 }}
          className="border-2 border-bad"
        >
          <p className="flex items-center gap-2 bg-bad px-6 py-2.5 text-[0.9375rem] font-medium text-white">
            <AlertTriangle size={17} /> Emergency numbers in India · <span className="hindi">आपातकालीन नंबर</span>
          </p>
          <div className="grid divide-line max-sm:divide-y sm:grid-cols-3 sm:divide-x">
            {NUMBERS.map((x) => (
              <a key={x.n} href={`tel:${x.n}`} className="group flex items-center gap-4 px-6 py-6 transition-colors hover:bg-bad/5">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-bad/10 text-bad transition group-hover:bg-bad group-hover:text-white">
                  <Phone size={18} />
                </span>
                <span>
                  <span className="title tnum block text-[2.5rem] leading-none text-ink">{x.n}</span>
                  <span className="mt-1 block text-[0.8125rem] text-muted">
                    <span className="hindi">{x.hi}</span> · {x.en}
                  </span>
                </span>
              </a>
            ))}
          </div>
        </motion.section>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <Panel icon={<Wind size={18} className="text-accent" />} title="Someone is drowsy, confused or has a headache in a heated room" hi="गरम कमरे में कोई सुस्त, उलझन में है या सिरदर्द है">
            <p className="mb-2 text-[0.875rem] text-muted">Headache, dizziness, feeling sick, tiredness and confusion are the first signs of carbon monoxide poisoning. Act at once:</p>
            <ol>
              {UNWELL.map(([hi, en], i) => (
                <Step key={en} i={i + 1} hi={hi} en={en} />
              ))}
            </ol>
          </Panel>
          <div className="flex flex-col gap-5">
            <Panel icon={<Flame size={18} className="text-warn" />} title="You smell gas" hi="गैस की गंध आए तो" tone="warn">
              <ol>
                {GAS.map(([hi, en], i) => (
                  <Step key={en} i={i + 1} hi={hi} en={en} />
                ))}
              </ol>
            </Panel>
            <Share />
          </div>
        </div>
        <div className="mt-5">
            <Panel icon={<Check size={18} className="text-ok" />} title="Before you sleep" hi="सोने से पहले">
              <ul className="grid gap-x-12 md:grid-cols-2">
                {BEDTIME.map(([hi, en]) => (
                  <li key={en} className="flex gap-3 border-t border-line py-3">
                    <Check size={16} className="mt-1 shrink-0 text-ok" />
                    <span>
                      <span className="hindi block text-[1rem] leading-snug text-ink">{hi}</span>
                      <span className="block text-[0.8125rem] text-muted">{en}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
        </div>

        <h2 className="title mt-16 text-[clamp(1.75rem,3.4vw,2.75rem)] text-ink">Myths that cost lives</h2>
        <div className="mt-5 grid gap-5 md:grid-cols-3">
          {MYTHS.map(([hi, en, truth]) => (
            <motion.section
              key={en}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6 }}
              className="panel p-6"
            >
              <Ban size={20} className="text-bad" />
              <p className="hindi mt-4 text-[1.0625rem] leading-snug text-ink line-through decoration-bad/60">{hi}</p>
              <p className="mt-1 text-[0.875rem] text-muted line-through decoration-bad/40">{en}</p>
              <p className="mt-4 text-[0.9375rem] leading-relaxed text-ink/90">{truth}</p>
            </motion.section>
          ))}
        </div>

        <p className="mt-10 text-[0.8125rem] leading-relaxed text-faint">
          Symptoms follow the{' '}
          <a className="underline hover:text-muted" href="https://www.nhs.uk/conditions/carbon-monoxide-poisoning/" target="_blank" rel="noreferrer">
            NHS guidance on carbon monoxide poisoning
          </a>
          . This page is general safety advice, not medical advice; in an emergency, call 112.
        </p>
      </main>
      <Foot />
    </div>
  )
}
