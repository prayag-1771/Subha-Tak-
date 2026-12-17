// System: the real AWS pipeline behind the demo room, drawn as a live diagram. Every new reading the page sees
// runs a pulse along the path it took; forecast changes and alert steps light up EventBridge and Step Functions.
// Click any service to see what it does here and its real resource name. Below: the fixed safety rules and how
// the system watches itself.
import clsx from 'clsx'
import { Activity, Cpu, Database, FlaskConical, Globe, RadioTower, Send, Usb, Volume2, Workflow, Waypoints, Zap, type LucideIcon } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { clockEn } from '../../../core/src/index.ts'
import { get, usePoll, type Incident, type RoomView } from '../api.ts'
import { TopBar } from '../TopBar.tsx'

type NodeId = 'box' | 'bridge' | 'sim' | 'iot' | 'ingest' | 'ddb' | 'bus' | 'sfn' | 'polly' | 'telegram' | 'api'

const VW = 1200
const VH = 640
const NODES: Record<NodeId, { x: number; y: number; icon: LucideIcon; name: string; sub: string; what: string; res: string[] }> = {
  box: { x: 110, y: 120, icon: Cpu, name: 'Room box', sub: 'Arduino Mega', what: 'Reads PM2.5 (PMS7003), combustible gas (MQ-2), combustion gases (MQ-135), temperature and humidity (DHT11) every 2 s. Switches the exhaust fan, and turns it on by itself if the cloud is unreachable and the air crosses a hard limit.', res: ['firmware/subah_tak_box.ino'] },
  bridge: { x: 110, y: 290, icon: Usb, name: 'Bridge', sub: 'Node.js · MQTT/TLS', what: 'Carries each line from the box over USB serial to AWS IoT Core with the box\'s own X.509 certificate, and sends fan and alarm commands back.', res: ['bridge/bridge.mjs'] },
  sim: { x: 110, y: 470, icon: FlaskConical, name: 'Demo room', sub: 'Lambda · every minute', what: 'A simulated bedroom running a winter night at 20× speed, publishing readings into the same IoT topic as real boxes, so the demo uses exactly the same pipeline. It pauses itself when nobody is watching.', res: ['subahtak-simulator', 'EventBridge rule SimulatorTick (rate 1 min)'] },
  iot: { x: 345, y: 290, icon: RadioTower, name: 'IoT Core', sub: 'topic rule', what: 'Authenticates each box by certificate and routes subahtak/+/telemetry to the ingest Lambda through a topic rule. Commands go back on subahtak/{room}/command.', res: ['subahtak_telemetry', 'subahtak/+/telemetry'] },
  ingest: { x: 580, y: 290, icon: Zap, name: 'Lambda · ingest', sub: 'index + forecast', what: 'Scores the reading against the room\'s own clean air (Smoke-Gas Index), fits the room-filling curve, and decides with fixed rules whether to warn, reassure, or open an incident.', res: ['subahtak-ingest'] },
  ddb: { x: 815, y: 130, icon: Database, name: 'DynamoDB', sub: '4 tables', what: 'Rooms (state, forecast, episode), Readings (expire on their own), Incidents (every alert step), and Validation (forecast against reality, sensor against reference).', res: ['Rooms', 'Readings (TTL)', 'Incidents', 'Validation'] },
  bus: { x: 815, y: 410, icon: Waypoints, name: 'EventBridge', sub: 'bus subahtak', what: 'One event per change: BedtimeWarning, ForecastSafe, AirDangerous, AirClear. Rules start the right workflow; nothing calls a workflow directly.', res: ['subahtak (event bus)', 'BedtimeRule', 'DangerRule'] },
  sfn: { x: 1060, y: 410, icon: Workflow, name: 'Step Functions', sub: 'two workflows', what: 'subahtak-bedtime says the forecast in Hindi. subahtak-night-alert runs the chain: room alarm and fan (1 min), family (2 min), neighbour (3 min), everyone, then watches the air every 20 s until it is clean. Each step waits on a task token for someone to respond.', res: ['subahtak-bedtime', 'subahtak-night-alert'] },
  polly: { x: 815, y: 575, icon: Volume2, name: 'Polly + S3', sub: 'Hindi voice', what: 'Every warning is spoken in Hindi by the neural voice Kajal and stored in S3, so the room phone and Telegram can play it.', res: ['Polly voice Kajal (hi-IN)', 'S3 audio bucket'] },
  telegram: { x: 1060, y: 575, icon: Send, name: 'Telegram', sub: 'family · neighbour', what: 'The family and the neighbour get the voice note and a button to say they are on it; the button sends the task token back so the chain stops escalating.', res: ['subahtak-telegram (webhook)'] },
  api: { x: 1060, y: 130, icon: Globe, name: 'API + Amplify', sub: 'this website', what: 'API Gateway and a Lambda serve the room, readings, incidents and validation results to these pages, hosted on Amplify. Admin actions need a PIN kept in SSM.', res: ['subahtak-api', 'Amplify app'] },
}
const W2 = 98 // half the width of a node box, in diagram units

