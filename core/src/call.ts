import { forecast } from './forecast.ts'
import { featureRow, shutAirChanges, type RoomDescription } from './leak.ts'
import { HEATER_HI, HEATER_EN, messages, type Message } from './messages.ts'
import { O2_CUTOFF, firstDanger, oxygenForecast, type OxygenForecast } from './oxygen.ts'
import { smokeGasIndex } from './risk.ts'
import { ACH, DEFAULT_BASELINE, RoomSim, airChanges, type Heater, type RoomControls } from './room.ts'
import type { Forecast } from './types.ts'

/**
 * The bedtime phone call, for the families who will never own a box.
 *
 * On a very cold night Subah Tak phones them at bedtime, in Hindi, and asks a few questions they answer on the
 * keypad: what will burn in the room, how big it is, whether the window stays shut, how many sleep there, and
 * (one short extra) how the house is built. From the answers it plays the night forward with the same room
 * model, Smoke-Gas Index and forecasts the planner (/plan) and the box use, and says what the box would say at
 * bedtime. Everything here is plain code: the Amazon Connect flow, its Lambda and the browser simulator all
 * speak these sentences.
 *
 * The neighbour's call at night is here too: the alert chain's neighbour step, as a phone call that asks them
 * to press 1 if they are going to check, or 2 if they cannot.
 */

const HOUR = 3_600_000
const MIN = 60_000
const IST = 5.5 * HOUR

/** A night colder than this, at its coldest hour before 7 AM, is a night to call. Our own line, not an official one: it is when shut rooms and lit heaters become likely in North India. */
export const COLD_NIGHT_C = 8

/** When the bedtime call goes out, India time. */
export const CALL_HOUR = 21.5

/** The planner's room sizes (web/src/night.ts SIZE): floor area against a small 10 × 10 ft bedroom. */
export const CALL_SIZES = { small: 1, medium: 1.44, large: 2.24 } as const
export type CallSize = keyof typeof CALL_SIZES

/** One question of the call: the keys it takes and the words, in both languages. */
export interface Question {
  id: 'heater' | 'size' | 'window' | 'sleepers' | 'build'
  keys: string[]
  hi: string
  en: string
}

export const QUESTIONS: Question[] = [
  {
    id: 'heater',
    keys: ['1', '2', '3'],
    hi: 'आज रात सोने वाले कमरे में क्या जलेगा? गैस हीटर के लिए 1 दबाइए। कोयले की अंगीठी के लिए 2। और अगर आज रात कुछ नहीं जलेगा, तो 3।',
    en: 'What will burn in the bedroom tonight? Press 1 for a gas heater. 2 for a coal angithi. And 3 if nothing will burn tonight.',
  },
  {
    id: 'size',
    keys: ['1', '2', '3'],
    hi: 'कमरा कितना बड़ा है? छोटा, लगभग दस बाई दस फ़ुट, तो 1 दबाइए। मझोला, बारह बाई बारह फ़ुट, तो 2। बड़ा, तो 3।',
    en: 'How big is the room? Small, about ten by ten feet: press 1. Medium, twelve by twelve feet: 2. Large: 3.',
  },
  {
    id: 'window',
    keys: ['1', '2'],
    hi: 'रात को खिड़की बंद रहेगी, तो 1 दबाइए। थोड़ी खुली रहेगी, तो 2।',
    en: 'Will the window stay shut tonight? Press 1. Open a little? Press 2.',
  },
  {
    id: 'sleepers',
    keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
    hi: 'इस कमरे में कितने लोग सोएँगे? एक से नौ तक की संख्या दबाइए।',
    en: 'How many people will sleep in this room? Press a number from one to nine.',
  },
  {
    id: 'build',
    keys: ['1', '2', '3', '0'],
    hi: 'आख़िरी सवाल: घर कैसा बना है? पक्की ईंट की दीवार और छत, तो 1 दबाइए। ईंट की दीवार और टीन या एस्बेस्टस की छत, तो 2। मिट्टी या पत्थर का, तो 3। पता न हो, तो 0।',
    en: 'Last question: how is the house built? Brick walls and a concrete roof: press 1. Brick walls under a tin or asbestos roof: 2. Mud or stone: 3. Not sure: 0.',
  },
]

