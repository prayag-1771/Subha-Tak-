// System: the real AWS pipeline behind the demo room, drawn as a live diagram. Every new reading the page sees
// runs a pulse along the path it took; forecast changes and alert steps light up EventBridge and Step Functions.
// Click any service to see what it does here and its real resource name. Below: the fixed safety rules and how
// the system watches itself.
import clsx from 'clsx'
import { Activity, BrainCircuit, Cpu, Database, FlaskConical, Globe, RadioTower, Send, Usb, Volume2, Workflow, Waypoints, Zap, type LucideIcon } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { get, usePoll, type Incident, type RoomView } from '../api.ts'
import { Foot, PageHead, Panel, Reveal, Tag } from '../kit.tsx'
import { readRoom } from '../live.ts'
import { usePipeline, type Flow } from '../pipeline.ts'
import { Header } from '../TopBar.tsx'
import { t } from '../lang.ts'

type NodeId = 'box' | 'bridge' | 'sim' | 'iot' | 'ingest' | 'ddb' | 'bus' | 'sfn' | 'polly' | 'telegram' | 'api' | 'sm'

const VW = 1200
const VH = 470
type Two = [string, string] // the same words in English and Hindi
const NODES: Record<NodeId, { x: number; y: number; icon: LucideIcon; name: Two; sub: Two; what: Two; res: string[] }> = {
  box: {
    x: 110,
    y: 95,
    icon: Cpu,
    name: ['Room box', 'कमरे का बॉक्स'],
    sub: ['Arduino Mega', 'Arduino Mega'],
    what: [
      'Reads PM2.5 (PMS7003), combustible gas (MQ-2), combustion gases (MQ-135), temperature and humidity (DHT11) every 2 s. Switches the exhaust fan, and turns it on by itself if the cloud is unreachable and the air crosses a hard limit.',
      'हर 2 सेकंड में PM2.5 (PMS7003), जलने वाली गैस (MQ-2), धुएँ की गैसें (MQ-135), तापमान और नमी (DHT11) पढ़ता है। एग्ज़ॉस्ट पंखा चलाता है, और अगर क्लाउड से संपर्क टूट जाए और हवा तय सीमा पार करे, तो पंखा ख़ुद चला देता है।',
    ],
    res: ['firmware/subah_tak_box.ino'],
  },
  bridge: {
    x: 110,
    y: 225,
    icon: Usb,
    name: ['Bridge', 'ब्रिज'],
    sub: ['Node.js · MQTT/TLS', 'Node.js · MQTT/TLS'],
    what: [
      "Carries each line from the box over USB serial to AWS IoT Core with the box's own X.509 certificate, and sends fan and alarm commands back.",
      'बॉक्स की हर लाइन USB सीरियल से लेकर, बॉक्स के अपने X.509 सर्टिफ़िकेट के साथ AWS IoT Core तक पहुँचाता है, और पंखे व अलार्म के आदेश वापस भेजता है।',
    ],
    res: ['bridge/bridge.mjs'],
  },
  sim: {
    x: 110,
    y: 360,
    icon: FlaskConical,
    name: ['Demo room', 'डेमो कमरा'],
    sub: ['Lambda · every minute', 'Lambda · हर मिनट'],
    what: [
      'A simulated bedroom running a winter night at 20× speed, publishing readings into the same IoT topic as real boxes, so the demo uses exactly the same pipeline. It pauses itself when nobody is watching.',
      'एक नकली बेडरूम जो सर्दी की रात 20 गुना तेज़ चलाता है और असली बॉक्स वाले IoT टॉपिक पर ही रीडिंग भेजता है, ताकि डेमो ठीक उसी पाइपलाइन से चले। जब कोई नहीं देख रहा, तो यह ख़ुद रुक जाता है।',
    ],
    res: ['subahtak-simulator', 'EventBridge rule SimulatorTick (rate 1 min)'],
  },
  iot: {
    x: 345,
    y: 225,
    icon: RadioTower,
    name: ['IoT Core', 'IoT Core'],
    sub: ['topic rule', 'टॉपिक नियम'],
    what: [
      'Authenticates each box by certificate and routes subahtak/+/telemetry to the ingest Lambda through a topic rule. Commands go back on subahtak/{room}/command.',
      'हर बॉक्स को उसके सर्टिफ़िकेट से पहचानता है और subahtak/+/telemetry को एक टॉपिक नियम से ingest Lambda तक भेजता है। आदेश subahtak/{room}/command पर वापस जाते हैं।',
    ],
    res: ['subahtak_telemetry', 'subahtak/+/telemetry'],
  },
  ingest: {
    x: 580,
    y: 225,
    icon: Zap,
    name: ['Lambda · ingest', 'Lambda · ingest'],
    sub: ['index, forecast, oxygen', 'इंडेक्स, अनुमान, ऑक्सीजन'],
    what: [
      "Scores the reading against the room's own clean air (Smoke-Gas Index), fits the room-filling curve, estimates the oxygen from the air-change rate that curve gives and the heater's burn, and decides with fixed rules whether to warn, reassure, or open an incident, on whichever danger comes first.",
      'रीडिंग को कमरे की अपनी साफ़ हवा से तौलता है (स्मोक-गैस इंडेक्स), कमरा भरने का कर्व बैठाता है, उस कर्व से मिली हवा बदलने की दर और हीटर की खपत से ऑक्सीजन का अनुमान लगाता है, और तय नियमों से फ़ैसला करता है कि चेतावनी देनी है, भरोसा दिलाना है, या घटना खोलनी है, जो भी ख़तरा पहले आए।',
    ],
    res: ['subahtak-ingest'],
  },
  ddb: {
    x: 815,
    y: 100,
    icon: Database,
    name: ['DynamoDB', 'DynamoDB'],
    sub: ['4 tables', '4 टेबल'],
    what: [
      'Rooms (state, forecast, episode), Readings (expire on their own), Incidents (every alert step), and Validation (forecast against reality, sensor against reference).',
      'Rooms (हालत, अनुमान, चल रही रात), Readings (ख़ुद मिट जाती हैं), Incidents (अलर्ट का हर क़दम), और Validation (अनुमान बनाम असलियत, सेंसर बनाम संदर्भ)।',
    ],
    res: ['Rooms', 'Readings (TTL)', 'Incidents', 'Validation'],
  },
  bus: {
    x: 815,
    y: 315,
    icon: Waypoints,
    name: ['EventBridge', 'EventBridge'],
    sub: ['bus subahtak', 'बस subahtak'],
    what: [
      'One event per change: BedtimeWarning, ForecastSafe, AirDangerous. Rules start the right workflow; nothing calls a workflow directly.',
      'हर बदलाव पर एक इवेंट: BedtimeWarning, ForecastSafe, AirDangerous. नियम सही वर्कफ़्लो शुरू करते हैं; कोई भी वर्कफ़्लो को सीधे नहीं बुलाता।',
    ],
    res: ['subahtak (event bus)', 'BedtimeRule', 'DangerRule'],
  },
  sfn: {
    x: 1060,
    y: 315,
    icon: Workflow,
    name: ['Step Functions', 'Step Functions'],
    sub: ['two workflows', 'दो वर्कफ़्लो'],
    what: [
      'subahtak-bedtime says the forecast in Hindi. subahtak-night-alert runs the chain: room alarm and fan (1 min), family (2 min), neighbour (3 min), everyone, then watches the air every 20 s until it is clean. Each step waits on a task token for someone to respond.',
      'subahtak-bedtime अनुमान हिन्दी में बोलता है। subahtak-night-alert कड़ी चलाता है: कमरे का अलार्म और पंखा (1 मिनट), परिवार (2 मिनट), पड़ोसी (3 मिनट), फिर सब, और फिर हर 20 सेकंड हवा देखता है जब तक वह साफ़ न हो जाए। हर क़दम एक task token पर रुककर किसी के जवाब का इंतज़ार करता है।',
    ],
    res: ['subahtak-bedtime', 'subahtak-night-alert'],
  },
  polly: {
    x: 815,
    y: 430,
    icon: Volume2,
    name: ['Polly + S3', 'Polly + S3'],
    sub: ['Hindi voice', 'हिन्दी आवाज़'],
    what: [
      'Every warning is spoken in Hindi by the neural voice Kajal and stored in S3, so the room phone and Telegram can play it.',
      'हर चेतावनी न्यूरल आवाज़ Kajal हिन्दी में बोलती है और वह S3 में रखी जाती है, ताकि कमरे का फ़ोन और Telegram उसे चला सकें।',
    ],
    res: ['Polly voice Kajal (hi-IN)', 'S3 audio bucket'],
  },
  telegram: {
    x: 1060,
    y: 430,
    icon: Send,
    name: ['Telegram', 'Telegram'],
    sub: ['family · neighbour', 'परिवार · पड़ोसी'],
    what: [
      'The family and the neighbour get the voice note and a button to say they are on it; the button sends the task token back so the chain stops escalating.',
      'परिवार और पड़ोसी को वॉइस नोट और "मैं देख रहा हूँ" बताने का बटन मिलता है; बटन task token वापस भेजता है, जिससे कड़ी आगे बढ़ना रुक जाती है।',
    ],
    res: ['subahtak-telegram (webhook)'],
  },
  api: {
    x: 1060,
    y: 100,
    icon: Globe,
    name: ['API + Amplify', 'API + Amplify'],
    sub: ['this website', 'यह वेबसाइट'],
    what: [
      'API Gateway and a Lambda serve the room, readings, incidents and validation results to these pages, hosted on Amplify. Admin actions need a PIN kept in SSM.',
      'API Gateway और एक Lambda इन पन्नों को कमरा, रीडिंग, घटनाएँ और जाँच के नतीजे देते हैं; साइट Amplify पर है। एडमिन कामों के लिए SSM में रखा PIN चाहिए।',
    ],
    res: ['subahtak-api', 'Amplify app'],
  },
  sm: {
    x: 1060,
    y: 208,
    icon: BrainCircuit,
    name: ['SageMaker', 'SageMaker'],
    sub: ['room air model', 'कमरे की हवा का मॉडल'],
    what: [
      'A serverless endpoint runs an XGBoost model that turns how a room is built (walls, windows, roshandan, door gap, floor) into how fast it changes its air when shut. A first night and the planner use it before a box has learned the room itself. It costs nothing while idle.',
      'एक serverless endpoint पर XGBoost मॉडल चलता है जो बताता है कि कमरा कैसे बना है (दीवारें, खिड़कियाँ, रोशनदान, दरवाज़े की दरार, मंज़िल), उससे बंद कमरे की हवा कितनी तेज़ी से बदलती है। पहली रात और योजना वाला पन्ना इसे तब इस्तेमाल करते हैं जब बॉक्स ने कमरा अभी ख़ुद नहीं सीखा। ख़ाली बैठे इसका कोई ख़र्च नहीं।',
    ],
    res: ['subahtak-air (serverless endpoint)', 'POST /air', 'scripts/train-air.mjs'],
  },
}
const W2 = 98 // half the width of a node box, in diagram units

