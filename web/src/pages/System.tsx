// System: the real AWS pipeline behind the demo room, drawn as a live diagram. Every new reading the page sees
// runs a pulse along the path it took; forecast changes and alert steps light up EventBridge and Step Functions.
// Click any service to see what it does here and its real resource name. Below: the fixed safety rules and how
// the system watches itself.
import clsx from 'clsx'
import { Activity, Cpu, Database, FlaskConical, Globe, RadioTower, Send, Usb, Volume2, Workflow, Waypoints, Zap, type LucideIcon } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { get, usePoll, type Incident, type RoomView } from '../api.ts'
import { Foot, PageHead, Panel, Reveal, Tag } from '../kit.tsx'
import { usePipeline, type Flow } from '../pipeline.ts'
import { Header } from '../TopBar.tsx'

type NodeId = 'box' | 'bridge' | 'sim' | 'iot' | 'ingest' | 'ddb' | 'bus' | 'sfn' | 'polly' | 'telegram' | 'api'

const VW = 1200
const VH = 470
const NODES: Record<NodeId, { x: number; y: number; icon: LucideIcon; name: string; sub: string; what: string; res: string[] }> = {
  box: { x: 110, y: 95, icon: Cpu, name: 'Room box', sub: 'Arduino Mega', what: 'Reads PM2.5 (PMS7003), combustible gas (MQ-2), combustion gases (MQ-135), temperature and humidity (DHT11) every 2 s. Switches the exhaust fan, and turns it on by itself if the cloud is unreachable and the air crosses a hard limit.', res: ['firmware/subah_tak_box.ino'] },
  bridge: { x: 110, y: 225, icon: Usb, name: 'Bridge', sub: 'Node.js · MQTT/TLS', what: 'Carries each line from the box over USB serial to AWS IoT Core with the box\'s own X.509 certificate, and sends fan and alarm commands back.', res: ['bridge/bridge.mjs'] },
  sim: { x: 110, y: 360, icon: FlaskConical, name: 'Demo room', sub: 'Lambda · every minute', what: 'A simulated bedroom running a winter night at 20× speed, publishing readings into the same IoT topic as real boxes, so the demo uses exactly the same pipeline. It pauses itself when nobody is watching.', res: ['subahtak-simulator', 'EventBridge rule SimulatorTick (rate 1 min)'] },
  iot: { x: 345, y: 225, icon: RadioTower, name: 'IoT Core', sub: 'topic rule', what: 'Authenticates each box by certificate and routes subahtak/+/telemetry to the ingest Lambda through a topic rule. Commands go back on subahtak/{room}/command.', res: ['subahtak_telemetry', 'subahtak/+/telemetry'] },
  ingest: { x: 580, y: 225, icon: Zap, name: 'Lambda · ingest', sub: 'index + forecast', what: 'Scores the reading against the room\'s own clean air (Smoke-Gas Index), fits the room-filling curve, and decides with fixed rules whether to warn, reassure, or open an incident.', res: ['subahtak-ingest'] },
  ddb: { x: 815, y: 100, icon: Database, name: 'DynamoDB', sub: '4 tables', what: 'Rooms (state, forecast, episode), Readings (expire on their own), Incidents (every alert step), and Validation (forecast against reality, sensor against reference).', res: ['Rooms', 'Readings (TTL)', 'Incidents', 'Validation'] },
  bus: { x: 815, y: 315, icon: Waypoints, name: 'EventBridge', sub: 'bus subahtak', what: 'One event per change: BedtimeWarning, ForecastSafe, AirDangerous. Rules start the right workflow; nothing calls a workflow directly.', res: ['subahtak (event bus)', 'BedtimeRule', 'DangerRule'] },
  sfn: { x: 1060, y: 315, icon: Workflow, name: 'Step Functions', sub: 'two workflows', what: 'subahtak-bedtime says the forecast in Hindi. subahtak-night-alert runs the chain: room alarm and fan (1 min), family (2 min), neighbour (3 min), everyone, then watches the air every 20 s until it is clean. Each step waits on a task token for someone to respond.', res: ['subahtak-bedtime', 'subahtak-night-alert'] },
  polly: { x: 815, y: 430, icon: Volume2, name: 'Polly + S3', sub: 'Hindi voice', what: 'Every warning is spoken in Hindi by the neural voice Kajal and stored in S3, so the room phone and Telegram can play it.', res: ['Polly voice Kajal (hi-IN)', 'S3 audio bucket'] },
  telegram: { x: 1060, y: 430, icon: Send, name: 'Telegram', sub: 'family · neighbour', what: 'The family and the neighbour get the voice note and a button to say they are on it; the button sends the task token back so the chain stops escalating.', res: ['subahtak-telegram (webhook)'] },
  api: { x: 1060, y: 100, icon: Globe, name: 'API + Amplify', sub: 'this website', what: 'API Gateway and a Lambda serve the room, readings, incidents and validation results to these pages, hosted on Amplify. Admin actions need a PIN kept in SSM.', res: ['subahtak-api', 'Amplify app'] },
}
const W2 = 98 // half the width of a node box, in diagram units

