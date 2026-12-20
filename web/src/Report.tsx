// The morning report: one night in a sentence, a few figures and one small chart, ready to send to the family
// group. A replayed night fills it from its run; the live room fills it from tonight's readings and alert.
import clsx from 'clsx'
import { Copy, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { O2_CUTOFF, O2_LOW, clockEn, warmthOf, type Warmth } from '../../core/src/index.ts'
import type { Incident, ReadingRow, RoomView } from './api.ts'
import { Panel, Tag } from './kit.tsx'
import { t as tr } from './lang.ts'
import { hm } from './live.ts'
import { clock, MIN, summary, type NightRun } from './replay.ts'

export interface ReportData {
  person: string
  from: number
  to: number
  points: { t: number; v: number }[]
  peak: number
  minutesAbove: number
  /** The lowest the oxygen estimate went. */
  o2Low?: number
  warnedAt?: number
  warnedFor?: number
  warnedCause?: 'air' | 'oxygen'
  alarmCause?: 'air' | 'oxygen'
  actions: { t: number; text: string }[]
  alarmAt?: number
  answeredBy?: string
  /** How long after the alarm someone answered, and the alert closed (minutes). */
  answeredIn?: number
  clearedIn?: number
  fanMinutes?: number
  sentence: string
  done: boolean
  /** When the heater burned, from the box's thermometer. */
  heater?: Warmth
}

export function fromRun(r: NightRun, upTo?: number): ReportData {
  const end = upTo ?? r.frames.length - 1
  const pts = r.frames.slice(0, end + 1).map((f) => ({ t: f.t, v: f.v }))
  const t = pts[pts.length - 1]?.t ?? r.start
  const seen = <T,>(at: number | undefined, v: T) => (at !== undefined && at <= t ? v : undefined)
  return {
    person: r.setup.person,
    from: r.start,
    to: r.end,
    points: pts,
    peak: Math.max(0, ...pts.map((p) => p.v)),
    minutesAbove: r.minutesAbove,
    o2Low: Math.min(...r.frames.slice(0, end + 1).map((f) => f.o?.now ?? 20.9)),
    warnedAt: seen(r.warnedAt, r.warnedAt),
    warnedFor: seen(r.warnedAt, r.warnedFor),
    warnedCause: seen(r.warnedAt, r.warnedCause),
    alarmCause: seen(r.alarmAt, r.alarmCause),
    actions: r.actions.filter((a) => a.t <= t),
    alarmAt: seen(r.alarmAt, r.alarmAt),
    answeredBy: seen(r.answeredAt, r.answeredBy),
    answeredIn: seen(r.answeredAt, r.answeredAt && r.alarmAt ? (r.answeredAt - r.alarmAt) / MIN : undefined),
    clearedIn: seen(r.clearAt, r.clearAt && r.alarmAt ? (r.clearAt - r.alarmAt) / MIN : undefined),
    fanMinutes: r.fanMinutes,
    sentence: end >= r.frames.length - 1 ? summary(r) : tr('The night is still playing.', 'रात अभी चल रही है।'),
    done: end >= r.frames.length - 1,
    heater: warmthOf(r.frames.slice(0, end + 1)),
  }
}

/**
 * When the live room's night began. At 7 AM the demo room books its next night for 10 PM, and until the first reading of
 * that night arrives every reading is older than it: then this is the night that just ended, which began 24 hours earlier.
 */
export function liveNightStart(room: RoomView | undefined, rows: ReadingRow[]): number | undefined {
  const booked = room?.sim?.nightStartedAt
  const last = rows[rows.length - 1]?.t
  if (booked === undefined) return rows[0]?.t
  return last !== undefined && booked > last ? booked - 24 * 60 * MIN : booked
}

/** Tonight so far in the live room. Alert durations are in real minutes: the alert chain waits in real time. */
export function fromLive(room: RoomView, rows: ReadingRow[], incident?: Incident): ReportData | undefined {
  const from = liveNightStart(room, rows)
  if (!from || !room.state) return undefined
  const night = rows.filter((r) => r.t >= from)
  if (night.length < 2) return undefined
  const step = night.length > 1 ? (night[night.length - 1].t - night[0].t) / (night.length - 1) / MIN : 0.5
  const peak = Math.max(...night.map((r) => r.index))
  const minutesAbove = Math.round(night.filter((r) => r.index >= 100).length * step)
  const ep = room.episode
  const tonight = incident && incident.startedAt >= from ? incident : undefined
  const answeredIn = tonight?.ackAt ? (tonight.ackAt - tonight.openedAt) / MIN : undefined
  const clearedIn = tonight?.closedAt ? (tonight.closedAt - tonight.openedAt) / MIN : undefined
  const last = night[night.length - 1].t
  const done = last - from > 8.5 * 60 * MIN
  const warnedAt = ep?.warnedAt && ep.warnedAt >= from ? ep.warnedAt : undefined
  const line = room.sensitive ? 80 : 100
  const who = tonight?.ackBy === 'room' ? tr('Someone in the room', 'कमरे में किसी') : tonight?.ackBy
  let sentence: string
  if (tonight) {
    const first =
      tonight.cause === 'oxygen'
        ? tr(
            `By ${clock(tonight.startedAt)} the oxygen could have been down to ${O2_CUTOFF}% with the heater on high, so the alarm went.`,
            `${clock(tonight.startedAt)} तक, हीटर तेज़ होने पर, ऑक्सीजन ${O2_CUTOFF}% तक गिर सकती थी, इसलिए अलार्म बजा।`,
          )
        : tr(`The air crossed the danger line at ${clock(tonight.startedAt)}.`, `हवा ने ${clock(tonight.startedAt)} पर ख़तरे की रेखा पार की।`)
    const then = tonight.ackBy
      ? clearedIn !== undefined
        ? tr(
            `${who} answered after ${hm(Math.max(1, Math.round(answeredIn ?? 0)))}, and the air was clean ${hm(Math.round(clearedIn))} after the alarm.`,
            `${who} ने ${hm(Math.max(1, Math.round(answeredIn ?? 0)))} बाद जवाब दिया, और अलार्म के ${hm(Math.round(clearedIn))} बाद हवा साफ़ हो गई।`,
          )
        : tr(`${who} answered after ${hm(Math.max(1, Math.round(answeredIn ?? 0)))}.`, `${who} ने ${hm(Math.max(1, Math.round(answeredIn ?? 0)))} बाद जवाब दिया।`)
      : clearedIn !== undefined
        ? tr(`The air cleared before anyone had to answer, and the alert closed itself after ${hm(Math.round(clearedIn))}.`, `किसी के जवाब देने से पहले हवा साफ़ हो गई, और ${hm(Math.round(clearedIn))} बाद अलर्ट अपने-आप बंद हो गया।`)
        : tr('Nobody has answered yet; the alert is still climbing the chain.', 'अभी तक किसी ने जवाब नहीं दिया; अलर्ट कड़ी में आगे बढ़ रहा है।')
    sentence = `${first} ${then}`
  } else if (warnedAt) {
    const by = ep?.warnedFor ? clockEn(ep.warnedFor) : undefined
    sentence =
      (ep?.warnedCause === 'oxygen'
        ? tr(`Warned at ${clock(warnedAt)} that the oxygen could run low by ${by ?? 'later tonight'}.`, `${clock(warnedAt)} पर चेतावनी दी गई कि ऑक्सीजन ${by ? `${by} तक` : 'आज रात बाद में'} कम हो सकती है।`)
        : tr(`Warned at ${clock(warnedAt)} that the air could turn poisonous by ${by ?? 'later tonight'}.`, `${clock(warnedAt)} पर चेतावनी दी गई कि हवा ${by ? `${by} तक` : 'आज रात बाद में'} ज़हरीली हो सकती है।`)) +
      (ep?.safeAt ? tr(' Then the room turned safe.', ' फिर कमरा सुरक्षित हो गया।') : tr(' The air has stayed under the line so far.', ' अब तक हवा रेखा से नीचे रही है।'))
  } else if (peak < line)
    sentence = done
      ? tr(`The air peaked at ${Math.round(peak)} last night, under the danger line of ${line}.`, `पिछली रात हवा ज़्यादा से ज़्यादा ${Math.round(peak)} तक गई, ${line} की ख़तरे की रेखा से नीचे।`)
      : tr(`The air has peaked at ${Math.round(peak)} so far tonight, under the danger line of ${line}.`, `आज रात अब तक हवा ज़्यादा से ज़्यादा ${Math.round(peak)} तक गई है, ${line} की ख़तरे की रेखा से नीचे।`)
  else sentence = done ? tr(`The air reached ${Math.round(peak)} last night.`, `पिछली रात हवा ${Math.round(peak)} तक पहुँची।`) : tr(`The air has reached ${Math.round(peak)} tonight.`, `आज रात हवा ${Math.round(peak)} तक पहुँच गई है।`)
  return {
    person: room.person,
    from,
    to: from + 9 * 60 * MIN,
    points: night.map((r) => ({ t: r.t, v: r.index })),
    peak,
    minutesAbove,
    o2Low: room.state.oxygen?.low,
    warnedAt,
    warnedFor: warnedAt ? ep?.warnedFor : undefined,
    warnedCause: warnedAt ? ep?.warnedCause : undefined,
    alarmCause: tonight?.cause,
    actions: [],
    alarmAt: tonight?.startedAt,
    answeredBy: who,
    answeredIn,
    clearedIn,
    sentence,
    done,
    heater: warmthOf(night),
  }
}

/** The heater's hours on the night's time line, from the box's thermometer. */
function HeaterBand({ d }: { d: ReportData }) {
  const h = d.heater
  if (h?.onAt === undefined) return null
  const last = d.points[d.points.length - 1]?.t ?? d.to
  const end = h.offAt ?? last
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - d.from) / (d.to - d.from)) * 100))
  const span = `${clock(h.onAt)} – ${h.offAt !== undefined ? clock(h.offAt) : tr('now', 'अभी')}`
  const warm = h.from !== undefined && h.peak !== undefined ? ` · ${Math.round(h.from)} → ${Math.round(h.peak)} °C` : ''
  return (
    <div className="mt-1">
      <div className="relative h-2 rounded-full bg-[var(--border)]" aria-hidden>
        <div className="absolute inset-y-0 rounded-full bg-ember/70" style={{ left: `${pct(h.onAt)}%`, width: `${Math.max(1, pct(end) - pct(h.onAt))}%` }} />
      </div>
      <p className="mt-1.5 text-[0.8125rem] text-faint">
        {tr(`Heater on ${span}${warm}, from the box's thermometer`, `हीटर चालू ${span}${warm}, बॉक्स के थर्मामीटर से`)}
        {h.offAt !== undefined && tr(' (it cooled: heater off or room aired)', ' (कमरा ठंडा हुआ: हीटर बंद या हवा आई)')}
      </p>
    </div>
  )
}

