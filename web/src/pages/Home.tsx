// The home page is the instrument: the demo room live on the first screen, everything it does one scroll below,
// then the other pages, what to do if someone is already unwell, and the questions people ask.
import { ArrowRight, Box, Gauge as GaugeIcon, Map, MessagesSquare, Network, Phone, PlayCircle, ShieldAlert, SlidersHorizontal, Smartphone, Users, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Dashboard } from '../Dashboard.tsx'
import { Foot, Panel, Reveal, Tag } from '../kit.tsx'
import { useRoom } from '../live.ts'
import { Shortcuts, type Shortcut } from '../keys.tsx'
import { Presenter, SCENES, setScene } from '../Presenter.tsx'
import { t } from '../lang.ts'
import { Header } from '../TopBar.tsx'
import { Tour, type TourStep } from '../Tour.tsx'

// written as functions so they are read in the language chosen at the time
const pages = (): [string, string, string, LucideIcon][] => [
  [
    '/night',
    t('Play a night', 'एक रात चलाइए'),
    t(
      'Four whole nights in about a minute each: the warning heard, ignored, a Wi-Fi cut, a safe room. Same code as the cloud.',
      'चार पूरी रातें, हर एक लगभग एक मिनट में: चेतावनी सुनी गई, अनसुनी हुई, वाई-फ़ाई कटा, कमरा सुरक्षित रहा। वही कोड जो क्लाउड में चलता है।',
    ),
    PlayCircle,
  ],
  ['/street', t('Neighbourhood', 'मोहल्ला'), t('Sixteen homes on one winter night. How many cross the line without Subah Tak, and with it.', 'सर्दियों की एक रात में सोलह घर। सुबह तक के बिना कितने घर ख़तरे की रेखा पार करते हैं, और इसके साथ कितने।'), Map],
  [
    '/accuracy',
    t('Accuracy', 'कितना सही'),
    t('Two hundred different nights tested in your browser: how often the bedtime warning came in time, and where it went wrong.', 'आपके ब्राउज़र में दो सौ अलग-अलग रातों की जाँच: सोने से पहले की चेतावनी कितनी बार समय पर आई, और कहाँ चूक हुई।'),
    GaugeIcon,
  ],
  [
    '/plan',
    t('Plan tonight', 'आज रात की योजना'),
    t('Describe your own room and heater and watch the whole night before it happens, then try the fixes.', 'अपना कमरा और हीटर चुनिए, पूरी रात पहले ही देख लीजिए, फिर उपाय आज़माइए।'),
    SlidersHorizontal,
  ],
  [
    '/system',
    t('How it works', 'कैसे काम करता है'),
    t('Every reading from the demo room moving through IoT Core, Lambda, EventBridge, Step Functions and Polly.', 'डेमो कमरे की हर रीडिंग IoT Core, Lambda, EventBridge, Step Functions और Polly से होकर कैसे गुज़रती है।'),
    Network,
  ],
  ['/box', t('The box', 'बॉक्स'), t('The sensors, the wiring, what the screen says, and how it protects the room when the internet is down.', 'सेंसर, तार, स्क्रीन पर क्या लिखा आता है, और इंटरनेट न हो तब भी यह कमरे को कैसे बचाता है।'), Box],
  [
    '/room/demo',
    t('The room phone', 'कमरे का फ़ोन'),
    t('An old phone by the bed: the forecast in big type, dim at night, the warning spoken aloud. Installs like an app.', 'बिस्तर के पास रखा एक पुराना फ़ोन: बड़े अक्षरों में पूर्वानुमान, रात में धीमी रोशनी, चेतावनी बोलकर। ऐप की तरह इंस्टॉल होता है।'),
    Smartphone,
  ],
  [
    '/family/demo',
    t('Family view', 'परिवार क्या देखता है'),
    t('What a son or daughter in another city sees: the room live, every alert as it climbs the chain, and the test runs.', 'दूसरे शहर में बैठे बेटे या बेटी को क्या दिखता है: कमरा लाइव, हर अलर्ट जैसे-जैसे आगे बढ़ता है, और जाँच के नतीजे।'),
    Users,
  ],
  [
    '/safety',
    t('Safety', 'सुरक्षा'),
    t('What to do if someone feels unwell, in Hindi and English, ready to print or send to the family group.', 'किसी की तबीयत बिगड़े तो क्या करें, हिन्दी और अंग्रेज़ी में, छापने या परिवार के ग्रुप में भेजने के लिए तैयार।'),
    ShieldAlert,
  ],
]