/** The fixed lines of the bedtime call. */
export const CALL_LINES = {
  greeting: {
    hi: 'नमस्ते, मैं सुबह तक से बोल रही हूँ। आज रात आपके इलाक़े में बहुत ठंड पड़ेगी। सोने से पहले कुछ छोटे सवाल पूछूँगी, जवाब फ़ोन के बटन दबाकर दीजिए।',
    en: 'Hello, this is Subah Tak calling. Tonight will be very cold where you live. Before you sleep, I will ask a few short questions; answer with the keys on your phone.',
  },
  again: { hi: 'माफ़ कीजिए, जवाब नहीं मिला। एक बार फिर सुनिए।', en: 'Sorry, I did not get that. Once more.' },
  noAnswer: {
    hi: 'जवाब नहीं मिल पाया। एक बात याद रखिए: हीटर या अंगीठी जलाकर कमरा कभी पूरी तरह बंद मत कीजिए, और सोने से पहले उसे कमरे से बाहर रख दीजिए। शुभ रात्रि।',
    en: 'I could not get your answers. Please remember: never shut the room completely with a heater or angithi burning, and take it out of the room before you sleep. Good night.',
  },
  noHeater: {
    hi: 'अच्छी बात है कि आज रात कमरे में कुछ नहीं जलेगा। ठंड से बचने के लिए रज़ाई और गरम कपड़े रखिए। अगर बाद में हीटर या अंगीठी जलाएँ, तो कमरा पूरी तरह बंद मत कीजिए, और सोने से पहले उसे कमरे से बाहर रख दीजिए।',
    en: 'Good that nothing will burn in the room tonight. Keep warm with quilts and warm clothes. If you light a heater or angithi later, do not shut the room completely, and take it out of the room before you sleep.',
  },
  unavailable: {
    hi: 'माफ़ कीजिए, अभी आज रात का अनुमान नहीं बन पाया। एक बात याद रखिए: हीटर या अंगीठी जलाकर कमरा कभी पूरी तरह बंद मत कीजिए, और सोने से पहले उसे कमरे से बाहर रख दीजिए।',
    en: "Sorry, tonight's forecast could not be made just now. Please remember: never shut the room completely with a heater or angithi burning, and take it out of the room before you sleep.",
  },
  closing: {
    hi: 'अगर किसी को सिर दर्द, चक्कर, उल्टी या बहुत नींद आए, तो तुरंत खिड़की और दरवाज़ा खोलिए, सबको बाहर ले जाइए और 112 पर फ़ोन कीजिए। यह एक अनुमान है, प्रमाणित अलार्म नहीं। शुभ रात्रि।',
    en: 'If anyone gets a headache, feels dizzy, sick or very sleepy, open the window and door at once, take everyone outside and call 112. This is an estimate, not a certified alarm. Good night.',
  },
} satisfies Record<string, Message>

/** The answers as the keypad gave them: one key each. */
export type CallAnswers = Partial<Record<Question['id'], string>>

/** The next question to ask, or undefined once the call has what it needs. Nothing burning: no more questions. */
export function nextQuestion(a: CallAnswers): Question | undefined {
  for (const q of QUESTIONS) {
    const v = a[q.id]
    if (v === undefined || !q.keys.includes(v)) return q
    if (q.id === 'heater' && v === '3') return undefined
  }
  return undefined
}

/** The room the answers describe. */
export interface CallRoom {
  heater: Heater
  size: CallSize
  window: 'closed' | 'crack'
  sleepers: number
  /** How the house is built, if they knew. */
  build?: RoomDescription['build']
}

const HEATERS: Record<string, Heater> = { '1': 'gas-heater', '2': 'angithi', '3': 'off' }
const SIZES: Record<string, CallSize> = { '1': 'small', '2': 'medium', '3': 'large' }
const BUILDS: Record<string, RoomDescription['build'] | undefined> = { '1': 'pucca', '2': 'tin-roof', '3': 'kutcha', '0': undefined }

/** Read the keys into a room, or undefined while an answer the forecast needs is missing or not one of the keys offered. */
export function readAnswers(a: CallAnswers): CallRoom | undefined {
  if (nextQuestion(a)) return undefined
  const heater = HEATERS[a.heater!]
  if (heater === 'off') return { heater, size: 'small', window: 'closed', sleepers: 1 }
  return { heater, size: SIZES[a.size!], window: a.window === '2' ? 'crack' : 'closed', sleepers: Number(a.sleepers), build: BUILDS[a.build!] }
}

/**
 * The room as the air model (SageMaker, core/src/leak.ts) takes it: what the call asked, and for what it did not,
 * a common tight choice (one aluminium window, no roshandan, no gap under the door, ground floor: the planner's
 * starting room), so a guess errs towards less fresh air. Undefined when they did not know how the house is built.
 */
export function callDescription(r: CallRoom): RoomDescription | undefined {
  if (!r.build) return undefined
  return { size: CALL_SIZES[r.size], build: r.build, windows: 1, frame: 'aluminium', vent: 'none', doorGap: false, floor: 'ground' }
}

