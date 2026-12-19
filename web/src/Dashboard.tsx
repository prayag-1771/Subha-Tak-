// The live instrument for one room: the dial and tonight's forecast on the first screen, what to change, what the
// room last said; below it the whole night on a chart, the box on the wall, the alert chain and the family's
// Telegram, what AWS is doing right now, tonight's report, the raw sensors, the forecast's maths and past alerts.
import clsx from 'clsx'
import { ArrowRight, Fan, Flame, PlayCircle, Users, Wind } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { clockEn, messages } from '../../core/src/index.ts'
import { config, post, usePoll, type Incident } from './api.ts'
import { ChainSteps, liveSteps } from './Chain.tsx'
import { Gauge } from './Gauge.tsx'
import { Panel, Spark, Stat, Tag, thin } from './kit.tsx'
import { Lcd, lcdLines } from './Lcd.tsx'
import { HEATER_NAME, MOVES, SHUT, breath, hm, readRoom, type useRoom } from './live.ts'
import { NightChart } from './NightChart.tsx'
import { usePipeline } from './pipeline.ts'
import { TelegramPreview, type Chat } from './Previews.tsx'
import { MorningReport, fromLive } from './Report.tsx'
import { clock } from './replay.ts'
import { useLiveToasts } from './useLiveToasts.tsx'
import { Voice } from './Voice.tsx'

type Live = ReturnType<typeof useRoom>