type EdgeId = 'box-bridge' | 'bridge-iot' | 'sim-iot' | 'iot-ingest' | 'ingest-ddb' | 'ingest-bus' | 'bus-sfn' | 'sfn-polly' | 'sfn-telegram' | 'ddb-api' | 'sfn-iot'
function edgePath(id: EdgeId): string {
  const [a, b] = id.split('-') as [NodeId, NodeId]
  const A = NODES[a]
  const B = NODES[b]
  if (id === 'box-bridge') return `M ${A.x} ${A.y + 34} L ${B.x} ${B.y - 34}`
  if (id === 'sfn-iot') return `M ${A.x} ${A.y + 34} C ${A.x} ${VH + 10}, ${B.x} ${VH + 10}, ${B.x} ${B.y + 34}`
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
interface LogLine {
  key: number
  at: number
  service: string
  text: string
  tone: 'muted' | 'warn' | 'bad' | 'ok'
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

const STEP_TEXT: Record<string, string> = {
  'room-alarm': 'room alarm, Hindi voice and fan on',
  family: 'family told on Telegram',
  neighbour: 'neighbour asked to knock',
  everyone: 'everyone told',
  ack: 'someone responded',
  close: 'air clean: incident closed',
}

export function SystemPage() {
  const { data: room } = usePoll(() => get<RoomView>('/rooms/demo'), 2500)
  const { data: incidents } = usePoll(() => get<Incident[]>('/rooms/demo/incidents'), 5000)
  const [selected, setSelected] = useState<NodeId>('ingest')
  const [pulses, setPulses] = useState<Pulse[]>([])
  const [hot, setHot] = useState<Partial<Record<NodeId, number>>>({})
  const [log, setLog] = useState<LogLine[]>([])
  const [seen, setSeen] = useState(0)
  const paths = useRef<Partial<Record<EdgeId, SVGPathElement | null>>>({})
  const counter = useRef(0)
  const timers = useRef<number[]>([])

  const fire = useCallback((chain: EdgeId[], colour = '#7dd3fc') => {
    chain.forEach((edge, i) => {
      timers.current.push(window.setTimeout(() => setPulses((p) => [...p, { key: ++counter.current, edge, colour }]), i * 420))
    })
  }, [])
  const say = useCallback((service: string, text: string, tone: LogLine['tone'] = 'muted') => {
    setLog((l) => [{ key: ++counter.current, at: Date.now(), service, text, tone }, ...l].slice(0, 9))
  }, [])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  // turn changes in what the API reports into pulses and log lines
  const prev = useRef<{ updatedAt?: number; status?: string; msg?: string; steps?: number }>({})
  useEffect(() => {
    const s = room?.state
    if (!s) return
    const p = prev.current
    const first = p.updatedAt === undefined
    if (s.updatedAt !== p.updatedAt) {
      setSeen((n) => n + (first ? 0 : 1))
      fire(room.kind === 'sim' ? ['sim-iot', 'iot-ingest', 'ingest-ddb', 'ddb-api'] : ['box-bridge', 'bridge-iot', 'iot-ingest', 'ingest-ddb', 'ddb-api'])
      say('IoT Core → Lambda', `reading scored: air ${Math.round(s.index)}, ${s.driver} leading`)
    }
    if (!first && s.forecast.status !== p.status) {
      const ev = s.forecast.status === 'danger-soon' ? 'BedtimeWarning' : s.forecast.status === 'danger-now' ? 'AirDangerous' : s.forecast.status === 'safe' || s.forecast.status === 'clear' ? 'ForecastSafe' : null
      say('Lambda ingest', `forecast is now ${s.forecast.status}${s.forecast.at ? `, crossing about ${clockEn(s.forecast.at)}` : ''}`, s.forecast.status.startsWith('danger') ? 'warn' : 'ok')
      if (ev) {
        fire(['ingest-bus', 'bus-sfn'], '#fbbf24')
        timers.current.push(window.setTimeout(() => say('EventBridge', `${ev} event`, 'warn'), 500))
      }
    }
    if (!first && room.lastMessage && room.lastMessage.id !== p.msg) {
      fire(['sfn-polly'], '#c4b5fd')
      say('Polly', `spoke "${room.lastMessage.kind}" in Hindi and saved it to S3`, 'ok')
    }
    prev.current = { updatedAt: s.updatedAt, status: s.forecast.status, msg: room.lastMessage?.id, steps: p.steps }
  }, [room, fire, say])
  useEffect(() => {
    const inc = incidents?.[0]
    const n = inc ? inc.steps.length + (inc.status === 'closed' ? 1 : 0) : 0
    const p = prev.current
    if (p.steps !== undefined && n > p.steps && inc) {
      const last = inc.status === 'closed' && n === inc.steps.length + 1 ? 'close' : inc.steps[inc.steps.length - 1]?.step
      if (last === 'room-alarm') fire(['bus-sfn', 'sfn-iot'], '#f87171')
      else if (last === 'family' || last === 'neighbour' || last === 'everyone') fire(['sfn-telegram'], '#f87171')
      else fire(['bus-sfn'], '#34d399')
      say('Step Functions', STEP_TEXT[last ?? ''] ?? last ?? 'step', last === 'close' || last === 'ack' ? 'ok' : 'bad')
    }
    prev.current.steps = n
  }, [incidents, fire, say])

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
    <div className="min-h-dvh bg-bg">
      <TopBar room={room} />
      <main className="mx-auto max-w-[1400px] px-5 pt-10 pb-20 sm:px-8">
        <motion.header initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }} className="max-w-3xl">
          <p className="text-[0.875rem] font-medium text-accent">System</p>
          <h1 className="mt-2 text-[clamp(2.2rem,4vw,3.5rem)] leading-[1.02] font-semibold tracking-[-0.035em]">One reading, all the way to a knock on the door.</h1>
          <p className="mt-4 text-[1.0625rem] leading-relaxed text-muted">
            The real AWS pipeline behind the demo room, live. Each reading this page receives runs along the path it took; forecast changes and alert steps light up EventBridge and
            Step Functions. Select a service to see what it does.
          </p>
        </motion.header>

        <div className="mt-8 grid gap-5">
          <section className="overflow-x-auto rounded-3xl border border-white/[0.07] bg-gradient-to-b from-white/[0.04] to-transparent">
            <div className="relative min-w-[900px]" style={{ aspectRatio: `${VW} / ${VH + 30}` }}>
              <svg viewBox={`0 0 ${VW} ${VH + 30}`} className="absolute inset-0 h-full w-full" aria-hidden>
                <defs>
                  <pattern id="sys-dots" width="24" height="24" patternUnits="userSpaceOnUse">
                    <circle cx="1" cy="1" r="1" fill="rgba(255,255,255,0.05)" />
                  </pattern>
                </defs>
                <rect width={VW} height={VH + 30} fill="url(#sys-dots)" />
                <text x={110} y={40} textAnchor="middle" fill="#566375" fontSize="13">
                  In the room
                </text>
                <text x={580} y={40} textAnchor="middle" fill="#566375" fontSize="13">
                  AWS · us-east-1
                </text>
                <line x1={228} y1={30} x2={228} y2={VH + 10} stroke="rgba(255,255,255,0.08)" strokeDasharray="4 6" />
                {EDGES.map((id) => (
                  <path
                    key={id}
                    ref={(el) => void (paths.current[id] = el)}
                    d={edgePath(id)}
                    fill="none"
                    stroke={id === 'sfn-iot' ? 'rgba(248,113,113,0.28)' : 'rgba(255,255,255,0.14)'}
                    strokeWidth={1.6}
                    strokeDasharray={id === 'sfn-iot' || id === 'box-bridge' ? '5 5' : undefined}
                  />
                ))}
                <text x={(NODES.sfn.x + NODES.iot.x) / 2} y={VH + 2} textAnchor="middle" fill="#a8676b" fontSize="12">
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
                    onClick={() => setSelected(id)}
                    className={clsx(
                      'absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left backdrop-blur-md transition duration-300',
                      selected === id ? 'border-accent/60 bg-accent/[0.08]' : 'border-white/[0.09] bg-[#0c111c]/90 hover:border-white/20',
                      glowing && 'shadow-[0_0_28px_-2px_rgba(125,211,252,0.55)]',
                    )}
                    style={{ left: `${(n.x / VW) * 100}%`, top: `${(n.y / (VH + 30)) * 100}%`, width: `${((W2 * 2) / VW) * 100}%` }}
                  >
                    <span className={clsx('grid h-9 w-9 shrink-0 place-items-center rounded-xl transition', glowing ? 'bg-sky-300/20 text-sky-200' : 'bg-white/[0.06] text-ink')}>
                      <Icon size={17} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[0.875rem] leading-tight font-semibold">{n.name}</span>
                      <span className="block text-[0.75rem] leading-tight text-muted">{n.sub}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          <aside className="grid items-start gap-5 lg:grid-cols-2">
            <AnimatePresence mode="wait">
              <motion.section
                key={selected}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25 }}
                className="rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5"
              >
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/15 text-accent">
                    <node.icon size={18} />
                  </span>
                  <div>
                    <h2 className="text-[1.0625rem] font-semibold">{node.name}</h2>
                    <p className="text-[0.8125rem] text-muted">{node.sub}</p>
                  </div>
                </div>
                <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted">{node.what}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {node.res.map((r) => (
                    <span key={r} className="rounded-full bg-white/[0.06] px-2.5 py-1 font-mono text-[0.6875rem] text-ink/80">
                      {r}
                    </span>
                  ))}
                </div>
              </motion.section>
            </AnimatePresence>

            <section className="rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-[1rem] font-semibold">
                  <Activity size={16} className="text-accent" /> Live
                </h2>
                <span className="text-[0.75rem] text-faint">as this page sees it</span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3">
                {[
                  ['Readings since you opened this', String(seen)],
                  ['Last reading', age === undefined ? '—' : age < 60 ? `${age} s ago` : 'paused'],
                  ['Forecast', room?.state?.forecast.status.replace('-', ' ') ?? '—'],
                  ['Alert chain', inc ? (inc.status === 'closed' ? 'closed' : inc.status === 'unresolved' ? 'unresolved' : 'running') : 'idle'],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-black/25 px-3 py-2.5">
                    <dt className="text-[0.75rem] text-faint">{k}</dt>
                    <dd className="tnum mt-0.5 text-[1rem] font-semibold first-letter:uppercase">{v}</dd>
                  </div>
                ))}
              </dl>
              <ol className="mt-4 space-y-1.5" aria-live="polite">
                <AnimatePresence initial={false}>
                  {log.map((l) => (
                    <motion.li
                      key={l.key}
                      layout
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0 }}
                      className="flex gap-2 text-[0.8125rem] leading-snug"
                    >
                      <span className="tnum shrink-0 font-mono text-[0.6875rem] text-faint">{new Date(l.at).toLocaleTimeString('en-GB')}</span>
                      <span className="min-w-0">
                        <span className={clsx('font-medium', { muted: 'text-sky-200', warn: 'text-amber-300', bad: 'text-red-300', ok: 'text-emerald-300' }[l.tone])}>{l.service}</span>{' '}
                        <span className="text-muted">{l.text}</span>
                      </span>
                    </motion.li>
                  ))}
                </AnimatePresence>
                {!log.length && <li className="text-[0.8125rem] text-faint">Waiting for the next reading…</li>}
              </ol>
            </section>
          </aside>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-3">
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
            <section key={c.title} className="rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-6">
              <h2 className="text-[1.125rem] font-semibold">{c.title}</h2>
              <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{c.body}</p>
            </section>
          ))}
        </div>
      </main>
    </div>
  )
}