/** The model row for that description, for the SageMaker endpoint. */
export const callFeatureRow = (r: CallRoom) => {
  const d = callDescription(r)
  return d ? featureRow(d) : undefined
}

/** The next 7 AM in India after `t`: where a bedtime forecast ends. */
export function nextMorning(t: number): number {
  const midnight = Math.floor((t + IST) / (24 * HOUR)) * 24 * HOUR - IST
  const seven = midnight + 7 * HOUR
  return t < seven ? seven : seven + 24 * HOUR
}

/** When a bedtime call made at `now` is taken to happen: now, late in the evening or at night; otherwise at 9:30 PM tonight. */
export function bedtimeCallAt(now: number): number {
  const midnight = Math.floor((now + IST) / (24 * HOUR)) * 24 * HOUR - IST
  const h = (now - midnight) / HOUR
  if (h >= 19 || h < 4) return Math.floor(now / MIN) * MIN
  return midnight + CALL_HOUR * HOUR
}

export interface CallNight {
  /** When the room model first crosses the air's danger line, or the oxygen first reaches 18%. */
  dangerAt?: number
  cause?: 'air' | 'oxygen'
  o2Min: number
  peak: number
  /** What a box that knows this room would forecast at bedtime, 40 minutes after the heater went on (as the planner asks it). */
  told: Forecast
  toldO2: OxygenForecast
}

/** The night played forward minute by minute until 7 AM, the same way the planner plays it (web/src/night.ts). */
export function playNight(c: RoomControls, start: number, line = 100): CallNight {
  const end = nextMorning(start)
  const sim = new RoomSim(start, DEFAULT_BASELINE, 11)
  const points: { t: number; v: number; o2: number }[] = []
  for (let t = start; t < end; t += MIN) {
    const r = sim.step(MIN, c)
    points.push({ t: r.t, v: Math.max(0, Math.round(smokeGasIndex(r, DEFAULT_BASELINE).value * 10) / 10), o2: sim.state.o2 })
  }
  const o2At = points.find((x) => x.o2 <= O2_CUTOFF)?.t
  // a 5-minute rolling mean decides the crossing, so one noisy reading does not
  let crossAt: number | undefined
  for (let i = 0; i < points.length && crossAt === undefined; i++) {
    const w = points.slice(Math.max(0, i - 4), i + 1)
    if (w.reduce((a, b) => a + b.v, 0) / w.length >= line) crossAt = points[i].t
  }
  const bedtime = start + 40 * MIN
  const ach = airChanges(c)
  const told = forecast(
    points.filter((x) => x.t <= bedtime),
    { line, knownAirChanges: ach },
  )
  const toldO2 = oxygenForecast({ heater: c.heater, size: c.size ?? 1, sleepers: c.sleepers }, { ach, since: start, now: bedtime })
  const dangerAt = crossAt === undefined ? o2At : o2At === undefined ? crossAt : Math.min(crossAt, o2At)
  return {
    dangerAt,
    cause: dangerAt === undefined ? undefined : dangerAt === o2At ? 'oxygen' : 'air',
    o2Min: Math.min(...points.map((x) => x.o2)),
    peak: Math.max(...points.map((x) => x.v)),
    told,
    toldO2,
  }
}

/** What the box would warn about at bedtime: the earlier of the two forecasts (as the planner and the cloud pick it). */
export function bedtimeDanger(n: Pick<CallNight, 'told' | 'toldO2'>) {
  return firstDanger(n.told, n.toldO2.atHigh && n.toldO2.now > O2_CUTOFF ? n.toldO2 : undefined)
}

export interface CallForecast {
  room: CallRoom
  /** Whether tonight is risky in this room as the family described it. */
  risky: boolean
  cause?: 'air' | 'oxygen'
  /** The time the call names (epoch ms): the box's bedtime warning, or the room model's own first danger if the box would not have warned yet. */
  at?: number
  /** The one change that is enough tonight, if the room is risky: the window open a little, or the heater out. */
  fix?: 'window' | 'heater-out'
  /** Air changes an hour in the shut room, and where the number came from. */
  ach: number
  achSource: 'assumed' | 'described' | 'model'
  /** Everything the call says after the questions, in order. */
  lines: Message[]
  night?: CallNight
}