const ago = (t: number) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86_400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86_400)} d ago`
}

export function Dashboard({ live }: { live: Live }) {
  const { room, rows, incidents, incident, control } = live
  const n = readRoom(room)
  const [busy, setBusy] = useState('')
  const { data: cfg } = usePoll(config, 120_000)
  const { log } = usePipeline(room, incidents, undefined, 8)
  useLiveToasts(room, incident)

  const press = async (key: string, change: Record<string, unknown>, said: string) => {
    setBusy(key)
    await control(change)
    setBusy('')
    toast(said)
  }
  const answer = async () => {
    setBusy('ack')
    const r = await post<{ released: boolean }>(`/rooms/${room!.roomId}/ack`, { by: 'family page' }).catch(() => ({ released: false }))
    setBusy('')
    toast(r.released ? 'Thank you. The alert chain stops escalating and keeps watching the air.' : 'Nothing is waiting for an answer right now.')
    live.refresh()
  }

  const sim = room?.kind === 'sim'
  const danger = n && (n.status === 'danger-soon' || n.status === 'danger-now')
  const f = room?.state?.forecast
  const m = room?.lastMessage
  const r = room?.state?.reading
  const parts = room?.state?.parts
  const person = room?.person ?? 'Sunita ji'
  const report = room ? fromLive(room, rows, incident) : undefined
  const from = room?.sim?.nightStartedAt ?? rows[0]?.t ?? 0
  const tonightAlerts = (incidents ?? []).filter((i) => i.startedAt >= from)
  const counts: [string, number, string][] = [
    ['Readings stored', rows.filter((x) => x.t >= from).length, 'DynamoDB'],
    ['Alerts opened', tonightAlerts.length, 'Step Functions'],
    ['Telegram messages', tonightAlerts.reduce((a, i) => a + i.steps.reduce((b, st) => b + (st.sent ?? 0), 0), 0), 'Telegram'],
    ['Answered by a person', tonightAlerts.filter((i) => i.ackBy).length, 'API Gateway'],
  ]

  const sensors: [string, string, string, number[], number | undefined, string][] = r
    ? [
        ['PMS7003', 'Smoke · PM2.5', `${r.pm25} µg/m³`, thin(rows.map((x) => x.pm25)), parts?.smoke, 'smoke'],
        ['MQ-2', 'LPG and smoke', `${r.gas}`, thin(rows.map((x) => x.gas)), parts?.gas, 'gas'],
        ['MQ-135', 'Combustion gases', `${r.air}`, thin(rows.map((x) => x.air)), parts?.air, 'air'],
        ['DHT11', 'Temperature', `${r.temp} °C`, thin(rows.map((x) => x.temp)), undefined, ''],
        ['DHT11', 'Humidity', `${r.rh} %`, thin(rows.map((x) => x.rh)), undefined, ''],
      ]
    : []

  // the family's chat with the bot tonight; with nothing sent yet, the alert they would get
  const chats: Chat[] = []
  const ep = room?.episode
  if (ep?.warnedAt && ep.warnedAt >= from && ep.warnedFor)
    chats.push({ hi: `🌙 ${person}: आज रात कमरे की हवा लगभग ${clockEn(ep.warnedFor)} तक ख़तरनाक हो सकती है। हमने उन्हें खिड़की खोलने को कह दिया है।`, en: `Heads-up: tonight ${person}'s room could turn dangerous by about ${clockEn(ep.warnedFor)}.`, time: clock(ep.warnedAt) })
  if (incident?.steps.some((s) => s.step === 'family')) chats.push({ ...messages.family(person), alert: true })
  if (incident?.steps.some((s) => s.step === 'neighbour')) chats.push({ ...messages.neighbour(person), alert: true })
  if (incident?.status === 'closed') chats.push(messages.allClear(person))
  const preview = chats.length === 0
  const linked = (role: string) => room?.contacts.filter((c) => c.role === role).length ?? 0

  return (
    <>
      {/* the first screen: tonight's air and what to do about it */}
      <section className="grid gap-4 py-4 lg:h-[calc(100dvh-3.5rem)] lg:max-h-[880px] lg:min-h-[620px] lg:grid-cols-12">
        <section className="panel flex min-h-[440px] flex-col rounded-[18px] p-5 lg:col-span-7" data-tour="gauge">
          <header className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[1.0625rem] font-semibold">{person}'s room tonight</p>
              <p className="mono mt-1 text-faint">{sim ? `Simulated room · real AWS pipeline · ${room?.sim?.speed ?? 20}× speed` : 'Live from the box on the wall'}</p>
            </div>
            <p className="tnum shrink-0 font-mono text-[1.25rem] leading-none font-medium whitespace-nowrap sm:text-[1.75rem]" title={sim ? "The demo room's own clock" : undefined}>
              {n ? clockEn(n.t) : '--:--'}
            </p>
          </header>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4">
            <Gauge value={n?.index ?? 0} settle={n?.settle} className="w-full max-w-[500px]" />
            <div className="grid w-full max-w-[660px] gap-3 min-[480px]:grid-cols-3">
              {n?.minutes !== undefined ? (
                <Stat value={hm(n.minutes)} label="until the danger line" tone="bad" />
              ) : n?.status === 'danger-now' ? (
                <Stat value="Now" label="above the danger line" tone="bad" />
              ) : n?.status === 'learning' ? (
                <Stat value="…" label="still learning the room" />
              ) : n?.status === 'clear' ? (
                <Stat value="Clean" label="the air is clean right now" tone="ok" />
              ) : (
                <Stat value="Safe" label="no crossing before morning" tone="good" />
              )}
              <Stat value={n?.settle !== undefined ? String(Math.round(n.settle)) : '—'} label="where it settles (dashed ring)" />
              <Stat value={breath(f?.airChangesPerHour)} label="how fast the room breathes" />
            </div>
          </div>
          <footer className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="mono text-faint">The room right now</p>
            <div className="flex flex-wrap gap-2">
              {n && (
                <>
                  <Tag tone={n.heater === 'off' ? 'muted' : 'ember'}>
                    <Flame size={12} /> {HEATER_NAME[n.heater]}
                  </Tag>
                  <Tag tone={n.win === 'closed' ? 'danger' : 'ok'}>
                    <Wind size={12} /> {n.win === 'closed' ? 'Window shut' : n.win === 'crack' ? 'Window a crack' : 'Window open'}
                  </Tag>
                  <Tag tone={n.fan ? 'ok' : 'muted'}>
                    <Fan size={12} /> Fan {n.fan ? 'on' : 'off'}
                  </Tag>
                  <Tag>
                    <Users size={12} /> {n.sleepers} asleep
                  </Tag>
                </>
              )}
            </div>
          </footer>
        </section>

        <div className="grid gap-4 lg:col-span-5 lg:grid-rows-[auto_auto_minmax(0,1fr)]">
          <Panel label="Bedtime forecast" tour="forecast" right={n && <Tag tone={danger ? 'danger' : n.status === 'learning' ? 'muted' : 'ok'}>{danger ? 'Act tonight' : n.status === 'learning' ? 'Learning' : 'Safe'}</Tag>}>
            {!n ? (
              <p className="text-muted">Opening the room…</p>
            ) : (
              <>
                <p className={clsx('title text-[clamp(2rem,3vw,3rem)] leading-[1]', danger ? 'text-ink' : n.status === 'learning' ? 'text-muted' : 'text-ok')} aria-live="polite">
                  {n.at ? (
                    <>
                      Poisonous by <span className="text-bad">{clockEn(n.at)}</span>
                    </>
                  ) : (
                    n.verdict
                  )}
                </p>
                <p className="mt-2 text-[0.9375rem] text-muted">
                  {n.minutes !== undefined ? (
                    <>
                      In <span className="text-ink">{hm(n.minutes)}</span> on the room's clock
                      {n.window && clockEn(n.window[0]) !== clockEn(n.window[1]) && ` · likely ${clockEn(n.window[0])}–${clockEn(n.window[1])}`}
                    </>
                  ) : n.status === 'learning' ? (
                    'It needs about eight minutes of the evening’s readings before it can say.'
                  ) : n.status === 'danger-now' ? (
                    'Above the line now. Open the window and get everyone outside.'
                  ) : (
                    'Fitted to this evening’s readings and re-checked with every reading.'
                  )}
                </p>
                <p className="hindi mt-0.5 mb-8 text-[1rem] text-muted">{n.hindi}</p>
                <div className="relative mt-4 h-2 rounded-full bg-surface-2">
                  <span className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-ok via-ember to-danger transition-[width] duration-700" style={{ width: `${Math.min(n.index / 150, 1) * 100}%` }} />
                  <span className="absolute -top-1 -bottom-1 w-[2px] bg-ink" style={{ left: `${(100 / 150) * 100}%` }} />
                  <span className="mono absolute -top-6 -translate-x-1/2 text-faint" style={{ left: `${(100 / 150) * 100}%` }}>
                    Danger line
                  </span>
                </div>
              </>
            )}
          </Panel>

          {sim ? (
            <Panel
              label="Change the demo room"
              tour="controls"
              right={
                <button type="button" onClick={() => press('shut', SHUT, 'Window shut and heater on again. Watch the forecast come back.')} className="mono text-faint hover:text-ink">
                  Shut it all
                </button>
              }
            >
              <div className="grid grid-cols-2 gap-2">
                {MOVES.map((mv) => {
                  const on = n ? mv.done(n) : false
                  return (
                    <button
                      key={mv.key}
                      type="button"
                      disabled={!n || busy !== ''}
                      onClick={() => press(mv.key, mv.change, `${mv.label}. Everyone watching the demo room sees it; the curve bends within a minute on the room's clock.`)}
                      className={clsx(
                        'flex h-11 items-center justify-between gap-2 rounded-[12px] border px-4 text-left text-[0.9375rem] font-semibold transition',
                        on ? 'border-ok/60 bg-ok/12 text-ok' : 'border-line-strong hover:border-ink hover:bg-surface-2',
                        busy === mv.key && 'animate-pulse',
                      )}
                    >
                      {mv.label}
                      <ArrowRight size={16} className={clsx('shrink-0', on && 'opacity-0')} />
                    </button>
                  )
                })}
              </div>
              <a href="/night" className="mt-3 flex items-center justify-between gap-3 rounded-[12px] bg-surface-2 px-4 py-2.5 text-[0.9375rem] hover:bg-surface-3">
                <span className="flex items-center gap-2.5">
                  <PlayCircle size={18} className="text-ember" /> Or play a whole night in about a minute
                </span>
                <ArrowRight size={16} />
              </a>
            </Panel>
          ) : (
            <Panel label="Answer for the room" tour="controls">
              <p className="text-[0.9375rem] text-muted">If the alarm is sounding and you are on it, say so here. The chain stops waking more people and keeps watching the air.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn btn-main" onClick={answer} disabled={busy !== '' || !room?.waiting}>
                  I am on it
                </button>
                <a className="btn btn-line" href={`/room/${room?.roomId ?? ''}`}>
                  Open the room phone
                </a>
              </div>
            </Panel>
          )}

          {m ? (
            <Voice hi={m.hi} en={m.en} url={m.audioUrl} kind={m.kind} by={m.by} tour="voice" />
          ) : (
            <Panel label="Said in the room" tour="voice">
              <p className="text-muted">Nothing said yet tonight. The voice speaks when the forecast turns dangerous, and again when the room is safe.</p>
            </Panel>
          )}
        </div>
      </section>

      {/* everything else, one scroll down */}
      <section className="grid gap-4 pb-4 lg:grid-cols-12">
        <Panel label="Tonight · measured and forecast" tour="chart" right={<Tag>Lambda · DynamoDB</Tag>} className="lg:col-span-8">
          <NightChart rows={rows} forecast={f} now={n?.t ?? Date.now()} />
        </Panel>
        <Panel label="On the box" tour="box" right={<Tag>IoT Core</Tag>} className="flex flex-col lg:col-span-4">
          <Lcd lines={lcdLines(r?.pm25, Boolean(n?.fan), m?.kind, n?.status === 'danger-now' && !room?.episode?.incidentId)} />
          <dl className="mt-5 grid grid-cols-2 gap-3 text-[0.875rem]">
            {[
              ['Exhaust fan relay', n?.fan ? 'On' : 'Off'],
              ['Room phone siren', n?.alarm ? 'Sounding' : 'Quiet'],
              ['A reading every', '2 s'],
              [sim ? 'Demo speed' : 'Box', sim ? `${room?.sim?.speed ?? 20}× real time` : 'Real hardware'],
            ].map(([k, v]) => (
              <div key={k} className="tile px-3.5 py-3">
                <dt className="text-faint">{k}</dt>
                <dd className="tnum mt-0.5 text-[1.0625rem] font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-auto pt-4 text-[0.8125rem] text-faint">
            Arduino Mega with MQ-2, MQ-135, PMS7003 and DHT11. It estimates smoke and gas; it is not a certified CO alarm.{' '}
            <a href="/box" className="link text-muted">
              How the box works
            </a>
          </p>
        </Panel>

        <Panel
          label="If nobody opens the window"
          tour="chain"
          className="lg:col-span-8"
          right={
            incident ? (
              <Tag tone={incident.status === 'closed' ? 'good' : incident.status === 'unresolved' ? 'danger' : 'ember'}>
                {incident.status === 'closed' ? `Last alert closed · ${ago(incident.closedAt ?? incident.openedAt)}` : incident.status === 'unresolved' ? 'Unresolved' : 'Alert running now'}
              </Tag>
            ) : (
              <Tag>No alert yet</Tag>
            )
          }
        >
          <ChainSteps steps={liveSteps(incident)} />
          <p className="mt-6 border-t border-line pt-4 text-[0.9375rem] text-muted">
            Each step waits on an AWS Step Functions task token. One tap from anyone, in the room or on Telegram, stops the escalation; the workflow keeps checking the air every 20 seconds
            until it has been clean for two minutes.{' '}
            <span className="text-faint">
              Linked to this room: {linked('family')} family, {linked('neighbour')} neighbour.
            </span>
          </p>
          {cfg?.botUsername && room?.linkCode && (
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={`https://t.me/${cfg.botUsername}?start=${room.linkCode}`} target="_blank" rel="noreferrer" className="btn btn-main">
                Join as family on Telegram
              </a>
              <a href={`https://t.me/${cfg.botUsername}?start=n_${room.linkCode}`} target="_blank" rel="noreferrer" className="btn btn-line">
                Join as neighbour
              </a>
            </div>
          )}
        </Panel>
        <Panel label={preview ? 'What the family gets · preview' : "The family's Telegram tonight"} tour="telegram" right={<Tag tone="tg">Telegram</Tag>} className="lg:col-span-4">
          <TelegramPreview chats={preview ? [{ ...messages.family(person), alert: true, time: 'sample' }] : chats} person={person} />
          <p className="mt-3 text-[0.8125rem] text-faint">
            {preview ? 'Nothing sent tonight yet. This is the alert a daughter in another city gets if the room does not answer for a minute: a Hindi voice note and one button.' : 'Every message the bot sent about this room tonight.'}
          </p>
        </Panel>

        <Panel label="AWS, right now" tour="aws" right={<Tag tone="ok">Live</Tag>} className="lg:col-span-5">
          <ol className="grid gap-2" aria-live="polite">
            {log.map((l) => (
              <li key={l.key} className="flex gap-3 text-[0.875rem] leading-snug">
                <span className="tnum mono shrink-0 pt-px text-faint">{new Date(l.at).toLocaleTimeString('en-GB')}</span>
                <span className="min-w-0">
                  <span className={clsx('font-semibold', { muted: 'text-ink', warn: 'text-warn', bad: 'text-bad', ok: 'text-ok' }[l.tone])}>{l.service}</span> <span className="text-muted">{l.text}</span>
                </span>
              </li>
            ))}
            {!log.length && <li className="text-[0.875rem] text-faint">Waiting for the next reading…</li>}
          </ol>
          <a href="/system" className="mt-4 inline-flex items-center gap-1.5 text-[0.9375rem] text-ink hover:underline">
            See it move through the whole AWS map <ArrowRight size={15} />
          </a>
          <p className="mono mt-6 text-faint">Tonight in numbers</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {counts.map(([label, value, svc]) => (
              <div key={label} className="tile p-3">
                <p className="title tnum text-[1.5rem] leading-none">{value}</p>
                <p className="mt-1.5 text-[0.875rem] text-muted">{label}</p>
                <p className="mono mt-1 text-[10.5px] text-faint">{svc}</p>
              </div>
            ))}
          </div>
        </Panel>
        {report ? (
          <MorningReport d={report} live tour="report" className="lg:col-span-7" />
        ) : (
          <Panel label="Tonight so far · morning report" tour="report" className="lg:col-span-7">
            <p className="text-muted">The report fills in as the night's readings arrive.</p>
          </Panel>
        )}
      </section>

      <section className="grid gap-4 pb-4 sm:grid-cols-2 lg:grid-cols-5" data-tour="sensors">
        {sensors.map(([chip, name, value, line, part, key]) => {
          const lead = room?.state?.driver === key
          return (
            <div key={name} className={clsx('panel p-4', lead && 'border-ember/50')}>
              <p className="mono flex items-center justify-between text-faint">
                {chip} {lead && <span className="text-ember">leading</span>}
              </p>
              <p className="mt-2 text-[0.9375rem] text-muted">{name}</p>
              <p className="tnum text-[1.5rem] font-bold">{value}</p>
              <Spark values={line} className="mt-2 h-9 w-full" stroke={part !== undefined && part >= 0.6 ? 'var(--ember)' : 'var(--ok)'} />
              {part !== undefined ? <p className="mt-1 text-[0.8125rem] text-faint">{Math.round(part * 100)}% of its danger line</p> : <p className="mt-1 text-[0.8125rem] text-faint">for comfort, not the index</p>}
            </div>
          )
        })}
      </section>

      <section className="grid gap-4 pb-4 lg:grid-cols-12">
        <Panel label="How the forecast is made" right={<Tag>Lambda</Tag>} className="lg:col-span-7">
          <div className="grid gap-6 md:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="font-mono text-[clamp(1.375rem,2.2vw,2rem)] font-medium tracking-tight">
                C(t) = A + B·e<sup>−k·t</sup>
              </p>
              <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted">
                A shut room fills along a curve: fast at first, then slower as it leaks. Each reading re-fits the curve, and the forecast is where it meets the danger line, given as a window of
                times, not one falsely exact minute.
              </p>
              <svg viewBox="0 0 320 132" className="mt-5 w-full max-w-[420px]" aria-hidden>
                <line x1="10" x2="310" y1="34" y2="34" stroke="var(--danger)" strokeDasharray="6 5" />
                <text x="310" y="48" textAnchor="end" fontSize="11" fill="var(--bad)">
                  danger line
                </text>
                <line x1="10" x2="310" y1="18" y2="18" stroke="var(--border-strong)" strokeDasharray="2 4" />
                <text x="14" y="13" fontSize="11" fill="var(--faint)">
                  A, where it settles
                </text>
                <path d="M10,110 C60,60 110,34 170,26 S270,19 310,18.5" fill="none" stroke="var(--ember)" strokeWidth="2.5" />
                <circle cx="138" cy="34" r="5" fill="var(--bg)" stroke="var(--danger)" strokeWidth="2.5" />
                <text x="138" y="56" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text)">
                  the forecast
                </text>
                <line x1="10" x2="310" y1="110" y2="110" stroke="var(--border)" />
                <text x="10" y="126" fontSize="11" fill="var(--faint)">
                  heater on
                </text>
              </svg>
              {f?.freshAirNeeded && (
                <p className="mt-3 text-[0.9375rem]">
                  To stay under 80 this room needs <b>{f.freshAirNeeded.toFixed(1)}×</b> the fresh air it gets now. A window open a crack roughly does it.
                </p>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-3 self-start">
              {(
                [
                  ['k', breath(f?.airChangesPerHour), room?.learned ? `learned from ${room.learned.source}` : 'how fast the room breathes'],
                  ['A', f?.settle !== undefined ? String(Math.round(f.settle)) : '—', 'where the air settles'],
                  ['r²', f?.fit ? f.fit.r2.toFixed(3) : '—', 'how well the curve fits'],
                  ['n', f?.fit ? `${f.fit.points}` : '—', f?.fit ? `readings over ${Math.round(f.fit.minutes)} min` : 'readings in the fit'],
                ] as [string, string, string][]
              ).map(([k, v, note]) => (
                <div key={k} className="tile px-4 py-3">
                  <dt className="font-mono text-[0.875rem] text-ember">{k}</dt>
                  <dd className="tnum text-[1.375rem] font-bold">{v}</dd>
                  <dd className="text-[0.8125rem] text-faint">{note}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Panel>
        <History incidents={incidents} className="lg:col-span-5" />
      </section>
    </>
  )
}

/** Every alert this room has had, newest first: how far it got, who answered, how long until the air was clean. */
function History({ incidents, className }: { incidents: Incident[]; className?: string }) {
  return (
    <Panel label="Past alerts" right={<Tag>DynamoDB · Incidents</Tag>} className={className}>
      {!incidents.length ? (
        <p className="text-muted">No alerts yet. Each one is kept with every step the chain took.</p>
      ) : (
        <ol className="grid gap-2">
          {incidents.slice(0, 6).map((x) => {
            const reach = ['room-alarm', 'family', 'neighbour', 'everyone'].filter((s) => x.steps.some((y) => y.step === s)).length
            const answered = x.ackAt ? Math.max(1, Math.round((x.ackAt - x.openedAt) / 1000)) : undefined
            const closed = x.closedAt ? Math.round((x.closedAt - x.openedAt) / 60_000) : undefined
            return (
              <li key={x.incidentId} className="tile flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                <span>
                  <span className="block text-[0.9375rem] font-semibold">
                    {clock(x.startedAt)} <span className="font-normal text-faint">on the room's clock · {ago(x.openedAt)}</span>
                  </span>
                  <span className="text-[0.8125rem] text-muted">
                    Reached {['the room', 'the family', 'the neighbour', 'everyone'][Math.max(0, reach - 1)]}
                    {x.ackBy && ` · answered by ${x.ackBy} in ${answered! < 60 ? `${answered} s` : `${Math.round(answered! / 60)} min`}`}
                    {closed !== undefined && ` · clean in ${closed} min`}
                  </span>
                </span>
                <Tag tone={x.status === 'closed' ? 'good' : x.status === 'unresolved' ? 'danger' : 'ember'}>{x.status === 'acknowledged' ? 'answered' : x.status}</Tag>
              </li>
            )
          })}
        </ol>
      )}
    </Panel>
  )
}