/** One line for the shared report text. */
function heaterLine(d: ReportData): string {
  const h = d.heater
  if (h?.onAt === undefined) return ''
  return h.offAt !== undefined ? `\nहीटर: ${clock(h.onAt)} – ${clock(h.offAt)}` : `\nहीटर: ${clock(h.onAt)} से`
}

function NightStrip({ d }: { d: ReportData }) {
  const W = 600
  const H = 120
  const top = Math.max(150, d.peak * 1.1)
  const x = (t: number) => ((t - d.from) / (d.to - d.from)) * W
  const y = (v: number) => H - (Math.min(v, top) / top) * (H - 8)
  const pts = d.points.filter((_, i, a) => i % Math.max(1, Math.ceil(a.length / 240)) === 0)
  const line = pts.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
  const area = pts.length ? `M${x(pts[0].t).toFixed(1)},${H} L${line.replaceAll(' ', ' L')} L${x(pts[pts.length - 1].t).toFixed(1)},${H} Z` : ''
  const marks: [number | undefined, string, string][] = [[d.warnedAt, 'W', 'var(--warn)'], [d.alarmAt, 'A', 'var(--danger)'], ...d.actions.map((a): [number, string, string] => [a.t, '✓', 'var(--good)'])]
  const hours = [22, 24, 26, 28, 30].map((h) => d.from - ((d.from + 5.5 * 3_600_000) % 86_400_000) + h * 3_600_000).filter((t) => t > d.from && t < d.to)
  return (
    <svg viewBox={`0 -14 ${W} ${H + 30}`} className="w-full" role="img" aria-label={tr("The night's Smoke-Gas Index", 'रात का स्मोक-गैस इंडेक्स')}>
      <defs>
        <linearGradient id="rep-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--ember)" stopOpacity="0.45" />
          <stop offset="100%" stopColor="var(--ember)" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <rect x="0" y="-14" width={W} height={y(100) + 14} fill="var(--danger)" opacity="0.06" />
      <line x1="0" x2={W} y1={y(100)} y2={y(100)} stroke="var(--danger)" strokeDasharray="5 4" />
      <text x={W - 4} y={y(100) - 5} textAnchor="end" fontSize="11" fill="var(--bad)" fontFamily="JetBrains Mono, monospace">
        {tr('DANGER LINE 100', 'ख़तरे की रेखा 100')}
      </text>
      <path d={area} fill="url(#rep-fill)" />
      <polyline points={line} fill="none" stroke="var(--ember)" strokeWidth="2" strokeLinejoin="round" />
      {marks
        .filter((m): m is [number, string, string] => m[0] !== undefined)
        .map(([t, label, c], k) => (
          <g key={k}>
            <line x1={x(t)} x2={x(t)} y1={-2} y2={H} stroke={c} strokeOpacity="0.6" />
            <circle cx={x(t)} cy={-4} r="8" fill={c} />
            <text x={x(t)} y={0} textAnchor="middle" fontSize="10" fontWeight="700" fill="#0e0d0c">
              {label}
            </text>
          </g>
        ))}
      <line x1="0" x2={W} y1={H} y2={H} stroke="var(--border-strong)" />
      {hours.map((t) => (
        <text key={t} x={x(t)} y={H + 14} textAnchor="middle" fontSize="11" fill="var(--faint)" fontFamily="JetBrains Mono, monospace">
          {clock(t).replace(':00', '')}
        </text>
      ))}
    </svg>
  )
}

