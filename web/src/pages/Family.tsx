// The family's view (for the son or daughter in another city): tonight as a ring, the forecast and what
// it rests on, the alert chain as it happens, the people who will be told, and how close past
// forecasts came to reality.
import type { ReactNode } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { config, get, usePoll, type Incident, type ReadingRow, type RoomView, type SensorCheck, type ValidationRun } from '../api.ts'
import { NightChart } from '../Chart.tsx'
import { Experiments } from '../Experiments.tsx'
import { ArrowRight, Bell, Check, Door, Fan, Flame, Phone, Users, Window, WindowOpen } from '../icons.tsx'
import { NightRing, nightBounds } from '../NightRing.tsx'
import { Card, Label, STATUS, StatusPill, duration } from '../ui.tsx'

const realTime = (t: number) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' })

function Stat({ label, value, kind, note }: { label: string; value: ReactNode; kind: 'measured' | 'estimate' | 'learned'; note: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-white/[0.06] py-3">
      <div>
        <div className="text-sm text-cream">{label}</div>
        <div className="text-xs text-faint">{note}</div>
      </div>
      <div className="tabular shrink-0 text-right text-lg text-cream">
        {value}
        <Label kind={kind} />
      </div>
    </div>
  )
}

function Summary({ room }: { room: RoomView }) {
  const f = room.state?.forecast
  if (!f || !room.state) return <p className="text-muted">Waiting for the first readings from the room…</p>
  const t = room.state.t
  const controls = room.sim?.controls
  const heaterOn = (controls?.heater ?? room.heater) !== 'off'
  const fanOn = Boolean(controls?.fan ?? room.state.reading?.fan)
  return (
    <div className="flex flex-col gap-4">
      <StatusPill status={f.status} />
      {f.status === 'danger-soon' && f.at ? (
        <div>
          <h2 className="display text-4xl leading-tight text-cream sm:text-5xl">
            Dangerous by about <span className="text-sunrise">{clockEn(f.at)}</span>
          </h2>
          <p className="mt-2 text-muted">
            {f.window && <>Likely between {clockEn(f.window[0])} and {clockEn(f.window[1])}, </>}
            {duration(f.at - t).en} from now on the room's clock.
          </p>
          <p className="hindi mt-1 text-muted">हवा आज लगभग {clockHi(f.at)} तक ज़हरीली हो सकती है।</p>
        </div>
      ) : f.status === 'danger-now' ? (
        <h2 className="display text-4xl leading-tight text-danger sm:text-5xl">Above the danger line now</h2>
      ) : f.status === 'safe' || f.status === 'clear' ? (
        <div>
          <h2 className="display text-4xl leading-tight text-cream sm:text-5xl">
            Safe till <span className="text-safe">morning</span>
          </h2>
          <p className="mt-2 text-muted">{f.settle !== undefined ? `The air should settle at about ${Math.round(f.settle)} of 100 if nothing changes.` : 'Nothing is building up.'}</p>
        </div>
      ) : (
        <div>
          <h2 className="display text-4xl leading-tight text-cream sm:text-5xl">Learning the room</h2>
          <p className="mt-2 text-muted">The forecast needs about eight minutes of build-up.</p>
        </div>
      )}
      <div>
        <Stat
          label="How fast the room breathes"
          value={f.airChangesPerHour ? `${f.airChangesPerHour.toFixed(2)} /h` : '…'}
          kind={room.knownAirChanges ? 'learned' : 'estimate'}
          note={room.learned ? `air changes per hour, learned from ${room.learned.source}` : 'air changes per hour, from tonight’s first minutes'}
        />
        <Stat label="Where it is heading" value={f.settle !== undefined ? `${Math.round(f.settle)} / 100` : '…'} kind="estimate" note="if nothing changes in the room" />
        <Stat label="Fresh air needed" value={f.freshAirNeeded ? `${f.freshAirNeeded.toFixed(1)}×` : 'enough'} kind="estimate" note="to stay under 80% of the danger line" />
      </div>
      <div className="flex flex-wrap gap-2 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] px-2.5 py-1">
          {controls && controls.window !== 'closed' ? <WindowOpen width={14} height={14} /> : <Window width={14} height={14} />}
          {controls ? (controls.window === 'closed' ? 'Window shut' : 'Window open') : 'Window unknown'}
        </span>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${heaterOn ? 'bg-sunrise/15 text-sun' : 'bg-white/[0.05]'}`}>
          <Flame width={14} height={14} /> {heaterOn ? ((controls?.heater ?? room.heater) === 'angithi' ? 'Angithi burning' : 'Gas heater on') : 'Heater off'}
        </span>
        {room.hasFan && (
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${fanOn ? 'bg-sunrise/15 text-sun' : 'bg-white/[0.05]'}`}>
            <Fan width={14} height={14} className={fanOn ? 'spin' : ''} /> {fanOn ? 'Fan running' : 'Fan off'}
          </span>
        )}
      </div>
    </div>
  )
}

