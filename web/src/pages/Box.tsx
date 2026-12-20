// The box on the wall: what it is made of, how it is wired, what its screen says, how it talks to AWS, and what it
// does by itself when the internet is down. Every detail here is from firmware/subah_tak_box and bridge/bridge.mjs.
import { ArrowRight, Cable, Cpu, Fan, Gauge as GaugeIcon, ShieldCheck, Thermometer, Wifi, WifiOff, Wind } from 'lucide-react'
import { BoxConnect } from '../BoxConnect.tsx'
import { BoxWifi } from '../BoxWifi.tsx'
import { Foot, PageHead, Panel, Tag } from '../kit.tsx'
import { Lcd, lcdClimate, lcdLines } from '../Lcd.tsx'
import { readRoom, useRoom } from '../live.ts'
import { Header } from '../TopBar.tsx'
import { t } from '../lang.ts'

// Each row: what it is, then the words in English and in Hindi. Read at render time, so the language switch applies.
const parts = (): [typeof Cpu, string, string, string][] => [
  [
    Cpu,
    'Arduino Mega 2560',
    t(
      'Reads every sensor every 2 seconds, keeps the room’s clean-air baseline and its own danger lines for the air and the oxygen, drives the screen and the fan relay.',
      'हर 2 सेकंड में हर सेंसर पढ़ता है, कमरे की साफ़ हवा का आधार और अपनी ख़तरे की रेखा याद रखता है, स्क्रीन और पंखे का रिले चलाता है।',
    ),
    t('USB to the bridge', 'USB से ब्रिज तक'),
  ],
  [
    Wind,
    'PMS7003',
    t(
      'Laser dust sensor: PM1, PM2.5 and PM10, all three stored and shown. Coal and wood smoke show up here first; PM2.5 goes into the index.',
      'लेज़र से धूल नापने वाला सेंसर: PM1, PM2.5 और PM10, तीनों सहेजे और दिखाए जाते हैं। कोयले और लकड़ी का धुआँ सबसे पहले यहीं दिखता है; इंडेक्स में PM2.5 जाता है।',
    ),
    'TX → D11, RX ← D12',
  ],
  [GaugeIcon, 'MQ-2', t('Combustible gas: LPG and smoke. Read from its analog output, compared with clean air.', 'जलने वाली गैस: LPG और धुआँ। इसके analog आउटपुट से पढ़ा जाता है, और साफ़ हवा से मिलाया जाता है।'), 'AO → A0'],
  [GaugeIcon, 'MQ-135', t('Combustion gases and stale air, including the CO₂ people breathe out.', 'जलने से बनी गैसें और बासी हवा, जिसमें साँस से निकली CO₂ भी है।'), 'AO → A1'],
  [
    Thermometer,
    'DHT11',
    t(
      'Temperature and humidity. A 2 °C rise marks when the heater went on, a 2 °C fall when it went off or the room was aired: on the dashboard and in the morning report. Not part of the index or any alarm.',
      'तापमान और नमी। 2 °C बढ़ना बताता है कि हीटर कब चला, 2 °C गिरना कि कब बंद हुआ या हवा आई: डैशबोर्ड पर और सुबह की रिपोर्ट में। इंडेक्स या किसी अलार्म का हिस्सा नहीं।',
    ),
    'D8',
  ],
  [Fan, t('Relay + exhaust fan', 'रिले + एग्ज़ॉस्ट पंखा'), t('Active-low relay on the exhaust fan. The cloud switches it, and so does the box itself.', 'एग्ज़ॉस्ट पंखे पर active-low रिले। इसे क्लाउड भी चलाता है, और बॉक्स ख़ुद भी।'), 'D26'],
  [
    Cable,
    '16×2 LCD',
    t('What the room sees on the wall: PM2.5 taking turns with the temperature and humidity, the fan, and one line in Hinglish.', 'दीवार पर कमरे को यही दिखता है: PM2.5 और बारी-बारी से तापमान और नमी, पंखा, और हिंग्लिश में एक लाइन।'),
    'RS, EN, D4–D7 = 2, 3, 4, 5, 6, 7',
  ],
  [
    ShieldCheck,
    t('Ozone relays', 'ओज़ोन रिले'),
    t('Part of the old kit. Held off in firmware: Subah Tak never runs an ozone generator.', 'पुरानी किट का हिस्सा। फ़र्मवेयर इन्हें बंद रखता है: सुबह तक कभी ओज़ोन जनरेटर नहीं चलाता।'),
    t('D53, D51 held OFF', 'D53, D51 बंद'),
  ],
]