const first = (): [string, string][] => [
  [t('Open everything', 'सब कुछ खोल दीजिए'), t('Doors and windows, wide. Heater off, LPG regulator closed.', 'दरवाज़े और खिड़कियाँ पूरी खोलिए। हीटर बंद, एलपीजी रेगुलेटर बंद।')],
  [t('Get everyone outside', 'सबको बाहर ले जाइए'), t('Into fresh air, even if they say they are fine. Confusion is a symptom.', 'खुली हवा में, भले ही वे कहें कि ठीक हैं। उलझन होना भी एक लक्षण है।')],
  [t('Call for help', 'मदद बुलाइए'), t('If anyone will not wake up or is breathing badly: 108 or 112.', 'अगर कोई जाग नहीं रहा या साँस ठीक से नहीं ले पा रहा: 108 या 112।')],
]

const questions = (): [string, string][] => [
  [
    t('Is this a carbon monoxide alarm?', 'क्या यह कार्बन मोनोऑक्साइड अलार्म है?'),
    t(
      'No. It estimates how much combustion gas and smoke have built up, using low-cost sensors, and how far the oxygen has fallen, from the heater, the room and how fast the air changes. It measures neither carbon monoxide nor oxygen and it is not certified. If you can buy a certified CO alarm, buy one and use both.',
      'नहीं। यह सस्ते सेंसरों से अनुमान लगाता है कि कमरे में जलने की गैस और धुआँ कितना जमा हो गया है, और हीटर, कमरे और हवा बदलने की रफ़्तार से यह कि ऑक्सीजन कितनी गिरी है। यह न कार्बन मोनोऑक्साइड नापता है न ऑक्सीजन, और प्रमाणित नहीं है। अगर प्रमाणित CO अलार्म ख़रीद सकते हैं, तो ख़रीदिए और दोनों का इस्तेमाल कीजिए।',
    ),
  ],
  [
    t('Then why not just use an alarm?', 'तो सिर्फ़ अलार्म क्यों नहीं?'),
    t(
      'An alarm starts when the air is already bad, and people who are asleep may not notice it in time. Subah Tak speaks at bedtime, while opening a window is still easy.',
      'अलार्म तब बजता है जब हवा पहले ही ख़राब हो चुकी होती है, और सोए हुए लोग शायद समय पर जान न पाएँ। सुबह तक सोने से पहले बोलता है, जब खिड़की खोलना अभी आसान है।',
    ),
  ],
  [
    t('How can it know about 1 AM?', 'इसे रात 1 बजे का कैसे पता?'),
    t(
      'A closed room fills along a curve, fast at first and then slower as it leaks. The box fits that curve to the first readings of the evening and reads off when it meets the danger line. The same curve says how fast the room changes its air, and with the heater and the sleepers that gives when the oxygen could fall to 18%. Whichever comes first is the warning.',
      'बंद कमरा एक तय वक्र पर भरता है: पहले तेज़ी से, फिर धीरे, क्योंकि हवा थोड़ी-थोड़ी बाहर निकलती रहती है। बॉक्स शाम की पहली रीडिंग से वह वक्र बनाता है और देखता है कि वह ख़तरे की रेखा को कब छुएगा। वही वक्र बताता है कि कमरा अपनी हवा कितनी तेज़ी से बदलता है, और हीटर और सोने वालों के साथ इससे पता चलता है कि ऑक्सीजन कब 18% तक गिर सकती है। जो पहले आए, वही चेतावनी है।',
    ),
  ],
  [
    t('Does AI decide if a room is safe?', 'क्या AI तय करता है कि कमरा सुरक्षित है?'),
    t(
      'Never. Fixed rules make every safety decision. A language model may only reword one sentence, and its answer is thrown away unless the time and the instruction survive.',
      'कभी नहीं। सुरक्षा का हर फ़ैसला तय नियम करते हैं। भाषा मॉडल सिर्फ़ एक वाक्य को दूसरे शब्दों में कह सकता है, और अगर उसमें समय और निर्देश ज्यों के त्यों न रहें तो उसका जवाब फेंक दिया जाता है।',
    ),
  ],
  [
    t('What if the internet goes down?', 'अगर इंटरनेट चला जाए तो?'),
    t(
      'The box keeps its own danger lines: one for the air, and one for the oxygen that the cloud hands it while it is online, as a level of the heater exhaust. If either is reached, it switches the exhaust fan on and shows a warning on its screen, with or without the cloud.',
      'बॉक्स के पास अपनी ख़तरे की रेखाएँ हैं: एक हवा के लिए, और एक ऑक्सीजन के लिए, जो इंटरनेट रहते क्लाउड उसे हीटर के धुएँ के एक स्तर के रूप में देता है। कोई भी छू जाए तो यह एग्ज़ॉस्ट फ़ैन चला देता है और अपनी स्क्रीन पर चेतावनी दिखाता है, क्लाउड हो या न हो।',
    ),
  ],
  [
    t('Is this built on an earlier project?', 'क्या यह किसी पुराने प्रोजेक्ट पर बना है?'),
    t(
      'The sensor kit comes from our earlier project, BreatheIQ, and the README says so. The forecast, the bedtime flow, the alert chain and this site were built for Winter Hacks.',
      'सेंसर किट हमारे पिछले प्रोजेक्ट BreatheIQ से आई है, और README में यह लिखा है। पूर्वानुमान, सोने से पहले की चेतावनी, अलर्ट की कड़ी और यह साइट Winter Hacks के लिए बनाए गए।',
    ),
  ],
]

