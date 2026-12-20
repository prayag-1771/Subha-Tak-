// The bedtime phone call, in the browser. A family with no box gets a call at 9:30 PM on a very cold night: five
// keypad questions, then tonight's forecast for the room they described, in Hindi. The page runs the same core code
// the Amazon Connect flow's Lambda runs (core/src/call.ts), asks SageMaker for the described room's air, and speaks
// the answer with Polly's recordings when the phone stack is deployed. Beside it: the neighbour's call from the
// night alert chain, tonight's scheduled check, and why no real phone rings yet.
import { Phone, PhoneCall, PhoneOff, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CALL_HOUR,
  CALL_LINES,
  CALL_PERSON,
  COLD_NIGHT_C,
  QUESTIONS,
  bedtimeCallAt,
  callDescription,
  callForecast,
  clockEn,
  clockHi,
  neighbourAnswer,
  neighbourCall,
  nextQuestion,
  readAnswers,
  type CallAnswers,
  type CallForecast,
  type Message,
} from '../../../core/src/index.ts'
import { config, describeRooms } from '../api.ts'
import { Foot, PageHead, Panel, Tag } from '../kit.tsx'
import { isHi, t } from '../lang.ts'
import { say, stop } from '../speech.ts'
import { Header } from '../TopBar.tsx'

type Line = Message & { url?: string }
type Mode = 'bedtime' | 'neighbour'
type Stage = 'ringing' | 'asking' | 'thinking' | 'told' | 'ended'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']

/** What each key means, per question, for the answers list. */
const MEANS: Record<string, Record<string, [string, string]>> = {
  heater: { '1': ['Gas heater', 'गैस हीटर'], '2': ['Coal angithi', 'कोयले की अंगीठी'], '3': ['Nothing burning', 'कुछ नहीं जलेगा'] },
  size: { '1': ['Small, 10 × 10 ft', 'छोटा, 10 × 10 फ़ुट'], '2': ['Medium, 12 × 12 ft', 'मझोला, 12 × 12 फ़ुट'], '3': ['Large', 'बड़ा'] },
  window: { '1': ['Window shut', 'खिड़की बंद'], '2': ['Window open a little', 'खिड़की थोड़ी खुली'] },
  build: { '1': ['Brick and concrete roof', 'पक्की ईंट और छत'], '2': ['Brick under a tin roof', 'ईंट, टीन की छत'], '3': ['Mud or stone', 'मिट्टी या पत्थर'], '0': ['Not sure', 'पता नहीं'] },
}
const ASKS: Record<string, [string, string]> = {
  heater: ['What burns tonight', 'आज रात क्या जलेगा'],
  size: ['Room size', 'कमरे का आकार'],
  window: ['The window', 'खिड़की'],
  sleepers: ['People sleeping there', 'कितने लोग सोएँगे'],
  build: ['How the house is built', 'घर कैसा बना है'],
}
const meaning = (id: string, key: string) => (id === 'sleepers' ? t(`${key} ${key === '1' ? 'person' : 'people'}`, `${key} लोग`) : MEANS[id]?.[key] ? t(...MEANS[id][key]) : key)

/** Lines spoken one after another; the text is always on screen, the voice is extra. */
function useVoice() {
  const [on, setOn] = useState(true)
  const [by, setBy] = useState<'polly' | 'browser' | 'none'>()
  const run = useRef(0)
  const speak = useCallback(
    (lines: Line[], done?: () => void) => {
      const id = ++run.current
      if (!on) {
        stop()
        done?.()
        return
      }
      const next = (i: number) => {
        if (id !== run.current) return
        if (i >= lines.length) return done?.()
        void say(lines[i].hi, lines[i].url, () => next(i + 1)).then((who) => {
          if (id !== run.current) return
          setBy(who)
          if (who === 'none') done?.()
        })
      }
      next(0)
    },
    [on],
  )
  const hush = useCallback(() => {
    run.current++
    stop()
  }, [])
  useEffect(() => () => stop(), [])
  return { on, setOn, by, speak, hush }
}

