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

  return (
    <div className="min-h-dvh">
      <TopBar room={room} />
      {!room ? (
        <p className="p-10 text-center text-muted">Loading the room…</p>
      ) : (
        <main className="mx-auto max-w-[1400px] space-y-4 px-4 py-6 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-3 pb-2">
            <div>
              <p className="micro text-accent">Family view · {room.sim ? `simulated room · night ${room.sim.night} · ${room.sim.speed}×` : 'room box'}</p>
              <h1 className="mt-2 text-[1.75rem] leading-tight font-semibold tracking-[-0.025em] sm:text-[2.25rem]">{room.person}'s room</h1>
              <p className="mt-1 text-[0.875rem] text-muted">
                {room.heater === 'angithi' ? 'Coal angithi' : 'LPG gas heater'} in a closed bedroom · room clock <span className="tnum text-ink">{clockEn(now)}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              {f && <StatusPill status={f.status} />}
              <a href={`/room/${roomId}`} className="micro inline-flex items-center gap-1.5 rounded-[4px] border border-line-strong px-3 py-2 text-ink hover:border-accent/60">
                Room phone <ArrowRight size={12} />
              </a>
            </div>
          </div>

          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
            <Card title="The room · live in 3D" service="IoT Core" source={room.kind === 'sim' ? 'SIM' : 'SENSOR'} bodyClass="p-0">
              <Room3D
                height={470}
                state={{
                  index: room.state?.index ?? 0,
                  heater: room.sim?.controls.heater ?? room.heater,
                  window: room.sim?.controls.window ?? 'unknown',
                  fan: Boolean(room.sim?.controls.fan ?? room.state?.reading?.fan),
                  hasFan: room.hasFan,
                  sleepers: room.sim?.controls.sleepers,
                }}
              />
              <div className="grid grid-cols-3 divide-x divide-line border-t border-line">
                {[
                  ['Air now', room.state?.index ?? 0, '0 clean · 100 danger'],
                  ['Heading to', f?.settle ?? 0, 'if nothing changes'],
                  ['Minutes left', f?.status === 'danger-soon' && f.at ? Math.max(0, Math.round((f.at - now) / 60_000)) : 0, f?.status === 'danger-soon' ? 'before the danger line' : 'not heading over the line'],
                ].map(([label, value, note]) => (
                  <div key={label as string} className="px-4 py-3">
                    <p className="micro text-faint">{label}</p>
                    <NumberFlow value={Math.round(value as number)} className="tnum text-[1.9rem] leading-tight font-semibold tracking-[-0.03em]" />
                    <p className="text-[0.6875rem] text-faint">{note}</p>
                  </div>
                ))}
              </div>
            </Card>
            <div className="grid content-start gap-4">
              <ForecastPanel room={room} />
              <Card title="Room box · 16×2 LCD" service="IoT Core" source={room.kind === 'sim' ? 'SIM' : 'SENSOR'}>
                <Lcd lines={lcdLines(room.state?.reading?.pm25, Boolean(room.sim?.controls.fan ?? room.state?.reading?.fan), room.lastMessage?.kind, f?.status === 'danger-now' && !room.episode?.incidentId)} />
                <p className="mt-2 truncate font-mono text-[0.6875rem] text-faint">
                  <span className="text-accent">{room.sim?.controls.fan ? 'fan on' : 'fan off'}</span> ← subahtak/{room.roomId}/command
                </p>
              </Card>
            </div>
          </motion.div>

          <Card title="Tonight · index vs forecast" service={['DynamoDB', 'Lambda']} actions={<span className="micro text-faint">amber measured · dashed forecast</span>}>
            <NightChart rows={rows ?? []} forecast={f} now={now} />
          </Card>

          <motion.div initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.5 }} className="grid gap-4 lg:grid-cols-2">
            <ChainPanel incident={incidents?.[0]} />
            <VoicePanel room={room} />
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.5 }} className="grid gap-4 lg:grid-cols-3">
            <SensorsPanel room={room} />
            <ValidationPanel runs={runs} />
            <SensorCheckPanel checks={checks} />
          </motion.div>

          <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
            <PeoplePanel room={room} />
            <Card title="What the numbers mean">
              <div className="grid gap-4 text-[0.8125rem] leading-relaxed text-muted sm:grid-cols-3">
                <p>
                  <span className="text-ink">Smoke-Gas Index.</span> Each low-cost sensor is compared with this room's own clean air and the strongest rise wins. It estimates how much
                  combustion gas and smoke have built up. It is not a carbon monoxide reading.
                </p>
                <p>
                  <span className="text-ink">The forecast.</span> A closed room with a steady heater fills along one curve. We fit it to the readings and report when it crosses the
                  danger line, as a window, not a falsely exact minute.
                </p>
                <p>
                  <span className="text-ink">Who decides.</span> Fixed rules make every safety decision: the line, the forecast and the alert chain. An AI model may only reword a
                  sentence, and is ignored unless the time and the instruction survive.
                </p>
              </div>
            </Card>
          </div>

          {admin && <Experiments room={room} runs={runs} onChange={refresh} />}
          <p className="pt-2 pb-6 text-center text-[0.6875rem] text-faint">Subah Tak is not a certified CO alarm. It warns early so people can act while they are awake.</p>
        </main>
      )}
    </div>
  )
}