const tourSteps = (): TourStep[] => [
  {
    target: 'gauge',
    title: t('A bedroom with a gas heater, live', 'गैस हीटर वाला एक कमरा, लाइव'),
    service: 'IoT Core',
    text: t(
      'A simulated bedroom plays a winter night at 20× speed and sends its readings into the real AWS pipeline, exactly like a box on a wall. 100 on the dial is the danger line.',
      'एक नकली कमरा सर्दियों की रात 20 गुना रफ़्तार से चलाता है और अपनी रीडिंग असली AWS पाइपलाइन में भेजता है, ठीक दीवार पर लगे बॉक्स की तरह। डायल पर 100 ख़तरे की रेखा है।',
    ),
  },
  {
    target: 'forecast',
    title: t('When the room turns dangerous', 'कमरा कब ख़तरनाक होगा'),
    service: 'Lambda',
    text: t(
      'Every reading re-fits how the room is filling and says when the air will cross its line, or the oxygen fall to 18%, whichever comes first, as a window of times. This is the warning people get at bedtime.',
      'हर रीडिंग के साथ फिर से हिसाब लगता है कि कमरा कैसे भर रहा है और कब हवा अपनी रेखा पार करेगी या ऑक्सीजन 18% तक गिरेगी, जो भी पहले हो, समय की एक खिड़की के रूप में। यही चेतावनी लोगों को सोने से पहले मिलती है।',
    ),
  },
  {
    target: 'controls',
    title: t('Change the room yourself', 'कमरा ख़ुद बदलकर देखिए'),
    text: t(
      'Open the window or switch the heater off. Everyone watching sees it, and the forecast bends within a minute on the room’s clock.',
      'खिड़की खोलिए या हीटर बंद कीजिए। देखने वाले सबको यह दिखता है, और कमरे की घड़ी पर एक मिनट के भीतर पूर्वानुमान बदल जाता है।',
    ),
  },
  {
    target: 'voice',
    title: t('Said in Hindi, by the bed', 'बिस्तर के पास, हिन्दी में'),
    service: 'Polly',
    text: t('Amazon Polly speaks the warning on an old phone kept by the bed, while opening a window is still easy. Press play.', 'Amazon Polly बिस्तर के पास रखे पुराने फ़ोन पर चेतावनी बोलता है, जब खिड़की खोलना अभी आसान है। चलाकर सुनिए।'),
  },
  {
    target: 'chart',
    title: t('Tonight on one chart', 'आज की रात एक चार्ट पर'),
    service: 'DynamoDB',
    text: t('Measured air in orange, the fitted forecast dashed, the danger zone in red.', 'नापी गई हवा नारंगी में, पूर्वानुमान टूटी रेखा में, ख़तरे का हिस्सा लाल में।'),
  },
  {
    target: 'chain',
    title: t('If nobody acts on the warning', 'अगर चेतावनी पर कोई कुछ न करे'),
    service: 'Step Functions',
    text: t(
      'First the room: a siren, the Hindi voice, and the exhaust fan switched on through IoT Core. Then the family, a neighbour, everyone, until someone answers and the air is clean; then the fan goes off. One tap stops the escalation.',
      'पहले कमरा: सायरन, हिन्दी आवाज़, और IoT Core से एग्ज़ॉस्ट फ़ैन चालू। फिर परिवार, पड़ोसी, सब लोग, जब तक कोई जवाब न दे और हवा साफ़ न हो जाए; फिर पंखा बंद। एक टैप से कड़ी आगे बढ़ना रुक जाती है।',
    ),
  },
  {
    target: 'telegram',
    title: t('What the family gets', 'परिवार को क्या मिलता है'),
    service: 'Telegram',
    text: t('A Hindi voice note and one button. A daughter in Bengaluru can wake her mother in Bareilly.', 'हिन्दी में एक वॉइस नोट और एक बटन। बेंगलुरु में बैठी बेटी बरेली में अपनी माँ को जगा सकती है।'),
  },
  {
    target: 'aws',
    title: t('AWS, as it happens', 'AWS में अभी क्या हो रहा है'),
    text: t('Each line is something AWS just did with this room. The How it works page draws it on the full map.', 'हर लाइन वह काम है जो AWS ने अभी इस कमरे के लिए किया। "कैसे काम करता है" पन्ना इसे पूरे नक्शे पर दिखाता है।'),
  },
  {
    target: 'report',
    title: t('The morning report', 'सुबह की रिपोर्ट'),
    text: t('The night in one sentence and one chart, ready to send to the family group.', 'पूरी रात एक वाक्य और एक चार्ट में, परिवार के ग्रुप में भेजने के लिए तैयार।'),
  },
  {
    title: t('Now watch a whole night', 'अब पूरी रात देखिए'),
    text: (
      <>
        <a href="/night" className="link text-ink">
          {t('Play a night', 'एक रात चलाइए')}
        </a>{' '}
        {t('shows four nights in about a minute each, including the alarm and the family alert. The', 'में चार रातें हैं, हर एक लगभग एक मिनट में, अलार्म और परिवार के अलर्ट समेत।')}{' '}
        <a href="/street" className="link text-ink">
          {t('Neighbourhood', 'मोहल्ला')}
        </a>{' '}
        {t('shows what it does for sixteen homes.', 'पन्ना दिखाता है कि सोलह घरों के लिए यह क्या करता है।')}
      </>
    ),
  },
]