const screen = (): [string, string, string][] => [
  ['Garam ho raha...', t('Warming up', 'गरम हो रहा है'), t('The MQ sensors need two minutes to heat, then 30 readings set the clean-air baseline.', 'MQ सेंसर को गरम होने में दो मिनट लगते हैं, फिर 30 रीडिंग से साफ़ हवा का आधार बनता है।')],
  ['KHIDKI KHOLIYE', t('Open the window', 'खिड़की खोलिए'), t('After the bedtime warning.', 'सोने से पहले की चेतावनी के बाद।')],
  ['AAJ RAAT SAFE', t('Safe tonight', 'आज रात सुरक्षित'), t('When the forecast settles under the line.', 'जब अनुमान रेखा के नीचे ठहर जाए।')],
  ['UTHIYE! KHATRA', t('Wake up! Danger', 'उठिए! ख़तरा'), t('The cloud’s alarm.', 'क्लाउड का अलार्म।')],
  ['KHATRA! KHIDKI!', t('Danger! Window!', 'ख़तरा! खिड़की!'), t('The box’s own line crossed, with or without the internet.', 'बॉक्स की अपनी रेखा पार हुई, इंटरनेट हो या न हो।')],
  ['O2 KAM! KHIDKI!', t('Oxygen low! Window!', 'ऑक्सीजन कम! खिड़की!'), t('The oxygen line the cloud handed the box is reached, with or without the internet.', 'क्लाउड की दी हुई ऑक्सीजन रेखा छू गई, इंटरनेट हो या न हो।')],
  ['HAWA SAAF HAI', t('The air is clean', 'हवा साफ़ है'), t('After the all-clear.', 'सब ठीक होने के बाद।')],
]

const setup = (): [string, string][] => [
  [
    t('Flash the box', 'बॉक्स में फ़र्मवेयर डालिए'),
    t('Open firmware/subah_tak_box in the Arduino IDE, move the MQ jumpers from DO to AO, upload to the Mega.', 'Arduino IDE में firmware/subah_tak_box खोलिए, MQ के जम्पर DO से AO पर कीजिए, और Mega पर अपलोड कीजिए।'),
  ],
  [
    t('Give it a certificate', 'उसे सर्टिफ़िकेट दीजिए'),
    t(
      'node scripts/provision-box.mjs --room <id>: AWS IoT Core issues the box its own X.509 certificate and thing; it can only publish its own telemetry and hear its own commands, shadow and jobs.',
      'node scripts/provision-box.mjs --room <id>: AWS IoT Core बॉक्स को अपना X.509 सर्टिफ़िकेट और thing देता है; बॉक्स बस अपनी रीडिंग भेज सकता है और अपने ही आदेश, shadow और jobs सुन सकता है।',
    ),
  ],
  [
    t('Put it on Wi-Fi, or run the bridge', 'Wi-Fi पर लगाइए, या ब्रिज चलाइए'),
    t(
      'Flash firmware/subah_tak_wifi onto the ESP8266 with the certificate in secrets.h, or for development: cd bridge && node bridge.mjs --port COM5. Either way each line goes to subahtak/<room>/telemetry over MQTT and TLS.',
      'ESP8266 पर firmware/subah_tak_wifi डालिए, सर्टिफ़िकेट secrets.h में, या बनाते समय: cd bridge && node bridge.mjs --port COM5. दोनों में हर लाइन MQTT और TLS से subahtak/<room>/telemetry पर जाती है।',
    ),
  ],
  [
    t('Let it learn clean air', 'उसे साफ़ हवा सीखने दीजिए'),
    t(
      'Two minutes of warm-up, then 30 readings in fresh air become this box’s baseline. Cheap sensors drift; their own baseline keeps them honest.',
      'दो मिनट गरम होने के बाद, ताज़ी हवा की 30 रीडिंग इस बॉक्स का आधार बनती हैं। सस्ते सेंसर खिसकते हैं; उनका अपना आधार उन्हें सही रखता है।',
    ),
  ],
  [
    t('Let it learn the room', 'उसे कमरा सीखने दीजिए'),
    t(
      'On the first nights the cloud fits how fast this room breathes. After that the window around the bedtime forecast narrows; the Accuracy page shows by how much.',
      'पहली रातों में क्लाउड सीखता है कि यह कमरा कितनी तेज़ी से साँस लेता है। उसके बाद सोने से पहले वाले अनुमान का दायरा छोटा होता है; कितना, यह "कितना सही" पन्ने पर है।',
    ),
  ],
  [t('Link the family', 'परिवार को जोड़िए'), t('Family and a neighbour open the Telegram bot with the room’s code. That is the whole setup on their side.', 'परिवार और एक पड़ोसी कमरे के कोड से Telegram बॉट खोलते हैं। उनकी तरफ़ बस इतना ही करना है।')],
]