function Sensors({ room }: { room: RoomView }) {
  const r = room.state?.reading
  if (!r || !room.state) return <p className="text-sm text-muted">No readings yet.</p>
  const p = room.state.parts
  const rows: [string, string, number | undefined, string][] = [
    ['Smoke (PM2.5)', `${r.pm25} µg/m³`, p.smoke, 'smoke'],
    ['Gas sensor (MQ-2)', `${r.gas}`, p.gas, 'gas'],
    ['Air sensor (MQ-135)', `${r.air}`, p.air, 'air'],
    ['Temperature', `${r.temp} °C`, undefined, ''],
    ['Humidity', `${r.rh} %`, undefined, ''],
  ]
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-muted">Smoke-Gas Index</span>
        <span className="tabular">
          <span className="display text-3xl text-cream">{Math.round(room.state.index)}</span>
          <span className="text-muted"> / 100</span>
          <Label kind="estimate" />
        </span>
      </div>
      <div>
        {rows.map(([label, value, part, key]) => (
          <div key={label} className="flex items-center justify-between gap-3 border-t border-white/[0.06] py-2.5 text-sm">
            <span className={room.state!.driver === key ? 'text-sun' : 'text-muted'}>
              {label}
              {room.state!.driver === key && <span className="ml-2 text-[10px] tracking-wide uppercase">driving the index</span>}
            </span>
            <span className="tabular flex items-center gap-3 text-cream">
              {part !== undefined && (
                <span className="hidden h-1 w-20 overflow-hidden rounded-full bg-white/[0.08] sm:block">
                  <span className={`block h-full rounded-full ${part >= 1 ? 'bg-danger' : 'bg-sunrise'}`} style={{ width: `${Math.min(part, 1) * 100}%` }} />
                </span>
              )}
              {value}
            </span>
          </div>
        ))}
      </div>
      <p className="text-xs text-faint">
        Raw sensor values are <span className="text-safe">measured</span>; the index compares them with this room's own clean air.
      </p>
    </div>
  )
}

const STEP: Record<string, { label: string; icon: ReactNode }> = {
  opened: { label: 'Air crossed the danger line', icon: <Bell width={16} height={16} /> },
  'room-alarm': { label: 'Alarm and Hindi voice in the room', icon: <Bell width={16} height={16} /> },
  family: { label: 'Family alerted on Telegram', icon: <Users width={16} height={16} /> },
  neighbour: { label: 'Neighbour asked to knock', icon: <Door width={16} height={16} /> },
  everyone: { label: 'Everyone alerted', icon: <Phone width={16} height={16} /> },
  ack: { label: 'Someone responded', icon: <Check width={16} height={16} /> },
}

function Timeline({ incident }: { incident?: Incident }) {
  if (!incident) return <p className="text-sm text-muted">No alerts tonight. If the air crosses the line, every step appears here as it happens.</p>
  const steps: { at: number; step: string; sent?: number; fan?: boolean; by?: string }[] = [{ at: incident.openedAt, step: 'opened' }, ...incident.steps]
  const closed = incident.status === 'closed'
  return (
    <ol className="relative space-y-4 pl-9">
      <span className="absolute top-2 bottom-2 left-[13px] w-px bg-white/10" />
      {steps.map((s, i) => (
        <li key={i} className="relative">
          <span className={`absolute top-0 -left-9 grid h-7 w-7 place-items-center rounded-full ${s.step === 'opened' ? 'bg-danger/20 text-danger' : s.step === 'ack' ? 'bg-safe/20 text-safe' : 'bg-white/[0.07] text-moon'}`}>
            {STEP[s.step]?.icon ?? <Bell width={16} height={16} />}
          </span>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-cream">
              {STEP[s.step]?.label ?? s.step}
              {s.by ? ` · ${s.by}` : ''}
            </span>
            <span className="tabular shrink-0 font-mono text-[11px] text-faint">{realTime(s.at)}</span>
          </div>
          <div className="text-xs text-faint">
            {s.fan ? 'Exhaust fan switched on. ' : ''}
            {typeof s.sent === 'number' ? (s.sent ? `${s.sent} reached` : 'nobody linked for this step yet') : ''}
          </div>
        </li>
      ))}
      <li className="relative">
        <span className={`absolute top-0 -left-9 grid h-7 w-7 place-items-center rounded-full ${closed ? 'bg-safe/20 text-safe' : 'bg-sunrise/15 text-sunrise'}`}>
          <Check width={16} height={16} />
        </span>
        <div className="flex items-baseline justify-between gap-3">
          <span className={`text-sm ${closed ? 'text-safe' : 'text-sunrise'}`}>{closed ? 'Air clean again · closed' : incident.status === 'unresolved' ? 'Still bad after two hours' : 'Watching until the air clears'}</span>
          {incident.closedAt && <span className="tabular shrink-0 font-mono text-[11px] text-faint">{realTime(incident.closedAt)}</span>}
        </div>
      </li>
    </ol>
  )
}

