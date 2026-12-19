// Safety: what to do, in Hindi and English. Emergency numbers first, then what to do if someone in a heated room
// is drowsy or confused, what to do if you smell gas, a bedtime checklist, and the myths that cost lives.
import { Check, MessageCircle, Phone, Printer } from 'lucide-react'
import { Foot, PageHead, Panel, Reveal, Tag } from '../kit.tsx'
import { Header } from '../TopBar.tsx'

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
    <li className="flex gap-4 border-t border-line py-3.5 first:border-t-0 first:pt-0">
      <span className="tnum w-6 shrink-0 font-mono text-[1.375rem] leading-[1.2] text-bad">{i}</span>
      <span>
        <span className="hindi block text-[1.1875rem] leading-snug font-semibold">{hi}</span>
        <span className="mt-0.5 block text-[1rem] leading-snug text-muted">{en}</span>
      </span>
    </li>
  )
}

const SHARE = [
  'सोने से पहले हीटर या अंगीठी बंद करके कमरे से बाहर रख दीजिए।',
  'हीटर चल रहा हो तो खिड़की थोड़ी खुली रखिए।',
  'चक्कर या सिरदर्द हो तो तुरंत बाहर खुली हवा में जाइए और 112 पर फ़ोन कीजिए।',
].join('\n')

export function SafetyPage() {
  const text = `${SHARE}\n\n${window.location.origin}/safety`
  return (
    <div className="min-h-dvh">
      <Header />
      <PageHead crumb="Safety" title="Do this first" hi="बंद कमरा, जलता हीटर, और नींद: यह मेल जानलेवा है।">
        A closed room, a burning heater and sleep are a deadly mix. Share this with anyone who heats a bedroom in winter.
      </PageHead>
      <main className="wrap grid gap-4 pb-4">
        <section className="grid gap-3 sm:grid-cols-3" aria-label="Emergency numbers in India">
          {NUMBERS.map((x) => (
            <a key={x.n} href={`tel:${x.n}`} className="group flex items-center gap-5 rounded-[16px] border border-danger/40 bg-danger/10 p-5 transition hover:bg-danger/16 print:border-black">
              <span className="tnum text-[clamp(2.75rem,4.6vw,4rem)] leading-none font-extrabold text-bad">{x.n}</span>
              <span className="leading-snug">
                <span className="hindi block text-[1.1875rem] font-semibold">{x.hi}</span>
                <span className="inline-flex items-center gap-1.5 text-[1rem] text-muted">
                  <Phone size={14} /> {x.en}
                </span>
              </span>
            </a>
          ))}
        </section>

        <section className="grid gap-4 lg:grid-cols-12">
          <Panel label="Someone is drowsy, confused or has a headache in a heated room" right={<Tag tone="danger">Act now</Tag>} className="lg:col-span-7">
            <p className="hindi -mt-1 mb-3 text-[1.0625rem] text-muted">गरम कमरे में कोई सुस्त, उलझन में है या सिरदर्द है</p>
            <p className="mb-5 max-w-[60ch] text-muted">Headache, dizziness, feeling sick, tiredness and confusion are the first signs of carbon monoxide poisoning. Act at once:</p>
            <ol>
              {UNWELL.map(([hi, en], i) => (
                <Step key={en} i={i + 1} hi={hi} en={en} />
              ))}
            </ol>
          </Panel>
          <div className="grid content-start gap-4 lg:col-span-5">
            <Panel label="You smell gas" right={<span className="hindi text-[0.9375rem] text-muted">गैस की गंध आए तो</span>}>
              <ol>
                {GAS.map(([hi, en], i) => (
                  <Step key={en} i={i + 1} hi={hi} en={en} />
                ))}
              </ol>
            </Panel>
            <Panel label="Send this to your family group" className="border-ember/40">
              <p className="hindi text-[1.0625rem] leading-relaxed whitespace-pre-line">{SHARE}</p>
              <div className="no-print mt-5 flex flex-wrap gap-2.5">
                <a className="btn btn-main" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
                  <MessageCircle size={16} /> Share on WhatsApp
                </a>
                <button type="button" className="btn btn-line" onClick={() => window.print()}>
                  <Printer size={16} /> Print for the wall
                </button>
              </div>
            </Panel>
          </div>
        </section>

        <Panel label="Before you sleep" right={<span className="hindi text-[0.9375rem] text-muted">सोने से पहले</span>}>
          <ul className="grid gap-x-12 md:grid-cols-2">
            {BEDTIME.map(([hi, en]) => (
              <li key={en} className="flex gap-3.5 py-3">
                <Check size={18} className="mt-1 shrink-0 text-good" />
                <span>
                  <span className="hindi block text-[1.125rem] leading-snug font-semibold">{hi}</span>
                  <span className="block text-[1rem] text-muted">{en}</span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        <Reveal className="grid gap-4 md:grid-cols-3">
          {MYTHS.map(([hi, en, truth]) => (
            <Panel key={en} label="Myth" right={<Tag tone="danger">Costs lives</Tag>}>
              <p className="hindi text-[1.375rem] leading-snug font-bold">{hi}</p>
              <p className="mt-1 text-muted">{en}</p>
              <p className="mt-4 border-t border-line pt-4 text-[1.0625rem] leading-relaxed">{truth}</p>
            </Panel>
          ))}
        </Reveal>

        <p className="text-[0.875rem] leading-relaxed text-faint">
          Symptoms follow the{' '}
          <a className="link hover:text-muted" href="https://www.nhs.uk/conditions/carbon-monoxide-poisoning/" target="_blank" rel="noreferrer">
            NHS guidance on carbon monoxide poisoning
          </a>
          . This page is general safety advice, not medical advice; in an emergency, call 112.
        </p>
      </main>
      <Foot />
    </div>
  )
}