type EdgeId = 'box-bridge' | 'bridge-iot' | 'sim-iot' | 'iot-ingest' | 'ingest-ddb' | 'ingest-bus' | 'bus-sfn' | 'sfn-polly' | 'sfn-telegram' | 'ddb-api' | 'sfn-iot'
function edgePath(id: EdgeId): string {
  const [a, b] = id.split('-') as [NodeId, NodeId]
  const A = NODES[a]
  const B = NODES[b]
  if (id === 'box-bridge') return `M ${A.x} ${A.y + 34} L ${B.x} ${B.y - 34}`
  if (id === 'sfn-iot') return `M ${A.x - 60} ${A.y + 34} V ${A.y + 60} H ${B.x} V ${B.y + 34}`
  if (id === 'sfn-telegram') return `M ${A.x} ${A.y + 34} L ${B.x} ${B.y - 34}`
  const x1 = A.x + (B.x > A.x ? W2 : B.x < A.x ? -W2 : 0)
  const x2 = B.x + (B.x > A.x ? -W2 : B.x < A.x ? W2 : 0)
  const mx = (x1 + x2) / 2
  return `M ${x1} ${A.y} C ${mx} ${A.y}, ${mx} ${B.y}, ${x2} ${B.y}`
}
const EDGES: EdgeId[] = ['box-bridge', 'bridge-iot', 'sim-iot', 'iot-ingest', 'ingest-ddb', 'ingest-bus', 'bus-sfn', 'sfn-polly', 'sfn-telegram', 'ddb-api', 'sfn-iot']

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