export function MorningReport({ d, live, className, tour }: { d: ReportData; live?: boolean; className?: string; tour?: string }) {
  // while the night is still running, nothing has been "not needed" yet
  const none = (word: string) => (d.done ? word : tr('Not yet', 'अभी नहीं'))
  const calm = d.done ? 'good' : undefined
  const figures: [string, string, string?][] = [
    [tr('Peak air', 'सबसे ज़्यादा'), String(Math.round(d.peak)), d.peak >= 100 ? 'bad' : d.peak >= 60 ? 'ember' : calm],
    [tr('Above the line', 'रेखा के ऊपर'), d.minutesAbove ? hm(d.minutesAbove) : none(tr('Never', 'कभी नहीं')), d.minutesAbove ? 'bad' : calm],
    [tr('Lowest oxygen (est.)', 'सबसे कम ऑक्सीजन (अनुमान)'), d.o2Low !== undefined ? `${d.o2Low.toFixed(1)}%` : '—', d.o2Low === undefined ? undefined : d.o2Low <= O2_CUTOFF ? 'bad' : d.o2Low < O2_LOW ? 'ember' : calm],
    [d.warnedAt && d.alarmAt && d.warnedAt > d.alarmAt ? tr('Warned again at', 'फिर चेतावनी') : tr('Warned at', 'चेतावनी'), d.warnedAt ? clock(d.warnedAt) : none(tr('Not needed', 'ज़रूरत नहीं पड़ी'))],
    [tr('Warned about', 'किस बात की चेतावनी'), d.warnedAt && d.warnedFor ? `${d.warnedCause === 'oxygen' ? tr('oxygen', 'ऑक्सीजन') : tr('air', 'हवा')} · ${clock(d.warnedFor)}` : none(tr('Nothing', 'कुछ नहीं')), d.warnedAt ? 'ember' : calm],
    [d.alarmCause === 'oxygen' ? tr('Alarm · oxygen', 'अलार्म · ऑक्सीजन') : tr('Alarm', 'अलार्म'), d.alarmAt ? clock(d.alarmAt) : none(tr('None', 'नहीं बजा')), d.alarmAt ? 'bad' : calm],
    [tr('Answered', 'जवाब मिला'), d.answeredBy ? `${hm(Math.max(1, Math.round(d.answeredIn ?? 0)))}` : d.alarmAt ? '—' : none(tr('Not needed', 'ज़रूरत नहीं पड़ी'))],
    [tr('Air clean after', 'हवा साफ़ हुई'), d.clearedIn !== undefined ? hm(Math.round(d.clearedIn)) : d.alarmAt ? '—' : none(tr('Not needed', 'ज़रूरत नहीं पड़ी'))],
  ]
  const text = `सुबह की रिपोर्ट · ${d.person}\n${d.sentence}${heaterLine(d)}\n\n${typeof window !== 'undefined' ? window.location.origin : ''}`
  const copy = () =>
    navigator.clipboard?.writeText(text).then(
      () => toast.success(tr('Report copied', 'रिपोर्ट कॉपी हो गई')),
      () => toast(tr('Copy did not work in this browser.', 'इस ब्राउज़र में कॉपी नहीं हो पाई।')),
    )
  return (
    <Panel
      label={live && !d.done ? tr('Tonight so far · morning report', 'अब तक की रात · सुबह की रिपोर्ट') : live ? tr('Last night · morning report', 'पिछली रात · सुबह की रिपोर्ट') : tr('Morning report', 'सुबह की रिपोर्ट')}
      right={<Tag tone={d.alarmAt ? 'danger' : d.done ? 'good' : 'muted'}>{d.done ? (d.alarmAt ? tr('Alarm night', 'अलार्म वाली रात') : tr('Quiet night', 'शांत रात')) : tr('In progress', 'चल रही है')}</Tag>}
      className={className}
      tour={tour}
    >
      <p className="text-[1.25rem] leading-snug font-semibold text-balance">{d.sentence}</p>
      <div className="mt-4">
        <NightStrip d={d} />
        <HeaterBand d={d} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {figures.map(([k, v, tone]) => (
          <div key={k} className="tile px-3.5 py-2.5">
            <dt className="text-[0.8125rem] text-faint">{k}</dt>
            <dd className={clsx('tnum text-[1.125rem] font-bold', tone === 'bad' && 'text-bad', tone === 'good' && 'text-good', tone === 'ember' && 'text-ember')}>{v}</dd>
          </div>
        ))}
      </dl>
      {live && d.alarmAt && (
        <p className="mt-3 text-[0.8125rem] text-faint">
          {tr(
            "Answer and close times are real minutes: the demo room's clock runs 20× faster, but the alert chain waits in real time.",
            'जवाब और बंद होने का समय असली मिनटों में है: डेमो कमरे की घड़ी 20 गुना तेज़ चलती है, पर अलर्ट की कड़ी असली समय में इंतज़ार करती है।',
          )}
        </p>
      )}
      <div className="no-print mt-4 flex flex-wrap gap-2">
        <a className="btn btn-line" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          <MessageCircle size={16} /> {tr('Send on WhatsApp', 'WhatsApp पर भेजिए')}
        </a>
        <button type="button" className="btn btn-line" onClick={copy}>
          <Copy size={16} /> {tr('Copy', 'कॉपी')}
        </button>
      </div>
    </Panel>
  )
}