/** The phone stack's voice for the forecast lines: Polly's Kajal, recorded in the cloud for exactly these answers. */
async function cloudLines(answers: CallAnswers, at: number, ach: number | undefined, sensitive: boolean): Promise<Line[] | undefined> {
  const { phoneUrl } = await config()
  if (!phoneUrl) return undefined
  try {
    const r = await fetch(`${phoneUrl.replace(/\/$/, '')}/speak`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answers, at, ach, sensitive }), signal: AbortSignal.timeout(9000) })
    if (!r.ok) return undefined
    return ((await r.json()) as { lines: Line[] }).lines
  } catch {
    return undefined
  }
}

function Keypad({ onKey, disabled }: { onKey: (k: string) => void; disabled: boolean }) {
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          disabled={disabled}
          onClick={() => onKey(k)}
          aria-label={t(`Key ${k}`, `बटन ${k}`)}
          className="tnum h-14 rounded-2xl border border-line-strong bg-surface-2 font-mono text-[1.5rem] text-ink transition-colors hover:border-ink focus-visible:border-ember focus-visible:outline-none active:bg-surface-3 disabled:opacity-35"
        >
          {k}
        </button>
      ))}
    </div>
  )
}

/** The phone in the family's hand: who is calling, what is being said, and the keypad. */
function Handset({
  title,
  sub,
  stage,
  says,
  keys,
  onKey,
  onAnswer,
  onHang,
  voice,
}: {
  title: string
  sub: string
  stage: Stage
  says?: Message
  keys: string
  onKey: (k: string) => void
  onAnswer: () => void
  onHang: () => void
  voice: ReturnType<typeof useVoice>
}) {
  return (
    <div className="mx-auto flex w-full max-w-[380px] flex-col rounded-[2.25rem] border border-line-strong bg-bg p-4 shadow-2xl">
      <div className="flex items-center justify-between px-2 text-[0.8125rem] text-faint">
        <span className="tnum font-mono">{clockEn(bedtimeCallAt(Date.now()))}</span>
        <button type="button" onClick={() => (voice.on ? (voice.hush(), voice.setOn(false)) : voice.setOn(true))} className="flex items-center gap-1.5 rounded-full px-2 py-1 hover:text-ink" aria-pressed={voice.on}>
          {voice.on ? <Volume2 size={14} /> : <VolumeX size={14} />}
          {voice.on ? t('Voice on', 'आवाज़ चालू') : t('Voice off', 'आवाज़ बंद')}
        </button>
      </div>
      <div className="mt-3 text-center">
        <span className={stage === 'ringing' ? 'mx-auto grid h-14 w-14 animate-pulse place-items-center rounded-full bg-good/15 text-good' : 'mx-auto grid h-14 w-14 place-items-center rounded-full bg-ember/15 text-ember'}>
          <PhoneCall size={24} />
        </span>
        <p className="mt-2 text-[1.25rem] font-bold">{title}</p>
        <p className="text-[0.875rem] text-faint">{sub}</p>
      </div>
      <div className="mt-4 max-h-[280px] min-h-[148px] overflow-y-auto rounded-2xl bg-surface-2 p-4" aria-live="polite">
        {says ? (
          <>
            <p className="hindi text-[1.0625rem] leading-snug text-ink">{says.hi}</p>
            {!isHi() && <p className="mt-2 text-[0.875rem] leading-snug text-muted">{says.en}</p>}
          </>
        ) : stage === 'ringing' ? (
          <div className="grid h-full place-items-center gap-3 py-2 text-center">
            <p className="text-[0.9375rem] text-faint">{t('Ringing…', 'घंटी बज रही है…')}</p>
            <button type="button" onClick={onAnswer} className="btn h-12 gap-2 rounded-full bg-good px-6 font-semibold text-accent-ink hover:brightness-110">
              <Phone size={18} /> {t('Answer', 'उठाइए')}
            </button>
          </div>
        ) : (
          <p className="text-[0.9375rem] text-faint">{stage === 'ended' ? t('Call ended.', 'कॉल ख़त्म।') : t('Working out tonight…', 'आज रात का हिसाब लग रहा है…')}</p>
        )}
      </div>
      <p className="tnum mt-2 h-6 text-center font-mono text-[1.125rem] tracking-[0.3em] text-muted">{keys}</p>
      <div className="mt-2">
        <Keypad onKey={onKey} disabled={stage !== 'asking'} />
      </div>
      <div className="mt-4 flex justify-center gap-6">
        {stage === 'ended' ? (
          <button type="button" onClick={onAnswer} className="btn btn-line">
            <PhoneCall size={16} /> {t('Call again', 'फिर से कॉल')}
          </button>
        ) : null}
        {stage !== 'ended' && (
          <button type="button" onClick={onHang} className="grid h-14 w-14 place-items-center rounded-full bg-danger text-white hover:brightness-110" aria-label={t('Hang up', 'काटिए')}>
            <PhoneOff size={22} />
          </button>
        )}
      </div>
      <p className="mt-3 text-center text-[0.75rem] text-faint">
        {voice.by === 'polly'
          ? t('Voice: Amazon Polly (Kajal)', 'आवाज़: Amazon Polly (Kajal)')
          : voice.by === 'browser'
            ? t('Voice: this browser’s Hindi voice', 'आवाज़: इस ब्राउज़र की हिंदी आवाज़')
            : voice.by === 'none'
              ? t('No Hindi voice in this browser: read along', 'इस ब्राउज़र में हिंदी आवाज़ नहीं: पढ़िए')
              : t('Keys 0–9 on your keyboard work too', 'कीबोर्ड के 0–9 बटन भी चलते हैं')}
      </p>
    </div>
  )
}