type EdgeId = 'box-bridge' | 'bridge-iot' | 'sim-iot' | 'iot-ingest' | 'ingest-ddb' | 'ingest-bus' | 'bus-sfn' | 'sfn-polly' | 'sfn-telegram' | 'ddb-api' | 'sfn-iot' | 'api-sm'
function edgePath(id: EdgeId): string {
  const [a, b] = id.split('-') as [NodeId, NodeId]
  const A = NODES[a]
  const B = NODES[b]
  if (id === 'box-bridge') return `M ${A.x} ${A.y + 34} L ${B.x} ${B.y - 34}`
  if (id === 'sfn-iot') return `M ${A.x - 60} ${A.y + 34} V ${A.y + 60} H ${B.x} V ${B.y + 34}`
  if (id === 'sfn-telegram' || id === 'api-sm') return `M ${A.x} ${A.y + 34} L ${B.x} ${B.y - 34}`
  const x1 = A.x + (B.x > A.x ? W2 : B.x < A.x ? -W2 : 0)
  const x2 = B.x + (B.x > A.x ? -W2 : B.x < A.x ? W2 : 0)
  const mx = (x1 + x2) / 2
  return `M ${x1} ${A.y} C ${mx} ${A.y}, ${mx} ${B.y}, ${x2} ${B.y}`
}
const EDGES: EdgeId[] = ['box-bridge', 'bridge-iot', 'sim-iot', 'iot-ingest', 'ingest-ddb', 'ingest-bus', 'bus-sfn', 'sfn-polly', 'sfn-telegram', 'ddb-api', 'sfn-iot', 'api-sm']

