// Health workers: the evening before a cold night, which areas are coldest, which registered rooms could reach a
// dangerous oxygen level before morning and from when, and who to visit or call. Signed in, the list comes from the
// ward API on AWS; signed out, the same rules run here on the bundled sample, so the page never goes blank.
import clsx from 'clsx'
import { Box, LogIn, LogOut, MapPin, Phone, Printer, RefreshCw, Share2, Snowflake } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { BEDTIME_HOUR, COLD, HEATER_BELOW_C, HEATED_ROOM_C, clockEn, type AreaReport, type ColdLevel, type RoomRisk, type WardData } from '../../../core/src/index.ts'
import { Foot, PageHead, Panel, Tag } from '../kit.tsx'
import { isHi, t } from '../lang.ts'
import { Header } from '../TopBar.tsx'
import { finishSignIn, session, signIn, signOut, wardConfig, type Session, type WardConfig } from '../ward/auth.ts'
import { liveWard, sampleWard } from '../ward/data.ts'
import { LEVEL_COLOR, WardMap, levelText, roomName, whenText } from '../ward/WardMap.tsx'

const cityOf = (a: AreaReport) => (isHi() ? a.area.cityHi : a.area.city)
const deg = (c: number) => `${c.toFixed(1)} °C`

const COLD_TEXT: Record<ColdLevel, () => string> = {
  severe: () => t('Severe cold-wave level', 'भीषण शीत लहर का स्तर'),
  wave: () => t('Cold-wave level', 'शीत लहर का स्तर'),
  cold: () => t(`Cold night, ${COLD.night} °C or under`, `ठंडी रात, ${COLD.night} °C या कम`),
  mild: () => t(`Above ${COLD.night} °C`, `${COLD.night} °C से ऊपर`),
}

const AIR_TEXT: Record<RoomRisk['air'], () => string> = {
  box: () => t('air measured by its box', 'हवा बॉक्स ने मापी'),
  described: () => t('air from SageMaker, from how it is built', 'हवा SageMaker से, बनावट के हिसाब से'),
  formula: () => t('air from the leak formula', 'हवा रिसाव के फ़ॉर्मूले से'),
  assumed: () => t('not described: taken as a tight room', 'विवरण नहीं: बंद कमरा माना'),
}

function about(r: RoomRisk) {
  const heater = r.room.heater === 'angithi' ? t('Angithi', 'अंगीठी') : r.room.heater === 'gas-heater' ? t('Gas heater', 'गैस हीटर') : t('No heater', 'हीटर नहीं')
  const size = r.room.size > 1.8 ? t('large room', 'बड़ा कमरा') : r.room.size > 1.2 ? t('medium room', 'मंझला कमरा') : t('small room', 'छोटा कमरा')
  return [heater, size, t(`${r.room.sleepers} sleep here`, `${r.room.sleepers} लोग सोते हैं`), r.room.sensitive ? t('baby or elder', 'बच्चा या बुज़ुर्ग') : ''].filter(Boolean).join(' · ')
}

function weatherText(a?: AreaReport) {
  const w = a?.weather
  if (!w) return ''
  if (w.source === 'open-meteo') return t(`Open-Meteo forecast, fetched ${clockEn(w.fetchedAt!)}`, `Open-Meteo का पूर्वानुमान, ${clockEn(w.fetchedAt!)} पर लिया`)
  if (w.source === 'cached') return t(`Open-Meteo forecast, fetched ${clockEn(w.fetchedAt!)} and kept for the evening`, `Open-Meteo का पूर्वानुमान, ${clockEn(w.fetchedAt!)} पर लिया और शाम भर रखा`)
  if (w.source === 'fallback') return t('Open-Meteo could not be reached: the forecast saved for 20 Dec 2026 stands in', 'Open-Meteo से जुड़ नहीं पाए: 20 दिसंबर 2026 का सहेजा पूर्वानुमान लगाया है')
  return t('Sample: the Open-Meteo forecast saved for the night of 20 Dec 2026', 'नमूना: 20 दिसंबर 2026 की रात का सहेजा हुआ Open-Meteo पूर्वानुमान')
}

const nightDate = (d: WardData) => new Date(d.night.bedtime).toLocaleDateString(isHi() ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })

