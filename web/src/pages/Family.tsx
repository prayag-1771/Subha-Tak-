// The family's view (for the son or daughter in another city): tonight's forecast, how the room
// breathes, the alert chain as it happens, and how close past forecasts came to reality.
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { config, get, usePoll, type Incident, type ReadingRow, type RoomView, type SensorCheck, type ValidationRun } from '../api.ts'
import { NightChart } from '../Chart.tsx'
import { Experiments } from '../Experiments.tsx'
import { RoomScene } from '../RoomScene.tsx'
import { Card, Label, Meter, STATUS, duration } from '../ui.tsx'

const STEP: Record<string, string> = {
  'room-alarm': 'Alarm and Hindi voice in the room',
  family: 'Family alerted on Telegram',
  neighbour: 'Neighbour asked to knock',
  everyone: 'Everyone alerted',
  ack: 'Someone responded',
}

function Forecast({ room }: { room: RoomView }) {
  const f = room.state?.forecast
  if (!f || !room.state) return <p className="text-muted">Waiting for the first readings…</p>
  const meta = STATUS[f.status]
  const t = room.state.t
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
        <span className={`font-semibold ${meta.tone}`}>{meta.label}</span>
        <span className="hindi text-sm text-muted">· {meta.hi}</span>
      </div>
      {f.status === 'danger-soon' && f.at ? (
        <>
          <p className="text-2xl font-semibold text-white">
            Crosses the danger line at about {clockEn(f.at)}
            <Label kind="estimate" />
          </p>
          <p className="text-sm text-muted">
            {f.window && `Likely between ${clockEn(f.window[0])} and ${clockEn(f.window[1])}. `}
            That is {duration(f.at - t).en} from now on the room's clock.
            <span className="hindi block">लगभग {clockHi(f.at)} तक।</span>
          </p>
        </>
      ) : f.status === 'safe' ? (
        <p className="text-lg text-white">The room should settle at about {Math.round(f.settle ?? 0)}% of the danger line tonight.</p>
      ) : f.status === 'danger-now' ? (
        <p className="text-lg text-danger">Above the danger line now. The alert chain is running.</p>
      ) : (
        <p className="text-muted">{f.status === 'clear' ? 'Nothing is building up.' : 'Learning how this room fills up. The forecast needs about eight minutes of build-up.'}</p>
      )}
      <div className="grid gap-3 pt-1 text-sm sm:grid-cols-3">
        <div className="rounded-xl bg-ink p-3">
          <div className="text-muted">Room breathes</div>
          <div className="text-lg text-white">
            {f.airChangesPerHour ? `${f.airChangesPerHour.toFixed(2)} /h` : '…'}
            <Label kind={room.knownAirChanges ? 'learned' : 'estimate'} />
          </div>
          <div className="text-xs text-muted">
            air changes per hour · {room.learned ? `learned from ${room.learned.source} (r² ${room.learned.r2.toFixed(3)})` : 'from tonight’s first minutes; tightens after one night'}
          </div>
        </div>
        <div className="rounded-xl bg-ink p-3">
          <div className="text-muted">Heading towards</div>
          <div className="text-lg text-white">
            {f.settle !== undefined ? `${Math.round(f.settle)} / 100` : '…'}
            <Label kind="estimate" />
          </div>
          <div className="text-xs text-muted">if nothing changes in the room</div>
        </div>
        <div className="rounded-xl bg-ink p-3">
          <div className="text-muted">Fresh air needed</div>
          <div className="text-lg text-white">
            {f.freshAirNeeded ? `${f.freshAirNeeded.toFixed(1)}×` : 'enough'}
            <Label kind="estimate" />
          </div>
          <div className="text-xs text-muted">to stay under 80% of the line</div>
        </div>
      </div>
    </div>
  )
}

function Sensors({ room }: { room: RoomView }) {
  const r = room.state?.reading
  if (!r || !room.state) return null
  const p = room.state.parts
  const item = (label: string, value: string, part: number | undefined, key: string) => (
    <div className={`rounded-xl px-3 py-2 ${room.state!.driver === key ? 'bg-ember/15 ring-1 ring-ember/50' : 'bg-ink'}`}>
      <div className="text-[11px] text-muted">{label}</div>
      <div className="text-white">{value}</div>
      {part !== undefined && <div className="text-[11px] text-muted">{Math.round(part * 100)}% of its line</div>}
    </div>
  )
  return (
    <div className="grid grid-cols-3 gap-2 text-sm">
      {item('Smoke PM2.5', `${r.pm25} µg/m³`, p.smoke, 'smoke')}
      {item('Gas · MQ-2', `${r.gas}`, p.gas, 'gas')}
      {item('Air · MQ-135', `${r.air}`, p.air, 'air')}
      {item('Temperature', `${r.temp} °C`, undefined, '')}
      {item('Humidity', `${r.rh} %`, undefined, '')}
      {item('Exhaust fan', r.fan ? 'on' : 'off', undefined, '')}
    </div>
  )
}