interface Pulse {
  key: number
  edge: EdgeId
  colour: string
}

/** A dot that runs once along an edge, then lights up the node it reaches. */
function Dot({ path, colour, onDone }: { path?: SVGPathElement | null; colour: string; onDone: () => void }) {
  const ref = useRef<SVGCircleElement>(null)
  useEffect(() => {
    if (!path) return onDone()
    const len = path.getTotalLength()
    const t0 = performance.now()
    const dur = 650
    let id = 0
    const step = (now: number) => {
      const k = Math.min((now - t0) / dur, 1)
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
      const p = path.getPointAtLength(e * len)
      ref.current?.setAttribute('cx', String(p.x))
      ref.current?.setAttribute('cy', String(p.y))
      if (k < 1) id = requestAnimationFrame(step)
      else onDone()
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [path])
  return <circle ref={ref} r={6} fill={colour} style={{ filter: `drop-shadow(0 0 8px ${colour})` }} />
}

const FLOWS: Record<Flow, [EdgeId[], string]> = {
  'reading-sim': [['sim-iot', 'iot-ingest', 'ingest-ddb', 'ddb-api'], '#f4eee6'],
  'reading-box': [['box-bridge', 'bridge-iot', 'iot-ingest', 'ingest-ddb', 'ddb-api'], '#f4eee6'],
  event: [['ingest-bus', 'bus-sfn'], '#ff8a3d'],
  voice: [['sfn-polly'], '#7cc9dc'],
  alarm: [['bus-sfn', 'sfn-iot'], '#ff4b3a'],
  telegram: [['sfn-telegram'], '#ff4b3a'],
  step: [['bus-sfn'], '#7cc9dc'],
}

const SERVICES: [string, string, string][] = [
  [
    'AWS IoT Core',
    'Lets in only boxes with their own X.509 certificate; a topic rule sends every reading to Lambda, and fan commands go back down.',
    'सिर्फ़ उन्हीं बॉक्स को अंदर आने देता है जिनका अपना X.509 सर्टिफ़िकेट है; एक टॉपिक नियम हर रीडिंग Lambda को भेजता है, और पंखे के आदेश वापस नीचे जाते हैं।',
  ],
  [
    'AWS Lambda',
    'Five functions: ingest (score, forecast and oxygen), api, notify (every alert step), telegram (the bot) and the simulator.',
    'पाँच फ़ंक्शन: ingest (स्कोर, अनुमान और ऑक्सीजन), api, notify (अलर्ट का हर क़दम), telegram (बॉट) और simulator.',
  ],
  ['Amazon DynamoDB', 'Rooms, Readings (expire after three days), Incidents with every step, and Validation runs.', 'Rooms, Readings (तीन दिन बाद मिट जाती हैं), हर क़दम के साथ Incidents, और Validation रन।'],
  ['Amazon EventBridge', 'A custom bus, subahtak. Three event types, two rules, one workflow per event.', 'अपनी एक बस, subahtak. तीन तरह के इवेंट, दो नियम, हर इवेंट का एक वर्कफ़्लो।'],
  ['AWS Step Functions', 'The bedtime flow, and the night alert chain with task tokens that wait for a human answer.', 'सोने के समय का फ़्लो, और रात की अलर्ट कड़ी, जिसके task token इंसान के जवाब का इंतज़ार करते हैं।'],
  ['Amazon Polly', 'Neural Hindi voice Kajal speaks every warning; recordings go to S3 for the phone and Telegram.', 'न्यूरल हिन्दी आवाज़ Kajal हर चेतावनी बोलती है; रिकॉर्डिंग फ़ोन और Telegram के लिए S3 में जाती है।'],
  [
    'Amazon S3',
    "Voice recordings, private, shared through links that expire after a day; and the room air model's training data and model files.",
    'आवाज़ की रिकॉर्डिंग, निजी, ऐसे लिंक से बाँटी जाती हैं जो एक दिन बाद काम नहीं करते; और कमरे की हवा वाले मॉडल का ट्रेनिंग डेटा और मॉडल फ़ाइलें।',
  ],
  [
    'Amazon SageMaker',
    'A serverless endpoint serves the room air model (XGBoost 1.7, the built-in container): from how a room is built to how fast it changes its air. Nothing is paid while idle.',
    'एक serverless endpoint कमरे की हवा का मॉडल चलाता है (XGBoost 1.7, SageMaker का अपना कंटेनर): कमरा कैसे बना है, उससे हवा कितनी तेज़ी से बदलती है। ख़ाली बैठे कोई ख़र्च नहीं।',
  ],
  ['Amazon API Gateway', 'The HTTP API behind every page, throttled; admin actions need a PIN kept in SSM.', 'हर पन्ने के पीछे का HTTP API, सीमित रफ़्तार के साथ; एडमिन कामों के लिए SSM में रखा PIN चाहिए।'],
  ['AWS Amplify', 'Hosts this site.', 'यह साइट यहीं चलती है।'],
  ['Amazon CloudWatch', 'Logs, metric filters for warnings and alarms, a dashboard, and alarms on errors and failed workflows.', 'लॉग, चेतावनियों और अलार्म के metric filter, एक डैशबोर्ड, और गड़बड़ियों व फ़ेल वर्कफ़्लो पर अलार्म।'],
  ['AWS Systems Manager', 'Parameter Store keeps the admin PIN, the Telegram token and the Bedrock model name.', 'Parameter Store में एडमिन PIN, Telegram टोकन और Bedrock मॉडल का नाम रहता है।'],
  ['AWS Budgets + SNS', 'An email if the month costs more than half the budget.', 'अगर महीने का ख़र्च बजट के आधे से ऊपर जाए तो ईमेल।'],
]
const STATUS: Record<string, Two> = { learning: ['learning', 'सीख रहा है'], clear: ['clear', 'साफ़'], safe: ['safe', 'सुरक्षित'], 'danger-soon': ['danger soon', 'जल्द ख़तरा'], 'danger-now': ['danger now', 'अभी ख़तरा'] }

export function SystemPage() {
  const { data: room } = usePoll(() => get<RoomView>('/rooms/demo'), 2500)
  const { data: incidents } = usePoll(() => get<Incident[]>('/rooms/demo/incidents'), 5000)
  const [selected, setSelected] = useState<NodeId>('ingest')
  const [pulses, setPulses] = useState<Pulse[]>([])
  const [hot, setHot] = useState<Partial<Record<NodeId, number>>>({})
  const paths = useRef<Partial<Record<EdgeId, SVGPathElement | null>>>({})
  const counter = useRef(0)
  const timers = useRef<number[]>([])

  const fire = useCallback((flow: Flow) => {
    const [chain, colour] = FLOWS[flow]
    chain.forEach((edge, i) => {
      timers.current.push(window.setTimeout(() => setPulses((p) => [...p, { key: ++counter.current, edge, colour }]), i * 420))
    })
  }, [])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const { log, seen } = usePipeline(room, incidents, fire, 10)

  const arrive = (pulse: Pulse) => {
    setPulses((p) => p.filter((x) => x.key !== pulse.key))
    const to = pulse.edge.split('-')[1] as NodeId
    setHot((h) => ({ ...h, [to]: Date.now() }))
  }
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 300)
    return () => clearInterval(id)
  }, [])

  const node = NODES[selected]
  const inc = incidents?.[0]
  const now = readRoom(room)
  const age = room?.state ? Math.max(0, Math.round((Date.now() - room.state.updatedAt) / 1000)) : undefined
  return (
    <div className="min-h-dvh">
      <Header room={room} />
      <PageHead crumb={t('How it works', 'यह कैसे चलता है')} title={t('One reading, all the way to a knock on the door', 'एक रीडिंग, दरवाज़े पर दस्तक तक')} hi="एक रीडिंग, दरवाज़े पर दस्तक तक">
        {t(
          'The real AWS pipeline behind the demo room. Each reading this page receives runs along the path it took; forecast changes and alert steps light up EventBridge and Step Functions. Select a service to see what it does.',
          'डेमो कमरे के पीछे की असली AWS पाइपलाइन। इस पन्ने तक आने वाली हर रीडिंग उसी रास्ते पर चलती दिखती है जिससे वह आई; अनुमान बदलने और अलर्ट के क़दम EventBridge और Step Functions को जगमगा देते हैं। कोई सेवा चुनिए, देखिए वह क्या करती है।',
        )}
      </PageHead>
      <main className="wrap grid gap-4 pb-4">
        <section className="panel overflow-x-auto">
          <div className="relative min-w-[900px]" style={{ aspectRatio: `${VW} / ${VH + 30}` }}>
            <svg viewBox={`0 0 ${VW} ${VH + 30}`} className="absolute inset-0 h-full w-full" aria-hidden>
              <rect x={0} y={0} width={228} height={VH + 30} fill="var(--surface-2)" opacity="0.6" />
              <text x={110} y={40} textAnchor="middle" fill="var(--faint)" fontSize="12" fontFamily="JetBrains Mono, monospace">
                {t('IN THE ROOM', 'कमरे में')}
              </text>
              <text x={580} y={40} textAnchor="middle" fill="var(--faint)" fontSize="12" fontFamily="JetBrains Mono, monospace">
                AWS · US-EAST-1
              </text>
              {EDGES.map((id) => (
                <path
                  key={id}
                  ref={(el) => void (paths.current[id] = el)}
                  d={edgePath(id)}
                  fill="none"
                  stroke={id === 'sfn-iot' ? 'var(--danger)' : 'var(--border-strong)'}
                  strokeWidth={id === 'sfn-iot' ? 1.5 : 2}
                  opacity={id === 'sfn-iot' ? 0.75 : 1}
                  strokeLinecap="round"
                  strokeDasharray={id === 'sfn-iot' ? '3 7' : undefined}
                />
              ))}
              <text x={(NODES.ingest.x + NODES.iot.x) / 2} y={NODES.sfn.y + 53} textAnchor="middle" fill="var(--bad)" fontSize="12">
                {t('fan on and alarm, back to the room', 'पंखा और अलार्म, वापस कमरे तक')}
              </text>
              {pulses.map((p) => (
                <Dot key={p.key} path={paths.current[p.edge]} colour={p.colour} onDone={() => arrive(p)} />
              ))}
            </svg>
            {(Object.keys(NODES) as NodeId[]).map((id) => {
              const n = NODES[id]
              const Icon = n.icon
              const glowing = Date.now() - (hot[id] ?? 0) < 900
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelected(id)}
                  className={clsx(
                    'absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition duration-300',
                    selected === id ? 'bg-ink text-bg' : 'bg-surface-2 text-ink ring-1 ring-line hover:ring-line-strong',
                    glowing && 'shadow-[0_0_28px_2px_rgba(255,138,61,0.5)] ring-1 ring-ember',
                  )}
                  style={{ left: `${(n.x / VW) * 100}%`, top: `${(n.y / (VH + 30)) * 100}%`, width: `${((W2 * 2) / VW) * 100}%` }}
                >
                  <span className={clsx('grid h-9 w-9 shrink-0 place-items-center rounded-lg transition', glowing ? 'bg-ember text-accent-ink' : selected === id ? 'bg-bg/10' : 'bg-ink/8')}>
                    <Icon size={17} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[0.9375rem] leading-tight font-semibold">{t(...n.name)}</span>
                    <span className="block text-[0.8125rem] leading-tight opacity-75">{t(...n.sub)}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-[1fr_1.7fr]">
          <AnimatePresence mode="wait">
            <motion.div key={selected} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
              <Panel label={t('Selected', 'चुना गया')} right={<Tag tone="ember">{t(...node.sub)}</Tag>} className="h-full">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-lg bg-ember/15 text-ember">
                    <node.icon size={18} />
                  </span>
                  <h2 className="text-[1.5rem] font-bold">{t(...node.name)}</h2>
                </div>
                <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted">{t(...node.what)}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {node.res.map((r) => (
                    <span key={r} className="rounded-lg bg-surface-2 px-2.5 py-1 font-mono text-[0.8125rem] text-ink">
                      {r}
                    </span>
                  ))}
                </div>
              </Panel>
            </motion.div>
          </AnimatePresence>

          <Panel label={t('Live, as this page sees it', 'लाइव, जैसा यह पन्ना देख रहा है')} right={<Activity size={16} className="text-ember" />}>
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                [t('Readings since you opened this', 'पन्ना खोलने के बाद की रीडिंग'), String(seen)],
                [t('Last reading', 'आख़िरी रीडिंग'), age === undefined ? '—' : age < 60 ? t(`${age} s ago`, `${age} सेकंड पहले`) : t('paused', 'रुका हुआ')],
                [t('Forecast', 'अनुमान'), now ? t(...(STATUS[now.status] ?? [now.status, now.status])) + (now.cause === 'oxygen' && now.status.startsWith('danger') ? t(' · oxygen', ' · ऑक्सीजन') : '') : '—'],
                [t('Alert chain', 'अलर्ट की कड़ी'), inc ? (inc.status === 'closed' ? t('closed', 'बंद') : inc.status === 'unresolved' ? t('unresolved', 'अनसुलझी') : t('running', 'चल रही')) : t('idle', 'ख़ाली')],
              ].map(([k, v]) => (
                <div key={k} className="tile px-4 py-3">
                  <dt className="text-[0.8125rem] text-faint">{k}</dt>
                  <dd className="tnum mt-0.5 text-[1rem] font-semibold first-letter:uppercase">{v}</dd>
                </div>
              ))}
            </dl>
            <ol className="mt-4 space-y-1.5" aria-live="polite">
              <AnimatePresence initial={false}>
                {log.map((l) => (
                  <motion.li key={l.key} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex gap-3 text-[0.875rem] leading-snug">
                    <span className="tnum mono shrink-0 pt-px text-faint">{new Date(l.at).toLocaleTimeString('en-GB')}</span>
                    <span className="min-w-0">
                      <span className={clsx('font-semibold', { muted: 'text-ink', warn: 'text-warn', bad: 'text-bad', ok: 'text-ok' }[l.tone])}>{l.service}</span> <span className="text-muted">{l.text}</span>
                    </span>
                  </motion.li>
                ))}
              </AnimatePresence>
              {!log.length && <li className="text-[0.875rem] text-faint">{t('Waiting for the next reading…', 'अगली रीडिंग का इंतज़ार…')}</li>}
            </ol>
          </Panel>
        </section>

        <Reveal className="grid gap-4 lg:grid-cols-3">
          {[
            {
              title: t('Rules decide, not a model', 'फ़ैसला नियम करते हैं, मॉडल नहीं'),
              body: t(
                'Two dangers are watched: the air reaching its line, and the estimated oxygen reaching 18%. Warn only after four forecasts in a row, over at least two minutes, agree and the curve fits well (r² at least 0.9), at the time of whichever comes first. Call it safe only after six calm forecasts over three minutes, a settle level at least 30 under the line, air that has stopped climbing, and oxygen that settles above 19.5%. Alarm the moment the index passes the line (100, or 80 where a baby or elderly person sleeps) or the oxygen could be at 18% with the heater on its highest setting. An AI model may reword one friendly sentence and is ignored unless the time and the instruction survive.',
                'दो ख़तरों पर नज़र रहती है: हवा का अपनी रेखा तक पहुँचना, और अनुमानित ऑक्सीजन का 18% तक गिरना। चेतावनी तभी, जब कम से कम दो मिनट तक लगातार चार अनुमान एक बात कहें और कर्व ठीक बैठे (r² कम से कम 0.9), और समय वह जो ख़तरा पहले आए। सुरक्षित तभी कहा जाता है जब तीन मिनट तक छह अनुमान शांत हों, हवा जहाँ ठहरेगी वह रेखा से कम से कम 30 नीचे हो, हवा का बढ़ना रुक गया हो, और ऑक्सीजन 19.5% से ऊपर ठहरे। अलार्म उसी पल, जब इंडेक्स रेखा पार करे (100, या 80 जहाँ बच्चा या बुज़ुर्ग सोता है) या हीटर की सबसे तेज़ आँच पर ऑक्सीजन 18% हो सकती हो। AI मॉडल बस एक दोस्ताना वाक्य दोबारा लिख सकता है, और अगर उसमें समय और हिदायत न बचे तो उसे छोड़ दिया जाता है।',
              ),
            },
            {
              title: t('Escalate until someone answers', 'जब तक कोई जवाब न दे, आगे बढ़ते रहो'),
              body: t(
                'Room alarm, Hindi voice and fan for 1 minute; family on Telegram for 2; the neighbour for 3; then everyone. Every step waits on a Step Functions task token, so one tap from anyone stops the escalation, while the workflow keeps watching the air every 20 seconds until it is clean.',
                'कमरे का अलार्म, हिन्दी आवाज़ और पंखा 1 मिनट; Telegram पर परिवार 2 मिनट; पड़ोसी 3 मिनट; फिर सब। हर क़दम Step Functions के task token पर रुकता है, इसलिए किसी का भी एक टैप कड़ी को आगे बढ़ने से रोक देता है, जबकि वर्कफ़्लो हर 20 सेकंड हवा देखता रहता है जब तक वह साफ़ न हो।',
              ),
            },
            {
              title: t('It watches itself', 'यह ख़ुद पर नज़र रखता है'),
              body: t(
                'CloudWatch alarms on Lambda errors and failed alert workflows, a dashboard of readings, warnings and incidents, and an AWS Budget alarm. The box keeps a local limit too: if the cloud cannot be reached and the air crosses it, the fan comes on anyway.',
                'Lambda की गड़बड़ियों और फ़ेल अलर्ट वर्कफ़्लो पर CloudWatch अलार्म, रीडिंग, चेतावनियों और घटनाओं का डैशबोर्ड, और AWS Budget अलार्म। बॉक्स की अपनी एक सीमा भी है: अगर क्लाउड न मिले और हवा उसे पार करे, तो पंखा फिर भी चल जाता है।',
              ),
            },
          ].map((c) => (
            <Panel key={c.title} label={c.title}>
              <p className="leading-relaxed text-muted">{c.body}</p>
            </Panel>
          ))}
        </Reveal>

        <Reveal>
          <Panel label={t('Every AWS service in it', 'इसमें लगी हर AWS सेवा')} right={<Tag>{t('One CDK stack · us-east-1', 'एक CDK स्टैक · us-east-1')}</Tag>}>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {SERVICES.map(([k, en, hi]) => (
                <div key={k} className="tile p-4">
                  <dt className="font-bold">{k}</dt>
                  <dd className="mt-1 text-[0.875rem] leading-snug text-muted">{t(en, hi)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[0.875rem] text-faint">
              {t(
                'Deployed with one command (node scripts/deploy.mjs) from infra/lib/stack.ts. Amazon Bedrock is wired in to reword the bedtime sentence, with the template as the fallback; on this account the template is used.',
                'infra/lib/stack.ts से एक कमांड (node scripts/deploy.mjs) में डिप्लॉय होता है। Amazon Bedrock सोने के समय वाला वाक्य दोबारा लिखने के लिए जुड़ा है, और टेम्पलेट उसका सहारा है; इस अकाउंट पर टेम्पलेट ही चलता है।',
              )}
            </p>
          </Panel>
        </Reveal>
      </main>
      <Foot />
    </div>
  )
}
