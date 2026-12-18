// The family's view (the son or daughter in another city): the room as an instrument panel. The gauge,
// the bedtime forecast with its fitted model, the box's LCD and fan, tonight's chart, the alert chain as it
// runs, the last Hindi voice message, the raw sensors, and how close past forecasts came to reality.
import clsx from 'clsx'
import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { config, get, usePoll, type Incident, type ReadingRow, type RoomView, type SensorCheck, type ValidationRun } from '../api.ts'
import { NightChart } from '../NightChart.tsx'
import { useLiveToasts } from '../useLiveToasts.tsx'
import NumberFlow from '@number-flow/react'
import { Experiments } from '../Experiments.tsx'
import { Lcd, lcdLines } from '../Lcd.tsx'
import { TopBar } from '../TopBar.tsx'
import { Film } from '../Film.tsx'
import { Foot, Reveal, Rise } from '../kit.tsx'
import { hourOf } from '../night.ts'
import { Card, Label, Pill, duration, realTime } from '../ui.tsx'

function Row({ k, v, note }: { k: ReactNode; v: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-line py-2 first:border-t-0">
      <span className="text-[0.8125rem] text-muted">
        {k}
        {note && <span className="block text-[0.8125rem] text-faint">{note}</span>}
      </span>
      <span className="tnum shrink-0 text-right text-[0.875rem] text-ink">{v}</span>
    </div>
  )
}

function ForecastPanel({ room }: { room: RoomView }) {
  const f = room.state?.forecast
  const t = room.state?.t ?? Date.now()
  return (
    <Card title="Bedtime forecast" service="Lambda" className="flex flex-col">
      {!f ? (
        <p className="text-sm text-muted">Waiting for readings.</p>
      ) : (
        <div className="space-y-4">
          <div>
            {f.status === 'danger-soon' && f.at ? (
              <>
                <p className="micro text-bad">Crosses the danger line at</p>
                <p className="tnum mt-1 title text-[3.25rem] leading-none">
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
              <p className="title text-[2rem] leading-tight text-bad">Above the danger line now</p>
            ) : f.status === 'safe' || f.status === 'clear' ? (
              <>
                <p className="micro text-ok">Settles below the line</p>
                <p className="mt-1 title text-[2.25rem] leading-none">Safe till morning</p>
                <p className="hindi mt-2 text-[0.875rem] text-muted">आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए।</p>
              </>
            ) : (
              <>
                <p className="micro text-muted">Fitting the curve</p>
                <p className="mt-1 title text-[2rem] leading-none">Learning the room</p>
                <p className="mt-2 text-[0.8125rem] text-muted">The forecast needs about eight minutes of build-up.</p>
              </>
            )}
          </div>
          {f.fit && f.fit.r2 < 0.6 ? (
            <p className="rounded-[10px] bg-surface-2 px-4 py-3 text-[0.8125rem] text-muted">The air is near clean, so there is no build-up curve to fit right now.</p>
          ) : (
          <div className="rounded-[10px] bg-surface-2 px-4 py-3 text-[0.9375rem]">
            <p className="text-muted">
              C(t) = A + B·e<sup>−k·t</sup>
            </p>
            <div className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <span className="text-ember">k</span>
              <span className="text-ink">
                {f.airChangesPerHour ? `${f.airChangesPerHour.toFixed(2)} /h` : '—'}
                <span className="text-faint"> room breathes</span>
                <Label
                  kind={
                    room.knownAirChanges && f.airChangesPerHour && Math.abs(f.airChangesPerHour - room.knownAirChanges) / room.knownAirChanges <= 0.4 ? 'learned' : 'estimate'
                  }
                />
              </span>
              <span className="text-ember">A</span>
              <span className="text-ink">
                {f.settle !== undefined ? Math.round(f.settle) : '—'}
                <span className="text-faint"> where it settles</span>
                <Label kind="estimate" />
              </span>
              <span className="text-ember">r²</span>
              <span className="text-ink">
                {f.fit ? f.fit.r2.toFixed(3) : '—'}
                <span className="text-faint"> {f.fit ? `${f.fit.points} pts · ${Math.round(f.fit.minutes)} min` : ''}</span>
              </span>
            </div>
          </div>
          )}
          {f.freshAirNeeded && <Row k="Fresh air needed to stay under 80" v={`${f.freshAirNeeded.toFixed(1)}×`} note="a window a little open roughly does it" />}
          {room.learned && <p className="text-[0.8125rem] text-faint">k learned from {room.learned.source} · r² {room.learned.r2.toFixed(3)}</p>}
        </div>
      )}
    </Card>
  )
}