const realTime = (t: number) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' })

function Timeline({ incident }: { incident?: Incident }) {
  if (!incident) return <p className="text-sm text-muted">No alerts tonight.</p>
  const steps = [{ at: incident.openedAt, step: 'opened' }, ...incident.steps]
  return (
    <ol className="space-y-2 text-sm">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-3">
          <span className="w-16 shrink-0 font-mono text-xs leading-5 text-muted">{realTime(s.at)}</span>
          <span className="text-white">
            {s.step === 'opened' ? 'Air crossed the danger line' : (STEP[s.step] ?? s.step)}
            {'by' in s && s.by ? ` (${s.by})` : ''}
            {'fan' in s && s.fan ? ' · fan switched on' : ''}
            {'sent' in s && typeof s.sent === 'number' ? ` · ${s.sent} reached` : ''}
          </span>
        </li>
      ))}
      <li className="flex gap-3">
        <span className="w-16 shrink-0 font-mono text-xs leading-5 text-muted">{incident.closedAt ? realTime(incident.closedAt) : '…'}</span>
        <span className={incident.status === 'closed' ? 'text-safe' : 'text-ember'}>
          {incident.status === 'closed' ? 'Air clean again, closed' : incident.status === 'unresolved' ? 'Still bad after two hours' : 'Watching until the air clears'}
        </span>
      </li>
    </ol>
  )
}