/** Tonight's forecast as the call works it out, with what it assumed. */
function Result({ f, answers, sensitive, setSensitive, air }: { f?: CallForecast; answers: CallAnswers; sensitive: boolean; setSensitive: (v: boolean) => void; air: 'sagemaker' | 'rules' | 'none' | 'asking' }) {
  const answered = QUESTIONS.filter((q) => answers[q.id] !== undefined)
  return (
    <Panel
      label={t('What the call worked out', 'कॉल ने क्या निकाला')}
      right={f ? f.risky ? <Tag tone="danger">{t('Risky tonight', 'आज रात ख़तरा')}</Tag> : <Tag tone="good">{t('Safe tonight', 'आज रात सुरक्षित')}</Tag> : <Tag>{t('Waiting for the keys', 'बटनों का इंतज़ार')}</Tag>}
    >
      {f?.risky && f.at !== undefined ? (
        <p className="title text-[clamp(1.5rem,2.3vw,2.125rem)]">
          {f.cause === 'oxygen'
            ? t(`The oxygen could run low from about ${clockEn(f.at)}.`, `लगभग ${clockHi(f.at)} से ऑक्सीजन कम हो सकती है।`)
            : t(`The air could turn dangerous by about ${clockEn(f.at)}.`, `लगभग ${clockHi(f.at)} तक हवा ख़तरनाक हो सकती है।`)}
        </p>
      ) : f ? (
        <p className="title text-[clamp(1.5rem,2.3vw,2.125rem)]">
          {f.room.heater === 'off' ? t('Nothing burns tonight: no forecast needed.', 'आज रात कुछ नहीं जलेगा: अनुमान की ज़रूरत नहीं।') : t('This room should stay safe tonight as described.', 'जैसा बताया, यह कमरा आज रात सुरक्षित रहना चाहिए।')}
        </p>
      ) : (
        <p className="text-[1.0625rem] leading-relaxed text-muted">
          {t(
            'Answer the call and press the keys. The forecast plays the night forward in this room, minute by minute until 7 AM, with the same code as the planner and the cloud.',
            'कॉल उठाइए और बटन दबाइए। अनुमान इस कमरे की रात को सुबह 7 बजे तक मिनट-दर-मिनट आगे चलाता है, उसी कोड से जो प्लानर और क्लाउड में है।',
          )}
        </p>
      )}
      {f?.risky && (
        <p className="mt-2 text-[1rem] text-ember">
          {f.fix === 'window'
            ? t('Enough tonight: keep the window open a little.', 'आज रात काफ़ी है: खिड़की थोड़ी खुली रखिए।')
            : t('A crack of window is not enough: take the heater out before sleeping.', 'खिड़की थोड़ी खोलना काफ़ी नहीं: सोने से पहले हीटर बाहर रखिए।')}
        </p>
      )}
      <ul className="mt-4 grid gap-1.5 sm:grid-cols-2">
        {QUESTIONS.map((q) => (
          <li key={q.id} className="flex items-baseline justify-between gap-3 border-t border-line pt-1.5 text-[0.9375rem]">
            <span className="text-faint">{t(...ASKS[q.id])}</span>
            <span className={answers[q.id] !== undefined ? 'text-right text-ink' : 'text-right text-faint'}>{answers[q.id] !== undefined ? meaning(q.id, answers[q.id]!) : q.id === 'build' ? t('optional', 'वैकल्पिक') : '—'}</span>
          </li>
        ))}
        <li className="flex items-baseline justify-between gap-3 border-t border-line pt-1.5 text-[0.9375rem]">
          <span className="text-faint">{t('Air changes an hour, shut', 'बंद कमरे में हवा का बदलाव, प्रति घंटा')}</span>
          <span className="tnum text-right font-mono text-ink">
            {f && f.room.heater !== 'off' ? f.ach.toFixed(2) : '—'}{' '}
            <span className="font-sans text-[0.8125rem] text-faint">
              {f && f.room.heater !== 'off'
                ? f.achSource === 'model'
                  ? 'SageMaker'
                  : f.achSource === 'described'
                    ? t('leakage rules', 'रिसाव के नियम')
                    : t('a tight room', 'कसा हुआ कमरा')
                : air === 'asking'
                  ? t('asking SageMaker', 'SageMaker से पूछ रहे')
                  : ''}
            </span>
          </span>
        </li>
      </ul>
      <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-[0.9375rem] text-muted">
        <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} className="h-4 w-4 accent-[var(--ember)]" />
        {t('A baby or an elder sleeps here (from the registration): the air’s line drops to 80', 'यहाँ बच्चा या बुज़ुर्ग सोते हैं (पंजीकरण से): हवा की रेखा 80 हो जाती है')}
      </label>
      {answered.length > 0 && !f && <p className="mt-3 text-[0.8125rem] text-faint">{t(`${answered.length} of ${QUESTIONS.length} answered`, `${QUESTIONS.length} में से ${answered.length} जवाब`)}</p>}
    </Panel>
  )
}