/** The worker's list as plain text, to share on a phone. */
function listText(d: WardData, areas: AreaReport[]) {
  const lines = [t(`Subah Tak · cold-night list · night of ${nightDate(d)} (SAMPLE DATA)`, `सुबह तक · सर्द रात की सूची · ${nightDate(d)} की रात (नमूना डेटा)`)]
  for (const a of areas) {
    lines.push('', `${cityOf(a)}: ${t(`lowest ${deg(a.min!.temp)}`, `न्यूनतम ${deg(a.min!.temp)}`)}`)
    const visits = a.rooms.filter((r) => r.visit)
    const calls = a.rooms.filter((r) => r.call)
    if (visits.length) lines.push(t('Visit:', 'जाइए:'), ...visits.map((r, i) => `${i + 1}. ${roomName(r)}: ${whenText(r)}`))
    if (calls.length) lines.push(t('Bedtime call:', 'सोने से पहले कॉल:'), ...calls.map((r) => `- ${roomName(r)}`))
    if (!visits.length && !calls.length) lines.push(t('Nobody to visit or call.', 'किसी के पास जाना या कॉल नहीं।'))
  }
  lines.push(
    '',
    t(
      'Keep a window open a little all night, or put the heater out before sleeping. Headache, dizziness or sleepiness: everyone into fresh air, call 112 or 108.',
      'रात भर खिड़की थोड़ी खुली रखें, या सोने से पहले हीटर बुझा दें। सिरदर्द, चक्कर या बहुत नींद: सबको ताज़ी हवा में ले जाएँ, 112 या 108 पर फ़ोन करें।',
    ),
  )
  return lines.join('\n')
}