/** The box as it hangs on the wall, each part labelled where it sits. The screen and the fan follow the live room. */
function BoxDrawing({ lines, fan }: { lines: [string, string]; fan: boolean }) {
  const mesh = (cx: number, cy: number) => (
    <g>
      <circle cx={cx} cy={cy} r="25" fill="#2f6fb5" />
      <circle cx={cx} cy={cy} r="19" fill="url(#steel)" stroke="#5d6670" strokeWidth="1.5" />
      {[-12, -6, 0, 6, 12].map((d) => (
        <g key={d} stroke="#4a525b" strokeWidth="1">
          <line x1={cx + d} y1={cy - Math.sqrt(19 ** 2 - d ** 2)} x2={cx + d} y2={cy + Math.sqrt(19 ** 2 - d ** 2)} />
          <line y1={cy + d} x1={cx - Math.sqrt(19 ** 2 - d ** 2)} y2={cy + d} x2={cx + Math.sqrt(19 ** 2 - d ** 2)} />
        </g>
      ))}
      <ellipse cx={cx - 6} cy={cy - 8} rx="7" ry="4" fill="#fff" opacity="0.18" />
    </g>
  )
  const label = (x: number, y: number, a: string, b: string, anchor: 'start' | 'middle' | 'end' = 'middle') => (
    <g fontFamily="JetBrains Mono, monospace" textAnchor={anchor}>
      <text x={x} y={y} fontSize="11.5" fill="var(--text)">
        {a}
      </text>
      <text x={x} y={y + 14} fontSize="10" fill="var(--faint)">
        {b}
      </text>
    </g>
  )
  return (
    <svg
      viewBox="0 0 540 360"
      className="w-full"
      role="img"
      aria-label={t('The Subah Tak box: a screen, three air sensors, a temperature sensor and the exhaust fan on a relay', 'सुबह तक का बॉक्स: एक स्क्रीन, हवा के तीन सेंसर, तापमान का सेंसर और रिले पर एग्ज़ॉस्ट पंखा')}
    >
      <defs>
        <linearGradient id="shell" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#34302b" />
          <stop offset="1" stopColor="#1e1c19" />
        </linearGradient>
        <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c9cdd2" />
          <stop offset="1" stopColor="#7d848c" />
        </linearGradient>
      </defs>
      {/* shadow on the wall, then the case */}
      <rect x="30" y="30" width="330" height="252" rx="18" fill="#000" opacity="0.35" />
      <rect x="20" y="18" width="330" height="252" rx="18" fill="url(#shell)" stroke="var(--border-strong)" />
      <rect x="21" y="19" width="328" height="3" rx="1.5" fill="#fff" opacity="0.08" />
      {/* the 16x2 screen */}
      <rect x="42" y="40" width="286" height="76" rx="8" fill="#0b0a09" />
      <rect x="52" y="49" width="266" height="58" rx="3" fill="var(--lcd-bg)" />
      <g fontFamily="JetBrains Mono, monospace" fontSize="17" fill="var(--lcd-on)" fontWeight="500" letterSpacing="2.2">
        <text x="62" y="73">
          {lines[0].padEnd(16).slice(0, 16)}
        </text>
        <text x="62" y="97">
          {lines[1].padEnd(16).slice(0, 16)}
        </text>
      </g>
      {/* sensors */}
      {mesh(80, 168)}
      {mesh(150, 168)}
      <rect x="196" y="146" width="30" height="42" rx="4" fill="#3d86d9" />
      {[0, 1, 2, 3, 4].map((k) => (
        <rect key={k} x="201" y={151 + k * 7} width="20" height="3.5" rx="1" fill="#1f4f87" />
      ))}
      <rect x="244" y="140" width="84" height="58" rx="5" fill="url(#steel)" stroke="#5d6670" />
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <rect key={k} x={254 + k * 11} y="150" width="5" height="26" rx="2" fill="#4a525b" />
      ))}
      <rect x="250" y="184" width="72" height="8" rx="2" fill="#5d6670" opacity="0.6" />
      {label(80, 218, 'MQ-2', 'LPG')}
      {label(150, 218, 'MQ-135', t('gases', 'गैसें'))}
      {label(211, 218, 'DHT11', '°C %')}
      {label(286, 218, 'PMS7003', t('smoke', 'धुआँ'))}
      <text x="185" y="258" textAnchor="middle" fontSize="10" fill="var(--faint)" fontFamily="JetBrains Mono, monospace">
        {t('ARDUINO MEGA INSIDE · 16×2 LCD', 'अंदर ARDUINO MEGA · 16×2 LCD')}
      </text>
      {/* wire to the relay and the fan */}
      <path d="M350 110 C 380 110, 385 92, 404 92" fill="none" stroke="#c0392b" strokeWidth="2.5" />
      <path d="M350 118 C 384 118, 388 100, 404 100" fill="none" stroke="#222" strokeWidth="2.5" />
      <rect x="400" y="30" width="124" height="124" rx="14" fill="url(#shell)" stroke="var(--border-strong)" />
      <circle cx="462" cy="92" r="50" fill="#0d0c0b" />
      <g className={fan ? 'animate-spin' : undefined} style={{ transformBox: 'fill-box', transformOrigin: 'center', animationDuration: '0.9s' }}>
        <circle cx="462" cy="92" r="46" fill="none" />
        {[0, 120, 240].map((a) => (
          <path key={a} d="M462 92 C 470 70, 492 62, 500 74 C 492 86, 476 92, 462 92 Z" fill={fan ? 'var(--ok)' : '#4a453e'} transform={`rotate(${a} 462 92)`} />
        ))}
      </g>
      <circle cx="462" cy="92" r="8" fill="#2b2824" stroke="#4a453e" />
      {label(462, 176, fan ? t('Exhaust fan · ON', 'एग्ज़ॉस्ट पंखा · चालू') : t('Exhaust fan · off', 'एग्ज़ॉस्ट पंखा · बंद'), t('relay on D26', 'D26 पर रिले'))}
      {/* USB to the bridge */}
      <path d="M185 270 C 185 306, 250 306, 300 318" fill="none" stroke="#3a3631" strokeWidth="5" strokeLinecap="round" />
      <rect x="298" y="308" width="26" height="18" rx="3" fill="#5d6670" />
      {label(334, 314, 'USB → bridge → AWS IoT Core', 'MQTT, TLS, X.509', 'start')}
    </svg>
  )
}