function SensorChecks({ checks }: { checks: SensorCheck[] }) {
  if (!checks.length) return <p className="text-sm text-muted">No checks yet. The box sits next to a reference monitor and both PM2.5 readings are saved together.</p>
  const abs = checks.map((c) => Math.abs(c.differencePct)).sort((a, b) => a - b)
  return (
    <div className="space-y-3">
      <div className="display tabular text-4xl text-cream">
        {abs[abs.length >> 1]}%<Label kind="measured" />
      </div>
      <p className="text-xs text-faint">median difference over {checks.length} check{checks.length === 1 ? '' : 's'}</p>
      {checks.map((c) => (
        <div key={c.runId} className="flex justify-between gap-3 border-t border-white/[0.06] pt-2 text-sm">
          <span className="truncate text-muted">{c.source}</span>
          <span className="tabular shrink-0 text-cream">
            {c.oursPm25} vs {c.referencePm25}{' '}
            <span className={Math.abs(c.differencePct) <= 20 ? 'text-safe' : 'text-sunrise'}>
              ({c.differencePct > 0 ? '+' : ''}
              {c.differencePct}%)
            </span>
          </span>
        </div>
      ))}
    </div>
  )
}

function Validation({ runs }: { runs: ValidationRun[] }) {
  if (!runs.length) return <p className="text-sm text-muted">No test runs yet. Each run locks the bedtime forecast, then waits for the box to really cross the danger line.</p>
  const done = runs.filter((r) => r.errorMin !== null)
  const abs = done.map((r) => Math.abs(r.errorMin!)).sort((a, b) => a - b)
  const t = (ms?: number) => (ms ? new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }) : '–')
  return (
    <div className="space-y-4">
      {abs.length > 0 && (
        <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
          <div>
            <div className="display tabular text-4xl text-cream">
              {abs[abs.length >> 1]} min<Label kind="measured" />
            </div>
            <div className="text-xs text-faint">median forecast error</div>
          </div>
          <div>
            <div className="display tabular text-4xl text-cream">
              {done.filter((r) => r.insideWindow).length}/{done.length}
            </div>
            <div className="text-xs text-faint">inside the forecast window</div>
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="tabular w-full text-left text-sm">
          <thead className="text-xs text-faint">
            <tr>
              <th className="pb-2 font-normal">Forecast</th>
              <th className="pb-2 font-normal">Actual</th>
              <th className="pb-2 font-normal">Error</th>
              <th className="pb-2 font-normal">Warning lead</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.runId} className="border-t border-white/[0.06]">
                <td className="py-2 text-cream">{r.forecastAt ? t(r.forecastAt) : 'none'}</td>
                <td className="py-2 text-cream">{t(r.actualAt)}</td>
                <td className={`py-2 ${r.insideWindow ? 'text-safe' : 'text-sunrise'}`}>{r.errorMin === null ? '–' : `${r.errorMin > 0 ? '+' : ''}${r.errorMin} min`}</td>
                <td className="py-2 text-muted">{r.leadMin} min</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function People({ room }: { room: RoomView }) {
  const { data: cfg } = usePoll(config, 60_000)
  const bot = cfg?.botUsername
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">The bedtime warning and night alerts arrive as Hindi voice notes. Family first, then a neighbour who can knock on the door.</p>
      {bot && room.linkCode ? (
        <div className="flex flex-wrap gap-2">
          <a className="inline-flex items-center gap-2 rounded-full bg-cream px-4 py-2 text-sm font-medium text-night" href={`https://t.me/${bot}?start=${room.linkCode}`} target="_blank" rel="noreferrer">
            Join as family <ArrowRight width={16} height={16} />
          </a>
          <a className="inline-flex items-center gap-2 rounded-full bg-white/[0.07] px-4 py-2 text-sm text-cream" href={`https://t.me/${bot}?start=n_${room.linkCode}`} target="_blank" rel="noreferrer">
            Join as neighbour
          </a>
        </div>
      ) : (
        <p className="rounded-xl bg-white/[0.04] px-3 py-2 text-xs text-faint">Telegram bot not connected yet.</p>
      )}
      <div>
        {room.contacts.length ? (
          room.contacts.map((c, i) => (
            <div key={i} className="flex justify-between border-t border-white/[0.06] py-2 text-sm">
              <span className="text-cream">{c.name}</span>
              <span className="text-muted">{c.role}</span>
            </div>
          ))
        ) : (
          <p className="text-xs text-faint">Nobody linked yet.</p>
        )}
      </div>
    </div>
  )
}

export function FamilyPage({ roomId }: { roomId: string }) {
  const { data: room } = usePoll(() => get<RoomView>(`/rooms/${roomId}`), 3000, roomId)
  const { data: rows } = usePoll(() => get<ReadingRow[]>(`/rooms/${roomId}/readings?minutes=180`), 6000, roomId)
  const { data: incidents } = usePoll(() => get<Incident[]>(`/rooms/${roomId}/incidents`), 5000, roomId)
  const { data: results, refresh: reloadResults } = usePoll(() => get<(ValidationRun | SensorCheck)[]>(`/rooms/${roomId}/validation`), 20_000, roomId)
  const admin = new URLSearchParams(window.location.search).has('admin')

  if (!room) return <div className="sky grid min-h-dvh place-items-center text-muted">Loading…</div>
  const now = room.state?.t ?? Date.now()
  const f = room.state?.forecast
  const [start, end] = nightBounds(now, room.sim?.nightStartedAt)
  const runs = (results ?? []).filter((r): r is ValidationRun => r.type !== 'sensor')
  const checks = (results ?? []).filter((r): r is SensorCheck => r.type === 'sensor')
  const status = f?.status ?? 'learning'

  return (
    <main className="sky min-h-dvh">
      <div className="mx-auto max-w-6xl space-y-6 px-5 py-6 sm:px-8">
        <nav className="flex items-center justify-between">
          <a href="/" className="display text-xl text-cream">
            Subah Tak
          </a>
          <a href={`/room/${roomId}`} className="inline-flex items-center gap-2 rounded-full bg-white/[0.07] px-4 py-2 text-sm text-cream hover:bg-white/[0.1]">
            Open the room's phone <ArrowRight width={16} height={16} />
          </a>
        </nav>

        <header>
          <p className="eyebrow">Family view</p>
          <h1 className="display mt-1 text-3xl text-cream sm:text-4xl">{room.person}'s room</h1>
          <p className="mt-1 text-sm text-muted">
            {room.heater === 'angithi' ? 'Coal angithi' : 'LPG gas heater'} · room clock <span className="tabular text-cream">{clockEn(now)}</span>
            {room.sim && ` · simulated room, night ${room.sim.night}, ${room.sim.speed}× speed`}
          </p>
        </header>

        <section className="surface grid items-center gap-8 p-6 sm:p-8 lg:grid-cols-[auto_1fr]">
          <NightRing start={start} end={end} now={now} forecast={f} size={300}>
            <span className="eyebrow">{STATUS[status].label}</span>
            <span className="display tabular text-5xl leading-none text-cream">
              {status === 'danger-soon' && f?.at ? clockEn(f.at).replace(/ (AM|PM)$/, '') : Math.round(room.state?.index ?? 0)}
            </span>
            <span className="mt-1 text-xs text-muted">{status === 'danger-soon' && f?.at ? `${clockEn(f.at).slice(-2)} · forecast crossing` : 'Smoke-Gas Index now'}</span>
          </NightRing>
          <Summary room={room} />
        </section>

        <Card title="Tonight" aside="amber: measured · dashed: forecast · red: danger zone and expected crossing">
          <NightChart rows={rows ?? []} forecast={f} now={now} />
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Night alert chain" aside={incidents?.[0] ? 'real-world times' : undefined}>
            <Timeline incident={incidents?.[0]} />
          </Card>
          <Card title="Air right now">
            <Sensors room={room} />
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <Card title="Forecast vs reality" aside="sealed-box test runs">
            <Validation runs={runs} />
          </Card>
          <Card title="Sensor vs reference" aside="dust sensor accuracy">
            <SensorChecks checks={checks} />
          </Card>
        </div>

        <Card title="Who gets told">
          <People room={room} />
        </Card>

        {admin && <Experiments room={room} runs={runs} onChange={reloadResults} />}

        <p className="pb-4 text-xs leading-relaxed text-faint">
          The Smoke-Gas Index compares each low-cost sensor with this room's own clean air. It estimates how much combustion gas and smoke have built up; it does not
          measure carbon monoxide, and Subah Tak is not a certified CO alarm. Fixed rules make every safety decision.
        </p>
      </div>
    </main>
  )
}