export function Home() {
  const live = useRoom('demo')
  const [tour, setTour] = useState(false)
  const [demo, setDemo] = useState(false)
  const keys: Shortcut[] = [
    { key: 'g', label: t('60-second tour', '60 सेकंड का टूर'), run: () => setTour(true) },
    { key: 'p', label: t('Demo controls', 'डेमो कंट्रोल'), run: () => setDemo((d) => !d) },
    ...SCENES.map((sc, k) => ({ key: sc.key, label: sc.name, run: () => void setScene(live, k) })),
    { key: 'n', label: t('Play a night', 'एक रात चलाइए'), run: () => (window.location.href = '/night') },
    { key: 'Escape', shows: 'Esc', label: t('Close', 'बंद कीजिए'), run: () => (setDemo(false), setTour(false)) },
  ]
  return (
    <div className="min-h-dvh">
      <Header room={live.room} onTour={() => setTour(true)} />
      <main className="wrap">
        <Dashboard live={live} onDemo={() => setDemo(true)} />

        <Reveal className="grid gap-4 pt-10 pb-4 md:grid-cols-2 lg:grid-cols-3">
          {pages().map(([href, name, text, Icon]) => (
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
              <p className="mono text-ember">{t('Why it exists', 'यह क्यों बना')}</p>
              <p className="title mt-3 text-[clamp(1.75rem,2.6vw,2.5rem)]">
                {t('Alarms ring when the air is already bad. People who are asleep may not notice in time.', 'अलार्म तब बजते हैं जब हवा पहले ही ख़राब हो चुकी होती है। सोए हुए लोग शायद समय पर जान न पाएँ।')}
              </p>
              <p className="mt-4 leading-relaxed text-muted">
                {t(
                  'Every winter in North India families warm closed bedrooms with an LPG heater or a coal angithi, often because the power goes out at night. The room fills with gas nobody can see or smell. An AIIMS New Delhi study found 95% of fatal carbon monoxide cases happen in winter.',
                  'हर सर्दी उत्तर भारत में परिवार बंद कमरों को एलपीजी हीटर या कोयले की अंगीठी से गरम करते हैं, अक्सर इसलिए कि रात में बिजली चली जाती है। कमरा ऐसी गैस से भर जाता है जो न दिखती है, न उसकी गंध आती है। एम्स नई दिल्ली के एक अध्ययन में कार्बन मोनोऑक्साइड से हुई 95% मौतें सर्दियों में पाई गईं।',
                )}
              </p>
            </div>
            <p className="text-[1.0625rem] font-semibold">{t('Subah Tak speaks at bedtime, while opening a window is still easy.', 'सुबह तक सोने से पहले बोलता है, जब खिड़की खोलना अभी आसान है।')}</p>
          </section>
          <section className="panel p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="mono text-bad">{t('If someone feels unwell right now', 'अगर अभी किसी की तबीयत बिगड़ रही है')}</p>
              <Tag tone="danger">{t('Act first, read later', 'पहले कदम उठाइए, पढ़िए बाद में')}</Tag>
            </div>
            <ol className="mt-4 grid gap-3 sm:grid-cols-3">
              {first().map(([step, d], k) => (
                <li key={step} className="tile p-4">
                  <p className="tnum font-mono text-[1.5rem] font-medium text-bad">{k + 1}</p>
                  <p className="mt-1 font-bold">{step}</p>
                  <p className="mt-1 text-[0.9375rem] leading-snug text-muted">{d}</p>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="tel:112" className="btn bg-danger text-white hover:brightness-110">
                <Phone size={16} /> {t('Call 112', '112 पर फ़ोन')}
              </a>
              <a href="tel:108" className="btn btn-line">
                <Phone size={16} /> {t('Ambulance 108', 'एम्बुलेंस 108')}
              </a>
              <a href="/safety" className="btn btn-line">
                {t('Full safety guide', 'पूरी सुरक्षा गाइड')} <ArrowRight size={16} />
              </a>
            </div>
          </section>
        </Reveal>

        <Reveal className="py-4">
          <Panel label={t('Questions people ask', 'लोग क्या पूछते हैं')} right={<MessagesSquare size={16} className="text-faint" />}>
            <dl className="grid gap-x-8 gap-y-6 md:grid-cols-2 lg:grid-cols-3">
              {questions().map(([q, a]) => (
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
      <Tour steps={tourSteps()} open={tour} onClose={() => setTour(false)} />
      <Presenter live={live} open={demo} onClose={() => setDemo(false)} />
      <Shortcuts keys={keys} />
    </div>
  )
}