/** The sentence that repeats the answers back, so the family hears what the forecast assumed. */
function assumption(r: CallRoom): Message {
  const who = r.sleepers === 1 ? { hi: 'एक व्यक्ति सोए', en: 'one person sleeps there' } : { hi: `${r.sleepers} लोग सोएँ`, en: `${r.sleepers} people sleep there` }
  const win = r.window === 'closed' ? { hi: 'खिड़की बंद रहे', en: 'the window stays shut' } : { hi: 'खिड़की थोड़ी खुली रहे', en: 'the window stays open a little' }
  return {
    hi: `आपके बताए हिसाब से: ${HEATER_HI[r.heater]} अभी से पूरी रात जले, ${who.hi}, और ${win.hi}।`,
    en: `As you told me: the ${HEATER_EN[r.heater]} burns all night from now, ${who.en}, and ${win.en}.`,
  }
}

function fixLine(r: CallRoom, fix: CallForecast['fix']): Message {
  if (fix === 'window') return { hi: 'खिड़की थोड़ी खुली रखने से ही आज रात यह कमरा सुरक्षित रहना चाहिए।', en: 'Keeping the window open a little should be enough to keep this room safe tonight.' }
  return r.window === 'closed'
    ? {
        hi: `खिड़की थोड़ी खोलना भी काफ़ी नहीं होगा। सोने से पहले ${HEATER_HI[r.heater]} बंद करके कमरे से बाहर रख दीजिए।`,
        en: `Opening the window a little will not be enough. Before you sleep, switch the ${HEATER_EN[r.heater]} off and keep it outside the room.`,
      }
    : {
        hi: `खिड़की थोड़ी खुली होने पर भी यह काफ़ी नहीं होगा। सोने से पहले ${HEATER_HI[r.heater]} बंद करके कमरे से बाहर रख दीजिए।`,
        en: `Even with the window open a little, that will not be enough. Before you sleep, switch the ${HEATER_EN[r.heater]} off and keep it outside the room.`,
      }
}

/**
 * Tonight's forecast for the room the call heard about, with the heater lit at `now` and burning all night.
 * `ach` is the air model's (SageMaker's) rate for the described room, when it answered in time; without it the
 * call uses the same leakage rules the model learned from, and with no description the planner's shut room.
 * A baby or an elderly person sleeping there (`sensitive`, from the registration) lowers the air's line to 80.
 */
export function callForecast(r: CallRoom, o: { now: number; ach?: number; sensitive?: boolean }): CallForecast {
  const d = callDescription(r)
  // to two places, as the planner plays a described room, so the two give the same night
  const [raw, achSource] = d ? (o.ach && o.ach > 0 ? [o.ach, 'model' as const] : [shutAirChanges(d), 'described' as const]) : [ACH.sealed, 'assumed' as const]
  const ach = d ? Math.round(raw * 100) / 100 : raw
  if (r.heater === 'off') return { room: r, risky: false, ach, achSource, lines: [CALL_LINES.noHeater, CALL_LINES.closing] }
  const start = Math.floor(o.now / MIN) * MIN
  const line = o.sensitive ? 80 : 100
  const controls = (window: CallRoom['window']): RoomControls => ({ heater: r.heater, window, door: 'closed', fan: false, sleepers: r.sleepers, size: CALL_SIZES[r.size], leak: d ? ach : undefined })
  const night = playNight(controls(r.window), start, line)
  const first = bedtimeDanger(night)
  // the box's bedtime warning when it would give one; if the model night turns dangerous before the box would say so, still warn
  const at = first?.at ?? night.dangerAt
  const cause = first?.cause ?? night.cause
  if (at === undefined || cause === undefined) return { room: r, risky: false, ach, achSource, night, lines: [assumption(r), messages.safeTonight(), CALL_LINES.closing] }
  let fix: CallForecast['fix'] = 'heater-out'
  if (r.window === 'closed') {
    const opened = playNight(controls('crack'), start, line)
    if (opened.dangerAt === undefined && !bedtimeDanger(opened)) fix = 'window'
  }
  const warning = cause === 'oxygen' ? messages.oxygenWarning(at, r.heater) : messages.bedtimeWarning(at, r.heater)
  return { room: r, risky: true, cause, at, fix, ach, achSource, night, lines: [assumption(r), warning, fixLine(r, fix), CALL_LINES.closing] }
}

/** The words in the two prompts the phone speaks after the questions: the forecast, and what to do (always the closing line). */
export function callParts(lines: Message[], lang: 'hi' | 'en' = 'hi'): { p1: string; p2: string } {
  return {
    p1:
      lines
        .slice(0, -1)
        .map((l) => l[lang])
        .join(' ') || lines[0][lang],
    p2: lines[lines.length - 1][lang],
  }
}

/** The person the site's call simulator names in the neighbour's call: the demo room's. */
export const CALL_PERSON = 'Dadi'