function SensorChecks({ checks }: { checks: SensorCheck[] }) {
  if (!checks.length) return <p className="text-sm text-muted">No sensor checks yet: put the box next to a reference monitor and compare PM2.5.</p>
  const abs = checks.map((c) => Math.abs(c.differencePct)).sort((a, b) => a - b)
  return (
    <div className="space-y-2 text-sm">
      <p className="text-white">
        Median difference <b>{abs[abs.length >> 1]}%</b> over {checks.length} check{checks.length === 1 ? '' : 's'}
        <Label kind="measured" />
      </p>
      <ul className="space-y-1">
        {checks.map((c) => (
          <li key={c.runId} className="flex flex-wrap justify-between gap-2 border-t border-line pt-1">
            <span className="text-muted">{c.source}</span>
            <span>
              ours {c.oursPm25} vs {c.referencePm25} µg/m³{' '}
              <b className={Math.abs(c.differencePct) <= 20 ? 'text-safe' : 'text-ember'}>
                ({c.differencePct > 0 ? '+' : ''}
                {c.differencePct}%)
              </b>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Validation({ runs }: { runs: ValidationRun[] }) {
  const done = runs.filter((r) => r.errorMin !== null)
  if (!runs.length) return <p className="text-sm text-muted">No test runs yet. Each run locks the bedtime forecast, then waits for the real crossing.</p>
  const abs = done.map((r) => Math.abs(r.errorMin!)).sort((a, b) => a - b)
  const median = abs.length ? abs[Math.floor(abs.length / 2)] : undefined
  return (
    <div className="space-y-3 text-sm">
      {median !== undefined && (
        <p className="text-white">
          Median error <b>{median} min</b> over {done.length} run{done.length === 1 ? '' : 's'} · {done.filter((r) => r.insideWindow).length} inside the forecast window
          <Label kind="measured" />
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-muted">
            <tr>
              <th className="py-1 pr-3 font-normal">Run</th>
              <th className="py-1 pr-3 font-normal">Forecast</th>
              <th className="py-1 pr-3 font-normal">Actual</th>
              <th className="py-1 pr-3 font-normal">Error</th>
              <th className="py-1 font-normal">Warning lead</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.runId} className="border-t border-line">
                <td className="py-1.5 pr-3 text-muted">{new Date(r.runId).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td>
                <td className="py-1.5 pr-3">{r.forecastAt ? new Date(r.forecastAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'no forecast'}</td>
                <td className="py-1.5 pr-3">{new Date(r.actualAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</td>
                <td className={`py-1.5 pr-3 ${r.insideWindow ? 'text-safe' : 'text-ember'}`}>{r.errorMin === null ? '–' : `${r.errorMin > 0 ? '+' : ''}${r.errorMin} min`}</td>
                <td className="py-1.5">{r.leadMin} min</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Telegram({ room }: { room: RoomView }) {
  const { data: cfg } = usePoll(config, 60_000)
  const bot = cfg?.botUsername
  const linked = room.contacts
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted">Get the warning and the night alerts as Hindi voice notes on Telegram.</p>
      {bot && room.linkCode ? (
        <div className="flex flex-wrap gap-2">
          <a className="rounded-xl bg-moon px-4 py-2 font-medium text-night" href={`https://t.me/${bot}?start=${room.linkCode}`} target="_blank" rel="noreferrer">
            Join as family
          </a>
          <a className="rounded-xl border border-moon px-4 py-2 text-moon" href={`https://t.me/${bot}?start=n_${room.linkCode}`} target="_blank" rel="noreferrer">
            Join as neighbour
          </a>
        </div>
      ) : (
        <p className="text-muted">Telegram is not connected yet.</p>
      )}
      <p className="text-muted">
        Linked: {linked.length ? linked.map((c) => `${c.name} (${c.role})`).join(', ') : 'nobody yet'}
      </p>
    </div>
  )
}

export function FamilyPage({ roomId }: { roomId: string }) {
  const { data: room } = usePoll(() => get<RoomView>(`/rooms/${roomId}`), 3000, roomId)
  const { data: rows } = usePoll(() => get<ReadingRow[]>(`/rooms/${roomId}/readings?minutes=180`), 6000, roomId)
  const { data: incidents } = usePoll(() => get<Incident[]>(`/rooms/${roomId}/incidents`), 5000, roomId)
  const { data: results, refresh: reloadResults } = usePoll(() => get<(ValidationRun | SensorCheck)[]>(`/rooms/${roomId}/validation`), 20_000, roomId)
  const admin = new URLSearchParams(window.location.search).has('admin')

  if (!room) return <div className="grid min-h-dvh place-items-center text-muted">Loading…</div>
  const now = room.state?.t ?? Date.now()
  const latest = incidents?.[0]
  const runs = (results ?? []).filter((r): r is ValidationRun => r.type !== 'sensor')
  const checks = (results ?? []).filter((r): r is SensorCheck => r.type === 'sensor')

  return (
    <main className="night-sky min-h-dvh"><div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <a href="/" className="text-sm font-semibold text-moon">
            Subah Tak
          </a>
          <h1 className="mt-1 text-2xl font-semibold text-white">
            {room.person}'s room <span className="hindi text-base font-normal text-muted">· {room.name}</span>
          </h1>
          <p className="text-sm text-muted">
            {room.heater === 'angithi' ? 'Coal angithi' : 'LPG gas heater'} · room clock {clockEn(now)}
            {room.sim && ` · simulated room, night ${room.sim.night}, ${room.sim.speed}× speed`}
          </p>
        </div>
        <a href={`/room/${roomId}`} className="rounded-xl border border-line px-4 py-2 text-sm text-moon">
          Open the room's phone →
        </a>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Tonight's forecast">
          <Forecast room={room} />
        </Card>
        <Card title="Air right now" aside={<Label kind="measured" />}>
          <RoomScene
            index={room.state?.index ?? 0}
            heater={room.sim?.controls.heater ?? room.heater}
            window={room.sim?.controls.window ?? 'unknown'}
            fan={Boolean(room.sim?.controls.fan ?? room.state?.reading?.fan)}
            hasFan={room.hasFan}
            sleepers={room.sim?.controls.sleepers}
            className="mb-3 rounded-xl"
          />
          <div className="mb-3 space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted">Smoke-Gas Index</span>
              <span className="text-white">
                {Math.round(room.state?.index ?? 0)} / 100 <Label kind="estimate" />
              </span>
            </div>
            <Meter value={room.state?.index ?? 0} />
          </div>
          <Sensors room={room} />
        </Card>
      </div>

      <Card title="Tonight" aside="amber: measured · dashed: forecast (estimate) · red band: expected crossing">
        <NightChart rows={rows ?? []} forecast={room.state?.forecast} now={now} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Night alert chain" aside={latest ? `${latest.status} · real-world times` : undefined}>
          <Timeline incident={latest} />
        </Card>
        <Card title="Alerts on Telegram">
          <Telegram room={room} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Forecast vs reality" aside="sealed-box test runs">
          <Validation runs={runs} />
        </Card>
        <Card title="Sensor vs reference" aside="dust sensor accuracy">
          <SensorChecks checks={checks} />
        </Card>
      </div>

      {admin && <Experiments room={room} runs={runs} onChange={reloadResults} />}

      <p className="pb-6 text-xs text-muted">
        The Smoke-Gas Index compares each sensor with this room's own clean air. It estimates how much combustion gas and smoke have built up; it does not measure carbon
        monoxide, and Subah Tak is not a certified CO alarm.
      </p>
    </div></main>
  )
}
