// How accurate is it? Two hundred nights tested in the visitor's own browser by the same room model,
// forecast and decision rules as the cloud (accuracy.ts), with the things a real room throws at it; and
// below, the forecast-against-reality runs with the real box.
import clsx from 'clsx'
import { RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { summarise, trial, type Outcome, type Trial } from '../accuracy.ts'
import { get, usePoll, type SensorCheck, type ValidationRun } from '../api.ts'
import { Foot, PageHead, Panel, Tag } from '../kit.tsx'
import { hm } from '../live.ts'
import { Header } from '../TopBar.tsx'
import { isHi, t as tr } from '../lang.ts'
import { BenchPanel } from './Family.tsx'

const NIGHTS = 200

function useTrials(seed: number) {
  const [trials, setTrials] = useState<Trial[]>([])
  useEffect(() => {
    let n = 0
    let id = 0
    const out: Trial[] = []
    setTrials([])
    const next = () => {
      const until = performance.now() + 40
      while (n < NIGHTS && performance.now() < until) out.push(trial(n++, seed))
      setTrials([...out])
      if (n < NIGHTS) id = window.setTimeout(next, 0)
    }
    id = window.setTimeout(next, 60)
    return () => clearTimeout(id)
  }, [seed])
  return trials
}

const outcomes = (): [Outcome | 'cleared', string, string][] => [
  ['quiet', tr('No warning, and the night stayed under the line', 'चेतावनी नहीं, और रात रेखा के नीचे रही'), 'bg-ok/70'],
  ['called-off', tr('Warned, then told "safe after all", and it was', 'चेताया, फिर कहा "सुरक्षित ही है", और ऐसा ही रहा'), 'bg-good/70'],
  ['stayed-under', tr('Warned, and the night stayed under the line anyway', 'चेताया, और रात फिर भी रेखा के नीचे रही'), 'bg-faint'],
  ['inside', tr('Warned, and the crossing came inside the window', 'चेताया, और रेखा दायरे के अंदर पार हुई'), 'bg-ember'],
  ['early', tr('Warned, and the crossing came later than the window', 'चेताया, और रेखा दायरे के बाद पार हुई'), 'bg-warn'],
  ['late', tr('Warned, and the crossing came sooner than the window', 'चेताया, और रेखा दायरे से पहले पार हुई'), 'bg-bad'],
  ['too-late', tr('The warning came only after the crossing', 'चेतावनी रेखा पार होने के बाद ही आई'), 'bg-danger'],
  ['missed', tr('Crossed without a bedtime warning (the alarm still rings)', 'सोने से पहले की चेतावनी के बिना पार हुई (अलार्म फिर भी बजता है)'), 'bg-danger'],
]

const describe = (t: Trial) =>
  isHi()
    ? `${t.heater === 'angithi' ? 'अंगीठी' : 'LPG हीटर'} · ${t.size > 1.8 ? 'बड़ा' : t.size > 1.3 ? 'मंझला' : 'छोटा'} कमरा · खिड़की ${t.window === 'closed' ? 'बंद' : 'थोड़ी खुली'} · दरवाज़ा ${t.door === 'ajar' ? 'थोड़ा खुला' : 'बंद'} · ${t.sleepers} सो रहे${t.hours ? ` · हीटर ${t.hours} घंटे` : ''}`
    : `${t.heater === 'angithi' ? 'Angithi' : 'LPG heater'} · ${t.size > 1.8 ? 'large' : t.size > 1.3 ? 'medium' : 'small'} room · window ${t.window === 'closed' ? 'shut' : 'a crack'} · door ${t.door === 'ajar' ? 'ajar' : 'shut'} · ${t.sleepers} asleep${t.hours ? ` · heater ${t.hours} h` : ''}`

function Scatter({ ts }: { ts: Trial[] }) {
  const W = 640
  const H = 400
  const P = 44
  const hi = 10 * 60
  const x = (m: number) => P + (m / hi) * (W - P - 12)
  const y = (m: number) => H - P - (Math.min(m, hi) / hi) * (H - P - 12)
  const shown = ts.filter((t) => t.crossAt !== undefined && t.forecastAt !== undefined && t.warnedAt! < t.crossAt!)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={tr('Forecast crossing time against the real crossing time, for every night that crossed', 'रेखा पार करने वाली हर रात के लिए, अनुमान का समय बनाम असल समय')}>
      {[0, 2, 4, 6, 8, 10].map((h) => (
        <g key={h} fontFamily="JetBrains Mono, monospace" fontSize="11" fill="var(--faint)">
          <line x1={x(h * 60)} x2={x(h * 60)} y1={12} y2={H - P} stroke="var(--border)" />
          <line x1={P} x2={W - 12} y1={y(h * 60)} y2={y(h * 60)} stroke="var(--border)" />
          <text x={x(h * 60)} y={H - P + 18} textAnchor="middle">
            {tr(`${h} h`, `${h}`)}
          </text>
          <text x={P - 8} y={y(h * 60) + 4} textAnchor="end">
            {tr(`${h} h`, `${h}`)}
          </text>
        </g>
      ))}
      <line x1={x(0)} y1={y(0)} x2={x(hi)} y2={y(hi)} stroke="var(--text)" strokeOpacity="0.35" strokeDasharray="4 5" />
      <text x={x(hi) - 4} y={y(hi) + 16} textAnchor="end" fontSize="11" fill="var(--muted)">
        {tr('forecast = reality', 'अनुमान = असलियत')}
      </text>
      {shown.map((t) => {
        const inside = t.outcome === 'inside'
        const c = inside ? 'var(--ember)' : 'var(--bad)'
        return (
          <g key={t.n}>
            {t.window_ && <line x1={x(t.crossAt!)} x2={x(t.crossAt!)} y1={y(t.window_[0])} y2={y(t.window_[1])} stroke={c} strokeOpacity="0.28" strokeWidth="3" />}
            <circle cx={x(t.crossAt!)} cy={y(t.forecastAt!)} r="4" fill={c} stroke="var(--bg)" strokeWidth="1" />
          </g>
        )
      })}
      <text x={(W + P) / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">
        {tr('when the air really crossed the line (after the heater went on)', 'हवा ने असल में कब रेखा पार की (हीटर जलने के इतने घंटे बाद)')}
      </text>
      <text x={14} y={H / 2} textAnchor="middle" fontSize="12" fill="var(--muted)" transform={`rotate(-90 14 ${H / 2})`}>
        {tr('bedtime forecast', 'सोने से पहले का अनुमान (घंटे)')}
      </text>
    </svg>
  )
}

export function AccuracyPage() {
  const [seed, setSeed] = useState(2026)
  const ts = useTrials(seed)
  const done = ts.length === NIGHTS
  const s = useMemo(() => summarise(ts), [ts])
  const learned = useMemo(() => summarise(ts.filter((t) => t.learned)), [ts])
  const first = useMemo(() => summarise(ts.filter((t) => !t.learned)), [ts])
  const { data: results } = usePoll(() => get<(ValidationRun | SensorCheck)[]>('/rooms/box/validation'), 60_000)
  const runs = (results ?? []).filter((r): r is ValidationRun => r.type !== 'sensor')
  const checks = (results ?? []).filter((r): r is SensorCheck => r.type === 'sensor')
  const wrong = ts.filter((t) => t.wronglyCleared || t.outcome === 'late' || t.outcome === 'early' || t.outcome === 'too-late' || t.outcome === 'missed')

  const INSIDE = tr('Crossing inside the window', 'दायरे के अंदर पार')
  const ERROR = tr('Error of the single time', 'एक समय वाली चूक')
  const WIDTH = tr('Width of the window', 'दायरे की चौड़ाई')
  const figures: [string, string, string, string?][] = [
    [tr('Warned before the line', 'रेखा से पहले चेताया'), s.inTimePct !== undefined ? `${s.inTimePct}%` : '…', tr(`${s.inTime} of the ${s.crossed} nights that crossed it`, `रेखा पार करने वाली ${s.crossed} रातों में से ${s.inTime}`), 'text-good'],
    [INSIDE, s.insidePct !== undefined ? `${s.insidePct}%` : '…', tr('the window the bedtime warning gives, ±5 min', 'सोने से पहले की चेतावनी वाला दायरा, ±5 मिनट'), 'text-ember'],
    [tr('Warning ahead of the crossing', 'पार होने से कितना पहले'), s.medianLead !== undefined ? hm(Math.round(s.medianLead)) : '…', tr('median, from the warning to the real crossing', 'बीच का आँकड़ा, चेतावनी से असल पार होने तक')],
    [ERROR, s.medianError !== undefined ? hm(Math.round(s.medianError)) : '…', tr('median, the "about 1 AM" against reality', 'बीच का आँकड़ा, "लगभग 1 बजे" बनाम असलियत')],
    [WIDTH, s.medianWidth !== undefined ? hm(Math.round(s.medianWidth)) : '…', tr('median: honest, and wide on a first night', 'बीच का आँकड़ा: ईमानदार, और पहली रात चौड़ा')],
    [
      tr('Called safe, then crossed', 'सुरक्षित कहा, फिर पार हुई'),
      String(s.wronglyCleared),
      tr(`of ${s.crossed} crossing nights; the alarm still rang at the line`, `पार करने वाली ${s.crossed} रातों में; रेखा पर अलार्म फिर भी बजा`),
      s.wronglyCleared ? 'text-bad' : 'text-good',
    ],
  ]
  const compare: [string, (x: typeof s) => number | undefined, (v: number) => string, number][] = [
    [INSIDE, (x) => x.insidePct, (v) => `${v}%`, 100],
    [ERROR, (x) => x.medianError, (v) => hm(Math.round(v)), 240],
    [WIDTH, (x) => x.medianWidth, (v) => hm(Math.round(v)), 600],
  ]
  const OUTCOMES = outcomes()

  return (
    <div className="min-h-dvh">
      <Header />
      <PageHead
        crumb={tr('Accuracy', 'कितना सही')}
        title={
          done
            ? tr(`Warned before the line on ${s.inTimePct}% of the nights that crossed it`, `रेखा पार करने वाली ${s.inTimePct}% रातों में पहले ही चेताया`)
            : tr(`Testing the bedtime forecast on ${NIGHTS} nights`, `सोने से पहले के अनुमान की ${NIGHTS} रातों पर जाँच`)
        }
        hi="सोने से पहले की चेतावनी कितनी सही है?"
        right={
          <div className="panel w-full p-4 lg:w-[380px]">
            <p className="mono flex justify-between text-faint">
              <span>{tr('In your browser, now', 'आपके ब्राउज़र में, अभी')}</span>
              <span>seed {seed}</span>
            </p>
            <p className="tnum mt-2 text-[1.75rem] leading-none font-extrabold">
              {ts.length} <span className="text-[1rem] font-semibold text-muted">{tr(`of ${NIGHTS} nights`, `/ ${NIGHTS} रातें`)}</span>
            </p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-ember transition-[width]" style={{ width: `${(ts.length / NIGHTS) * 100}%` }} />
            </div>
            <button type="button" disabled={!done} onClick={() => setSeed(Math.floor(Math.random() * 90_000) + 10_000)} className="btn btn-line mt-4 h-10 w-full justify-center disabled:opacity-40">
              <RotateCcw size={15} /> {tr(`Test ${NIGHTS} new nights`, `${NIGHTS} नई रातें जाँचिए`)}
            </button>
          </div>
        }
      >
        {tr(
          'Each night gets its own heater, room, window, door and people, plus things the forecast is not told about. The first bedtime warning is locked exactly as the cloud gives it, then the night runs with nobody acting, and we record when the air really crossed the line.',
          'हर रात का अपना हीटर, कमरा, खिड़की, दरवाज़ा और लोग हैं, और कुछ ऐसी बातें भी जो अनुमान को नहीं बताई जातीं। सोने से पहले की पहली चेतावनी ठीक वैसे ही ताले में रखी जाती है जैसे क्लाउड देता है, फिर रात बिना किसी के कुछ किए चलती है, और हम लिखते हैं कि हवा असल में कब रेखा पार करती है।',
        )}
      </PageHead>

      <main className="wrap grid gap-4 pb-4">
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {figures.map(([k, v, sub, tone]) => (
            <div key={k} className="panel p-4">
              <p className="text-[0.875rem] text-muted">{k}</p>
              <p className={clsx('title tnum mt-1 text-[2rem] leading-none', tone)}>{v}</p>
              <p className="mt-2 text-[0.8125rem] leading-snug text-faint">{sub}</p>
            </div>
          ))}
        </section>

        <Panel label={tr(`Every night, as tested · ${ts.length} nights`, `हर रात, जैसी जाँची गई · ${ts.length} रातें`)} right={<Tag>{tr('Computed, not drawn', 'गणना से, हाथ से नहीं बनाया')}</Tag>}>
          <div className="flex h-5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
            {OUTCOMES.map(([o, , c]) => {
              const n = ts.filter((t) => t.outcome === o).length
              return n ? <div key={o} className={c} style={{ width: `${(n / Math.max(1, ts.length)) * 100}%` }} /> : null
            })}
          </div>
          <ul className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {OUTCOMES.map(([o, label, c]) => (
              <li key={o} className="flex items-baseline gap-3 text-[0.9375rem]">
                <span className={clsx('inline-block h-2.5 w-2.5 shrink-0 rounded-full', c)} />
                <span className="tnum w-8 shrink-0 font-bold">{ts.filter((t) => t.outcome === o).length}</span>
                <span className="text-muted">{label}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <section className="grid gap-4 lg:grid-cols-12">
          <Panel
            label={tr('Forecast against reality · every night that crossed', 'अनुमान बनाम असलियत · पार करने वाली हर रात')}
            right={<Tag tone="ember">{tr('Dot = the time · bar = the window', 'बिंदु = समय · पट्टी = दायरा')}</Tag>}
            className="lg:col-span-7"
          >
            <Scatter ts={ts} />
          </Panel>
          <Panel label={tr('A learned room against a first night', 'सीखा हुआ कमरा बनाम पहली रात')} className="lg:col-span-5">
            <p className="text-[0.9375rem] text-muted">
              {tr(
                'After one night the box knows how fast the room breathes, so the forecast has one thing less to guess. Learned here means learned on another night, up to 20% off.',
                'एक रात के बाद बॉक्स जान जाता है कि कमरा कितनी तेज़ी से साँस लेता है, तो अनुमान को एक चीज़ कम अंदाज़े से भरनी पड़ती है। यहाँ "सीखा हुआ" मतलब किसी दूसरी रात पर सीखा, 20% तक ग़लत।',
              )}
            </p>
            <div className="mt-4 grid gap-4">
              {compare.map(([k, get_, show, max]) => (
                <div key={k}>
                  <p className="text-[0.875rem] text-faint">{k}</p>
                  {(
                    [
                      ['learned', tr('Learned', 'सीखा हुआ'), learned],
                      ['first', tr('First night', 'पहली रात'), first],
                    ] as const
                  ).map(([key, who, x]) => {
                    const v = get_(x)
                    return (
                      <div key={key} className="mt-1.5 flex items-center gap-3 text-[0.875rem]">
                        <span className="w-20 shrink-0 text-muted">{who}</span>
                        <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3">
                          <span
                            className={clsx('block h-full rounded-full', key === 'learned' ? 'bg-ember' : 'bg-line-strong')}
                            style={{
                              width: `${v !== undefined ? Math.min(100, (v / max) * 100) : 0}%`,
                            }}
                          />
                        </span>
                        <span className="tnum w-20 shrink-0 text-right font-semibold">{v !== undefined ? show(v) : '…'}</span>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
            <p className="mt-4 text-[0.875rem] leading-snug text-faint">
              {tr(
                "A wider window catches more nights, so a first night can land inside it as often. The learned room's window is narrower and its single time closer.",
                'चौड़ा दायरा ज़्यादा रातें पकड़ता है, इसलिए पहली रात भी उतनी ही बार उसके अंदर आ सकती है। सीखे हुए कमरे का दायरा पतला है और उसका एक समय असलियत के ज़्यादा पास।',
              )}
            </p>
          </Panel>
        </section>

        <section className="grid gap-4 lg:grid-cols-12">
          <Panel label={tr('Where it went wrong', 'कहाँ चूक हुई')} right={<Tag tone="danger">{tr(`${wrong.length} nights`, `${wrong.length} रातें`)}</Tag>} className="lg:col-span-7">
            {wrong.length ? (
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-[0.875rem]">
                  <thead className="text-faint">
                    <tr>
                      <th className="px-1 py-2 font-normal">{tr('The night', 'रात')}</th>
                      <th className="px-1 py-2 font-normal">{tr('Warned', 'चेताया')}</th>
                      <th className="px-1 py-2 font-normal">{tr('Forecast', 'अनुमान')}</th>
                      <th className="px-1 py-2 font-normal">{tr('Crossed', 'पार हुई')}</th>
                      <th className="px-1 py-2 font-normal">{tr('What went wrong', 'क्या ग़लत हुआ')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wrong.slice(0, 12).map((t) => (
                      <tr key={t.n} className="border-t border-line align-top">
                        <td className="px-1 py-2 text-muted">
                          {describe(t)}
                          {t.disturbances.length > 0 && <span className="block text-faint">{t.disturbances.join(' · ')}</span>}
                        </td>
                        <td className="tnum px-1 py-2 whitespace-nowrap">{t.warnedAt !== undefined ? hm(t.warnedAt) : '—'}</td>
                        <td className="tnum px-1 py-2 whitespace-nowrap">{t.forecastAt !== undefined ? hm(Math.round(t.forecastAt)) : '—'}</td>
                        <td className="tnum px-1 py-2 whitespace-nowrap">{t.crossAt !== undefined ? hm(t.crossAt) : '—'}</td>
                        <td className="px-1 py-2 text-ink">
                          {t.wronglyCleared
                            ? tr(`told "safe after all" at ${hm(t.calledOffAt!)}`, `${hm(t.calledOffAt!)} पर "सुरक्षित ही है" कहा`)
                            : t.outcome === 'early'
                              ? tr('crossed later than the window', 'दायरे के बाद पार हुई')
                              : t.outcome === 'late'
                                ? tr('crossed sooner than the window', 'दायरे से पहले पार हुई')
                                : t.outcome === 'too-late'
                                  ? tr('warned after it crossed', 'पार होने के बाद चेताया')
                                  : tr('no bedtime warning', 'सोने से पहले चेतावनी नहीं')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-[0.8125rem] text-faint">
                  {tr(
                    'Times are after the heater went on. In every one of these the alarm chain still starts the minute the air crosses the line.',
                    'समय हीटर जलने के बाद से गिने गए हैं। इन सभी में हवा के रेखा पार करते ही अलार्म की कड़ी फिर भी शुरू हो जाती है।',
                  )}
                </p>
              </div>
            ) : (
              <p className="text-muted">{done ? tr('Nothing went wrong on these nights.', 'इन रातों में कुछ ग़लत नहीं हुआ।') : tr('Testing…', 'जाँच जारी…')}</p>
            )}
          </Panel>
          <div className="grid content-start gap-4 lg:col-span-5">
            <Panel label={tr('What this test found, and what changed', 'इस जाँच में क्या मिला, और क्या बदला')}>
              {isHi() ? (
                <p className="text-[0.9375rem] leading-relaxed text-muted">
                  इस जाँच के पहले रूप में दिखा कि क्लाउड कभी-कभी चेताए गए कमरे को <b className="text-ink">"सुरक्षित ही है"</b> कह देता था, जबकि कमरा धीरे-धीरे भर ही रहा था: शाम की शुरुआत में कर्व कुछ मिनटों के लिए रेखा के नीचे आ सकता है। अब नियम सख़्त है, क्लाउड में भी और
                  यहाँ भी: तभी, जब अनुमान रेखा से काफ़ी नीचे ठहरे <b className="text-ink">और</b> हवा का बढ़ना रुक गया हो।
                </p>
              ) : (
                <p className="text-[0.9375rem] leading-relaxed text-muted">
                  The first version of this test showed the cloud sometimes telling a warned room it was <b className="text-ink">safe after all</b> while the room was still slowly filling: early in the evening a curve fit can dip under the
                  line for a few minutes. The rule is now stricter, in the cloud and here: only once the forecast settles well under the line <b className="text-ink">and</b> the air has stopped climbing.
                </p>
              )}
              <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted">
                {tr(
                  'The nights still listed are mostly slow creeps that reach the line only near dawn; early in the night the forecast can read them as settling under it. The window is honest about how unsure that is: it is wide.',
                  'जो रातें अब भी सूची में हैं, वे ज़्यादातर धीमी चढ़ाई वाली हैं जो सुबह के पास ही रेखा तक पहुँचती हैं; रात की शुरुआत में अनुमान उन्हें रेखा के नीचे ठहरता हुआ पढ़ सकता है। दायरा इस अनिश्चितता के बारे में ईमानदार है: वह चौड़ा है।',
                )}
              </p>
              <p className="mt-3 text-[0.8125rem] text-faint">{tr('Code: web/src/accuracy.ts, and safeAfterWarning in core/src/forecast.ts.', 'कोड: web/src/accuracy.ts, और core/src/forecast.ts में safeAfterWarning.')}</p>
            </Panel>
            <Panel label={tr('What every night throws at it', 'हर रात इसके सामने क्या रखती है')}>
              <ul className="grid gap-2 text-[0.9375rem] leading-snug text-muted">
                {[
                  tr('An LPG heater or a coal angithi, in a small, medium or large room, with 1 to 5 people asleep.', 'LPG हीटर या कोयले की अंगीठी, छोटे, मंझले या बड़े कमरे में, 1 से 5 लोग सोते हुए।'),
                  tr('A window shut or open a crack, a door shut or ajar; a heater that burns all night or 2 to 4 hours.', 'खिड़की बंद या थोड़ी खुली, दरवाज़ा बंद या अधखुला; हीटर जो रात भर जले या 2 से 4 घंटे।'),
                  tr('A breathing rate learned on a different, windier or stiller night: up to 20% off.', 'साँस लेने की रफ़्तार किसी दूसरी, ज़्यादा हवादार या ठहरी हुई रात पर सीखी हुई: 20% तक ग़लत।'),
                  tr('A door opened for 5 to 20 minutes at a random time; an LPG cylinder running low.', 'किसी भी समय 5 से 20 मिनट के लिए खुला दरवाज़ा; ख़त्म होता LPG सिलेंडर।'),
                  tr('Sensor noise on every reading.', 'हर रीडिंग में सेंसर का शोर।'),
                ].map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </Panel>
          </div>
        </section>

        <p className="mono pt-4 text-faint">{tr('Real runs with the box · sealed box and incense, never a heater indoors', 'असली बॉक्स के साथ रन · बंद डिब्बा और अगरबत्ती, घर के अंदर हीटर कभी नहीं')}</p>
        <BenchPanel runs={runs} checks={checks} />
        <p className="max-w-[95ch] text-[0.875rem] leading-relaxed text-faint">
          {tr(
            'The nights above are simulated: the same well-mixed room model as the rest of the site, which is simpler than a real bedroom. They test the forecast and the rules, not the sensors. The runs with the real box, when there are any, are listed here as they finish.',
            'ऊपर की रातें नकली हैं: वही कमरे का मॉडल जो बाकी साइट में है, जिसमें हवा पूरी मिली हुई मानी जाती है, और जो असली बेडरूम से सीधा-सादा है। ये अनुमान और नियमों की जाँच करती हैं, सेंसरों की नहीं। असली बॉक्स के रन, जब होंगे, पूरे होते ही यहाँ दिखेंगे।',
          )}
        </p>
      </main>
      <Foot />
    </div>
  )
}