/** The night alert chain's neighbour step, as a phone call. */
export function neighbourCall(person: string): { prompt: Message; again: Message; going: Message; cannot: Message; noAnswer: Message } {
  const knock = messages.neighbour(person)
  return {
    prompt: {
      hi: `नमस्ते, मैं सुबह तक से बोल रही हूँ। ${knock.hi} अगर आप अभी उन्हें देखने जा रहे हैं, तो 1 दबाइए। अगर नहीं जा सकते, तो 2 दबाइए।`,
      en: `Hello, this is Subah Tak calling. ${knock.en} If you are going to check on them now, press 1. If you cannot go, press 2.`,
    },
    again: { hi: 'माफ़ कीजिए, जवाब नहीं मिला। जा रहे हैं तो 1, नहीं जा सकते तो 2 दबाइए।', en: 'Sorry, I did not get that. Press 1 if you are going, 2 if you cannot.' },
    going: {
      hi: `शुक्रिया! ज़ोर से दरवाज़ा खटखटाइए। अंदर जा सकें तो खिड़की और दरवाज़ा खोलिए, हीटर बंद कीजिए और सबको बाहर ले आइए। कोई न जागे, तो 112 पर फ़ोन कीजिए। हम परिवार को बता रहे हैं कि आप जा रहे हैं।`,
      en: `Thank you! Knock hard on the door. If you can get in, open the window and door, switch the heater off and bring everyone outside. If nobody wakes, call 112. We are telling the family you are on your way.`,
    },
    cannot: { hi: 'कोई बात नहीं, शुक्रिया। हम अभी परिवार और बाक़ी सबको बता रहे हैं।', en: 'That is all right, thank you. We are telling the family and everyone else right now.' },
    noAnswer: { hi: 'जवाब नहीं मिला। हम परिवार और बाक़ी सबको बता रहे हैं।', en: 'No answer. We are telling the family and everyone else.' },
  }
}

/** What a neighbour's key means for the alert chain: 1 stops the escalation, 2 moves it on now; anything else waits out the step. */
export function neighbourAnswer(key: string | undefined): 'going' | 'cannot' | undefined {
  return key === '1' ? 'going' : key === '2' ? 'cannot' : undefined
}

/** Open-Meteo's hourly forecast, as asked for with `hourly=temperature_2m` and a time zone. */
export interface HourlyTemps {
  utc_offset_seconds: number
  hourly: { time: string[]; temperature_2m: (number | null)[] }
}

/** The coldest hour from `from` until 7 AM India time, °C; undefined if the forecast does not cover the night. */
export function overnightLow(f: HourlyTemps, from: number): number | undefined {
  const end = nextMorning(from)
  const temps = f.hourly.time
    .map((time, i) => ({ t: Date.parse(`${time}:00Z`) - f.utc_offset_seconds * 1000, c: f.hourly.temperature_2m[i] }))
    .filter((x) => x.t >= from - HOUR && x.t <= end && typeof x.c === 'number' && Number.isFinite(x.c))
    .map((x) => x.c as number)
  return temps.length ? Math.min(...temps) : undefined
}

export interface CallArea {
  id: string
  name: string
  nameHi: string
  lat: number
  lon: number
  sample?: boolean
}
export interface Family {
  id: string
  areaId: string
  /** E.164 with dashes for reading, e.g. +91-90000-00001. */
  phone: string
  sample?: boolean
  sensitive?: boolean
}

export interface AreaPlan {
  id: string
  name: string
  nameHi: string
  low?: number
  cold: boolean
  families: number
  /** Families the dialler would phone tonight. */
  toCall: string[]
  /** Of those, how many it may really dial: only with a claimed number, and never a sample. */
  toDial: string[]
}

/**
 * Tonight's calls: each area's overnight low against the line, and who would be phoned. Sample families are
 * never dialled, and nobody is dialled until a phone number is claimed.
 */
export function planCalls(areas: CallArea[], families: Family[], lows: Record<string, number | undefined>, o: { numberClaimed: boolean; threshold?: number }): AreaPlan[] {
  const line = o.threshold ?? COLD_NIGHT_C
  return areas.map((a) => {
    const low = lows[a.id]
    const cold = low !== undefined && low <= line
    const theirs = families.filter((f) => f.areaId === a.id)
    const toCall = cold ? theirs.map((f) => f.id) : []
    const toDial = o.numberClaimed ? theirs.filter((f) => cold && !f.sample).map((f) => f.id) : []
    return { id: a.id, name: a.name, nameHi: a.nameHi, low, cold, families: theirs.length, toCall, toDial }
  })
}

/** A phone number as Connect dials it: +91-90000-00001 → +919000000001. */
export const e164 = (phone: string) => phone.replace(/[^\d+]/g, '')
