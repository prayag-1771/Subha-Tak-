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
import { isHi, nameOf, t } from './lang.ts'
import { SHUT, breath, heaterName, hm, moves, readRoom, type useRoom } from './live.ts'
import { NightChart } from './NightChart.tsx'
import { usePipeline } from './pipeline.ts'
import { TelegramPreview, type Chat } from './Previews.tsx'
import { MorningReport, fromLive } from './Report.tsx'
import { clock } from './replay.ts'
import { useLiveToasts } from './useLiveToasts.tsx'
import { Voice } from './Voice.tsx'

type Live = ReturnType<typeof useRoom>

const ago = (at: number) => {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000))
  return s < 60
    ? t(`${s} s ago`, `${s} सेकंड पहले`)
    : s < 3600
      ? t(`${Math.round(s / 60)} min ago`, `${Math.round(s / 60)} मिनट पहले`)
      : s < 86_400
        ? t(`${Math.round(s / 3600)} h ago`, `${Math.round(s / 3600)} घंटे पहले`)
        : t(`${Math.round(s / 86_400)} d ago`, `${Math.round(s / 86_400)} दिन पहले`)
}

export function Dashboard({ live, onDemo }: { live: Live; onDemo?: () => void }) {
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
    toast(r.released ? t('Thank you. The alert chain stops escalating and keeps watching the air.', 'धन्यवाद। अलर्ट अब आगे नहीं बढ़ेगा, पर हवा पर नज़र बनी रहेगी।') : t('Nothing is waiting for an answer right now.', 'अभी किसी जवाब का इंतज़ार नहीं है।'))
    live.refresh()
  }

  const sim = room?.kind === 'sim'
  const line = room?.sensitive ? 80 : 100
  const danger = n && (n.status === 'danger-soon' || n.status === 'danger-now')
  const f = room?.state?.forecast
  const m = room?.lastMessage
  const r = room?.state?.reading
  const parts = room?.state?.parts
  const person = nameOf(room?.person ?? 'Sunita ji')
  const report = room ? fromLive(room, rows, incident) : undefined
  const from = room?.sim?.nightStartedAt ?? rows[0]?.t ?? 0
  const tonightAlerts = (incidents ?? []).filter((i) => i.startedAt >= from)
  const counts: [string, number, string][] = [
    [t('Readings stored', 'रीडिंग सहेजी गईं'), rows.filter((x) => x.t >= from).length, 'DynamoDB'],
    [t('Alerts opened', 'अलर्ट शुरू हुए'), tonightAlerts.length, 'Step Functions'],
    [t('Telegram messages', 'टेलीग्राम संदेश'), tonightAlerts.reduce((a, i) => a + i.steps.reduce((b, st) => b + (st.sent ?? 0), 0), 0), 'Telegram'],
    [t('Answered by a person', 'किसी ने जवाब दिया'), tonightAlerts.filter((i) => i.ackBy).length, 'API Gateway'],
  ]

  const sensors: [string, string, string, number[], number | undefined, string][] = r
    ? [
        ['PMS7003', t('Smoke · PM2.5', 'धुआँ · PM2.5'), `${r.pm25} µg/m³`, thin(rows.map((x) => x.pm25)), parts?.smoke, 'smoke'],
        ['MQ-2', t('LPG and smoke', 'एलपीजी और धुआँ'), `${r.gas}`, thin(rows.map((x) => x.gas)), parts?.gas, 'gas'],
        ['MQ-135', t('Combustion gases', 'जलने से बनी गैसें'), `${r.air}`, thin(rows.map((x) => x.air)), parts?.air, 'air'],
        ['DHT11', t('Temperature', 'तापमान'), `${r.temp} °C`, thin(rows.map((x) => x.temp)), undefined, ''],
        ['DHT11', t('Humidity', 'नमी'), `${r.rh} %`, thin(rows.map((x) => x.rh)), undefined, ''],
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
              <p className="text-[1.0625rem] font-semibold">{t(`${person}'s room tonight`, `आज रात ${person} का कमरा`)}</p>
              <p className="mono mt-1 text-faint">
                {sim ? t(`Simulated room · real AWS pipeline · ${room?.sim?.speed ?? 20}× speed`, `नकली कमरा · असली AWS पाइपलाइन · ${room?.sim?.speed ?? 20} गुना रफ़्तार`) : t('Live from the box on the wall', 'दीवार पर लगे बॉक्स से लाइव')}
              </p>
              {room?.sensitive && (
                <Tag tone="ember" className="mt-2" title={t('A baby or an elderly person sleeps here, so the warning and the alarm work to a lower line', 'यहाँ कोई बच्चा या बुज़ुर्ग सोता है, इसलिए चेतावनी और अलार्म नीची रेखा पर काम करते हैं')}>
                  {t('Danger line 80 · a baby or elderly person sleeps here', 'ख़तरे की रेखा 80 · यहाँ बच्चा या बुज़ुर्ग सोता है')}
                </Tag>
              )}
            </div>
            <p className="tnum shrink-0 font-mono text-[1.25rem] leading-none font-medium whitespace-nowrap sm:text-[1.75rem]" title={sim ? t("The demo room's own clock", 'डेमो कमरे की अपनी घड़ी') : undefined}>
              {n ? clockEn(n.t) : '--:--'}
            </p>
          </header>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4">
            <Gauge value={n?.index ?? 0} settle={n?.settle} line={line} className="w-full max-w-[500px]" />
            <div className="grid w-full max-w-[660px] gap-3 min-[480px]:grid-cols-3">
              {!n ? (
                <Stat value="—" label={t('connecting to the room', 'कमरे से जुड़ रहे हैं')} />
              ) : n.minutes !== undefined ? (
                <Stat value={hm(n.minutes)} label={t('until the danger line', 'ख़तरे की रेखा तक')} tone="bad" />
              ) : n?.status === 'danger-now' ? (
                <Stat value={t('Now', 'अभी')} label={t('above the danger line', 'ख़तरे की रेखा के ऊपर')} tone="bad" />
              ) : n?.status === 'learning' ? (
                <Stat value="…" label={t('still learning the room', 'कमरे को अभी समझ रहे हैं')} />
              ) : n?.status === 'clear' ? (
                <Stat value={t('Clean', 'साफ़')} label={t('the air is clean right now', 'अभी हवा साफ़ है')} tone="ok" />
              ) : (
                <Stat value={t('Safe', 'सुरक्षित')} label={t('no crossing before morning', 'सुबह तक रेखा पार नहीं होगी')} tone="good" />
              )}
              <Stat value={n?.settle !== undefined ? String(Math.round(n.settle)) : '—'} label={t('where it settles (dashed ring)', 'हवा कहाँ जाकर थमेगी (टूटा घेरा)')} />
              <Stat value={breath(f?.airChangesPerHour)} label={t('how fast the room breathes', 'कमरा कितनी तेज़ी से साँस लेता है')} />
            </div>
          </div>
          <footer className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="mono text-faint">{t('The room right now', 'कमरा अभी')}</p>
            <div className="flex flex-wrap gap-2">
              {n && (
                <>
                  <Tag tone={n.heater === 'off' ? 'muted' : 'ember'}>
                    <Flame size={12} /> {heaterName(n.heater)}
                  </Tag>
                  <Tag tone={n.win === 'closed' ? 'danger' : 'ok'}>
                    <Wind size={12} /> {n.win === 'closed' ? t('Window shut', 'खिड़की बंद') : n.win === 'crack' ? t('Window a crack', 'खिड़की थोड़ी खुली') : t('Window open', 'खिड़की खुली')}
                  </Tag>
                  <Tag tone={n.fan ? 'ok' : 'muted'}>
                    <Fan size={12} /> {n.fan ? t('Fan on', 'पंखा चालू') : t('Fan off', 'पंखा बंद')}
                  </Tag>
                  <Tag>
                    <Users size={12} /> {t(`${n.sleepers} asleep`, `${n.sleepers} सो रहे`)}
                  </Tag>
                </>
              )}
            </div>
          </footer>
        </section>

        <div className="grid gap-4 lg:col-span-5 lg:grid-rows-[auto_auto_minmax(0,1fr)]">
          <Panel
            label={t('Bedtime forecast', 'सोने से पहले का पूर्वानुमान')}
            tour="forecast"
            right={n && <Tag tone={danger ? 'danger' : n.status === 'learning' ? 'muted' : 'ok'}>{danger ? t('Act tonight', 'आज रात कदम उठाइए') : n.status === 'learning' ? t('Learning', 'समझ रहे हैं') : t('Safe', 'सुरक्षित')}</Tag>}
          >
            {!n ? (
              <p className="text-muted">{t('Opening the room…', 'कमरा खुल रहा है…')}</p>
            ) : (
              <>
                <p className={clsx('title text-[clamp(2rem,3vw,3rem)] leading-[1]', danger ? 'text-ink' : n.status === 'learning' ? 'text-muted' : 'text-ok')} aria-live="polite">
                  {n.at ? (
                    <>
                      {isHi() ? (
                        <>
                          <span className="text-bad">{clockEn(n.at)}</span> तक ज़हरीली
                        </>
                      ) : (
                        <>
                          Poisonous by <span className="text-bad">{clockEn(n.at)}</span>
                        </>
                      )}
                    </>
                  ) : (
                    n.verdict
                  )}
                </p>
                <p className="mt-2 text-[0.9375rem] text-muted">
                  {n.minutes !== undefined ? (
                    <>
                      {t('In', 'कमरे की घड़ी पर')} <span className="text-ink">{hm(n.minutes)}</span> {t("on the room's clock", 'में')}
                      {n.window && clockEn(n.window[0]) !== clockEn(n.window[1]) && t(` · likely ${clockEn(n.window[0])}–${clockEn(n.window[1])}`, ` · शायद ${clockEn(n.window[0])} से ${clockEn(n.window[1])} के बीच`)}
                    </>
                  ) : n.status === 'learning' ? (
                    t('It needs about eight minutes of the evening’s readings before it can say.', 'बताने से पहले इसे शाम की लगभग आठ मिनट की रीडिंग चाहिए।')
                  ) : n.status === 'danger-now' ? (
                    t('Above the line now. Open the window and get everyone outside.', 'हवा अभी रेखा के ऊपर है। खिड़की खोलिए और सबको बाहर ले जाइए।')
                  ) : (
                    t('Fitted to this evening’s readings and re-checked with every reading.', 'आज शाम की रीडिंग से बना, और हर नई रीडिंग पर दोबारा जाँचा जाता है।')
                  )}
                </p>
                <p className="hindi mt-0.5 mb-8 text-[1rem] text-muted">{n.hindi}</p>
                <div className="relative mt-4 h-2 rounded-full bg-surface-2">
                  <span className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-ok via-ember to-danger transition-[width] duration-700" style={{ width: `${Math.min(n.index / 150, 1) * 100}%` }} />
                  <span className="absolute -top-1 -bottom-1 w-[2px] bg-ink" style={{ left: `${(line / 150) * 100}%` }} />
                  <span className="mono absolute -top-6 -translate-x-1/2 text-faint" style={{ left: `${(line / 150) * 100}%` }}>
                    {t('Danger line', 'ख़तरे की रेखा')}
                  </span>
                </div>
              </>
            )}
          </Panel>

          {sim ? (
            <Panel
              label={t('Change the demo room', 'डेमो कमरा बदलिए')}
              tour="controls"
              right={
                <span className="flex items-center gap-4">
                  <button type="button" onClick={() => press('shut', SHUT, t('Window shut and heater on again. Watch the forecast come back.', 'खिड़की बंद और हीटर फिर चालू। देखिए पूर्वानुमान कैसे लौटता है।'))} className="mono text-faint hover:text-ink">
                    {t('Shut it all', 'सब बंद कीजिए')}
                  </button>
                  {onDemo && (
                    <button type="button" onClick={onDemo} className="mono text-ember hover:text-ink" title={t('Demo controls (P)', 'डेमो कंट्रोल (P)')}>
                      {t('More · P', 'और · P')}
                    </button>
                  )}
                </span>
              }
            >
              <div className="grid grid-cols-2 gap-2">
                {moves().map((mv) => {
                  const on = n ? mv.done(n) : false
                  return (
                    <button
                      key={mv.key}
                      type="button"
                      disabled={!n || busy !== ''}
                      onClick={() => press(mv.key, mv.change, t(`${mv.label}. Everyone watching the demo room sees it; the curve bends within a minute on the room's clock.`, `${mv.label}। डेमो कमरा देखने वाले सबको यह दिखेगा; कमरे की घड़ी पर एक मिनट में वक्र मुड़ जाएगा।`))}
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
                  <PlayCircle size={18} className="text-ember" /> {t('Or play a whole night in about a minute', 'या पूरी रात लगभग एक मिनट में चलाइए')}
                </span>
                <ArrowRight size={16} />
              </a>
            </Panel>
          ) : (
            <Panel label={t('Answer for the room', 'कमरे की ओर से जवाब')} tour="controls">
              <p className="text-[0.9375rem] text-muted">
                {t('If the alarm is sounding and you are on it, say so here. The chain stops waking more people and keeps watching the air.', 'अगर अलार्म बज रहा है और आप संभाल रहे हैं, तो यहाँ बताइए। फिर और लोगों को नहीं जगाया जाएगा, पर हवा पर नज़र बनी रहेगी।')}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn btn-main" onClick={answer} disabled={busy !== '' || !room?.waiting}>
                  {t('I am on it', 'मैं संभाल रहा हूँ')}
                </button>
                <a className="btn btn-line" href={`/room/${room?.roomId ?? ''}`}>
                  {t('Open the room phone', 'कमरे का फ़ोन खोलिए')}
                </a>
              </div>
            </Panel>
          )}

          {m ? (
            <Voice hi={m.hi} en={m.en} url={m.audioUrl} kind={m.kind} by={m.by} tour="voice" />
          ) : (
            <Panel label={t('Said in the room', 'कमरे में क्या कहा गया')} tour="voice">
              <p className="text-muted">{t('Nothing said yet tonight. The voice speaks when the forecast turns dangerous, and again when the room is safe.', 'आज रात अभी कुछ नहीं कहा गया। पूर्वानुमान ख़तरनाक होने पर आवाज़ बोलती है, और कमरा सुरक्षित होने पर फिर से।')}</p>
            </Panel>
          )}
        </div>
      </section>

      {/* everything else, one scroll down */}
      <section className="grid gap-4 pb-4 lg:grid-cols-12">
        <Panel label={t('Tonight · measured and forecast', 'आज रात · नापा गया और अनुमान')} tour="chart" right={<Tag>Lambda · DynamoDB</Tag>} className="lg:col-span-8">
          <NightChart rows={rows} forecast={f} now={n?.t ?? Date.now()} />
        </Panel>
        <Panel label={t('On the box', 'बॉक्स पर')} tour="box" right={<Tag>IoT Core</Tag>} className="flex flex-col lg:col-span-4">
          <Lcd lines={lcdLines(r?.pm25, Boolean(n?.fan), m?.kind, n?.status === 'danger-now' && !room?.episode?.incidentId)} />
          <dl className="mt-5 grid grid-cols-2 gap-3 text-[0.875rem]">
            {[
              [t('Exhaust fan relay', 'एग्ज़ॉस्ट फ़ैन रिले'), n?.fan ? t('On', 'चालू') : t('Off', 'बंद')],
              [t('Room phone siren', 'कमरे के फ़ोन का सायरन'), n?.alarm ? t('Sounding', 'बज रहा है') : t('Quiet', 'शांत')],
              [t('A reading every', 'हर रीडिंग'), t('2 s', '2 सेकंड में')],
              [sim ? t('Demo speed', 'डेमो की रफ़्तार') : t('Box', 'बॉक्स'), sim ? t(`${room?.sim?.speed ?? 20}× real time`, `असली समय से ${room?.sim?.speed ?? 20} गुना`) : t('Real hardware', 'असली हार्डवेयर')],
            ].map(([k, v]) => (
              <div key={k} className="tile px-3.5 py-3">
                <dt className="text-faint">{k}</dt>
                <dd className="tnum mt-0.5 text-[1.0625rem] font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-auto pt-4 text-[0.8125rem] text-faint">
            {t('Arduino Mega with MQ-2, MQ-135, PMS7003 and DHT11. It estimates smoke and gas; it is not a certified CO alarm.', 'Arduino Mega, साथ में MQ-2, MQ-135, PMS7003 और DHT11। यह धुएँ और गैस का अनुमान लगाता है; यह प्रमाणित CO अलार्म नहीं है।')}{' '}
            <a href="/box" className="link text-muted">
              {t('How the box works', 'बॉक्स कैसे काम करता है')}
            </a>
          </p>
        </Panel>

        <Panel
          label={t('If nobody opens the window', 'अगर कोई खिड़की न खोले')}
          tour="chain"
          className="lg:col-span-8"
          right={
            incident ? (
              <Tag tone={incident.status === 'closed' ? 'good' : incident.status === 'unresolved' ? 'danger' : 'ember'}>
                {incident.status === 'closed'
                  ? t(`Last alert closed · ${ago(incident.closedAt ?? incident.openedAt)}`, `पिछला अलर्ट बंद · ${ago(incident.closedAt ?? incident.openedAt)}`)
                  : incident.status === 'unresolved'
                    ? t('Unresolved', 'अनसुलझा')
                    : t('Alert running now', 'अलर्ट अभी चल रहा है')}
              </Tag>
            ) : (
              <Tag>{t('No alert yet', 'अभी कोई अलर्ट नहीं')}</Tag>
            )
          }
        >
          <ChainSteps steps={liveSteps(incident)} />
          <p className="mt-6 border-t border-line pt-4 text-[0.9375rem] text-muted">
            {t(
              'Each step waits on an AWS Step Functions task token. One tap from anyone, in the room or on Telegram, stops the escalation; the workflow keeps checking the air every 20 seconds until it has been clean for two minutes.',
              'हर कदम AWS Step Functions के एक टास्क टोकन पर रुकता है। कमरे में या टेलीग्राम पर, किसी का भी एक टैप अलर्ट को आगे बढ़ने से रोक देता है; फिर भी हर 20 सेकंड हवा जाँची जाती है, जब तक वह दो मिनट तक साफ़ न रहे।',
            )}{' '}
            <span className="text-faint">{t(`Linked to this room: ${linked('family')} family, ${linked('neighbour')} neighbour.`, `इस कमरे से जुड़े: ${linked('family')} परिवार, ${linked('neighbour')} पड़ोसी।`)}</span>
          </p>
          {cfg?.botUsername && room?.linkCode && (
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={`https://t.me/${cfg.botUsername}?start=${room.linkCode}`} target="_blank" rel="noreferrer" className="btn btn-main">
                {t('Join as family on Telegram', 'टेलीग्राम पर परिवार के रूप में जुड़िए')}
              </a>
              <a href={`https://t.me/${cfg.botUsername}?start=n_${room.linkCode}`} target="_blank" rel="noreferrer" className="btn btn-line">
                {t('Join as neighbour', 'पड़ोसी के रूप में जुड़िए')}
              </a>
            </div>
          )}
        </Panel>
        <Panel label={preview ? t('What the family gets · preview', 'परिवार को क्या मिलता है · नमूना') : t("The family's Telegram tonight", 'आज रात परिवार का टेलीग्राम')} tour="telegram" right={<Tag tone="tg">Telegram</Tag>} className="lg:col-span-4">
          <TelegramPreview chats={preview ? [{ ...messages.family(person), alert: true, time: 'sample' }] : chats} person={person} />
          <p className="mt-3 text-[0.8125rem] text-faint">
            {preview
              ? t(
                  'Nothing sent tonight yet. This is the alert a daughter in another city gets if the room does not answer for a minute: a Hindi voice note and one button.',
                  'आज रात अभी कुछ नहीं भेजा गया। अगर कमरा एक मिनट तक जवाब न दे, तो दूसरे शहर में बैठी बेटी को यह अलर्ट मिलता है: हिन्दी में एक वॉइस नोट और एक बटन।',
                )
              : t('Every message the bot sent about this room tonight.', 'आज रात इस कमरे के बारे में बॉट के भेजे सारे संदेश।')}
          </p>
        </Panel>

        <Panel label={t('AWS, right now', 'AWS, अभी')} tour="aws" right={<Tag tone="ok">{t('Live', 'लाइव')}</Tag>} className="lg:col-span-5">
          <ol className="grid gap-2" aria-live="polite">
            {log.map((l) => (
              <li key={l.key} className="flex gap-3 text-[0.875rem] leading-snug">
                <span className="tnum mono shrink-0 pt-px text-faint">{new Date(l.at).toLocaleTimeString('en-GB')}</span>
                <span className="min-w-0">
                  <span className={clsx('font-semibold', { muted: 'text-ink', warn: 'text-warn', bad: 'text-bad', ok: 'text-ok' }[l.tone])}>{l.service}</span> <span className="text-muted">{l.text}</span>
                </span>
              </li>
            ))}
            {!log.length && <li className="text-[0.875rem] text-faint">{t('Waiting for the next reading…', 'अगली रीडिंग का इंतज़ार…')}</li>}
          </ol>
          <a href="/system" className="mt-4 inline-flex items-center gap-1.5 text-[0.9375rem] text-ink hover:underline">
            {t('See it move through the whole AWS map', 'पूरे AWS नक्शे पर चलता देखिए')} <ArrowRight size={15} />
          </a>
          <p className="mono mt-6 text-faint">{t('Tonight in numbers', 'आज रात, गिनती में')}</p>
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
          <Panel label={t('Tonight so far · morning report', 'अब तक की रात · सुबह की रिपोर्ट')} tour="report" className="lg:col-span-7">
            <p className="text-muted">{t("The report fills in as the night's readings arrive.", 'रात की रीडिंग आने के साथ रिपोर्ट भरती जाती है।')}</p>
          </Panel>
        )}
      </section>

      <section className="grid gap-4 pb-4 sm:grid-cols-2 lg:grid-cols-5" data-tour="sensors">
        {sensors.map(([chip, name, value, line, part, key]) => {
          const lead = room?.state?.driver === key
          return (
            <div key={name} className={clsx('panel p-4', lead && 'border-ember/50')}>
              <p className="mono flex items-center justify-between text-faint">
                {chip} {lead && <span className="text-ember">{t('leading', 'सबसे आगे')}</span>}
              </p>
              <p className="mt-2 text-[0.9375rem] text-muted">{name}</p>
              <p className="tnum text-[1.5rem] font-bold">{value}</p>
              <Spark values={line} className="mt-2 h-9 w-full" stroke={part !== undefined && part >= 0.6 ? 'var(--ember)' : 'var(--ok)'} />
              {part !== undefined ? (
                <p className="mt-1 text-[0.8125rem] text-faint">{t(`${Math.round(part * 100)}% of its danger line`, `अपनी ख़तरे की रेखा का ${Math.round(part * 100)}%`)}</p>
              ) : (
                <p className="mt-1 text-[0.8125rem] text-faint">{t('for comfort, not the index', 'आराम के लिए, इंडेक्स में नहीं')}</p>
              )}
            </div>
          )
        })}
      </section>

      <section className="grid gap-4 pb-4 lg:grid-cols-12">
        <Panel label={t('How the forecast is made', 'पूर्वानुमान कैसे बनता है')} right={<Tag>Lambda</Tag>} className="lg:col-span-7">
          <div className="grid gap-6 md:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="font-mono text-[clamp(1.375rem,2.2vw,2rem)] font-medium tracking-tight">
                C(t) = A + B·e<sup>−k·t</sup>
              </p>
              <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted">
                {t(
                  'A shut room fills along a curve: fast at first, then slower as it leaks. Each reading re-fits the curve, and the forecast is where it meets the danger line, given as a window of times, not one falsely exact minute.',
                  'बंद कमरा एक वक्र पर भरता है: पहले तेज़, फिर धीरे, क्योंकि हवा थोड़ी-थोड़ी निकलती रहती है। हर रीडिंग पर वक्र दोबारा बनता है, और पूर्वानुमान वहाँ है जहाँ वह ख़तरे की रेखा से मिलता है: समय की एक खिड़की के रूप में, कोई झूठा-सटीक मिनट नहीं।',
                )}
              </p>
              <svg viewBox="0 0 320 132" className="mt-5 w-full max-w-[420px]" aria-hidden>
                <line x1="10" x2="310" y1="34" y2="34" stroke="var(--danger)" strokeDasharray="6 5" />
                <text x="310" y="48" textAnchor="end" fontSize="11" fill="var(--bad)">
                  {t('danger line', 'ख़तरे की रेखा')}
                </text>
                <line x1="10" x2="310" y1="18" y2="18" stroke="var(--border-strong)" strokeDasharray="2 4" />
                <text x="14" y="13" fontSize="11" fill="var(--faint)">
                  {t('A, where it settles', 'A, जहाँ हवा थमती है')}
                </text>
                <path d="M10,110 C60,60 110,34 170,26 S270,19 310,18.5" fill="none" stroke="var(--ember)" strokeWidth="2.5" />
                <circle cx="138" cy="34" r="5" fill="var(--bg)" stroke="var(--danger)" strokeWidth="2.5" />
                <text x="138" y="56" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text)">
                  {t('the forecast', 'पूर्वानुमान')}
                </text>
                <line x1="10" x2="310" y1="110" y2="110" stroke="var(--border)" />
                <text x="10" y="126" fontSize="11" fill="var(--faint)">
                  {t('heater on', 'हीटर चालू')}
                </text>
              </svg>
              {f?.freshAirNeeded && (
                <p className="mt-3 text-[0.9375rem]">
                  {t('To stay under 80 this room needs', '80 से नीचे रहने के लिए इस कमरे को अभी से')} <b>{f.freshAirNeeded.toFixed(1)}×</b>{' '}
                  {t('the fresh air it gets now. A window open a crack roughly does it.', 'गुना ताज़ी हवा चाहिए। थोड़ी-सी खुली खिड़की लगभग इतना कर देती है।')}
                </p>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-3 self-start">
              {(
                [
                  ['k', breath(f?.airChangesPerHour), room?.learned ? t(`learned from ${room.learned.source}`, `${room.learned.source} से सीखा`) : t('how fast the room breathes', 'कमरा कितनी तेज़ी से साँस लेता है')],
                  ['A', f?.settle !== undefined ? String(Math.round(f.settle)) : '—', t('where the air settles', 'हवा कहाँ थमती है')],
                  ['r²', f?.fit ? f.fit.r2.toFixed(3) : '—', t('how well the curve fits', 'वक्र कितना सही बैठा')],
                  ['n', f?.fit ? `${f.fit.points}` : '—', f?.fit ? t(`readings over ${Math.round(f.fit.minutes)} min`, `${Math.round(f.fit.minutes)} मिनट की रीडिंग`) : t('readings in the fit', 'हिसाब में ली गई रीडिंग')],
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
    <Panel label={t('Past alerts', 'पिछले अलर्ट')} right={<Tag>DynamoDB · Incidents</Tag>} className={className}>
      {!incidents.length ? (
        <p className="text-muted">{t('No alerts yet. Each one is kept with every step the chain took.', 'अभी कोई अलर्ट नहीं। हर अलर्ट उसके हर कदम के साथ सहेजा जाता है।')}</p>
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
                    {clock(x.startedAt)} <span className="font-normal text-faint">{t(`on the room's clock · ${ago(x.openedAt)}`, `कमरे की घड़ी पर · ${ago(x.openedAt)}`)}</span>
                  </span>
                  <span className="text-[0.8125rem] text-muted">
                    {t('Reached', 'पहुँचा:')} {[t('the room', 'कमरा'), t('the family', 'परिवार'), t('the neighbour', 'पड़ोसी'), t('everyone', 'सब लोग')][Math.max(0, reach - 1)]}
                    {x.ackBy &&
                      t(
                        ` · answered by ${x.ackBy} in ${answered! < 60 ? `${answered} s` : `${Math.round(answered! / 60)} min`}`,
                        ` · ${x.ackBy} ने ${answered! < 60 ? `${answered} सेकंड` : `${Math.round(answered! / 60)} मिनट`} में जवाब दिया`,
                      )}
                    {closed !== undefined && t(` · clean in ${closed} min`, ` · ${closed} मिनट में साफ़`)}
                  </span>
                </span>
                <Tag tone={x.status === 'closed' ? 'good' : x.status === 'unresolved' ? 'danger' : 'ember'}>
                  {x.status === 'acknowledged' ? t('answered', 'जवाब मिला') : x.status === 'closed' ? t('closed', 'बंद') : x.status === 'unresolved' ? t('unresolved', 'अनसुलझा') : t(x.status, 'चल रहा')}
                </Tag>
              </li>
            )
          })}
        </ol>
      )}
    </Panel>
  )
}