interface Tonight {
  scheduled?: { at: number; wouldCall: number; called: number; areas: { id: string; name?: string; low?: number; cold: boolean }[] }
  check?: Tonight['scheduled']
  neighbour?: { at: number; roomId: string; neighbours: number; called: number; wouldCall: number }
  threshold: number
  callHour: number
  dialling: boolean
  numberAttached: boolean
  samples: { areas: number; families: number }
}

/** The 9:30 PM check from the phone stack: which areas are very cold tonight and how many families it would call. */
function TonightPanel() {
  const [data, setData] = useState<Tonight | null>()
  const [busy, setBusy] = useState(false)
  const base = useRef<string | undefined>(undefined)
  useEffect(() => {
    let live = true
    void config().then(async (c) => {
      base.current = c.phoneUrl?.replace(/\/$/, '')
      if (!base.current) return live && setData(null)
      const r = await fetch(`${base.current}/tonight`, { cache: 'no-store' }).catch(() => undefined)
      if (live) setData(r?.ok ? ((await r.json()) as Tonight) : null)
    })
    return () => {
      live = false
    }
  }, [])
  const check = async () => {
    if (!base.current) return
    setBusy(true)
    const r = await fetch(`${base.current}/tonight/check`, { method: 'POST' }).catch(() => undefined)
    if (r?.ok) {
      const { run } = (await r.json()) as { run: Tonight['check'] }
      setData((d) => (d ? { ...d, check: run } : d))
    }
    setBusy(false)
  }
  const run = data?.check && (!data.scheduled || data.check.at > data.scheduled.at) ? data.check : data?.scheduled
  return (
    <Panel label={t('Tonight’s check, 9:30 PM India time', 'आज रात की जाँच, भारत में रात 9:30 बजे')} right={<Tag>EventBridge Scheduler</Tag>}>
      <p className="leading-relaxed text-muted">
        {t(
          `Every evening the scheduler runs a Lambda that asks Open-Meteo for each registered area’s overnight low. Where it drops to ${COLD_NIGHT_C} °C or below, every family registered there gets the bedtime call.`,
          `हर शाम शेड्यूलर एक Lambda चलाता है जो Open-Meteo से हर पंजीकृत इलाक़े का रात का न्यूनतम तापमान पूछता है। जहाँ यह ${COLD_NIGHT_C} °C या नीचे जाए, वहाँ पंजीकृत हर परिवार को सोने से पहले कॉल जाती है।`,
        )}
      </p>
      {data === undefined ? (
        <p className="mt-4 text-faint">{t('Asking the phone stack…', 'फ़ोन स्टैक से पूछ रहे हैं…')}</p>
      ) : data === null ? (
        <p className="mt-4 rounded-xl bg-surface-2 p-3 text-[0.9375rem] text-muted">
          {t(
            'The phone stack is not deployed on this copy of the site, so there is no run to show. The call above still runs in full: it is the same code.',
            'साइट की इस कॉपी पर फ़ोन स्टैक नहीं लगा है, इसलिए दिखाने को कोई जाँच नहीं। ऊपर की कॉल फिर भी पूरी चलती है: कोड वही है।',
          )}
        </p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              [run ? String(run.areas.filter((a) => a.cold).length) : '—', t(`of ${data.samples.areas} areas very cold`, `${data.samples.areas} में से बहुत ठंडे इलाक़े`)],
              [run ? String(run.wouldCall) : '—', t('families to call', 'परिवारों को कॉल')],
              [run ? String(run.called) : '—', t('calls placed', 'कॉल लगीं')],
            ].map(([v, l]) => (
              <div key={l} className="tile px-3 py-3">
                <p className="tnum font-mono text-[1.5rem] font-medium">{v}</p>
                <p className="text-[0.8125rem] leading-tight text-faint">{l}</p>
              </div>
            ))}
          </div>
          {run && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {run.areas.map((a) => (
                <li key={a.id}>
                  <Tag tone={a.cold ? 'ember' : 'muted'}>
                    {a.name ?? a.id} {a.low !== undefined ? `${a.low.toFixed(1)} °C` : ''}
                  </Tag>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[0.8125rem] text-faint">
            {run
              ? t(
                  `Last run ${new Date(run.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })} IST · `,
                  `पिछली जाँच ${new Date(run.at).toLocaleString('hi-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })} · `,
                )
              : ''}
            {t(`${data.samples.families} sample families, with numbers that are not real · `, `${data.samples.families} नमूना परिवार, असली नंबर नहीं · `)}
            {data.numberAttached && data.dialling ? t('dialling on', 'कॉल चालू') : t('no phone number attached, so nobody is dialled', 'कोई फ़ोन नंबर नहीं जुड़ा, इसलिए किसी को कॉल नहीं जाती')}
          </p>
          <button type="button" onClick={check} disabled={busy} className="btn btn-line mt-3">
            {busy ? t('Checking…', 'जाँच रहे हैं…') : t('Check tonight’s lows now', 'आज रात का तापमान अभी जाँचिए')}
          </button>
        </>
      )}
    </Panel>
  )
}

export function CallPage() {
  const [mode, setMode] = useState<Mode>('bedtime')
  const [stage, setStage] = useState<Stage>('ringing')
  const [answers, setAnswers] = useState<CallAnswers>({})
  const [says, setSays] = useState<Message>()
  const [keys, setKeys] = useState('')
  const [f, setF] = useState<CallForecast>()
  const [sensitive, setSensitive] = useState(false)
  const [air, setAir] = useState<'sagemaker' | 'rules' | 'none' | 'asking'>('none')
  const [reply, setReply] = useState<'going' | 'cannot'>()
  const voice = useVoice()
  const at = useRef(bedtimeCallAt(Date.now()))
  const words = neighbourCall(CALL_PERSON)

  const reset = useCallback(() => {
    voice.hush()
    setStage('ringing')
    setAnswers({})
    setSays(undefined)
    setKeys('')
    setF(undefined)
    setAir('none')
    setReply(undefined)
  }, [voice])

  const ask = useCallback(
    (a: CallAnswers, lead?: Message) => {
      const q = nextQuestion(a)
      if (q) {
        setSays(q)
        voice.speak(lead ? [lead, q] : [q])
        return
      }
      setStage('thinking')
      setSays(undefined)
      void (async () => {
        const room = readAnswers(a)!
        const d = callDescription(room)
        let ach: number | undefined
        if (d && room.heater !== 'off') {
          setAir('asking')
          const r = await Promise.race([describeRooms([d]), new Promise<undefined>((ok) => setTimeout(() => ok(undefined), 10_000))])
          ach = r?.ach[0]
          setAir(ach ? 'sagemaker' : 'rules')
        }
        const result = callForecast(room, { now: at.current, ach, sensitive })
        setF(result)
        setStage('told')
        const lines: Line[] = (room.heater !== 'off' && (await cloudLines(a, at.current, ach, sensitive))) || result.lines
        setSays({ hi: lines.map((l) => l.hi).join(' '), en: lines.map((l) => l.en).join(' ') })
        voice.speak(lines, () => setStage('ended'))
      })()
    },
    [voice, sensitive],
  )

  const answer = () => {
    reset()
    setStage('asking')
    if (mode === 'neighbour') {
      setSays(words.prompt)
      voice.speak([words.prompt])
      return
    }
    setSays(CALL_LINES.greeting)
    voice.speak([CALL_LINES.greeting, QUESTIONS[0]])
    window.setTimeout(() => setSays((s) => (s === CALL_LINES.greeting ? QUESTIONS[0] : s)), 2500)
  }

  const press = useCallback(
    (k: string) => {
      if (stage !== 'asking') return
      setKeys((s) => (s + k).slice(-12))
      if (mode === 'neighbour') {
        const r = neighbourAnswer(k)
        if (!r) return
        setReply(r)
        setStage('told')
        setSays(words[r])
        voice.speak([words[r]], () => setStage('ended'))
        return
      }
      const q = nextQuestion(answers)
      if (!q) return
      if (!q.keys.includes(k)) {
        setSays(q)
        voice.speak([CALL_LINES.again, q])
        return
      }
      const next = { ...answers, [q.id]: k }
      setAnswers(next)
      ask(next)
    },
    [stage, mode, answers, ask, voice, words],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return
      if (/^[0-9*#]$/.test(e.key)) press(e.key)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press])

  const pick = (m: Mode) => {
    reset()
    setMode(m)
  }

  return (
    <div className="min-h-dvh">
      <Header />
      <PageHead crumb={t('The bedtime call', 'सोने से पहले की कॉल')} title={t('No box? A phone call at 9:30 PM.', 'बॉक्स नहीं? रात 9:30 बजे एक फ़ोन कॉल।')} hi="बॉक्स नहीं? रात 9:30 बजे एक फ़ोन कॉल।">
        {t(
          'On a very cold night, a family that registered a phone gets a call before bed. Five questions on the keypad, then tonight’s forecast for their own room, in Hindi, with the one change that keeps it safe. It is built for Amazon Connect; here it runs in your browser with the same code. Pick up.',
          'बहुत ठंडी रात को, जिस परिवार ने फ़ोन पंजीकृत किया है, उसे सोने से पहले कॉल आती है। कीपैड पर पाँच सवाल, फिर उनके अपने कमरे का आज रात का अनुमान, हिंदी में, और वह एक बदलाव जो उसे सुरक्षित रखे। यह Amazon Connect के लिए बनी है; यहाँ आपके ब्राउज़र में, उसी कोड से चलती है। फ़ोन उठाइए।',
        )}
      </PageHead>
      <main className="wrap grid gap-4 pb-4">
        <section className="grid gap-4 lg:grid-cols-12">
          <Panel
            label={t('The call, in your browser', 'कॉल, आपके ब्राउज़र में')}
            right={
              <div className="flex gap-1.5" role="tablist">
                {(
                  [
                    ['bedtime', t('Bedtime call', 'सोने से पहले')],
                    ['neighbour', t('Neighbour’s call', 'पड़ोसी की कॉल')],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={mode === m}
                    onClick={() => pick(m)}
                    className={mode === m ? 'mono rounded-full border border-ink px-2.5 py-1 text-ink' : 'mono rounded-full border border-line-strong px-2.5 py-1 text-faint hover:text-ink'}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
            className="lg:col-span-5"
          >
            <Handset
              title="Subah Tak"
              sub={mode === 'bedtime' ? t(`Bedtime call · ${clockEn(at.current)}`, `सोने से पहले की कॉल · ${clockHi(at.current)}`) : t(`The alarm in ${CALL_PERSON}’s room went unanswered`, `${CALL_PERSON} के कमरे का अलार्म अनसुना रहा`)}
              stage={stage}
              says={says}
              keys={keys}
              onKey={press}
              onAnswer={answer}
              onHang={() => {
                voice.hush()
                setStage('ended')
                setSays(undefined)
              }}
              voice={voice}
            />
          </Panel>
          <div className="grid content-start gap-4 lg:col-span-7">
            {mode === 'bedtime' ? (
              <Result f={f} answers={answers} sensitive={sensitive} setSensitive={setSensitive} air={air} />
            ) : (
              <Panel
                label={t('The neighbour’s call, in the night alert chain', 'पड़ोसी की कॉल, रात की अलर्ट कड़ी में')}
                right={
                  reply ? (
                    <Tag tone={reply === 'going' ? 'good' : 'ember'}>{reply === 'going' ? t('Going: the chain waits', 'जा रहे हैं: कड़ी रुकती है') : t('Cannot: everyone is told now', 'नहीं जा सकते: अभी सबको ख़बर')}</Tag>
                  ) : (
                    <Tag>{t('Press 1 or 2', '1 या 2 दबाइए')}</Tag>
                  )
                }
              >
                <p className="leading-relaxed text-muted">
                  {t(
                    'When the room’s alarm and the family’s messages go unanswered, the alert chain’s neighbour step messages the neighbours on Telegram and phones them too. The key they press goes back to Step Functions with the step’s task token: 1 holds the chain while they knock, 2 moves it on to everyone at once.',
                    'जब कमरे का अलार्म और परिवार के संदेश अनसुने रहें, तो अलर्ट कड़ी का पड़ोसी वाला क़दम पड़ोसियों को Telegram पर संदेश भेजता है और फ़ोन भी करता है। वे जो बटन दबाते हैं, वह क़दम के task token के साथ Step Functions तक जाता है: 1 पर कड़ी रुकती है जब तक वे दरवाज़ा खटखटाएँ, 2 पर अभी सबको ख़बर जाती है।',
                  )}
                </p>
                <ol className="mt-4 grid gap-2">
                  {[
                    ['1', words.going],
                    ['2', words.cannot],
                    ['—', words.noAnswer],
                  ].map(([k, m]) => (
                    <li key={k as string} className={reply && words[reply] === m ? 'tile flex gap-3 border border-ember/50 p-3' : 'tile flex gap-3 p-3'}>
                      <span className="tnum grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-3 font-mono">{k as string}</span>
                      <span className="text-[0.9375rem] leading-snug text-muted">{isHi() ? (m as Message).hi : (m as Message).en}</span>
                    </li>
                  ))}
                </ol>
              </Panel>
            )}
            <TonightPanel />
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-12">
          <Panel label={t('How the call runs on AWS', 'कॉल AWS पर कैसे चलती है')} right={<Tag>Amazon Connect</Tag>} className="lg:col-span-7">
            <ol className="grid gap-3">
              {[
                [
                  t('9:30 PM: EventBridge Scheduler', 'रात 9:30: EventBridge Scheduler'),
                  t(`A Lambda checks each registered area’s overnight low; ${COLD_NIGHT_C} °C or below is a call night.`, `एक Lambda हर पंजीकृत इलाक़े का रात का न्यूनतम तापमान देखता है; ${COLD_NIGHT_C} °C या नीचे हो तो कॉल की रात।`),
                ],
                [
                  t('Amazon Connect places the call', 'Amazon Connect कॉल लगाता है'),
                  t('The bedtime flow, written as code, asks the questions in Polly’s Hindi voice Kajal and collects one key each.', 'कोड में लिखा bedtime flow, Polly की हिंदी आवाज़ Kajal में सवाल पूछता है और हर सवाल पर एक बटन लेता है।'),
                ],
                [
                  t('A Lambda plays the night', 'एक Lambda रात चलाता है'),
                  t('The same room model as the planner, with SageMaker’s air rate when the family said how the house is built.', 'वही कमरे का मॉडल जो प्लानर में है, और अगर परिवार ने बताया कि घर कैसा बना है तो SageMaker की हवा की दर।'),
                ],
                [
                  t('The forecast, spoken', 'अनुमान, बोलकर'),
                  t('When the room turns risky, what to do tonight; then what to do if someone feels unwell, and 112.', 'कमरा कब ख़तरनाक हो सकता है, आज रात क्या करें; फिर तबीयत बिगड़े तो क्या करें, और 112।'),
                ],
              ].map(([k, v], i) => (
                <li key={k} className="flex gap-4">
                  <span className="tnum grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-2 font-mono text-[0.875rem]">{i + 1}</span>
                  <span>
                    <span className="block font-semibold">{k}</span>
                    <span className="text-[0.9375rem] leading-snug text-muted">{v}</span>
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
          <Panel label={t('Why no real phone rings yet', 'अभी असली फ़ोन क्यों नहीं बजता')} right={<Tag tone="danger">{t('Read this', 'इसे पढ़िए')}</Tag>} className="lg:col-span-5">
            <p className="leading-relaxed text-muted">
              {t(
                'The scheduler, the dialler and the neighbour hookup run on AWS tonight. Amazon Connect does not: our account is run by AISPL (AWS in India), and AISPL accounts cannot create Connect instances, so the two flows stay as tested code; on an account provided by AWS the same stack creates the instance. A call would also need a phone number, a monthly cost that for an Indian number needs business papers, and we have not claimed one. Until then every run only logs who it would have called, and the sample families are never dialled.',
                'शेड्यूलर, डायलर और पड़ोसी वाला जोड़ आज रात AWS पर चलते हैं। Amazon Connect नहीं: हमारा खाता AISPL (भारत में AWS) चलाता है, और AISPL खाते Connect instance नहीं बना सकते, इसलिए दोनों flows जाँचे हुए कोड के रूप में हैं; AWS के दिए खाते पर यही स्टैक instance बना देता है। कॉल के लिए फ़ोन नंबर भी चाहिए, जिसका हर महीने ख़र्च है और भारतीय नंबर के लिए व्यापार के काग़ज़ चाहिए, और हमने नंबर नहीं लिया। तब तक हर जाँच बस लिखती है कि किसे कॉल जाती, और नमूना परिवारों को कभी कॉल नहीं जाती।',
              )}
            </p>
            <p className="mt-3 text-[0.9375rem] leading-relaxed text-faint">
              {t(
                `The call is an estimate, not a certified alarm, and it says so before it ends. The questions are asked once a night, at ${CALL_HOUR === 21.5 ? '9:30 PM' : `${CALL_HOUR}:00`}, only to families who signed up.`,
                'यह कॉल एक अनुमान है, प्रमाणित अलार्म नहीं, और ख़त्म होने से पहले यह बात कहती है। सवाल रात में एक बार, 9:30 बजे, सिर्फ़ उन परिवारों से पूछे जाते हैं जिन्होंने पंजीकरण किया है।',
              )}
            </p>
          </Panel>
        </section>
      </main>
      <Foot />
    </div>
  )
}