/** Who gets told, in order, with the times of the last alert written under each step. */
function ChainPanel({ room, incident }: { room: RoomView; incident?: Incident }) {
  const { data: cfg } = usePoll(config, 60_000)
  const bot = cfg?.botUsername
  const linked = (role: string) => {
    const n = room.contacts.filter((c) => c.role === role).length
    return n ? `${n} linked` : 'Nobody linked yet'
  }
  const took = (step: string) => incident?.steps.find((s) => s.step === step)
  const ack = took('ack')
  const closed = incident?.status === 'closed'
  const stages: { name: string; text: string; service: string; at?: number }[] = [
    { name: 'Air crosses the line', text: 'One event starts the chain.', service: 'EventBridge', at: incident?.openedAt },
    { name: 'The room', text: 'Alarm, Hindi voice and fan. 60 seconds to respond.', service: 'Polly, IoT Core', at: took('room-alarm')?.at },
    { name: 'Family', text: `A voice note, 2 minutes to respond. ${linked('family')}.`, service: 'Telegram', at: took('family')?.at },
    { name: 'Neighbour', text: `Asked to knock, 3 minutes. ${linked('neighbour')}.`, service: 'Telegram', at: took('neighbour')?.at },
    { name: 'Everyone', text: 'Told together, then the chain keeps watching the air.', service: 'Telegram', at: took('everyone')?.at },
    { name: 'Air is clean', text: 'The incident closes itself.', service: 'Step Functions', at: incident?.closedAt },
  ]
  return (
    <section className="panel p-5 sm:p-7">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h3 className="title text-[1.625rem]">If the warning is ignored</h3>
        <p className="flex flex-wrap items-center gap-2.5 text-[0.9375rem] text-muted">
          {incident ? (
            <>
              Last alert <span className="tnum">{realTime(incident.openedAt)}</span>
              <Pill tone={closed ? 'ok' : incident.status === 'unresolved' ? 'bad' : 'warn'}>{closed ? 'Closed' : incident.status === 'unresolved' ? 'Unresolved' : 'Running now'}</Pill>
            </>
          ) : (
            'No alert tonight'
          )}
        </p>
      </header>
      <ol className="mt-7 grid gap-y-7 lg:grid-cols-6 lg:gap-x-6">
        {stages.map((s, k) => (
          <li key={s.name} className={clsx('relative max-lg:pl-7 lg:pt-7', incident && !s.at && 'opacity-55')}>
            {k < stages.length - 1 && <span className="absolute bg-line-strong max-lg:top-3 max-lg:-bottom-9 max-lg:left-[5px] max-lg:w-px lg:top-[5px] lg:-right-6 lg:left-0 lg:h-px" aria-hidden />}
            <span className={clsx('absolute top-[7px] left-0 h-[11px] w-[11px] rounded-full lg:top-0', !s.at ? 'border-2 border-line-strong bg-surface' : k === 0 ? 'bg-danger' : k === stages.length - 1 ? 'bg-ok' : 'bg-ember')} aria-hidden />
            <h4 className="title text-[1.25rem]">{s.name}</h4>
            <p className="mt-1.5 text-[0.9375rem] leading-snug text-muted">{s.text}</p>
            <p className="tnum mt-2 text-[0.8125rem] text-faint">
              {s.service}
              {incident && <span className={clsx('block', s.at && 'text-ink')}>{s.at ? realTime(s.at) : closed ? 'not needed' : 'waiting'}</span>}
            </p>
          </li>
        ))}
      </ol>
      {ack && (
        <p className="mt-6 text-[0.9375rem] text-ok">
          Someone responded at <span className="tnum">{realTime(ack.at)}</span>
          {ack.by && ` (${ack.by})`}, so nobody further was told.
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-line pt-5">
        {bot && room.linkCode ? (
          <>
            <a href={`https://t.me/${bot}?start=${room.linkCode}`} target="_blank" rel="noreferrer" className="btn btn-main">
              Join as family <ArrowRight size={16} />
            </a>
            <a href={`https://t.me/${bot}?start=n_${room.linkCode}`} target="_blank" rel="noreferrer" className="btn btn-line">
              Join as neighbour
            </a>
          </>
        ) : (
          <p className="text-[0.875rem] text-faint">The Telegram bot is not connected yet, so only the room itself is alerted for now.</p>
        )}
      </div>
    </section>
  )
}

function VoicePanel({ room }: { room: RoomView }) {
  const m = room.lastMessage
  return (
    <Card title="Last voice message" service={m?.by === 'bedrock' ? ['Polly', 'Bedrock', 'S3'] : ['Polly', 'S3']}>
      {!m ? (
        <p className="text-[0.8125rem] text-muted">Nothing said yet tonight.</p>
      ) : (
        <div className="space-y-3">
          <Pill tone={m.alarm ? 'bad' : m.kind === 'bedtime' ? 'warn' : 'ok'}>{{ bedtime: 'Bedtime warning', alarm: 'Alarm', 'all-clear': 'All clear', safe: 'Safe tonight' }[m.kind] ?? m.kind}</Pill>
          <p className="hindi text-[1.0625rem] leading-relaxed text-ink">{m.hi}</p>
          <p className="text-[0.8125rem] leading-relaxed text-muted">{m.en}</p>
          {m.audioUrl && <audio controls preload="none" src={m.audioUrl} className="h-10 w-full [color-scheme:dark]" />}
          <p className="text-[0.8125rem] text-faint">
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
    <Card title="Raw sensor readings" source={room.kind === 'sim' ? 'SIM' : 'SENSOR'}>
      {!r ? (
        <p className="text-[0.8125rem] text-muted">No readings yet.</p>
      ) : (
        <div>
          {rows.map(([letter, name, value, part, key]) => {
            const driving = room.state?.driver === key
            return (
              <div key={name} className="flex items-center gap-3 border-t border-line py-2.5 first:border-t-0">
                <span className={clsx('grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-sm', driving ? 'bg-ember/15 text-ember' : 'bg-surface-2 text-muted')}>{letter}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-[0.875rem] text-ink">{name}</span>
                    <span className="tnum text-[0.8125rem] text-ink">{value}</span>
                  </span>
                  {part !== undefined ? (
                    <span className="mt-1.5 flex items-center gap-2">
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-surface-2">
                        <span className={clsx('block h-full rounded-full', part >= 1 ? 'bg-danger' : part >= 0.6 ? 'bg-ember' : 'bg-ok')} style={{ width: `${Math.min(part, 1) * 100}%` }} />
                      </span>
                      <span className="tnum w-24 text-right text-[0.8125rem] text-faint">{Math.round(part * 100)}% of line{driving ? ' ·  lead' : ''}</span>
                    </span>
                  ) : null}
                </span>
              </div>
            )
          })}
          <p className="mt-2 text-[0.8125rem] text-faint">Values are measured. Each is compared with this room's own clean air, so cheap sensors that drift still agree on the trend.</p>
        </div>
      )}
    </Card>
  )
}

/** Two tests of the box itself: forecast time against real time, and our dust sensor against a reference monitor. */
function BenchPanel({ runs, checks }: { runs: ValidationRun[]; checks: SensorCheck[] }) {
  const done = runs.filter((r) => r.errorMin !== null)
  const mid = (v: number[]) => v.map(Math.abs).sort((a, b) => a - b)[v.length >> 1]
  const hm = (ms?: number) => (ms ? new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }) : '—')
  const big = 'tnum title text-[2.5rem] leading-none'
  return (
    <section className="panel grid gap-x-14 gap-y-10 p-6 sm:p-8 lg:grid-cols-2">
      <div>
        <h3 className="title text-[1.625rem]">Forecast against reality</h3>
        <p className="mt-2 max-w-[52ch] text-[0.9375rem] leading-relaxed text-muted">Each run burns incense in a sealed box, locks the first bedtime forecast, then records when the air really crosses the line.</p>
        {!runs.length ? (
          <p className="mt-5 text-[0.9375rem] text-ember">No runs recorded yet.</p>
        ) : (
          <>
            <div className="mt-6 flex gap-10">
              <div>
                <p className={big}>{done.length ? `${mid(done.map((r) => r.errorMin!))} min` : '—'}</p>
                <p className="micro mt-1.5 text-faint">median error</p>
              </div>
              <div>
                <p className={big}>
                  {done.filter((r) => r.insideWindow).length} of {done.length}
                </p>
                <p className="micro mt-1.5 text-faint">inside the forecast window</p>
              </div>
            </div>
            <table className="tnum mt-5 w-full text-[0.9375rem]">
              <thead className="text-faint">
                <tr>
                  <th className="py-1 text-left font-normal">Forecast</th>
                  <th className="py-1 text-left font-normal">Actual</th>
                  <th className="py-1 text-right font-normal">Error</th>
                </tr>
              </thead>
              <tbody>
                {runs.slice(0, 6).map((r) => (
                  <tr key={r.runId} className="border-t border-line">
                    <td className="py-1.5">{hm(r.forecastAt)}</td>
                    <td className="py-1.5">{hm(r.actualAt)}</td>
                    <td className={clsx('py-1.5 text-right', r.insideWindow ? 'text-ok' : 'text-warn')}>{r.errorMin === null ? '—' : `${r.errorMin > 0 ? '+' : ''}${r.errorMin} min`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
      <div>
        <h3 className="title text-[1.625rem]">Our dust sensor against a monitor</h3>
        <p className="mt-2 max-w-[52ch] text-[0.9375rem] leading-relaxed text-muted">The box sits next to a reference, the nearest government station or a calibrated meter, and both PM2.5 readings are saved together.</p>
        {!checks.length ? (
          <p className="mt-5 text-[0.9375rem] text-ember">No checks recorded yet.</p>
        ) : (
          <>
            <p className={clsx(big, 'mt-6')}>{mid(checks.map((c) => c.differencePct))}%</p>
            <p className="micro mt-1.5 mb-4 text-faint">median difference, {checks.length} checks</p>
            {checks.slice(0, 5).map((c) => (
              <Row key={c.runId} k={c.source} v={<span className={Math.abs(c.differencePct) <= 20 ? 'text-ok' : 'text-warn'}>{`${c.oursPm25} vs ${c.referencePm25} (${c.differencePct > 0 ? '+' : ''}${c.differencePct}%)`}</span>} />
            ))}
          </>
        )}
      </div>
    </section>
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
      <div className="relative isolate flex min-h-dvh flex-col bg-night text-cream">
        <Film className="-z-10" hour={22.6} index={10} heater="gas-heater" window="closed" />
        <TopBar room={room} />
        <p className="wrap title my-auto text-[clamp(2.5rem,5vw,4.5rem)]">Opening the room…</p>
      </div>
    )

  const minutesLeft = f?.status === 'danger-soon' && f.at ? Math.max(0, Math.round((f.at - now) / 60_000)) : undefined
  const controls = room.sim?.controls
  const fan = Boolean(controls?.fan ?? room.state.reading?.fan)
  const title =
    f?.status === 'danger-soon' && f.at
      ? `Poisonous by ${clockEn(f.at)}`
      : f?.status === 'danger-now'
        ? 'Dangerous right now'
        : f?.status === 'safe' || f?.status === 'clear'
          ? 'Safe till morning'
          : 'Learning the room'
  const hour = hourOf(now)
  const figures: [string, number, string][] = [
    ['now', Math.round(room.state.index), 'air now'],
    ...(f?.settle !== undefined ? [['to', Math.round(f.settle), 'heading to'] as [string, number, string]] : []),
    ...(minutesLeft !== undefined ? [['left', minutesLeft, 'minutes left'] as [string, number, string]] : []),
  ]

  return (
    <div className="min-h-dvh bg-bg">
      <section className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-night text-cream">
        <Film
          className="-z-10"
          hour={hour}
          index={room.state.index}
          heater={controls?.heater ?? room.heater}
          window={controls?.window ?? 'unknown'}
          alarm={Boolean(room.episode?.incidentId) || f?.status === 'danger-now'}
          up={hour > 30.6 && room.state.index < 70}
        />
        <TopBar room={room} />
        <div className="wrap flex flex-1 flex-col justify-between gap-10 pt-4 pb-8 lg:gap-5 lg:pt-0 lg:pb-9">
          <div className="max-w-[580px] lg:my-auto">
            <Rise>
              <p className="tnum text-[1.1875rem] text-ember">
                {room.person}'s room, {clockEn(now)}
              </p>
              <h1 className="title mt-2 text-[clamp(2.75rem,min(5.6vw,11vh),5.5rem)]">{title}</h1>
            </Rise>
            <Rise delay={0.12}>
              {f?.status === 'danger-soon' && f.at && <p className="mt-5 max-w-[26rem] text-[1.375rem] leading-snug text-balance">इस कमरे की हवा आज लगभग {clockHi(f.at)} तक ज़हरीली हो सकती है।</p>}
              <p className="mt-3 max-w-[44ch] text-[1.125rem] leading-relaxed text-cream/80">
                {f?.status === 'danger-soon'
                  ? `${f.window && clockEn(f.window[0]) !== clockEn(f.window[1]) ? `Likely ${clockEn(f.window[0])} to ${clockEn(f.window[1])}. ` : ''}A window a little open before sleeping keeps the night safe.`
                  : f?.status === 'danger-now'
                    ? 'The alarm is sounding in the room and the family is being told until someone answers.'
                    : f?.status === 'safe' || f?.status === 'clear'
                      ? 'The air settles below the danger line before it can do harm.'
                      : 'Watching how fast the room fills and how fast it breathes.'}
              </p>
              <div className="mt-[min(1.75rem,2.6vh)] flex flex-wrap gap-3 max-lg:hidden">
                <a href="#tonight" className="btn btn-main">
                  See tonight's curve
                </a>
                <a href={`/room/${roomId}`} className="btn btn-line">
                  Open the room phone <ArrowRight size={17} />
                </a>
              </div>
            </Rise>
          </div>
          <Rise delay={0.25} className="flex flex-wrap items-end gap-x-9 gap-y-4 sm:gap-x-14">
            {figures.map(([key, n, label]) => (
              <div key={key}>
                <NumberFlow value={n} className="title tnum block text-[clamp(2.5rem,min(4.4vw,8vh),3.75rem)] leading-none" />
                <p className="mt-1 text-[0.9375rem] leading-tight text-cream/80">{label}</p>
              </div>
            ))}
            <p className="ml-auto max-w-[34ch] text-[0.875rem] leading-snug text-cream/70 max-sm:ml-0">
              100 is the danger line, estimated from the box's sensors.{room.sim && ` This is a simulated night at ${room.sim.speed}× speed.`}
            </p>
          </Rise>
        </div>
      </section>

      <main id="tonight" className="wrap space-y-4 pt-16 pb-24 lg:pt-24">
        <Reveal>
          <Card title="Tonight, measured and forecast" service={['DynamoDB', 'Lambda']} bodyClass="px-2 pt-4 pb-4 sm:px-4">
            <NightChart rows={rows ?? []} forecast={f} now={now} />
          </Card>
        </Reveal>

        <Reveal className="grid gap-4 lg:grid-cols-3">
          <ForecastPanel room={room} />
          <div className="flex flex-col gap-4">
            <VoicePanel room={room} />
            <Card title="On the box" service="IoT Core" source={room.kind === 'sim' ? 'SIM' : 'SENSOR'} className="flex-1" bodyClass="px-5 pt-4 pb-6 sm:px-6">
              <Lcd lines={lcdLines(room.state.reading?.pm25, fan, room.lastMessage?.kind, f?.status === 'danger-now' && !room.episode?.incidentId)} />
            </Card>
          </div>
          <SensorsPanel room={room} />
        </Reveal>

        <Reveal>
          <ChainPanel room={room} incident={incidents?.[0]} />
        </Reveal>

        <Reveal id="validation" className="scroll-mt-8">
          <BenchPanel runs={runs} checks={checks} />
        </Reveal>

        <Reveal className="grid gap-x-12 gap-y-8 pt-12 leading-relaxed text-muted sm:grid-cols-3">
          <div>
            <h3 className="title text-[1.5rem] text-ink">Smoke-Gas Index</h3>
            <p className="mt-2">
              Each low-cost sensor is compared with this room's own clean air and the strongest rise wins. It estimates built-up combustion gas and smoke; it is not a carbon monoxide
              reading.
            </p>
          </div>
          <div>
            <h3 className="title text-[1.5rem] text-ink">The forecast</h3>
            <p className="mt-2">
              A closed room with a steady heater fills along one curve. We fit it and report when it crosses the danger line, as a window, not a falsely exact minute.
            </p>
          </div>
          <div>
            <h3 className="title text-[1.5rem] text-ink">Who decides</h3>
            <p className="mt-2">Fixed rules make every safety decision. An AI model may only reword a sentence, and is ignored unless the time and the instruction survive.</p>
          </div>
        </Reveal>

        {admin && <Experiments room={room} runs={runs} onChange={refresh} />}
      </main>
      <Foot />
    </div>
  )
}
