// How accurate is it? Two hundred nights tested in the visitor's own browser by the same room model,
// forecast and decision rules as the cloud (accuracy.ts), with the things a real room throws at it; and
// below, the forecast-against-reality runs with the real box.
import clsx from 'clsx'
import { RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { describedFigures, summarise, trialRoom, trialWithDescription, type Outcome, type Trial } from '../accuracy.ts'
import { airModelCard, describeRooms, get, usePoll, type AirModelCard, type SensorCheck, type ValidationRun } from '../api.ts'
import { Foot, PageHead, Panel, Tag } from '../kit.tsx'
import { O2_CUTOFF } from '../../../core/src/index.ts'
import { hm } from '../live.ts'
import { Header } from '../TopBar.tsx'
import { isHi, t as tr } from '../lang.ts'
import { BenchPanel } from './Family.tsx'
import { AirModelSection } from '../AirModel.tsx'

const NIGHTS = 200

type AirAsk = { state: 'asking' | 'waking' } | { state: 'ok'; ms: number } | { state: 'off' }

function useTrials(seed: number) {
  const [trials, setTrials] = useState<Trial[]>([])
  const [air, setAir] = useState<AirAsk>({ state: 'asking' })
  useEffect(() => {
    let n = 0
    let id = 0
    let live = true
    const out: Trial[] = []
    setTrials([])
    setAir({ state: 'asking' })
    // every room's description goes to the air model (SageMaker) in one call; each first night is then played with its answer and without
    const t0 = performance.now()
    const rooms = Array.from({ length: NIGHTS }, (_, i) => trialRoom(i, seed).room)
    // a serverless model sleeps when nobody asks: the first call can take ten seconds or more while it wakes
    const waking = window.setTimeout(() => live && setAir({ state: 'waking' }), 2_500)
    const late = new Promise<undefined>((r) => window.setTimeout(() => r(undefined), 29_000))
    void Promise.race([describeRooms(rooms), late]).then((a) => {
      clearTimeout(waking)
      if (!live) return
      setAir(a ? { state: 'ok', ms: Math.round(performance.now() - t0) } : { state: 'off' })
      const next = () => {
        const until = performance.now() + 40
        while (n < NIGHTS && performance.now() < until) {
          out.push(trialWithDescription(n, seed, a?.ach[n]))
          n++
        }
        setTrials([...out])
        if (n < NIGHTS) id = window.setTimeout(next, 0)
      }
      id = window.setTimeout(next, 0)
    })
    return () => {
      live = false
      clearTimeout(id)
    }
  }, [seed])
  return { trials, air }
}

const outcomes = (): [Outcome | 'cleared', string, string][] => [
  ['quiet', tr('No warning, and the night stayed under the line', 'चेतावनी नहीं, और रात रेखा के नीचे रही'), 'bg-ok/70'],
  ['called-off', tr('Warned, then told "safe after all", and it was', 'चेताया, फिर कहा "सुरक्षित ही है", और ऐसा ही रहा'), 'bg-good/70'],
  ['stayed-under', tr('Warned, and the night stayed under the line anyway', 'चेताया, और रात फिर भी रेखा के नीचे रही'), 'bg-faint'],
  ['inside', tr('Warned, and the crossing came inside the window', 'चेताया, और रेखा दायरे के अंदर पार हुई'), 'bg-ember'],
  ['early', tr('Warned, and the crossing came later than the window', 'चेताया, और रेखा दायरे के बाद पार हुई'), 'bg-warn'],
  ['late', tr('Warned, and the crossing came sooner than the window', 'चेताया, और रेखा दायरे से पहले पार हुई'), 'bg-bad'],
  ['too-late', tr('The warning came only after the crossing', 'चेतावनी रेखा पार होने के बाद ही आई'), 'bg-danger'],
  ['missed', tr('Crossed without a bedtime warning (the alarm still rings)', 'सोने से पहले की चेतावनी के बिना पार हुई (अलार्म फिर भी बजता है)'), 'bg-danger'],
]

const describe = (t: Trial) =>
  isHi()
    ? `${t.heater === 'angithi' ? 'अंगीठी' : 'LPG हीटर'} · ${t.size > 1.8 ? 'बड़ा' : t.size > 1.3 ? 'मंझला' : 'छोटा'} कमरा · खिड़की ${t.window === 'closed' ? 'बंद' : 'थोड़ी खुली'} · दरवाज़ा ${t.door === 'ajar' ? 'थोड़ा खुला' : 'बंद'} · ${t.sleepers} सो रहे${t.hours ? ` · हीटर ${t.hours} घंटे` : ''}`
    : `${t.heater === 'angithi' ? 'Angithi' : 'LPG heater'} · ${t.size > 1.8 ? 'large' : t.size > 1.3 ? 'medium' : 'small'} room · window ${t.window === 'closed' ? 'shut' : 'a crack'} · door ${t.door === 'ajar' ? 'ajar' : 'shut'} · ${t.sleepers} asleep${t.hours ? ` · heater ${t.hours} h` : ''}`

interface Dot {
  key: number
  /** Minutes after the heater went on: when it really happened, the time the warning named, and its window. */
  real: number
  said: number
  window?: [number, number | null]
  good: boolean
}

function Scatter({ dots, label, xLabel, yLabel }: { dots: Dot[]; label: string; xLabel: string; yLabel: string }) {
  const W = 640
  const H = 400
  const P = 44
  const hi = 10 * 60
  const x = (m: number) => P + (m / hi) * (W - P - 12)
  const y = (m: number) => H - P - (Math.min(m, hi) / hi) * (H - P - 12)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label}>
      {[0, 2, 4, 6, 8, 10].map((h) => (
        <g key={h} fontFamily="JetBrains Mono, monospace" fontSize="11" fill="var(--faint)">
          <line x1={x(h * 60)} x2={x(h * 60)} y1={12} y2={H - P} stroke="var(--border)" />
          <line x1={P} x2={W - 12} y1={y(h * 60)} y2={y(h * 60)} stroke="var(--border)" />
          <text x={x(h * 60)} y={H - P + 18} textAnchor="middle">
            {tr(`${h} h`, `${h}`)}
          </text>
          <text x={P - 8} y={y(h * 60) + 4} textAnchor="end">
            {tr(`${h} h`, `${h}`)}
          </text>
        </g>
      ))}
      <line x1={x(0)} y1={y(0)} x2={x(hi)} y2={y(hi)} stroke="var(--text)" strokeOpacity="0.35" strokeDasharray="4 5" />
      <text x={x(hi) - 4} y={y(hi) + 16} textAnchor="end" fontSize="11" fill="var(--muted)">
        {tr('forecast = reality', 'अनुमान = असलियत')}
      </text>
      {dots.map((d) => {
        const c = d.good ? 'var(--ember)' : 'var(--bad)'
        return (
          <g key={d.key}>
            {d.window && <line x1={x(d.real)} x2={x(d.real)} y1={y(d.window[0])} y2={y(d.window[1] ?? hi)} stroke={c} strokeOpacity="0.28" strokeWidth="3" />}
            <circle cx={x(d.real)} cy={y(d.said)} r="4" fill={c} stroke="var(--bg)" strokeWidth="1" />
          </g>
        )
      })}
      <text x={(W + P) / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">
        {xLabel}
      </text>
      <text x={14} y={H / 2} textAnchor="middle" fontSize="12" fill="var(--muted)" transform={`rotate(-90 14 ${H / 2})`}>
        {yLabel}
      </text>
    </svg>
  )
}