export function BoxPage() {
  const { room } = useRoom('demo', 30)
  const n = readRoom(room)
  const r = room?.state?.reading
  return (
    <div className="min-h-dvh">
      <Header room={room} />
      <PageHead
        crumb={t('The box', 'बॉक्स')}
        title={t('A box on the wall that learns the room', 'दीवार पर एक डिब्बा, जो कमरे को समझता है')}
        hi="दीवार पर एक डिब्बा, जो कमरे को समझता है"
        right={
          <div className="w-full lg:w-[560px]">
            <BoxDrawing lines={lcdLines(r?.pm25, Boolean(n?.fan), room?.lastMessage?.kind, n?.status === 'danger-now' && !room?.episode?.incidentId)} fan={Boolean(n?.fan)} />
          </div>
        }
      >
        {t(
          'The same sensor kit as our earlier project, BreatheIQ, with new firmware. No new hardware: an Arduino Mega, three air sensors, a screen and a relay for the exhaust fan.',
          'हमारे पिछले प्रोजेक्ट BreatheIQ वाली ही सेंसर किट, नए फ़र्मवेयर के साथ। कोई नया हार्डवेयर नहीं: एक Arduino Mega, हवा के तीन सेंसर, एक स्क्रीन और एग्ज़ॉस्ट पंखे के लिए रिले।',
        )}
      </PageHead>
      <main className="wrap grid gap-4 pb-4">
        <BoxConnect />
        <section className="grid gap-4 lg:grid-cols-12">
          <Panel label={t('The demo room’s screen, right now', 'डेमो कमरे की स्क्रीन, अभी')} right={<Tag tone="ok">{t('Live', 'लाइव')}</Tag>} className="lg:col-span-5">
            <Lcd lines={lcdLines(r?.pm25, Boolean(n?.fan), room?.lastMessage?.kind, n?.status === 'danger-now' && !room?.episode?.incidentId)} alt={lcdClimate(r?.temp, r?.rh, Boolean(n?.fan))} />
            <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted">
              {t(
                'The second line is whatever the cloud last told the room, or the box’s own warning if its danger line is crossed.',
                'दूसरी लाइन में वही होता है जो क्लाउड ने कमरे से आख़िरी बार कहा, या बॉक्स की अपनी चेतावनी, अगर उसकी ख़तरे की रेखा पार हो गई हो।',
              )}
            </p>
            <pre className="mt-4 overflow-x-auto rounded-[12px] bg-surface-2 p-4 font-mono text-[0.8125rem] leading-relaxed text-muted">
              {`{"pm1":31,"pm25":${r?.pm25 ?? 48},"pm10":55,"gas":${r?.gas ?? 236},\n "air":${r?.air ?? 251},"temp":${r?.temp ?? 19.5},"rh":${r?.rh ?? 61},\n "fan":${n?.fan ? 1 : 0},"localDanger":0,"oxyDanger":0,"oxyLine":${room?.state?.boxLine?.on ?? 0},"warm":1}`}
            </pre>
            <p className="mt-2 text-[0.8125rem] text-faint">
              {t(
                'The line format, with an example: the box sends one every 2 seconds on USB serial at 115200 baud. Commands come back on the same line: F1 / F0 switch the fan, L<text> sets the screen’s second line, O<on>,<off> hands it the room’s oxygen line.',
                'लाइन का ढाँचा, एक उदाहरण के साथ: बॉक्स हर 2 सेकंड में USB सीरियल पर 115200 baud से एक लाइन भेजता है। आदेश उसी रास्ते लौटते हैं: F1 / F0 पंखा चालू या बंद करते हैं, L<text> स्क्रीन की दूसरी लाइन लिखता है, O<on>,<off> उसे कमरे की ऑक्सीजन रेखा देता है।',
              )}
            </p>
          </Panel>
          <Panel label={t('What the screen says', 'स्क्रीन क्या कहती है')} className="lg:col-span-7">
            <div className="grid gap-3 sm:grid-cols-2">
              {screen().map(([line, en, when]) => (
                <div key={line} className="tile p-3">
                  <Lcd lines={['PM2.5 48', line]} />
                  <p className="mt-2 font-semibold">{en}</p>
                  <p className="text-[0.8125rem] leading-snug text-faint">{when}</p>
                </div>
              ))}
            </div>
          </Panel>
        </section>

        <Panel label={t('What it is made of', 'यह किससे बना है')} right={<Tag>{t('Firmware pins', 'फ़र्मवेयर के पिन')}</Tag>}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {parts().map(([Icon, name, what, pins]) => (
              <div key={name} className="tile flex flex-col p-4">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-ember/12 text-ember">
                  <Icon size={17} />
                </span>
                <p className="mt-3 font-bold">{name}</p>
                <p className="mt-1 flex-1 text-[0.875rem] leading-snug text-muted">{what}</p>
                <p className="mt-3 font-mono text-[0.8125rem] text-ink">{pins}</p>
              </div>
            ))}
          </div>
        </Panel>

        <section className="grid gap-4 lg:grid-cols-12">
          <Panel
            label={t('When the internet is down', 'जब इंटरनेट न हो')}
            right={
              <Tag tone="ember">
                <WifiOff size={12} /> {t('Offline', 'ऑफ़लाइन')}
              </Tag>
            }
            className="lg:col-span-6"
          >
            <p className="title text-[clamp(1.5rem,2.2vw,2rem)]">{t('The box keeps its own danger lines.', 'बॉक्स अपनी ख़तरे की रेखाएँ ख़ुद रखता है।')}</p>
            <p className="mt-3 leading-relaxed text-muted">
              {t(
                'It scores the air the same way the cloud does, against its own clean-air baseline. If the level reaches the line, it switches the exhaust fan on and shows KHATRA! KHIDKI! on its screen, whether or not a command can reach it. The fan stays on until the air has been under half the line for two minutes.',
                'यह हवा को क्लाउड की तरह ही, अपनी साफ़ हवा के आधार से तौलता है। अगर स्तर रेखा तक पहुँचे, तो यह एग्ज़ॉस्ट पंखा चला देता है और स्क्रीन पर KHATRA! KHIDKI! दिखाता है, चाहे कोई आदेश पहुँचे या न पहुँचे। पंखा तब तक चलता है जब तक हवा दो मिनट तक आधी रेखा से नीचे न रहे।',
              )}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[
                ['100', t('fan on', 'पंखा चालू')],
                ['< 50', t('for 2 min', '2 मिनट तक')],
                [t('off', 'बंद'), t('fan off', 'पंखा बंद')],
              ].map(([a, b]) => (
                <div key={b} className="tile px-3 py-3">
                  <p className="tnum font-mono text-[1.375rem] font-medium">{a}</p>
                  <p className="text-[0.8125rem] text-faint">{b}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 leading-relaxed text-muted">
              {t(
                'The kit has no oxygen sensor, but the heater’s share of the oxygen used rises and falls with its exhaust. So while it is online, the cloud works out tonight’s exhaust level at which the oxygen could be down to 18% with the heater on high, and hands it to the box. Offline, the box runs the fan at that level too and shows O2 KAM! KHIDKI!, until the exhaust is back under the level at which the oxygen is above 19.5%.',
                'किट में ऑक्सीजन सेंसर नहीं है, पर हीटर जितनी ऑक्सीजन लेता है वह उसके धुएँ के साथ बढ़ती-घटती है। इसलिए इंटरनेट रहते क्लाउड आज रात का वह धुएँ का स्तर निकालता है जिस पर तेज़ आँच में ऑक्सीजन 18% तक गिर सकती है, और बॉक्स को दे देता है। इंटरनेट न हो तो बॉक्स उस स्तर पर भी पंखा चलाता है और O2 KAM! KHIDKI! दिखाता है, जब तक धुआँ उस स्तर से नीचे न आ जाए जिस पर ऑक्सीजन 19.5% से ऊपर हो।',
              )}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              {[
                [room?.state?.boxLine ? String(room.state.boxLine.on) : '—', t('exhaust: fan on', 'धुआँ: पंखा चालू')],
                [room?.state?.boxLine ? `< ${room.state.boxLine.off}` : '—', t('for 2 min', '2 मिनट तक')],
                [t('off', 'बंद'), t('fan off', 'पंखा बंद')],
              ].map(([a, b]) => (
                <div key={b} className="tile px-3 py-3">
                  <p className="tnum font-mono text-[1.375rem] font-medium">{a}</p>
                  <p className="text-[0.8125rem] text-faint">{b}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[0.8125rem] text-faint">{t("The demo room's line tonight, from its estimate; it changes with the room and the heater.", 'डेमो कमरे की आज रात की रेखा, उसके अनुमान से; कमरे और हीटर के साथ बदलती है।')}</p>
            <a href="/night#offline" className="btn btn-line mt-4">
              {t('Watch a night without Wi-Fi', 'बिना Wi-Fi की एक रात देखिए')} <ArrowRight size={16} />
            </a>
          </Panel>
          <Panel
            label={t('How it talks to AWS', 'यह AWS से कैसे बात करता है')}
            right={
              <Tag>
                <Wifi size={12} /> MQTT · TLS
              </Tag>
            }
            className="lg:col-span-6"
          >
            <ol className="grid gap-3">
              {[
                [
                  t('Box → bridge or Wi-Fi', 'बॉक्स → ब्रिज या Wi-Fi'),
                  t('USB serial to a laptop running the bridge, or Serial1 to the box’s own ESP8266 on the home’s Wi-Fi.', 'USB सीरियल से ब्रिज चला रहे लैपटॉप तक, या Serial1 से बॉक्स के अपने ESP8266 तक, घर के Wi-Fi पर।'),
                ],
                [t('Bridge → IoT Core', 'ब्रिज → IoT Core'), t('MQTT over TLS on port 8883 with the box’s own certificate, to subahtak/<room>/telemetry.', 'पोर्ट 8883 पर TLS के ऊपर MQTT, बॉक्स के अपने सर्टिफ़िकेट से, subahtak/<room>/telemetry तक।')],
                ['IoT Core → Lambda', t('A topic rule hands each reading to the ingest Lambda, which scores it and re-runs the forecast.', 'एक टॉपिक नियम हर रीडिंग ingest Lambda को देता है, जो उसे तौलता है और अनुमान फिर से चलाता है।')],
                [
                  t('Back to the box', 'वापस बॉक्स तक'),
                  t(
                    'The alert chain publishes to subahtak/<room>/command: fan on, fan off, and the screen’s second line. It also writes them into the box’s shadow, so a box that was offline catches up when it reconnects.',
                    'अलर्ट की कड़ी subahtak/<room>/command पर भेजती है: पंखा चालू, पंखा बंद, और स्क्रीन की दूसरी लाइन। यही बॉक्स के shadow में भी लिखती है, ताकि ऑफ़लाइन रहा बॉक्स दोबारा जुड़ते ही पकड़ ले।',
                  ),
                ],
              ].map(([k, v], i) => (
                <li key={k} className="flex gap-4">
                  <span className="tnum grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-2 font-mono text-[0.875rem]">{i + 1}</span>
                  <span>
                    <span className="block font-semibold">{k}</span>
                    <span className="text-[0.9375rem] leading-snug text-muted">{v}</span>
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        </section>

        <BoxWifi />

        <Panel label={t('Setting up a room', 'एक कमरा तैयार करना')}>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {setup().map(([k, v], i) => (
              <li key={k} className="tile p-4">
                <p className="tnum font-mono text-[1.25rem] font-medium text-ember">{i + 1}</p>
                <p className="mt-1 font-bold">{k}</p>
                <p className="mt-1 text-[0.875rem] leading-snug text-muted">{v}</p>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel label={t('Honest limits', 'सच्ची सीमाएँ')} right={<Tag tone="danger">{t('Read this', 'इसे पढ़िए')}</Tag>}>
          <div className="grid gap-6 md:grid-cols-3">
            <p className="leading-relaxed text-muted">
              <b className="text-ink">{t('It works alongside a CO alarm.', 'यह CO अलार्म के साथ काम करता है।')}</b>{' '}
              {t(
                'The index estimates how much combustion gas and smoke have built up, from low-cost sensors. Keep a certified CO alarm too, if you can buy one, and use both.',
                'इंडेक्स सस्ते सेंसरों से अंदाज़ा लगाता है कि कितनी गैस और धुआँ जमा हुआ है। अगर आप प्रमाणित CO अलार्म ख़रीद सकें, तो उसे भी लगाइए और दोनों का इस्तेमाल कीजिए।',
              )}
            </p>
            <p className="leading-relaxed text-muted">
              <b className="text-ink">{t('The next box adds an electrochemical CO sensor.', 'अगले बॉक्स में electrochemical CO सेंसर जुड़ेगा।')}</b>{' '}
              {t('The forecast, the alert chain and the cloud stay the same; only the index gains a direct CO reading.', 'अनुमान, अलर्ट की कड़ी और क्लाउड वही रहेंगे; बस इंडेक्स को CO की सीधी रीडिंग मिलेगी।')}
            </p>
            <p className="leading-relaxed text-muted">
              <b className="text-ink">{t('We test with incense in a sealed box,', 'हम बंद डिब्बे में अगरबत्ती से जाँचते हैं,')}</b>{' '}
              {t(
                'never with a heater or an angithi indoors. The fan only helps where a room has one; elsewhere the alarm and the people do the work.',
                'कभी घर के अंदर हीटर या अंगीठी से नहीं। पंखा वहीं मदद करता है जहाँ कमरे में हो; बाकी जगह अलार्म और लोग काम करते हैं।',
              )}
            </p>
          </div>
        </Panel>
      </main>
      <Foot />
    </div>
  )
}
