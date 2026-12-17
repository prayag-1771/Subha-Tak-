// The family's view (the son or daughter in another city): the room as an instrument panel. The gauge,
// the bedtime forecast with its fitted model, the box's LCD and fan, tonight's chart, the alert chain as it
// runs, the last Hindi voice message, the raw sensors, and how close past forecasts came to reality.
import clsx from 'clsx'
import { AlertTriangle, ArrowRight, BellRing, CheckCircle2, Circle, DoorOpen, Phone, ShieldCheck, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { config, get, usePoll, type Incident, type ReadingRow, type RoomView, type SensorCheck, type ValidationRun } from '../api.ts'
import { NightChart } from '../NightChart.tsx'
import { Room3D } from '../Room3DLazy.tsx'
import { useLiveToasts } from '../useLiveToasts.tsx'
import NumberFlow from '@number-flow/react'
import { motion } from 'motion/react'
import { Experiments } from '../Experiments.tsx'
import { Lcd, lcdLines } from '../Lcd.tsx'
import { TopBar } from '../TopBar.tsx'
import { Card, Label, Pill, StatusPill, duration, realTime } from '../ui.tsx'

function Row({ k, v, note }: { k: ReactNode; v: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-line py-2 first:border-t-0">
      <span className="text-[0.8125rem] text-muted">
        {k}
        {note && <span className="block text-[0.6875rem] text-faint">{note}</span>}
      </span>
      <span className="tnum shrink-0 text-right text-[0.875rem] text-ink">{v}</span>
    </div>
  )
}

function ForecastPanel({ room }: { room: RoomView }) {
  const f = room.state?.forecast
  const t = room.state?.t ?? Date.now()
  return (
    <Card title="Bedtime forecast · well-mixed room model" service="Lambda" className="flex flex-col">
      {!f ? (
        <p className="text-sm text-muted">Waiting for readings.</p>
      ) : (
        <div className="space-y-4">
          <div>
            {f.status === 'danger-soon' && f.at ? (
              <>
                <p className="micro text-bad">Crosses the danger line at</p>
                <p className="tnum mt-1 text-[3.25rem] leading-none font-semibold tracking-[-0.03em]">
                  {clockEn(f.at).replace(/ (AM|PM)$/, '')}
                  <span className="ml-1.5 text-xl font-medium text-muted">{clockEn(f.at).slice(-2)}</span>
                  <Label kind="estimate" />
                </p>
                <p className="mt-2 text-[0.8125rem] text-muted">
                  {f.window && (
                    <>
                      Likely <span className="tnum text-ink">{clockEn(f.window[0])} – {clockEn(f.window[1])}</span> ·{' '}
                    </>
                  )}
                  in <span className="text-ink">{duration(f.at - t).en}</span> on the room's clock
                </p>
                <p className="hindi mt-1 text-[0.875rem] text-muted">हवा आज लगभग {clockHi(f.at)} तक ज़हरीली हो सकती है।</p>
              </>
            ) : f.status === 'danger-now' ? (
              <p className="text-[2rem] leading-tight font-semibold text-bad">Above the danger line now</p>
            ) : f.status === 'safe' || f.status === 'clear' ? (
              <>
                <p className="micro text-ok">Settles below the line</p>
                <p className="mt-1 text-[2.25rem] leading-none font-semibold tracking-[-0.02em]">Safe till morning</p>
                <p className="hindi mt-2 text-[0.875rem] text-muted">आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए।</p>
              </>
            ) : (
              <>
                <p className="micro text-muted">Fitting the curve</p>
                <p className="mt-1 text-[2rem] leading-none font-semibold">Learning the room</p>
                <p className="mt-2 text-[0.8125rem] text-muted">The forecast needs about eight minutes of build-up.</p>
              </>
            )}
          </div>
          {f.fit && f.fit.r2 < 0.6 ? (
            <p className="rounded-[6px] border border-line bg-surface-2 px-3 py-2.5 text-[0.8125rem] text-muted">The air is near clean, so there is no build-up curve to fit right now.</p>
          ) : (
          <div className="rounded-[6px] border border-line bg-surface-2 px-3 py-2.5 font-mono text-[0.78rem]">
            <p className="text-muted">
              C(t) = A + B·e<sup>−k·t</sup>
            </p>
            <div className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <span className="text-accent">k</span>
              <span className="text-ink">
                {f.airChangesPerHour ? `${f.airChangesPerHour.toFixed(2)} /h` : '—'}
                <span className="text-faint"> room breathes</span>
                <Label
                  kind={
                    room.knownAirChanges && f.airChangesPerHour && Math.abs(f.airChangesPerHour - room.knownAirChanges) / room.knownAirChanges <= 0.4 ? 'learned' : 'estimate'
                  }
                />
              </span>
              <span className="text-accent">A</span>
              <span className="text-ink">
                {f.settle !== undefined ? Math.round(f.settle) : '—'}
                <span className="text-faint"> where it settles</span>
                <Label kind="estimate" />
              </span>
              <span className="text-accent">r²</span>
              <span className="text-ink">
                {f.fit ? f.fit.r2.toFixed(3) : '—'}
                <span className="text-faint"> {f.fit ? `${f.fit.points} pts · ${Math.round(f.fit.minutes)} min` : ''}</span>
              </span>
            </div>
          </div>
          )}
          {f.freshAirNeeded && <Row k="Fresh air needed to stay under 80" v={`${f.freshAirNeeded.toFixed(1)}×`} note="a window a little open roughly does it" />}
          {room.learned && <p className="text-[0.6875rem] text-faint">k learned from {room.learned.source} · r² {room.learned.r2.toFixed(3)}</p>}
        </div>
      )}
    </Card>
  )
}

const STEP: Record<string, { label: string; service: string; icon: ReactNode }> = {
  opened: { label: 'Air crossed the danger line', service: 'EventBridge · AirDangerous', icon: <AlertTriangle size={14} /> },
  'room-alarm': { label: 'Alarm and Hindi voice in the room, fan on', service: 'Polly · IoT Core', icon: <BellRing size={14} /> },
  family: { label: 'Family alerted', service: 'Telegram · Polly', icon: <Users size={14} /> },
  neighbour: { label: 'Neighbour asked to knock', service: 'Telegram', icon: <DoorOpen size={14} /> },
  everyone: { label: 'Everyone alerted', service: 'Telegram', icon: <Phone size={14} /> },
  ack: { label: 'Someone responded', service: 'API Gateway', icon: <ShieldCheck size={14} /> },
}

function ChainPanel({ incident }: { incident?: Incident }) {
  const steps: { at: number; step: string; sent?: number; fan?: boolean; by?: string }[] = incident ? [{ at: incident.openedAt, step: 'opened' }, ...incident.steps] : []
  const closed = incident?.status === 'closed'
  return (
    <Card
      title="Step Functions · subahtak-night-alert"
      service={['Step Functions', 'Telegram']}
      actions={incident ? <Pill tone={closed ? 'ok' : incident.status === 'unresolved' ? 'bad' : 'warn'}>{closed ? 'Succeeded' : incident.status === 'unresolved' ? 'Unresolved' : 'Running'}</Pill> : undefined}
    >
      {!incident ? (
        <p className="text-[0.8125rem] text-muted">No alert tonight. If the room crosses the danger line, each step appears here as it runs.</p>
      ) : (
        <>
          <p className="truncate font-mono text-[0.75rem] text-ink">{incident.incidentId}</p>
          <p className="mb-3 font-mono text-[0.6875rem] text-faint">
            started {realTime(incident.openedAt)}
            {incident.closedAt && ` · ended ${realTime(incident.closedAt)}`}
          </p>
          <ol className="relative">
            <span className="absolute top-2 bottom-2 left-[9px] w-px bg-line" aria-hidden />
            {steps.map((s, i) => (
              <li key={i} className="relative flex gap-3 pb-3">
                <span className={clsx('relative z-10 mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-surface', s.step === 'opened' ? 'text-bad' : 'text-ok')}>
                  {s.step === 'opened' ? STEP.opened.icon : <CheckCircle2 size={16} />}
                </span>
                <span className="min-w-0">
                  <span className="block text-[0.875rem] text-ink">
                    {STEP[s.step]?.label ?? s.step}
                    {s.by && <span className="text-muted"> · {s.by}</span>}
                  </span>
                  <span className="block font-mono text-[0.6875rem] text-faint">
                    {realTime(s.at)} · {STEP[s.step]?.service ?? 'Step Functions'}
                    {typeof s.sent === 'number' && ` · ${s.sent ? `${s.sent} reached` : 'nobody linked'}`}
                  </span>
                </span>
              </li>
            ))}
            <li className="relative flex gap-3">
              <span className={clsx('relative z-10 mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-surface', closed ? 'text-ok' : 'text-warn')}>
                {closed ? <CheckCircle2 size={16} /> : <Circle size={14} className="pulse-soft" />}
              </span>
              <span className={clsx('text-[0.875rem]', closed ? 'text-ok' : 'text-warn')}>{closed ? 'Air clean again · incident closed' : 'Watching the air until it clears'}</span>
            </li>
          </ol>
        </>
      )}
    </Card>
  )
}

function VoicePanel({ room }: { room: RoomView }) {
  const m = room.lastMessage
  return (
    <Card title="Last voice message · Hindi" service={m?.by === 'bedrock' ? ['Polly', 'Bedrock', 'S3'] : ['Polly', 'S3']}>
      {!m ? (
        <p className="text-[0.8125rem] text-muted">Nothing said yet tonight.</p>
      ) : (
        <div className="space-y-3">
          <Pill tone={m.alarm ? 'bad' : m.kind === 'bedtime' ? 'warn' : 'ok'}>{{ bedtime: 'Bedtime warning', alarm: 'Alarm', 'all-clear': 'All clear', safe: 'Safe tonight' }[m.kind] ?? m.kind}</Pill>
          <p className="hindi text-[1.0625rem] leading-relaxed text-ink">{m.hi}</p>
          <p className="text-[0.8125rem] leading-relaxed text-muted">{m.en}</p>
          {m.audioUrl && <audio controls preload="none" src={m.audioUrl} className="h-9 w-full" />}
          <p className="text-[0.6875rem] text-faint">
            Read by Amazon Polly (neural voice Kajal), stored in S3 · worded by {m.by === 'bedrock' ? 'Amazon Bedrock, checked against the template' : 'the fixed template'}.
          </p>
        </div>
      )}
    </Card>
  )
}

function SensorsPanel({ room }: { room: RoomView }) {
  const r = room.state?.reading
  const p = room.state?.parts
  const rows: [string, string, string, number | undefined, string][] = r
    ? [
        ['P', 'Smoke · PM2.5', `${r.pm25} µg/m³`, p?.smoke, 'smoke'],
        ['G', 'Gas · MQ-2', `${r.gas}`, p?.gas, 'gas'],
        ['A', 'Air · MQ-135', `${r.air}`, p?.air, 'air'],
        ['T', 'Temperature', `${r.temp} °C`, undefined, ''],
        ['H', 'Humidity', `${r.rh} %`, undefined, ''],
      ]
    : []
  return (
    <Card title="Sensors · raw readings" source={room.kind === 'sim' ? 'SIM' : 'SENSOR'}>
      {!r ? (
        <p className="text-[0.8125rem] text-muted">No readings yet.</p>
      ) : (
        <div>
          {rows.map(([letter, name, value, part, key]) => {
            const driving = room.state?.driver === key
            return (
              <div key={name} className="flex items-center gap-3 border-t border-line py-2.5 first:border-t-0">
                <span className={clsx('grid h-8 w-8 shrink-0 place-items-center rounded-[6px] border font-mono text-sm', driving ? 'border-warn/50 bg-warn/10 text-warn' : 'border-line text-muted')}>{letter}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-[0.875rem] text-ink">{name}</span>
                    <span className="tnum font-mono text-[0.8125rem] text-ink">{value}</span>
                  </span>
                  {part !== undefined ? (
                    <span className="mt-1.5 flex items-center gap-2">
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-surface-2">
                        <span className={clsx('block h-full rounded-full', part >= 1 ? 'bg-bad' : part >= 0.6 ? 'bg-warn' : 'bg-ok')} style={{ width: `${Math.min(part, 1) * 100}%` }} />
                      </span>
                      <span className="tnum w-24 text-right font-mono text-[0.6875rem] text-faint">{Math.round(part * 100)}% of line{driving ? ' ·  lead' : ''}</span>
                    </span>
                  ) : null}
                </span>
              </div>
            )
          })}
          <p className="mt-2 text-[0.6875rem] text-faint">Values are measured. Each is compared with this room's own clean air, so cheap sensors that drift still agree on the trend.</p>
        </div>
      )}
    </Card>
  )
}

function ValidationPanel({ runs }: { runs: ValidationRun[] }) {
  const done = runs.filter((r) => r.errorMin !== null)
  const abs = done.map((r) => Math.abs(r.errorMin!)).sort((a, b) => a - b)
  const hm = (ms?: number) => (ms ? new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }) : '—')
  return (
    <Card title="Forecast vs reality · sealed-box runs" service="DynamoDB">
      {!runs.length ? (
        <p className="text-[0.8125rem] text-muted">Each test run locks the first bedtime forecast, then records when the box really crosses the danger line. Results appear here.</p>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-8">
            <div>
              <p className="tnum text-[2rem] leading-none font-semibold">{abs.length ? `${abs[abs.length >> 1]} min` : '—'}</p>
              <p className="micro mt-1 text-faint">median error</p>
            </div>
            <div>
              <p className="tnum text-[2rem] leading-none font-semibold">
                {done.filter((r) => r.insideWindow).length}/{done.length}
              </p>
              <p className="micro mt-1 text-faint">inside window</p>
            </div>
          </div>
          <table className="tnum w-full font-mono text-[0.75rem]">
            <thead className="text-faint">
              <tr>
                <th className="py-1 text-left font-normal">FORECAST</th>
                <th className="py-1 text-left font-normal">ACTUAL</th>
                <th className="py-1 text-right font-normal">ERROR</th>
              </tr>
            </thead>
            <tbody>
              {runs.slice(0, 6).map((r) => (
                <tr key={r.runId} className="border-t border-line">
                  <td className="py-1.5 text-ink">{hm(r.forecastAt)}</td>
                  <td className="py-1.5 text-ink">{hm(r.actualAt)}</td>
                  <td className={clsx('py-1.5 text-right', r.insideWindow ? 'text-ok' : 'text-warn')}>{r.errorMin === null ? '—' : `${r.errorMin > 0 ? '+' : ''}${r.errorMin}m`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

function SensorCheckPanel({ checks }: { checks: SensorCheck[] }) {
  const abs = checks.map((c) => Math.abs(c.differencePct)).sort((a, b) => a - b)
  return (
    <Card title="Dust sensor vs reference monitor" service="DynamoDB" source="SENSOR">
      {!checks.length ? (
        <p className="text-[0.8125rem] text-muted">The box sits next to a reference monitor (the nearest government station or a calibrated meter) and both PM2.5 readings are saved together.</p>
      ) : (
        <div className="space-y-3">
          <div>
            <p className="tnum text-[2rem] leading-none font-semibold">{abs[abs.length >> 1]}%</p>
            <p className="micro mt-1 text-faint">median difference · {checks.length} checks</p>
          </div>
          {checks.slice(0, 5).map((c) => (
            <Row key={c.runId} k={c.source} v={<span className={Math.abs(c.differencePct) <= 20 ? 'text-ok' : 'text-warn'}>{`${c.oursPm25} vs ${c.referencePm25} (${c.differencePct > 0 ? '+' : ''}${c.differencePct}%)`}</span>} />
          ))}
        </div>
      )}
    </Card>
  )
}

function PeoplePanel({ room }: { room: RoomView }) {
  const { data: cfg } = usePoll(config, 60_000)
  const bot = cfg?.botUsername
  return (
    <Card title="Who gets told · in order" service="Telegram">
      <ol className="space-y-0">
        <Row k="1 · The room" v={<Pill tone="muted">alarm + voice</Pill>} note="the phone in the room, then 60 s to respond" />
        <Row k="2 · Family" v={<Pill tone="muted">{room.contacts.filter((c) => c.role === 'family').length} linked</Pill>} note="Hindi voice note on Telegram, 2 min to respond" />
        <Row k="3 · Neighbour" v={<Pill tone="muted">{room.contacts.filter((c) => c.role === 'neighbour').length} linked</Pill>} note="asked to knock on the door, 3 min" />
        <Row k="4 · Everyone" v={<Pill tone="muted">all</Pill>} note="then the chain watches until the air clears" />
      </ol>
      {bot && room.linkCode ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={`https://t.me/${bot}?start=${room.linkCode}`} target="_blank" rel="noreferrer" className="micro inline-flex items-center gap-1.5 rounded-[4px] bg-accent px-3 py-2 text-accent-ink">
            Join as family <ArrowRight size={12} />
          </a>
          <a href={`https://t.me/${bot}?start=n_${room.linkCode}`} target="_blank" rel="noreferrer" className="micro inline-flex items-center rounded-[4px] border border-line-strong px-3 py-2 text-ink">
            Join as neighbour
          </a>
        </div>
      ) : (
        <p className="mt-3 font-mono text-[0.6875rem] text-faint">telegram bot · not connected yet</p>
      )}
    </Card>
  )
}

export function FamilyPage({ roomId }: { roomId: string }) {
  const { data: room } = usePoll(() => get<RoomView>(`/rooms/${roomId}`), 3000, roomId)
  const { data: rows } = usePoll(() => get<ReadingRow[]>(`/rooms/${roomId}/readings?minutes=300`), 6000, roomId)
  const { data: incidents } = usePoll(() => get<Incident[]>(`/rooms/${roomId}/incidents`), 5000, roomId)
  const { data: results, refresh } = usePoll(() => get<(ValidationRun | SensorCheck)[]>(`/rooms/${roomId}/validation`), 20_000, roomId)
  const admin = new URLSearchParams(window.location.search).has('admin')
  const runs = (results ?? []).filter((r): r is ValidationRun => r.type !== 'sensor')
  const checks = (results ?? []).filter((r): r is SensorCheck => r.type === 'sensor')
  const f = room?.state?.forecast
  const now = room?.state?.t ?? Date.now()
  useLiveToasts(room, incidents?.[0])

  if (!room?.state)
    return (
      <div className="grid min-h-dvh place-items-center bg-bg text-muted">
        <TopBar room={room} />
        Loading the room…
      </div>
    )

  const danger = f?.status === 'danger-soon' || f?.status === 'danger-now'
  const minutesLeft = f?.status === 'danger-soon' && f.at ? Math.max(0, Math.round((f.at - now) / 60_000)) : undefined
  const room3d = {
    index: room.state.index,
    heater: room.sim?.controls.heater ?? room.heater,
    window: room.sim?.controls.window ?? ('unknown' as const),
    fan: Boolean(room.sim?.controls.fan ?? room.state.reading?.fan),
    hasFan: room.hasFan,
    sleepers: room.sim?.controls.sleepers,
    time: now,
  }
  const glow = f?.status === 'danger-now' ? 'rgba(255,64,64,0.22)' : danger ? 'rgba(255,128,48,0.2)' : 'rgba(80,140,255,0.16)'
  const big =
    f?.status === 'danger-soon' && f.at ? (
      <>
        Air turns poisonous
        <br />
        at <span className="bg-gradient-to-r from-[#ffd27a] via-[#ff9a4d] to-[#ff4d4d] bg-clip-text text-transparent">{clockEn(f.at)}</span>
      </>
    ) : f?.status === 'danger-now' ? (
      <span className="text-[#ff6b6b]">The air is dangerous now</span>
    ) : f?.status === 'safe' || f?.status === 'clear' ? (
      <>
        Safe till <span className="bg-gradient-to-r from-[#7ef0d8] to-[#5ec8ff] bg-clip-text text-transparent">morning</span>
      </>
    ) : (
      <>Learning the room</>
    )

  return (
    <div className="min-h-dvh bg-bg">
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 transition-[background] duration-1000" style={{ background: `radial-gradient(55% 65% at 70% 50%, ${glow} 0%, transparent 72%)` }} />
        <TopBar room={room} overlay />
        <div className="relative mx-auto grid max-w-[1400px] items-center gap-4 px-5 pt-16 pb-10 sm:px-8 lg:min-h-[min(100dvh,900px)] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:pb-14">
          <motion.div
            className="relative order-1 h-[420px] sm:h-[540px] lg:order-2 lg:h-[min(74dvh,690px)]"
            initial={{ opacity: 0, scale: 0.94, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 1.2, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <Room3D mode="cinematic" height="100%" state={room3d} />
            <p className="pointer-events-none absolute inset-x-6 bottom-2 text-center text-[0.75rem] text-faint">
              Live model of the room. Smoke gathers under the ceiling and sinks as the air gets worse; at the <span className="text-[#ff7a70]">dashed line</span> it reaches sleeping faces.
            </p>
          </motion.div>
          <div className="order-2 lg:order-1">
            <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: [0.2, 0.8, 0.2, 1] }}>
              <p className="text-[0.9375rem] text-muted">
                {room.person}'s room · tonight · room clock <span className="tnum text-ink">{clockEn(now)}</span>
                {room.sim && <span className="text-faint"> · simulated night at {room.sim.speed}×</span>}
              </p>
              <h1 className="mt-4 text-[clamp(2.5rem,4.3vw,4.25rem)] leading-[0.98] font-semibold tracking-[-0.04em] text-white">{big}</h1>
              {f?.status === 'danger-soon' && f.at && (
                <p className="hindi mt-5 text-[1.125rem] leading-relaxed text-white/85">इस कमरे की हवा आज लगभग {clockHi(f.at)} तक ज़हरीली हो सकती है।</p>
              )}
              <p className="mt-2 max-w-xl text-[1rem] text-muted">
                {f?.status === 'danger-soon'
                  ? `${f.window ? `Likely ${clockEn(f.window[0])}–${clockEn(f.window[1])}. ` : ''}A window a little open before sleeping keeps the night safe.`
                  : f?.status === 'danger-now'
                    ? 'The alarm is sounding in the room and the family is being told until someone answers.'
                    : f?.status === 'safe' || f?.status === 'clear'
                      ? 'The air settles below the danger line before it can do harm.'
                      : 'Watching how fast the room fills and how fast it breathes.'}
              </p>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.15, ease: [0.2, 0.8, 0.2, 1] }}
              className="mt-9 max-w-lg rounded-2xl border border-white/10 bg-white/[0.035] p-5 shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center justify-between">
                {f && <StatusPill status={f.status} />}
                <a href={`/room/${roomId}`} className="inline-flex items-center gap-1.5 text-[0.8125rem] text-muted hover:text-ink">
                  Room phone <ArrowRight size={13} />
                </a>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-4">
                <div>
                  <NumberFlow value={Math.round(room.state.index)} className="tnum text-[2.4rem] leading-none font-semibold tracking-[-0.04em]" />
                  <p className="mt-1 text-[0.75rem] text-muted">air now</p>
                </div>
                <div>
                  <NumberFlow value={Math.round(f?.settle ?? 0)} className="tnum text-[2.4rem] leading-none font-semibold tracking-[-0.04em]" />
                  <p className="mt-1 text-[0.75rem] text-muted">heading to</p>
                </div>
                <div>
                  <NumberFlow value={minutesLeft ?? 0} className={`tnum text-[2.4rem] leading-none font-semibold tracking-[-0.04em] ${danger ? 'text-[#ff9a4d]' : ''}`} />
                  <p className="mt-1 text-[0.75rem] text-muted">{minutesLeft !== undefined ? 'minutes left' : 'not crossing'}</p>
                </div>
              </div>
              <div className="relative mt-4 h-1.5 rounded-full bg-white/10">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{ width: `${Math.min(room.state.index, 150) / 1.5}%`, background: 'linear-gradient(90deg,#46d3c8,#ffc23d 55%,#ff5a36)' }}
                />
                <span className="absolute -top-1 h-3.5 w-0.5 rounded bg-white/80" style={{ left: '66.6%' }} title="danger line" />
              </div>
              <p className="mt-2 text-[0.6875rem] text-faint">100 is the danger line · estimate from the box's sensors</p>
            </motion.div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-[1400px] space-y-5 px-5 pb-16 sm:px-8">
        <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }}>
          <Card title="Tonight, measured and forecast" service={['DynamoDB', 'Lambda']}>
            <NightChart rows={rows ?? []} forecast={f} now={now} />
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }} className="grid gap-5 xl:grid-cols-[1fr_1fr_0.9fr]">
          <ForecastPanel room={room} />
          <ChainPanel incident={incidents?.[0]} />
          <div className="grid content-start gap-5">
            <VoicePanel room={room} />
            <Card title="Room box display" service="IoT Core" source={room.kind === 'sim' ? 'SIM' : 'SENSOR'}>
              <Lcd lines={lcdLines(room.state.reading?.pm25, room3d.fan, room.lastMessage?.kind, f?.status === 'danger-now' && !room.episode?.incidentId)} />
            </Card>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }} className="grid gap-5 lg:grid-cols-3">
          <SensorsPanel room={room} />
          <ValidationPanel runs={runs} />
          <SensorCheckPanel checks={checks} />
        </motion.div>

        <div className="grid gap-5 lg:grid-cols-[1fr_2fr]">
          <PeoplePanel room={room} />
          <Card title="What the numbers mean">
            <div className="grid gap-5 text-[0.875rem] leading-relaxed text-muted sm:grid-cols-3">
              <p>
                <span className="text-ink">Smoke-Gas Index.</span> Each low-cost sensor is compared with this room's own clean air and the strongest rise wins. It estimates built-up
                combustion gas and smoke; it is not a carbon monoxide reading.
              </p>
              <p>
                <span className="text-ink">The forecast.</span> A closed room with a steady heater fills along one curve. We fit it and report when it crosses the danger line, as a
                window, not a falsely exact minute.
              </p>
              <p>
                <span className="text-ink">Who decides.</span> Fixed rules make every safety decision. An AI model may only reword a sentence, and is ignored unless the time and the
                instruction survive.
              </p>
            </div>
          </Card>
        </div>

        {admin && <Experiments room={room} runs={runs} onChange={refresh} />}
        <p className="pt-2 text-center text-[0.75rem] text-faint">Subah Tak is not a certified CO alarm. It warns early so people can act while they are awake.</p>
      </main>
    </div>
  )
}