interface Measured {
  title: string
  rows: { what: string; value: string; src: string; href: string }[]
  ours: string
  verdict: string
}

/** Our model's numbers against measurements other people published. Their measurements, not ours: every row says whose. */
const published = (): Measured[] => [
  {
    title: tr('How fast a shut bedroom changes its air', 'बंद बेडरूम कितनी तेज़ी से हवा बदलता है'),
    rows: [
      {
        what: tr('Danish bedrooms during sleep, as people keep them', 'डेनमार्क के बेडरूम, सोते समय, जैसे लोग रखते हैं'),
        value: tr('median 0.40 /h', 'माध्यिका 0.40 /घंटा'),
        src: 'Fan et al., CLIMA 2022',
        href: 'https://proceedings.open.tudelft.nl/clima2022/article/view/150',
      },
      { what: tr('Chinese bedrooms, 294 homes, air leaking in', 'चीन के बेडरूम, 294 घर, रिसकर आती हवा'), value: tr('median 0.34 /h', 'माध्यिका 0.34 /घंटा'), src: 'Hou et al., 2019', href: 'https://eld.bl.uk/catalog/100089738511_0x000001' },
      { what: tr('US homes', 'अमेरिका के घर'), value: tr('mean 0.65 /h', 'औसत 0.65 /घंटा'), src: 'NIST', href: 'https://www.nist.gov/node/627096' },
    ],
    ours: tr('Our shut room: 0.25 /h, until the box learns the room’s own rate', 'हमारा बंद कमरा: 0.25 /घंटा, जब तक बॉक्स कमरे की अपनी दर न सीख ले'),
    verdict: tr(
      'Tighter than every measured median. The model expects a room to fill faster than most real rooms do, so it warns earlier, not later.',
      'हर नापी गई माध्यिका से ज़्यादा बंद। मॉडल मानता है कि कमरा ज़्यादातर असली कमरों से तेज़ भरेगा, इसलिए वह देर से नहीं, पहले चेताता है।',
    ),
  },
  {
    title: tr('Oxygen: where codes and real heaters draw the line', 'ऑक्सीजन: नियम और असली हीटर रेखा कहाँ खींचते हैं'),
    rows: [
      {
        what: tr('US fuel gas code: an unvented heater must shut off at', 'अमेरिकी फ़्यूल गैस कोड: बिना चिमनी का हीटर बंद होना चाहिए'),
        value: tr('not below 18%', '18% से नीचे नहीं'),
        src: 'IFGC §621.6',
        href: 'https://www.dli.mn.gov/sites/default/files/pdf/errata_IFGC621.pdf',
      },
      {
        what: tr('Propane heater, no fresh air (USDA Forest Service test)', 'प्रोपेन हीटर, ताज़ी हवा नहीं (USDA फ़ॉरेस्ट सर्विस जाँच)'),
        value: '20.95% → 18–19%',
        src: tr('then its cut-off tripped', 'फिर उसका कट-ऑफ़ चला'),
        href: 'https://www.fs.usda.gov/t-d/pubs/pdfpubs/pdf20511812P/2051-1812_PortablePropaneHtrs_400_dpi_508_01-19-22.pdf',
      },
      {
        what: tr('UL 1370 closed-room test: oxygen must stay above', 'UL 1370 बंद-कमरा जाँच: ऑक्सीजन इससे ऊपर रहनी चाहिए'),
        value: '15.1%',
        src: 'ASHRAE',
        href: 'https://www.ashrae.org/file%20library/about/position%20documents/pd-on-unvented-combustion-devices-and-indoor-air-quality-english.pdf',
      },
    ],
    ours: tr(`Our alarm: ${O2_CUTOFF}% · warning: 19.5%`, `हमारा अलार्म: ${O2_CUTOFF}% · चेतावनी: 19.5%`),
    verdict: tr(
      'The alarm sits on the code’s own line. A gas heater with a working cut-off stops near 18% by itself; an angithi has no cut-off at all, and a cut-off can fail. That is why the oxygen is watched.',
      'अलार्म ठीक कोड की रेखा पर है। चालू कट-ऑफ़ वाला गैस हीटर लगभग 18% पर ख़ुद बंद हो जाता है; अंगीठी में कट-ऑफ़ होता ही नहीं, और कट-ऑफ़ ख़राब भी हो सकता है। इसीलिए ऑक्सीजन पर नज़र रखी जाती है।',
    ),
  },
  {
    title: tr('The sensors, and the rooms they read', 'सेंसर, और वे कमरे जिन्हें वे पढ़ते हैं'),
    rows: [
      {
        what: tr('Plantower dust sensors (the PMS7003’s family) against official monitors, hourly PM2.5', 'Plantower धूल सेंसर (PMS7003 का परिवार) बनाम सरकारी मॉनिटर, घंटेवार PM2.5'),
        value: 'R² 0.83–0.92',
        src: 'Kelly et al. 2017, in Zheng et al. 2018',
        href: 'https://amt.copernicus.org/articles/11/4823/2018/',
      },
      {
        what: tr('The same sensors in damp air', 'वही सेंसर नम हवा में'),
        value: tr('less accurate above 50% humidity', '50% नमी से ऊपर कम सटीक'),
        src: 'Levy Zamora et al. 2018',
        href: 'https://cfpub.epa.gov/ncer_abstracts/index.cfm/fuseaction/display.publicationAbstract/publication_id/82007',
      },
      { what: tr('DHT11 thermometer and hygrometer', 'DHT11 थर्मामीटर और नमी सेंसर'), value: '±2 °C · ±5%', src: tr('Aosong datasheet', 'Aosong डेटाशीट'), href: 'https://ece-classes.usc.edu/ee459/library/datasheets/DHT11.pdf' },
      { what: tr('Indoor PM2.5 in winter, Lucknow, 24 homes', 'सर्दियों में घर के अंदर PM2.5, लखनऊ, 24 घर'), value: '228.6 µg/m³', src: 'Springer, ACIEQ 2022', href: 'https://link.springer.com/chapter/10.1007/978-981-99-4681-5_5' },
      { what: tr('Indoor PM2.5, Pune, 166 low-income homes', 'घर के अंदर PM2.5, पुणे, 166 कम आय वाले घर'), value: tr('median 167 µg/m³', 'माध्यिका 167 µg/m³'), src: 'Elf et al. 2018', href: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6013356' },
    ],
    ours: tr('Our demo room: starts at 35 µg/m³, and a gas heater takes it to 68–70% humidity', 'हमारा डेमो कमरा: 35 µg/m³ से शुरू, और गैस हीटर नमी को 68–70% तक ले जाता है'),
    verdict: tr(
      'The dust sensor follows official monitors well, but a gas heater makes exactly the damp room where it reads worst, and real Indian winter rooms start far smokier than the demo. The index judges each room by its rise over its own clean air, not by the level, and the thermometer’s ±2 °C is why a heater is marked only after a 2 °C change.',
      'धूल सेंसर सरकारी मॉनिटरों के साथ अच्छा चलता है, पर गैस हीटर ठीक वही नम कमरा बनाता है जहाँ वह सबसे कम सटीक है, और असली भारतीय सर्दियों के कमरे डेमो से कहीं ज़्यादा धुएँ से शुरू होते हैं। इंडेक्स हर कमरे को उसकी अपनी साफ़ हवा से बढ़त पर आँकता है, स्तर पर नहीं; और थर्मामीटर के ±2 °C की वजह से ही हीटर 2 °C बदलाव के बाद ही दर्ज होता है।',
    ),
  },
]

function PublishedPanel() {
  return (
    <Panel label={tr('Checked against published measurements', 'छपे हुए मापों से जाँचा गया')} right={<Tag>{tr("Other people's measurements, not ours", 'दूसरों के माप, हमारे नहीं')}</Tag>}>
      <div className="grid gap-4 lg:grid-cols-3">
        {published().map((set) => (
          <section key={set.title} className="flex min-w-0 flex-col">
            <h3 className="text-[1.0625rem] font-semibold">{set.title}</h3>
            <ul className="mt-3 grid gap-2">
              {set.rows.map((r) => (
                <li key={r.what} className="tile px-3.5 py-2.5">
                  <p className="text-[0.875rem] leading-snug text-muted">{r.what}</p>
                  <p className="tnum mt-0.5 text-[1.0625rem] font-bold">{r.value}</p>
                  <a href={r.href} target="_blank" rel="noreferrer" className="link text-[0.8125rem] text-faint">
                    {r.src}
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-3 rounded-[12px] border border-ember/40 px-3.5 py-2.5 text-[0.9375rem] font-semibold text-ember">{set.ours}</p>
            <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted">{set.verdict}</p>
          </section>
        ))}
      </div>
      <p className="mt-4 text-[0.8125rem] text-faint">
        {tr(
          'These rooms, heaters and sensors were measured by the studies linked, not by us. They check the model’s assumptions; they are not a test of Subah Tak in a real room.',
          'ये कमरे, हीटर और सेंसर ऊपर दिए अध्ययनों ने नापे, हमने नहीं। ये मॉडल की मान्यताओं की जाँच हैं; असली कमरे में सुबह तक की जाँच नहीं।',
        )}
      </p>
    </Panel>
  )
}

export function AccuracyPage() {
  const [seed, setSeed] = useState(2026)
  const { trials: ts, air } = useTrials(seed)
  const done = ts.length === NIGHTS
  const desc = useMemo(() => describedFigures(ts), [ts])
  const [card, setCard] = useState<AirModelCard>()
  useEffect(() => void airModelCard().then(setCard), [])
  const s = useMemo(() => summarise(ts), [ts])
  const learned = useMemo(() => summarise(ts.filter((t) => t.learned)), [ts])
  const first = useMemo(() => summarise(ts.filter((t) => !t.learned)), [ts])
  const { data: results } = usePoll(() => get<(ValidationRun | SensorCheck)[]>('/rooms/box/validation'), 60_000)
  const runs = (results ?? []).filter((r): r is ValidationRun => r.type !== 'sensor')
  const checks = (results ?? []).filter((r): r is SensorCheck => r.type === 'sensor')
  const wrong = ts.filter((t) => t.wronglyCleared || t.outcome === 'late' || t.outcome === 'early' || t.outcome === 'too-late' || t.outcome === 'missed')

  const INSIDE = tr('Crossing inside the window', 'दायरे के अंदर पार')
  const ERROR = tr('Error of the single time', 'एक समय वाली चूक')
  const WIDTH = tr('Width of the window', 'दायरे की चौड़ाई')
  const figures: [string, string, string, string?][] = [
    [tr('Warned before the line', 'रेखा से पहले चेताया'), s.inTimePct !== undefined ? `${s.inTimePct}%` : '…', tr(`${s.inTime} of the ${s.crossed} nights that crossed it`, `रेखा पार करने वाली ${s.crossed} रातों में से ${s.inTime}`), 'text-good'],
    [INSIDE, s.insidePct !== undefined ? `${s.insidePct}%` : '…', tr('the window the bedtime warning gives, ±5 min', 'सोने से पहले की चेतावनी वाला दायरा, ±5 मिनट'), 'text-ember'],
    [tr('Warning ahead of the crossing', 'पार होने से कितना पहले'), s.medianLead !== undefined ? hm(Math.round(s.medianLead)) : '…', tr('median, from the warning to the real crossing', 'बीच का आँकड़ा, चेतावनी से असल पार होने तक')],
    [ERROR, s.medianError !== undefined ? hm(Math.round(s.medianError)) : '…', tr('median, the "about 1 AM" against reality', 'बीच का आँकड़ा, "लगभग 1 बजे" बनाम असलियत')],
    [WIDTH, s.medianWidth !== undefined ? hm(Math.round(s.medianWidth)) : '…', tr('median: honest, and wide on a first night', 'बीच का आँकड़ा: ईमानदार, और पहली रात चौड़ा')],
    [
      tr('Called safe, then crossed', 'सुरक्षित कहा, फिर पार हुई'),
      String(s.wronglyCleared),
      tr(`of ${s.crossed} crossing nights; the alarm still rang at the line`, `पार करने वाली ${s.crossed} रातों में; रेखा पर अलार्म फिर भी बजा`),
      s.wronglyCleared ? 'text-bad' : 'text-good',
    ],
  ]
  const compare: [string, (x: typeof s) => number | undefined, (v: number) => string, number][] = [
    [INSIDE, (x) => x.insidePct, (v) => `${v}%`, 100],
    [ERROR, (x) => x.medianError, (v) => hm(Math.round(v)), 240],
    [WIDTH, (x) => x.medianWidth, (v) => hm(Math.round(v)), 600],
    [tr('Oxygen: how early the named time was', 'ऑक्सीजन: बताया गया समय कितना पहले था'), (x) => x.o2MedianEarly, (v) => hm(Math.round(v)), 240],
  ]
  const o2Figures: [string, string, string, string?][] = [
    [
      tr(`Warned before ${O2_CUTOFF}%`, `${O2_CUTOFF}% से पहले चेताया`),
      s.o2InTimePct !== undefined ? `${s.o2InTimePct}%` : '…',
      tr(`${s.o2InTime} of the ${s.o2Fell} nights the oxygen really fell that far`, `उन ${s.o2Fell} रातों में से ${s.o2InTime}, जिनमें ऑक्सीजन सच में इतनी गिरी`),
      'text-good',
    ],
    [
      tr('Named time came late', 'बताया गया समय देर से'),
      String(s.o2SaidLate),
      tr(
        `nights; it is the earliest the oxygen could get there, a median ${s.o2MedianEarly !== undefined ? hm(Math.round(s.o2MedianEarly)) : '…'} early`,
        `रातें; यह सबसे जल्दी का समय है, बीच का आँकड़ा ${s.o2MedianEarly !== undefined ? hm(Math.round(s.o2MedianEarly)) : '…'} पहले`,
      ),
      s.o2SaidLate ? 'text-bad' : 'text-good',
    ],
    [tr('Warning ahead of it', 'कितना पहले चेताया'), s.o2MedianLead !== undefined ? hm(Math.round(s.o2MedianLead)) : '…', tr(`median, from the warning to the real ${O2_CUTOFF}%`, `बीच का आँकड़ा, चेतावनी से असल ${O2_CUTOFF}% तक`)],
    [
      tr('Estimate against the truth', 'अनुमान बनाम असलियत'),
      s.o2Gap !== undefined ? `${s.o2Gap.toFixed(2)} pp` : '…',
      tr('median gap while the heater burned, in percentage points of oxygen', 'हीटर जलते समय बीच का फ़र्क़, ऑक्सीजन के प्रतिशत अंकों में'),
    ],
    [
      tr('Alarm sounded', 'अलार्म बजा'),
      s.o2Fell ? `${s.o2Alarmed}/${s.o2Fell}` : '…',
      tr(
        `a median ${s.o2AlarmLead !== undefined ? hm(Math.round(s.o2AlarmLead)) : '…'} before the real ${O2_CUTOFF}%; ${s.o2AlarmLate} more than 10 min late`,
        `असल ${O2_CUTOFF}% से बीच का आँकड़ा ${s.o2AlarmLead !== undefined ? hm(Math.round(s.o2AlarmLead)) : '…'} पहले; ${s.o2AlarmLate} रातों में 10 मिनट से ज़्यादा देर`,
      ),
      'text-good',
    ],
    [
      tr('Alarms it did not need', 'बेवजह अलार्म'),
      String(s.o2AlarmExtra),
      tr(
        `the true oxygen then: a median ${s.o2AlarmExtraTrue?.toFixed(1) ?? '…'}%, at most ${s.o2AlarmExtraHighest?.toFixed(1) ?? '…'}%`,
        `तब असली ऑक्सीजन: बीच का आँकड़ा ${s.o2AlarmExtraTrue?.toFixed(1) ?? '…'}%, ज़्यादा से ज़्यादा ${s.o2AlarmExtraHighest?.toFixed(1) ?? '…'}%`,
      ),
    ],
  ]
  const OUTCOMES = outcomes()

  return (
    <div className="min-h-dvh">
      <Header />
      <PageHead
        crumb={tr('Accuracy', 'कितना सही')}
        title={
          done
            ? tr(`Warned before the danger on ${s.dangerInTimePct}% of the nights that had one`, `जिन रातों में ख़तरा आया, उनमें से ${s.dangerInTimePct}% में पहले ही चेताया`)
            : tr(`Testing the bedtime forecast on ${NIGHTS} nights`, `सोने से पहले के अनुमान की ${NIGHTS} रातों पर जाँच`)
        }
        hi="सोने से पहले की चेतावनी कितनी सही है?"
        right={
          <div className="panel w-full p-4 lg:w-[380px]">
            <p className="mono flex justify-between text-faint">
              <span>{tr('In your browser, now', 'आपके ब्राउज़र में, अभी')}</span>
              <span>seed {seed}</span>
            </p>
            <p className="tnum mt-2 text-[1.75rem] leading-none font-extrabold">
              {ts.length} <span className="text-[1rem] font-semibold text-muted">{tr(`of ${NIGHTS} nights`, `/ ${NIGHTS} रातें`)}</span>
            </p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-ember transition-[width]" style={{ width: `${(ts.length / NIGHTS) * 100}%` }} />
            </div>
            <p className="mt-2 text-[0.8125rem] text-faint">
              {air.state === 'asking'
                ? tr(`Asking SageMaker about the ${NIGHTS} rooms…`, `SageMaker से ${NIGHTS} कमरों के बारे में पूछ रहे हैं…`)
                : air.state === 'waking'
                  ? tr('SageMaker is waking up: a serverless model sleeps while nobody asks, and costs nothing then…', 'SageMaker जाग रहा है: serverless मॉडल कोई न पूछे तो सोता है, और तब कोई ख़र्च नहीं…')
                  : air.state === 'ok'
                    ? tr(`SageMaker read all ${NIGHTS} rooms' descriptions in ${air.ms} ms`, `SageMaker ने सभी ${NIGHTS} कमरों का ब्योरा ${air.ms} ms में पढ़ा`)
                    : tr('SageMaker could not be reached: first nights run without a description', 'SageMaker तक नहीं पहुँच पाए: पहली रातें ब्योरे के बिना चल रही हैं')}
            </p>
            <button type="button" disabled={!done} onClick={() => setSeed(Math.floor(Math.random() * 90_000) + 10_000)} className="btn btn-line mt-4 h-10 w-full justify-center disabled:opacity-40">
              <RotateCcw size={15} /> {tr(`Test ${NIGHTS} new nights`, `${NIGHTS} नई रातें जाँचिए`)}
            </button>
          </div>
        }
      >
        {tr(
          'Each night gets its own heater, room, window, door and people, and a heater knob turned anywhere from low to high, plus things the forecast is not told about. The first bedtime warning is locked exactly as the cloud gives it, then the night runs with nobody acting, and we record when the air really crossed its line and when the oxygen really fell to 18%.',
          'हर रात का अपना हीटर, कमरा, खिड़की, दरवाज़ा और लोग हैं, और हीटर की आँच धीमी से तेज़ तक कहीं भी, और कुछ ऐसी बातें भी जो अनुमान को नहीं बताई जातीं। सोने से पहले की पहली चेतावनी ठीक वैसे ही ताले में रखी जाती है जैसे क्लाउड देता है, फिर रात बिना किसी के कुछ किए चलती है, और हम लिखते हैं कि हवा असल में कब अपनी रेखा पार करती है और ऑक्सीजन कब सच में 18% तक गिरती है।',
        )}
      </PageHead>

      <main className="wrap grid gap-4 pb-4">
        <p className="mono pt-2 text-faint">{tr('The oxygen · estimated from the curve, the heater and the sleepers; the kit has no oxygen sensor', 'ऑक्सीजन · वक्र, हीटर और सोने वालों से अनुमान; किट में ऑक्सीजन सेंसर नहीं है')}</p>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {o2Figures.map(([k, v, sub, tone]) => (
            <div key={k} className="panel p-4">
              <p className="text-[0.875rem] text-muted">{k}</p>
              <p className={clsx('title tnum mt-1 text-[2rem] leading-none', tone)}>{v}</p>
              <p className="mt-2 text-[0.8125rem] leading-snug text-faint">{sub}</p>
            </div>
          ))}
        </section>
        <section className="grid gap-4 lg:grid-cols-12">
          <Panel
            label={tr(`Oxygen: the time named against reality · every night it fell to ${O2_CUTOFF}%`, `ऑक्सीजन: बताया गया समय बनाम असलियत · हर रात जब यह ${O2_CUTOFF}% तक गिरी`)}
            right={<Tag tone="ember">{tr('Dot = the time named · bar = the window', 'बिंदु = बताया गया समय · पट्टी = दायरा')}</Tag>}
            className="lg:col-span-7"
          >
            <Scatter
              dots={ts
                .filter((t) => t.o2At !== undefined && t.o2ForecastAt !== undefined && t.o2WarnedAt! < t.o2At!)
                .map((t) => ({ key: t.n, real: t.o2At!, said: t.o2ForecastAt!, window: t.o2Window, good: t.o2ForecastAt! <= t.o2At! + 5 }))}
              label={tr(`The oxygen warning's time against when the oxygen really fell to ${O2_CUTOFF}%`, `ऑक्सीजन की चेतावनी का समय बनाम ऑक्सीजन असल में कब ${O2_CUTOFF}% हुई`)}
              xLabel={tr(`when the oxygen really fell to ${O2_CUTOFF}% (after the heater went on)`, `ऑक्सीजन असल में कब ${O2_CUTOFF}% हुई (हीटर जलने के इतने घंटे बाद)`)}
              yLabel={tr('the time the warning named', 'चेतावनी में बताया गया समय (घंटे)')}
            />
            <p className="mt-2 text-[0.8125rem] leading-snug text-faint">
              {tr(
                'Every dot under the diagonal is a warning that named a time before the real one. A bar that runs off the top is a window with no latest time: on its low setting the heater might never have got the room there.',
                'तिरछी रेखा के नीचे का हर बिंदु ऐसी चेतावनी है जिसने असल से पहले का समय बताया। ऊपर तक जाती पट्टी ऐसा दायरा है जिसका कोई आख़िरी समय नहीं: धीमी आँच पर हीटर शायद कमरे को वहाँ तक कभी न ले जाता।',
              )}
            </p>
          </Panel>
          <div className="grid content-start gap-4 lg:col-span-5">
            <Panel label={tr('Why the oxygen is watched at all', 'ऑक्सीजन पर नज़र क्यों')}>
              <p className="text-[0.9375rem] leading-relaxed text-muted">
                {tr(
                  `On every one of the ${s.o2First} nights where a danger came, the oxygen reached ${O2_CUTOFF}% first, a median ${s.o2FirstBy !== undefined ? hm(Math.round(s.o2FirstBy)) : '…'} before the air crossed its line. On ${s.o2NotAir} of them the air never crossed at all, and on ${s.airWronglySafe} the air forecast alone would have told the room it was safe after all while its oxygen was still falling.`,
                  `जिन ${s.o2First} रातों में ख़तरा आया, उन सब में ऑक्सीजन पहले ${O2_CUTOFF}% तक पहुँची, हवा के अपनी रेखा पार करने से बीच का आँकड़ा ${s.o2FirstBy !== undefined ? hm(Math.round(s.o2FirstBy)) : '…'} पहले। इनमें से ${s.o2NotAir} रातों में हवा ने रेखा कभी पार ही नहीं की, और ${s.airWronglySafe} रातों में अकेला हवा का अनुमान कमरे को "सुरक्षित ही है" कह देता, जबकि उसकी ऑक्सीजन अभी गिर ही रही थी।`,
                )}
              </p>
            </Panel>
            <Panel label={tr('What this test changed', 'इस जाँच ने क्या बदला')}>
              <p className="text-[0.9375rem] leading-relaxed text-muted">
                {tr(
                  `The box cannot see how far the heater's knob is turned. The warning used to name the time for the typical setting, which came more than 30 minutes after the real one on ${s.o2TypicalLate30} of ${s.o2InTime} nights. It now names the earliest time, with the heater on high: early by a median ${s.o2MedianEarly !== undefined ? hm(Math.round(s.o2MedianEarly)) : '…'}, late on ${s.o2SaidLate}. The alarm goes by the high setting for the same reason.`,
                  `बॉक्स नहीं देख सकता कि हीटर की आँच कितनी तेज़ है। चेतावनी पहले आम आँच का समय बताती थी, जो ${s.o2InTime} में से ${s.o2TypicalLate30} रातों में असल से 30 मिनट से ज़्यादा बाद का निकला। अब यह सबसे जल्दी का समय बताती है, तेज़ आँच पर: बीच का आँकड़ा ${s.o2MedianEarly !== undefined ? hm(Math.round(s.o2MedianEarly)) : '…'} पहले, देर से ${s.o2SaidLate} बार। अलार्म भी इसी वजह से तेज़ आँच के हिसाब से बजता है।`,
                )}
              </p>
              <p className="mt-3 text-[0.8125rem] text-faint">{tr('Code: core/src/oxygen.ts, and the trial in web/src/accuracy.ts.', 'कोड: core/src/oxygen.ts, और web/src/accuracy.ts में जाँच।')}</p>
            </Panel>
          </div>
        </section>

        <AirModelSection d={desc} card={card} asked={air.state === 'ok'} extra={s.o2Extra} near={s.o2ExtraNear} />

        <p className="mono pt-2 text-faint">{tr('The air · the Smoke-Gas Index against its line', 'हवा · स्मोक-गैस इंडेक्स बनाम उसकी रेखा')}</p>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {figures.map(([k, v, sub, tone]) => (
            <div key={k} className="panel p-4">
              <p className="text-[0.875rem] text-muted">{k}</p>
              <p className={clsx('title tnum mt-1 text-[2rem] leading-none', tone)}>{v}</p>
              <p className="mt-2 text-[0.8125rem] leading-snug text-faint">{sub}</p>
            </div>
          ))}
        </section>
        <Panel label={tr(`Every night, as tested · ${ts.length} nights`, `हर रात, जैसी जाँची गई · ${ts.length} रातें`)} right={<Tag>{tr('Computed, not drawn', 'गणना से, हाथ से नहीं बनाया')}</Tag>}>
          <div className="flex h-5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
            {OUTCOMES.map(([o, , c]) => {
              const n = ts.filter((t) => t.outcome === o).length
              return n ? <div key={o} className={c} style={{ width: `${(n / Math.max(1, ts.length)) * 100}%` }} /> : null
            })}
          </div>
          <ul className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {OUTCOMES.map(([o, label, c]) => (
              <li key={o} className="flex items-baseline gap-3 text-[0.9375rem]">
                <span className={clsx('inline-block h-2.5 w-2.5 shrink-0 rounded-full', c)} />
                <span className="tnum w-8 shrink-0 font-bold">{ts.filter((t) => t.outcome === o).length}</span>
                <span className="text-muted">{label}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <section className="grid gap-4 lg:grid-cols-12">
          <Panel
            label={tr('Forecast against reality · every night that crossed', 'अनुमान बनाम असलियत · पार करने वाली हर रात')}
            right={<Tag tone="ember">{tr('Dot = the time · bar = the window', 'बिंदु = समय · पट्टी = दायरा')}</Tag>}
            className="lg:col-span-7"
          >
            <Scatter
              dots={ts.filter((t) => t.crossAt !== undefined && t.forecastAt !== undefined && t.warnedAt! < t.crossAt!).map((t) => ({ key: t.n, real: t.crossAt!, said: t.forecastAt!, window: t.window_, good: t.outcome === 'inside' }))}
              label={tr('Forecast crossing time against the real crossing time, for every night that crossed', 'रेखा पार करने वाली हर रात के लिए, अनुमान का समय बनाम असल समय')}
              xLabel={tr('when the air really crossed the line (after the heater went on)', 'हवा ने असल में कब रेखा पार की (हीटर जलने के इतने घंटे बाद)')}
              yLabel={tr('bedtime forecast', 'सोने से पहले का अनुमान (घंटे)')}
            />
          </Panel>
          <Panel label={tr('A learned room against a first night', 'सीखा हुआ कमरा बनाम पहली रात')} className="lg:col-span-5">
            <p className="text-[0.9375rem] text-muted">
              {tr(
                'After one night the box knows how fast the room breathes, so the forecast has one thing less to guess. Learned here means learned on another night, up to 20% off.',
                'एक रात के बाद बॉक्स जान जाता है कि कमरा कितनी तेज़ी से साँस लेता है, तो अनुमान को एक चीज़ कम अंदाज़े से भरनी पड़ती है। यहाँ "सीखा हुआ" मतलब किसी दूसरी रात पर सीखा, 20% तक ग़लत।',
              )}
            </p>
            <div className="mt-4 grid gap-4">
              {compare.map(([k, get_, show, max]) => (
                <div key={k}>
                  <p className="text-[0.875rem] text-faint">{k}</p>
                  {(
                    [
                      ['learned', tr('Learned', 'सीखा हुआ'), learned],
                      ['first', tr('First night', 'पहली रात'), first],
                    ] as const
                  ).map(([key, who, x]) => {
                    const v = get_(x)
                    return (
                      <div key={key} className="mt-1.5 flex items-center gap-3 text-[0.875rem]">
                        <span className="w-20 shrink-0 text-muted">{who}</span>
                        <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3">
                          <span
                            className={clsx('block h-full rounded-full', key === 'learned' ? 'bg-ember' : 'bg-line-strong')}
                            style={{
                              width: `${v !== undefined ? Math.min(100, (v / max) * 100) : 0}%`,
                            }}
                          />
                        </span>
                        <span className="tnum w-20 shrink-0 text-right font-semibold">{v !== undefined ? show(v) : '…'}</span>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
            <p className="mt-4 text-[0.875rem] leading-snug text-faint">
              {tr(
                "A wider window catches more nights, so a first night can land inside it as often. The learned room's window is narrower and its single time closer.",
                'चौड़ा दायरा ज़्यादा रातें पकड़ता है, इसलिए पहली रात भी उतनी ही बार उसके अंदर आ सकती है। सीखे हुए कमरे का दायरा पतला है और उसका एक समय असलियत के ज़्यादा पास।',
              )}
            </p>
          </Panel>
        </section>

        <section className="grid gap-4 lg:grid-cols-12">
          <Panel label={tr('Where it went wrong', 'कहाँ चूक हुई')} right={<Tag tone="danger">{tr(`${wrong.length} nights`, `${wrong.length} रातें`)}</Tag>} className="lg:col-span-7">
            {wrong.length ? (
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-[0.875rem]">
                  <thead className="text-faint">
                    <tr>
                      <th className="px-1 py-2 font-normal">{tr('The night', 'रात')}</th>
                      <th className="px-1 py-2 font-normal">{tr('Warned', 'चेताया')}</th>
                      <th className="px-1 py-2 font-normal">{tr('Forecast', 'अनुमान')}</th>
                      <th className="px-1 py-2 font-normal">{tr('Crossed', 'पार हुई')}</th>
                      <th className="px-1 py-2 font-normal">{tr('What went wrong', 'क्या ग़लत हुआ')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wrong.slice(0, 12).map((t) => (
                      <tr key={t.n} className="border-t border-line align-top">
                        <td className="px-1 py-2 text-muted">
                          {describe(t)}
                          {t.disturbances.length > 0 && <span className="block text-faint">{t.disturbances.join(' · ')}</span>}
                        </td>
                        <td className="tnum px-1 py-2 whitespace-nowrap">{t.warnedAt !== undefined ? hm(t.warnedAt) : '—'}</td>
                        <td className="tnum px-1 py-2 whitespace-nowrap">{t.forecastAt !== undefined ? hm(Math.round(t.forecastAt)) : '—'}</td>
                        <td className="tnum px-1 py-2 whitespace-nowrap">{t.crossAt !== undefined ? hm(t.crossAt) : '—'}</td>
                        <td className="px-1 py-2 text-ink">
                          {t.wronglyCleared
                            ? tr(`told "safe after all" at ${hm(t.calledOffAt!)}`, `${hm(t.calledOffAt!)} पर "सुरक्षित ही है" कहा`)
                            : t.outcome === 'early'
                              ? tr('crossed later than the window', 'दायरे के बाद पार हुई')
                              : t.outcome === 'late'
                                ? tr('crossed sooner than the window', 'दायरे से पहले पार हुई')
                                : t.outcome === 'too-late'
                                  ? tr('warned after it crossed', 'पार होने के बाद चेताया')
                                  : tr('no bedtime warning', 'सोने से पहले चेतावनी नहीं')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-[0.8125rem] text-faint">
                  {tr(
                    'Times are after the heater went on. In every one of these the alarm chain still starts the minute the air crosses the line.',
                    'समय हीटर जलने के बाद से गिने गए हैं। इन सभी में हवा के रेखा पार करते ही अलार्म की कड़ी फिर भी शुरू हो जाती है।',
                  )}
                </p>
              </div>
            ) : (
              <p className="text-muted">{done ? tr('Nothing went wrong on these nights.', 'इन रातों में कुछ ग़लत नहीं हुआ।') : tr('Testing…', 'जाँच जारी…')}</p>
            )}
          </Panel>
          <div className="grid content-start gap-4 lg:col-span-5">
            <Panel label={tr('What this test found, and what changed', 'इस जाँच में क्या मिला, और क्या बदला')}>
              {isHi() ? (
                <p className="text-[0.9375rem] leading-relaxed text-muted">
                  इस जाँच के पहले रूप में दिखा कि क्लाउड कभी-कभी चेताए गए कमरे को <b className="text-ink">"सुरक्षित ही है"</b> कह देता था, जबकि कमरा धीरे-धीरे भर ही रहा था: शाम की शुरुआत में कर्व कुछ मिनटों के लिए रेखा के नीचे आ सकता है। अब नियम सख़्त है, क्लाउड में भी और
                  यहाँ भी: तभी, जब अनुमान रेखा से काफ़ी नीचे ठहरे <b className="text-ink">और</b> हवा का बढ़ना रुक गया हो।
                </p>
              ) : (
                <p className="text-[0.9375rem] leading-relaxed text-muted">
                  The first version of this test showed the cloud sometimes telling a warned room it was <b className="text-ink">safe after all</b> while the room was still slowly filling: early in the evening a curve fit can dip under the
                  line for a few minutes. The rule is now stricter, in the cloud and here: only once the forecast settles well under the line <b className="text-ink">and</b> the air has stopped climbing.
                </p>
              )}
              <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted">
                {tr(
                  'The nights still listed are mostly slow creeps that reach the line only near dawn; early in the night the forecast can read them as settling under it. The window is honest about how unsure that is: it is wide.',
                  'जो रातें अब भी सूची में हैं, वे ज़्यादातर धीमी चढ़ाई वाली हैं जो सुबह के पास ही रेखा तक पहुँचती हैं; रात की शुरुआत में अनुमान उन्हें रेखा के नीचे ठहरता हुआ पढ़ सकता है। दायरा इस अनिश्चितता के बारे में ईमानदार है: वह चौड़ा है।',
                )}
              </p>
              <p className="mt-3 text-[0.8125rem] text-faint">{tr('Code: web/src/accuracy.ts, and safeAfterWarning in core/src/forecast.ts.', 'कोड: web/src/accuracy.ts, और core/src/forecast.ts में safeAfterWarning.')}</p>
            </Panel>
            <Panel label={tr('What every night throws at it', 'हर रात इसके सामने क्या रखती है')}>
              <ul className="grid gap-2 text-[0.9375rem] leading-snug text-muted">
                {[
                  tr('An LPG heater or a coal angithi, in a small, medium or large room, with 1 to 5 people asleep.', 'LPG हीटर या कोयले की अंगीठी, छोटे, मंझले या बड़े कमरे में, 1 से 5 लोग सोते हुए।'),
                  tr('A window shut or open a crack, a door shut or ajar; a heater that burns all night or 2 to 4 hours.', 'खिड़की बंद या थोड़ी खुली, दरवाज़ा बंद या अधखुला; हीटर जो रात भर जले या 2 से 4 घंटे।'),
                  tr('A breathing rate learned on a different, windier or stiller night: up to 20% off.', 'साँस लेने की रफ़्तार किसी दूसरी, ज़्यादा हवादार या ठहरी हुई रात पर सीखी हुई: 20% तक ग़लत।'),
                  tr('A door opened for 5 to 20 minutes at a random time; an LPG cylinder running low.', 'किसी भी समय 5 से 20 मिनट के लिए खुला दरवाज़ा; ख़त्म होता LPG सिलेंडर।'),
                  tr('Sensor noise on every reading.', 'हर रीडिंग में सेंसर का शोर।'),
                ].map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </Panel>
          </div>
        </section>

        <PublishedPanel />
        <p className="mono pt-4 text-faint">{tr('Real runs with the box · sealed box and incense, never a heater indoors', 'असली बॉक्स के साथ रन · बंद डिब्बा और अगरबत्ती, घर के अंदर हीटर कभी नहीं')}</p>
        <BenchPanel runs={runs} checks={checks} />
        <p className="max-w-[95ch] text-[0.875rem] leading-relaxed text-faint">
          {tr(
            'The nights above are simulated: the same well-mixed room model as the rest of the site, which is simpler than a real bedroom. They test the forecast and the rules, not the sensors. The runs with the real box, when there are any, are listed here as they finish.',
            'ऊपर की रातें नकली हैं: वही कमरे का मॉडल जो बाकी साइट में है, जिसमें हवा पूरी मिली हुई मानी जाती है, और जो असली बेडरूम से सीधा-सादा है। ये अनुमान और नियमों की जाँच करती हैं, सेंसरों की नहीं। असली बॉक्स के रन, जब होंगे, पूरे होते ही यहाँ दिखेंगे।',
          )}
        </p>
      </main>
      <Foot />
    </div>
  )
}