export function WardPage() {
  const [cfg, setCfg] = useState<WardConfig | null>()
  const [sess, setSess] = useState<Session | undefined>(() => session())
  const [sample, setSample] = useState<WardData>()
  const [live, setLive] = useState<WardData>()
  const [liveError, setLiveError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  const [selected, setSelected] = useState<string | undefined>(() => new URLSearchParams(window.location.search).get('area') ?? undefined)
  const [room, setRoom] = useState<string>()
  const [every, setEvery] = useState(false)

  // the config, and a sign-in coming back from the login page
  useEffect(() => {
    void (async () => {
      const c = (await wardConfig()) ?? null
      setCfg(c)
      if (!c) return
      try {
        const s = await finishSignIn(c)
        if (s) setSess(s)
      } catch (e) {
        toast.error(t(`Sign-in did not finish: ${(e as Error).message}`, `साइन-इन पूरा नहीं हुआ: ${(e as Error).message}`))
      }
    })()
  }, [])

  // the sample view at once with the leak formula, then with SageMaker's answers when the site's API gives them
  useEffect(() => {
    let alive = true
    void sampleWard(false).then((d) => alive && setSample(d))
    void sampleWard(true).then((d) => alive && d.air.model && setSample(d))
    return () => void (alive = false)
  }, [])

  // signed in: the live list, refreshed every minute (the demo room's box moves)
  useEffect(() => {
    if (!cfg || !sess) return
    let alive = true
    const load = () => {
      setBusy(true)
      liveWard(cfg, sess)
        .then((d) => alive && (setLive(d), setLiveError(undefined)))
        .catch((e: Error) => {
          if (!alive) return
          if (e.message === 'signed-out') {
            sessionStorage.removeItem('subahtak-ward-session')
            setSess(undefined)
            setLive(undefined)
            toast(t('Your sign-in ended. Sign in again for the live list.', 'आपका साइन-इन ख़त्म हो गया। लाइव सूची के लिए फिर साइन इन कीजिए।'))
          } else setLiveError(e.message)
        })
        .finally(() => alive && setBusy(false))
    }
    load()
    const id = setInterval(load, 60_000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [cfg, sess, tick])

  const data = (sess && live) || sample
  const isLive = Boolean(sess && live && data === live)
  const areas = data?.areas ?? []
  const area = areas.find((a) => a.area.id === selected) ?? areas[0]
  const pick = (id: string) => {
    setSelected(id)
    setRoom(undefined)
    const q = new URLSearchParams(window.location.search)
    q.set('area', id)
    window.history.replaceState(null, '', `/ward?${q}`)
  }
  const pickRoom = (id: string) => {
    const a = areas.find((x) => x.rooms.some((r) => r.room.id === id))
    if (a && a.area.id !== area?.area.id) pick(a.area.id)
    setRoom(id)
    requestAnimationFrame(() => document.getElementById(`room-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }
  const printed = every ? areas : area ? [area] : []
  const totals = useMemo(
    () => areas.reduce((s, a) => ({ likely: s.likely + a.counts.likely, visits: s.visits + a.counts.visits, calls: s.calls + a.counts.calls, rooms: s.rooms + a.counts.rooms }), { likely: 0, visits: 0, calls: 0, rooms: 0 }),
    [areas],
  )

  const share = async () => {
    if (!data) return
    const text = listText(data, printed)
    try {
      if (navigator.share) await navigator.share({ title: 'Subah Tak', text })
      else {
        await navigator.clipboard.writeText(text)
        toast.success(t('The list is copied: paste it in a message', 'सूची कॉपी हो गई: किसी संदेश में चिपकाइए'))
      }
    } catch {
      /* the share sheet was closed */
    }
  }

  return (
    <div className="min-h-dvh">
      <Header />
      <div className="no-print">
        <PageHead
          crumb={t('Health workers · the evening before', 'स्वास्थ्य कर्मी · रात से पहले की शाम')}
          title={t('Tonight’s cold-night list', 'आज की सर्द रात की सूची')}
          hi="आज की सर्द रात की सूची"
          right={<Access cfg={cfg} sess={sess} live={isLive} busy={busy} error={liveError} data={data} onRefresh={() => setTick((x) => x + 1)} />}
        >
          {t(
            'For an ASHA worker or a ward officer, the evening before: which areas face the coldest night, which registered rooms could reach a dangerous oxygen level before morning and from when, and who to visit or call before the heaters go on.',
            'आशा कार्यकर्ता या वार्ड अधिकारी के लिए, रात से पहले की शाम: किन इलाक़ों में सबसे ठंडी रात है, कौन से दर्ज कमरों में सुबह से पहले ऑक्सीजन ख़तरनाक हद तक गिर सकती है और कब से, और हीटर जलने से पहले किसके पास जाना है या किसे फ़ोन करना है।',
          )}
        </PageHead>
      </div>

      <main className="wrap grid gap-4 pb-4">
        <p className="no-print flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-warn/40 bg-warn/5 px-4 py-2.5 text-[0.9375rem] text-muted">
          <Tag tone="ember">{t('Sample data', 'नमूना डेटा')}</Tag>
          <span>
            {t(
              'The five cities are real, for the weather only. Every house, family, phone and box here is made up from a seed. No real household is stored.',
              'पाँचों शहर असली हैं, सिर्फ़ मौसम के लिए। यहाँ हर मकान, परिवार, फ़ोन और बॉक्स एक बीज से गढ़ा गया है। कोई असली परिवार दर्ज नहीं है।',
            )}
          </span>
        </p>

        {/* coldest first */}
        <section className="no-print -mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1 lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0" aria-label={t('Areas, coldest first', 'इलाक़े, सबसे ठंडा पहले')}>
          {areas.map((a, i) => (
            <button
              key={a.area.id}
              type="button"
              onClick={() => pick(a.area.id)}
              aria-pressed={a.area.id === area?.area.id}
              className={clsx('panel w-[250px] shrink-0 snap-start p-4 text-left transition-colors lg:w-auto', a.area.id === area?.area.id ? 'border-ember/70 bg-surface-2' : 'hover:border-line-strong')}
            >
              <p className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[1.0625rem] font-bold">
                  <span className="mono mr-1.5 text-faint">{i + 1}</span>
                  {cityOf(a)}
                </span>
                <span className="mono text-faint">{t('sample area', 'नमूना इलाक़ा')}</span>
              </p>
              <p className="mt-2 flex items-baseline gap-2">
                <Snowflake size={16} className="shrink-0 self-center text-ok" aria-hidden />
                <span className="tnum text-[1.75rem] leading-none font-extrabold">{a.min ? deg(a.min.temp) : '—'}</span>
                {a.min && <span className="text-[0.8125rem] text-faint">{t(`at ${clockEn(a.min.t)}`, `${clockEn(a.min.t)} पर`)}</span>}
              </p>
              <p className={clsx('mt-1 text-[0.8125rem]', a.cold === 'mild' ? 'text-faint' : 'text-ok')}>{COLD_TEXT[a.cold]()}</p>
              <p className="mt-3 text-[0.9375rem] leading-snug">
                <span className={clsx('tnum font-bold', a.counts.likely ? 'text-bad' : 'text-good')}>{a.counts.likely}</span>
                <span className="text-muted">{t(` of ${a.counts.rooms} rooms likely to reach danger`, ` / ${a.counts.rooms} कमरों में ख़तरा संभावित`)}</span>
              </p>
              <p className="text-[0.875rem] text-muted">{a.counts.firstAt ? t(`the first from ${clockEn(a.counts.firstAt)}`, `पहला ${clockEn(a.counts.firstAt)} से`) : t('none before morning', 'सुबह तक कोई नहीं')}</p>
              <p className="mt-3 flex flex-wrap gap-1.5">
                <Tag tone="danger" title={t('Rooms to visit', 'जिन कमरों में जाना है')}>
                  <MapPin size={12} /> {a.counts.visits}
                </Tag>
                <Tag tone="tg" title={t('Families who get the bedtime call', 'जिन परिवारों को सोने से पहले कॉल जाएगी')}>
                  <Phone size={12} /> {a.counts.calls}
                </Tag>
                <Tag tone="ok" title={t('Boxes online, of all boxes', 'ऑनलाइन बॉक्स, कुल बॉक्स में से')}>
                  <Box size={12} /> {a.counts.boxesOnline}/{a.counts.boxes}
                </Tag>
              </p>
            </button>
          ))}
          {!areas.length &&
            Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="panel grid h-[214px] w-[250px] shrink-0 place-items-center text-[0.875rem] text-faint lg:w-auto">
                {t('Working out tonight…', 'आज रात की गिनती…')}
              </div>
            ))}
        </section>

        {area && (
          <section className="no-print grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <Panel
              label={t(`Map · ${cityOf(area)}`, `नक्शा · ${cityOf(area)}`)}
              right={
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-muted">
                  {(['likely', 'possible', 'ok'] as const).map((l) => (
                    <span key={l} className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: LEVEL_COLOR[l] }} />
                      {levelText(l)}
                    </span>
                  ))}
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-full border-2 border-ok" />
                    {t('box online', 'बॉक्स ऑनलाइन')}
                  </span>
                </span>
              }
              className="flex flex-col"
            >
              <div className="h-[360px] lg:h-[480px]">
                <WardMap areas={areas} selected={area.area.id} room={room} mapKey={cfg?.mapKey} region={cfg?.region} onArea={pick} onRoom={pickRoom} />
              </div>
              <p className="mt-3 text-[0.8125rem] leading-snug text-faint">
                {t('Map tiles: Amazon Location Service. Room positions are sample points near the city centre, not addresses.', 'नक्शे की टाइलें: Amazon Location Service। कमरों की जगहें शहर के बीच के पास नमूना बिंदु हैं, पते नहीं।')}
              </p>
            </Panel>

            <Panel
              label={t(`${cityOf(area)}: rooms by risk tonight`, `${cityOf(area)}: आज रात ख़तरे के क्रम में कमरे`)}
              right={<Tag tone={area.counts.likely ? 'danger' : 'good'}>{t(`${area.counts.likely} likely · ${area.counts.possible} if high`, `${area.counts.likely} संभावित · ${area.counts.possible} तेज़ आँच पर`)}</Tag>}
              className="flex min-h-0 flex-col"
            >
              <p className="mb-3 text-[0.875rem] text-muted">
                {area.litAt
                  ? t(`Heaters taken as lit from ${clockEn(area.litAt)} to 6 AM, window and door shut. ${weatherText(area)}.`, `हीटर ${clockEn(area.litAt)} से सुबह 6 बजे तक जले माने गए, खिड़की-दरवाज़ा बंद। ${weatherText(area)}।`)
                  : t(`Warmer than ${HEATER_BELOW_C} °C all night: heaters taken as off. ${weatherText(area)}.`, `रात भर ${HEATER_BELOW_C} °C से गरम: हीटर बंद माने गए। ${weatherText(area)}।`)}
              </p>
              <ol className="-mr-2 grid max-h-[480px] content-start gap-2 overflow-y-auto pr-2" aria-label={t('Rooms, most urgent first', 'कमरे, सबसे ज़रूरी पहले')}>
                {area.rooms.map((r) => (
                  <li key={r.room.id} id={`room-${r.room.id}`}>
                    <button
                      type="button"
                      onClick={() => setRoom(r.room.id)}
                      className={clsx('tile grid w-full grid-cols-[auto_minmax(0,1fr)] gap-x-3 px-3.5 py-2.5 text-left transition-colors', room === r.room.id ? 'ring-2 ring-ink/70' : 'hover:bg-surface-3')}
                    >
                      <span className={clsx('mt-1.5 h-3 w-3 rounded-full', r.level === 'now' && 'pulse-soft')} style={{ background: LEVEL_COLOR[r.level] }} aria-hidden />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                          <span className="font-semibold">
                            {roomName(r)}
                            {r.room.tonight?.from === 'demo' && <span className="text-ok">{t(' · the live demo room', ' · लाइव डेमो कमरा')}</span>}
                          </span>
                          <span className={clsx('mono', r.level === 'now' || r.level === 'likely' ? 'text-bad' : r.level === 'possible' ? 'text-warn' : 'text-faint')}>{levelText(r.level)}</span>
                        </span>
                        <span className="block text-[0.8125rem] text-faint">{about(r)}</span>
                        <span className={clsx('mt-0.5 block text-[0.9375rem] leading-snug', r.level === 'likely' || r.level === 'now' ? 'text-ink' : 'text-muted')}>{whenText(r)}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {r.visit && (
                            <Tag tone="danger">
                              <MapPin size={12} /> {t('Visit', 'जाइए')}
                            </Tag>
                          )}
                          {r.call && (
                            <Tag tone="tg">
                              <Phone size={12} /> {t('Bedtime call', 'सोने से पहले कॉल')}
                            </Tag>
                          )}
                          {r.boxOnline && (
                            <Tag tone="ok">
                              <Box size={12} /> {t('Box online', 'बॉक्स ऑनलाइन')}
                            </Tag>
                          )}
                          {r.room.box && !r.boxOnline && <Tag>{t('Box offline', 'बॉक्स ऑफ़लाइन')}</Tag>}
                          {!r.room.phone && <Tag>{t('No phone', 'फ़ोन नहीं')}</Tag>}
                          <span className="text-[0.75rem] text-faint">
                            {AIR_TEXT[r.air]()} · {t(`${r.ach.toFixed(2)} changes an hour`, `${r.ach.toFixed(2)} बार प्रति घंटा`)}
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </Panel>
          </section>
        )}

        {data && area && (
          <section className="panel p-5 print:border-0 print:p-0" aria-label={t('The evening list', 'शाम की सूची')}>
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="mono text-faint">{t('The evening list', 'शाम की सूची')}</p>
                <h2 className="mt-1 text-[1.375rem] font-bold">
                  {every ? t(`Every area · night of ${nightDate(data)}`, `सभी इलाक़े · ${nightDate(data)} की रात`) : t(`${cityOf(area)} · night of ${nightDate(data)}`, `${cityOf(area)} · ${nightDate(data)} की रात`)}
                </h2>
                <p className="text-[0.875rem] text-muted">
                  {t('Sample data, made up from a seed', 'नमूना डेटा, बीज से गढ़ा')} ·{' '}
                  {isLive ? t(`live from AWS, ${clockEn(data.generatedAt)}`, `AWS से लाइव, ${clockEn(data.generatedAt)}`) : t('sample view, worked out in this browser', 'नमूना दृश्य, इसी ब्राउज़र में गिना')}
                </p>
              </div>
              <div className="no-print flex flex-wrap gap-2">
                <button type="button" onClick={() => setEvery(!every)} aria-pressed={every} className="btn btn-line">
                  {every ? t('Only this area', 'सिर्फ़ यह इलाक़ा') : t('Every area', 'सभी इलाक़े')}
                </button>
                <button type="button" onClick={() => window.print()} className="btn btn-line">
                  <Printer size={16} /> {t('Print', 'प्रिंट')}
                </button>
                <button type="button" onClick={share} className="btn btn-main">
                  <Share2 size={16} /> {t('Share', 'भेजिए')}
                </button>
              </div>
            </header>
            <div className="mt-4 grid gap-5">
              {printed.map((a) => (
                <EveningList key={a.area.id} a={a} titled={every} />
              ))}
            </div>
            <div className="mt-5 rounded-xl border border-line p-4 text-[0.9375rem] leading-relaxed">
              <p className="font-semibold">{t('What to tell each family', 'हर परिवार से क्या कहना है')}</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted">
                <li>{t('Keep a window open a hand’s width all night, or put the heater out and take it outside before sleeping.', 'रात भर खिड़की एक हथेली भर खुली रखें, या सोने से पहले हीटर बुझाकर कमरे से बाहर रख दें।')}</li>
                <li>{t('Never sleep with an angithi in a shut room, least of all with a baby or an elder.', 'बंद कमरे में अंगीठी जलाकर कभी न सोएँ, ख़ासकर बच्चे या बुज़ुर्ग के साथ।')}</li>
                <li>
                  {t(
                    'Headache, dizziness, sickness or heavy sleepiness: open the door and windows, get everyone into fresh air, call 112 or 108 for an ambulance.',
                    'सिरदर्द, चक्कर, उल्टी या बहुत भारी नींद: दरवाज़ा-खिड़की खोलें, सबको ताज़ी हवा में ले जाएँ, एम्बुलेंस के लिए 112 या 108 पर फ़ोन करें।',
                  )}
                </li>
              </ul>
            </div>
          </section>
        )}

        <section className="no-print grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel label={t('How the list is worked out: plain rules', 'सूची कैसे बनती है: सीधे नियम')}>
            <ul className="grid gap-2.5 text-[0.9375rem] leading-relaxed text-muted">
              <li>
                <b className="text-ink">{t('Heaters.', 'हीटर।')}</b>{' '}
                {t(
                  `Taken as lit at ${BEDTIME_HOUR - 12} PM, or later once it is colder than ${HEATER_BELOW_C} °C outside, and left on till 6 AM with the window and door shut. These are our assumptions, not survey figures.`,
                  `रात ${BEDTIME_HOUR - 12} बजे जले माने जाते हैं, या बाद में जब बाहर ${HEATER_BELOW_C} °C से ठंड हो, और सुबह 6 बजे तक खिड़की-दरवाज़ा बंद रखकर जलते रहते हैं। ये हमारी मान्यताएँ हैं, सर्वे के आँकड़े नहीं।`,
                )}
              </li>
              <li>
                <b className="text-ink">{t('Oxygen.', 'ऑक्सीजन।')}</b>{' '}
                {t(
                  'Estimated the way a box does on its first night: the heater’s strength, the sleepers, the room’s size and how fast the shut room changes its air. No oxygen sensor; an estimate, not a measurement.',
                  'वैसे ही अनुमान, जैसे बॉक्स अपनी पहली रात लगाता है: हीटर की ताक़त, सोने वाले, कमरे का आकार और बंद कमरा कितनी जल्दी हवा बदलता है। कोई ऑक्सीजन सेंसर नहीं; यह अनुमान है, माप नहीं।',
                )}
              </li>
              <li>
                <b className="text-ink">{t('Danger.', 'ख़तरा।')}</b>{' '}
                {t(
                  'At 18% a gas heater’s safety cut-off must put the flame out; where a baby, an elder or someone ill sleeps, the line is 19.5%, the oxygen-deficient mark. “Likely” is the heater on its usual setting reaching the line before 6 AM; the time shown is the earliest, with it on high.',
                  '18% पर गैस हीटर का सुरक्षा कट-ऑफ़ लौ बुझा देता है; जहाँ बच्चा, बुज़ुर्ग या बीमार सोता है, वहाँ रेखा 19.5% है, ऑक्सीजन की कमी का निशान। “संभावित” का मतलब है हीटर अपनी सामान्य आँच पर सुबह 6 बजे से पहले रेखा तक पहुँचता है; दिखाया गया समय सबसे पहला है, तेज़ आँच पर।',
                )}
              </li>
              <li>
                <b className="text-ink">{t('The room’s air.', 'कमरे की हवा।')}</b>{' '}
                {t(
                  `Its own box’s rate first; then the SageMaker air model from how the room is built, scaled to tonight’s cold and wind by the leak formula (a heated room taken as ${HEATED_ROOM_C} °C); then the leak formula alone; with nothing known, a tight room.`,
                  `पहले उसके अपने बॉक्स की दर; फिर कमरे की बनावट से SageMaker हवा मॉडल, आज की ठंड और हवा के हिसाब से रिसाव फ़ॉर्मूले से बदला हुआ (गरम कमरा ${HEATED_ROOM_C} °C माना); फिर अकेला रिसाव फ़ॉर्मूला; कुछ पता न हो तो बंद कमरा।`,
                )}
              </li>
              <li>
                <b className="text-ink">{t('Visit and call.', 'जाना और कॉल।')}</b>{' '}
                {t(
                  'Visit: likely to reach its line, no box online, and either no phone or a vulnerable sleeper; also any room whose box sees danger now. Bedtime call: no box online, a phone registered, and the room could reach its line on any setting.',
                  'जाइए: रेखा तक पहुँचना संभावित, कोई बॉक्स ऑनलाइन नहीं, और या तो फ़ोन नहीं या कोई कमज़ोर सोने वाला; और वह हर कमरा जिसका बॉक्स अभी ख़तरा देख रहा है। सोने से पहले कॉल: कोई बॉक्स ऑनलाइन नहीं, फ़ोन दर्ज, और कमरा किसी भी आँच पर रेखा तक पहुँच सकता है।',
                )}
              </li>
              <li>
                <b className="text-ink">{t('Cold.', 'ठंड।')}</b>{' '}
                {t(
                  `Named by IMD’s thresholds for plains on the actual minimum: a cold wave at ${COLD.wave} °C or less, a severe one at ${COLD.severe} °C or less, when the minimum is ${COLD.night} °C or less. Only IMD declares a cold wave.`,
                  `मैदानी इलाक़ों के लिए IMD की असली न्यूनतम तापमान वाली सीमाओं से: ${COLD.wave} °C या कम पर शीत लहर, ${COLD.severe} °C या कम पर भीषण, जब न्यूनतम ${COLD.night} °C या कम हो। शीत लहर की घोषणा सिर्फ़ IMD करता है।`,
                )}
              </li>
            </ul>
            <p className="mt-4 text-[0.875rem] text-faint">
              {t(
                'Use Subah Tak alongside a certified carbon monoxide alarm. In an emergency call 112, or 108 for an ambulance.',
                'सुबह तक को प्रमाणित कार्बन मोनोऑक्साइड अलार्म के साथ इस्तेमाल कीजिए। आपात स्थिति में 112 पर, या एम्बुलेंस के लिए 108 पर फ़ोन करें।',
              )}
            </p>
          </Panel>
          <Panel label={t('On AWS', 'AWS पर')} right={<Tag tone={isLive ? 'good' : 'muted'}>{isLive ? t('Live', 'लाइव') : t('Sample view', 'नमूना दृश्य')}</Tag>}>
            <ol className="grid gap-2 text-[0.9375rem] leading-snug text-muted">
              {[
                [t('Amazon Cognito', 'Amazon Cognito'), t('Workers sign in with managed login; nobody signs themselves up, the admin invites them.', 'कर्मी managed login से साइन इन करते हैं; कोई ख़ुद खाता नहीं बनाता, एडमिन बुलाता है।')],
                [t('API Gateway', 'API Gateway'), t('Its own HTTP API lets a request through only with a worker’s token (JWT authorizer).', 'इसका अपना HTTP API सिर्फ़ कर्मी के टोकन के साथ अनुरोध आने देता है (JWT authorizer)।')],
                [
                  t('Lambda + DynamoDB', 'Lambda + DynamoDB'),
                  t('Works out the list; asks Open-Meteo once an evening with only the cities’ coordinates and keeps the answer.', 'सूची बनाता है; Open-Meteo से शाम में एक बार सिर्फ़ शहरों के निर्देशांक भेजकर पूछता है और जवाब रखता है।'),
                ],
                [t('SageMaker', 'SageMaker'), t('The serverless air model turns a room’s description into how fast it changes its air.', 'सर्वरलेस हवा मॉडल कमरे के विवरण से बताता है कि वह कितनी जल्दी हवा बदलता है।')],
                [t('Amazon Location Service', 'Amazon Location Service'), t('The dark map tiles, with a key that only fetches tiles and only from this site.', 'गहरे नक्शे की टाइलें, ऐसी चाबी से जो सिर्फ़ टाइलें लाती है और सिर्फ़ इसी साइट से।')],
              ].map(([k, v]) => (
                <li key={k} className="tile px-3.5 py-2.5">
                  <span className="font-semibold text-ink">{k}</span> · {v}
                </li>
              ))}
            </ol>
            {data && (
              <p className="mt-3 text-[0.8125rem] text-faint">
                {data.air.model
                  ? t(`SageMaker answered for ${data.air.described} of ${data.air.rooms} rooms; the rest are not described.`, `SageMaker ने ${data.air.rooms} में से ${data.air.described} कमरों का जवाब दिया; बाक़ी का विवरण नहीं है।`)
                  : t('SageMaker could not be reached: the leak formula answers for the described rooms.', 'SageMaker से जुड़ नहीं पाए: विवरण वाले कमरों के लिए रिसाव फ़ॉर्मूला जवाब देता है।')}{' '}
                {t(
                  `${totals.likely} of ${totals.rooms} rooms likely tonight · ${totals.visits} visits · ${totals.calls} bedtime calls.`,
                  `${totals.rooms} में से ${totals.likely} कमरों में आज रात ख़तरा संभावित · ${totals.visits} दौरे · ${totals.calls} कॉल।`,
                )}
              </p>
            )}
          </Panel>
        </section>
      </main>
      <Foot />
    </div>
  )
}

/** Who to visit and who gets the call in one area, printable. */
function EveningList({ a, titled }: { a: AreaReport; titled: boolean }) {
  const visits = a.rooms.filter((r) => r.visit)
  const calls = a.rooms.filter((r) => r.call)
  const watched = a.rooms.filter((r) => r.boxOnline && !r.visit)
  return (
    <div className="break-inside-avoid">
      {titled && (
        <p className="mb-2 font-bold">
          {cityOf(a)} <span className="font-normal text-muted">· {t(`lowest ${deg(a.min!.temp)}`, `न्यूनतम ${deg(a.min!.temp)}`)}</span>
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <p className="mono flex items-center gap-1.5 text-bad">
            <MapPin size={13} /> {t(`Visit · ${visits.length}`, `जाइए · ${visits.length}`)}
          </p>
          <p className="text-[0.8125rem] text-faint">{a.litAt ? t(`Before ${clockEn(a.litAt)}, when the heaters go on`, `${clockEn(a.litAt)} से पहले, जब हीटर जलते हैं`) : t('No heaters expected tonight', 'आज रात हीटर अपेक्षित नहीं')}</p>
          <ol className="mt-2 grid gap-1.5">
            {visits.map((r) => (
              <li key={r.room.id} className="flex gap-2.5 text-[0.9375rem] leading-snug">
                <span className="mt-0.5 inline-block h-4 w-4 shrink-0 rounded border border-line-strong" aria-hidden />
                <span>
                  <b>{roomName(r)}</b> <span className="text-muted">· {about(r)}</span>
                  <br />
                  <span className="text-muted">{whenText(r)}</span>
                </span>
              </li>
            ))}
            {!visits.length && <li className="text-[0.9375rem] text-muted">{t('Nobody needs a visit tonight.', 'आज रात किसी के पास जाने की ज़रूरत नहीं।')}</li>}
          </ol>
        </div>
        <div>
          <p className="mono flex items-center gap-1.5 text-tg">
            <Phone size={13} /> {t(`Bedtime call · ${calls.length}`, `सोने से पहले कॉल · ${calls.length}`)}
          </p>
          <p className="text-[0.8125rem] text-faint">{t('They get the automatic call in Hindi at bedtime. Call them yourself if you can.', 'इन्हें सोने से पहले हिन्दी में अपने-आप कॉल जाती है। हो सके तो आप भी फ़ोन कीजिए।')}</p>
          <ol className="mt-2 grid gap-1.5">
            {calls.map((r) => (
              <li key={r.room.id} className="flex gap-2.5 text-[0.9375rem] leading-snug">
                <span className="mt-0.5 inline-block h-4 w-4 shrink-0 rounded border border-line-strong" aria-hidden />
                <span>
                  <b>{roomName(r)}</b> <span className="text-muted">· {r.dangerAt ? t(`from ${clockEn(r.dangerAt)}`, `${clockEn(r.dangerAt)} से`) : ''}</span>
                  {r.visit && <span className="text-bad"> · {t('visit too', 'जाना भी है')}</span>}
                </span>
              </li>
            ))}
            {!calls.length && <li className="text-[0.9375rem] text-muted">{t('No bedtime calls tonight.', 'आज रात कोई कॉल नहीं।')}</li>}
          </ol>
          {watched.length > 0 && (
            <p className="mt-3 flex items-start gap-1.5 text-[0.875rem] text-muted">
              <Box size={14} className="mt-0.5 shrink-0 text-ok" />
              {t(
                `${watched.length} watched by their own box tonight: if the air turns bad, its alarm, fan, family and neighbour chain runs.`,
                `${watched.length} पर आज रात उनका अपना बॉक्स नज़र रखेगा: हवा बिगड़ी तो उसका अलार्म, पंखा, परिवार और पड़ोसी की कड़ी चलेगी।`,
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

/** Who is looking: the sample view with a way in, or the signed-in worker. */
function Access({ cfg, sess, live, busy, error, data, onRefresh }: { cfg?: WardConfig | null; sess?: Session; live: boolean; busy: boolean; error?: string; data?: WardData; onRefresh: () => void }) {
  return (
    <div className="panel w-full p-4 lg:w-[400px]">
      <p className="mono flex items-center justify-between text-faint">
        <span>{t('Who is looking', 'कौन देख रहा है')}</span>
        {live ? <Tag tone="good">{t('Live from AWS', 'AWS से लाइव')}</Tag> : <Tag tone="ember">{t('Demo · sample data', 'डेमो · नमूना डेटा')}</Tag>}
      </p>
      {sess ? (
        <>
          <p className="mt-2 text-[0.9375rem]">
            {t('Signed in as', 'साइन इन:')} <b className="break-all">{sess.email ?? t('a health worker', 'एक स्वास्थ्य कर्मी')}</b>
          </p>
          <p className="text-[0.875rem] text-muted">
            {error
              ? t(`The ward API did not answer (${error}); showing the sample view.`, `वार्ड API ने जवाब नहीं दिया (${error}); नमूना दृश्य दिखा रहे हैं।`)
              : live && data
                ? t(
                    `The list from the ward API at ${clockEn(data.generatedAt)}. ${data.demo?.linked ? (data.demo.online ? 'One room is the live demo room’s box.' : 'The live demo room is not running right now.') : ''}`,
                    `${clockEn(data.generatedAt)} पर वार्ड API से सूची। ${data.demo?.linked ? (data.demo.online ? 'एक कमरा लाइव डेमो कमरे का बॉक्स है।' : 'लाइव डेमो कमरा अभी नहीं चल रहा।') : ''}`,
                  )
                : t('Loading the list from AWS…', 'AWS से सूची आ रही है…')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={onRefresh} disabled={busy} className="btn btn-line">
              <RefreshCw size={15} className={busy ? 'animate-spin' : undefined} /> {t('Refresh', 'ताज़ा कीजिए')}
            </button>
            {cfg && (
              <button type="button" onClick={() => signOut(cfg)} className="btn btn-line">
                <LogOut size={15} /> {t('Sign out', 'साइन आउट')}
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-[0.9375rem] text-muted">{t('Not signed in: this is the sample view, worked out in your browser by the same rules as the cloud.', 'साइन इन नहीं: यह नमूना दृश्य है, आपके ब्राउज़र में क्लाउड वाले नियमों से गिना हुआ।')}</p>
          {cfg ? (
            <button type="button" onClick={() => void signIn(cfg)} className="btn btn-ember mt-3">
              <LogIn size={16} /> {t('Sign in as a health worker', 'स्वास्थ्य कर्मी के रूप में साइन इन')}
            </button>
          ) : (
            cfg === null && <p className="mt-2 text-[0.875rem] text-faint">{t('Sign-in is not set up on this copy of the site.', 'साइट की इस कॉपी पर साइन-इन नहीं जुड़ा है।')}</p>
          )}
          <p className="mt-2 text-[0.8125rem] text-faint">{t('Workers are invited by the admin. Judges: a demo worker account is set up.', 'कर्मियों को एडमिन बुलाता है। जजों के लिए एक डेमो कर्मी खाता बना है।')}</p>
        </>
      )}
    </div>
  )
}