const SERVICES: [string, string][] = [
  ['AWS IoT Core', 'Lets in only boxes with their own X.509 certificate; a topic rule sends every reading to Lambda, and fan commands go back down.'],
  ['AWS Lambda', 'Five functions: ingest (score and forecast), api, notify (every alert step), telegram (the bot) and the simulator.'],
  ['Amazon DynamoDB', 'Rooms, Readings (expire after three days), Incidents with every step, and Validation runs.'],
  ['Amazon EventBridge', 'A custom bus, subahtak. Three event types, two rules, one workflow per event.'],
  ['AWS Step Functions', 'The bedtime flow, and the night alert chain with task tokens that wait for a human answer.'],
  ['Amazon Polly', 'Neural Hindi voice Kajal speaks every warning; recordings go to S3 for the phone and Telegram.'],
  ['Amazon S3', 'Voice recordings, private, shared through links that expire after a day.'],
  ['Amazon API Gateway', 'The HTTP API behind every page, throttled; admin actions need a PIN kept in SSM.'],
  ['AWS Amplify', 'Hosts this site.'],
  ['Amazon CloudWatch', 'Logs, metric filters for warnings and alarms, a dashboard, and alarms on errors and failed workflows.'],
  ['AWS Systems Manager', 'Parameter Store keeps the admin PIN, the Telegram token and the Bedrock model name.'],
  ['AWS Budgets + SNS', 'An email if the month costs more than half the budget.'],
]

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
  const age = room?.state ? Math.max(0, Math.round((Date.now() - room.state.updatedAt) / 1000)) : undefined
  return (
    <div className="min-h-dvh">
      <Header room={room} />
      <PageHead crumb="How it works" title="One reading, all the way to a knock on the door" hi="एक रीडिंग, दरवाज़े पर दस्तक तक">
        The real AWS pipeline behind the demo room. Each reading this page receives runs along the path it took; forecast changes and alert steps light up EventBridge and Step Functions.
        Select a service to see what it does.
      </PageHead>
      <main className="wrap grid gap-4 pb-4">
        <section className="panel overflow-x-auto">
          <div className="relative min-w-[900px]" style={{ aspectRatio: `${VW} / ${VH + 30}` }}>
            <svg viewBox={`0 0 ${VW} ${VH + 30}`} className="absolute inset-0 h-full w-full" aria-hidden>
              <rect x={0} y={0} width={228} height={VH + 30} fill="var(--surface-2)" opacity="0.6" />
              <text x={110} y={40} textAnchor="middle" fill="var(--faint)" fontSize="12" fontFamily="JetBrains Mono, monospace">
                IN THE ROOM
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
                fan on and alarm, back to the room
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
                    <span className="block text-[0.9375rem] leading-tight font-semibold">{n.name}</span>
                    <span className="block text-[0.8125rem] leading-tight opacity-75">{n.sub}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-[1fr_1.7fr]">
          <AnimatePresence mode="wait">
            <motion.div key={selected} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
              <Panel label="Selected" right={<Tag tone="ember">{node.sub}</Tag>} className="h-full">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-lg bg-ember/15 text-ember">
                    <node.icon size={18} />
                  </span>
                  <h2 className="text-[1.5rem] font-bold">{node.name}</h2>
                </div>
                <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted">{node.what}</p>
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

          <Panel label="Live, as this page sees it" right={<Activity size={16} className="text-ember" />}>
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                ['Readings since you opened this', String(seen)],
                ['Last reading', age === undefined ? '—' : age < 60 ? `${age} s ago` : 'paused'],
                ['Forecast', room?.state?.forecast.status.replace('-', ' ') ?? '—'],
                ['Alert chain', inc ? (inc.status === 'closed' ? 'closed' : inc.status === 'unresolved' ? 'unresolved' : 'running') : 'idle'],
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
              {!log.length && <li className="text-[0.875rem] text-faint">Waiting for the next reading…</li>}
            </ol>
          </Panel>
        </section>

        <Reveal className="grid gap-4 lg:grid-cols-3">
          {[
            {
              title: 'Rules decide, not a model',
              body: 'Warn only after four forecasts in a row agree and the curve fits well (r² at least 0.9). Call it safe only after six calm forecasts and a settle level under 85. Alarm the moment the index passes 100. An AI model may reword one friendly sentence and is ignored unless the time and the instruction survive.',
            },
            {
              title: 'Escalate until someone answers',
              body: 'Room alarm, Hindi voice and fan for 1 minute; family on Telegram for 2; the neighbour for 3; then everyone. Every step waits on a Step Functions task token, so one tap from anyone stops the escalation, while the workflow keeps watching the air every 20 seconds until it is clean.',
            },
            {
              title: 'It watches itself',
              body: 'CloudWatch alarms on Lambda errors and failed alert workflows, a dashboard of readings, warnings and incidents, and an AWS Budget alarm. The box keeps a local limit too: if the cloud cannot be reached and the air crosses it, the fan comes on anyway.',
            },
          ].map((c) => (
            <Panel key={c.title} label={c.title}>
              <p className="leading-relaxed text-muted">{c.body}</p>
            </Panel>
          ))}
        </Reveal>

        <Reveal>
          <Panel label="Every AWS service in it" right={<Tag>One CDK stack · us-east-1</Tag>}>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {SERVICES.map(([k, v]) => (
                <div key={k} className="tile p-4">
                  <dt className="font-bold">{k}</dt>
                  <dd className="mt-1 text-[0.875rem] leading-snug text-muted">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[0.875rem] text-faint">
              Deployed with one command (node scripts/deploy.mjs) from infra/lib/stack.ts. Amazon Bedrock is wired in to reword the bedtime sentence, with the template as the fallback; on this
              account the template is used.
            </p>
          </Panel>
        </Reveal>
      </main>
      <Foot />
    </div>
  )
}
