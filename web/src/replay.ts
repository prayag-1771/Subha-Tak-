// One whole night, played in the browser with the code the cloud runs: the room model (core/room.ts) makes the
// readings, the Smoke-Gas Index scores them, the forecast engine fits each minute, and the same rules as the ingest
// Lambda decide when to warn, when to call the room safe and when to start the alert chain. The chain then steps
// through the room, the family, the neighbour and everyone with the waits the Step Functions workflow uses.
// Nothing here is drawn by hand: change the setup and the night, its times and its words change with it.
import { DEFAULT_BASELINE, RoomSim, airChanges, clockEn, clockHi, forecast, messages, safeAfterWarning, smokeGasIndex, type Forecast, type Heater, type RoomControls } from '../../core/src/index.ts'
import { t as tr } from './lang.ts'

export const MIN = 60_000
export const HOUR = 3_600_000
/** Midnight in India on a fixed day, so a night replays the same way every time. Only the clock time is shown. */
const DAY = Date.UTC(2026, 11, 19) - 5.5 * HOUR

export interface Setup {
  id: string
  person: string
  heater: Exclude<Heater, 'off'>
  /** Floor area relative to a 10 × 10 ft room. */
  size: number
  window: RoomControls['window']
  door: RoomControls['door']
  fan: boolean
  sleepers: number
  /** Hour the heater goes on, 21 = 9 PM. */
  on: number
  /** How long it burns; null = all night. */
  hours: number | null
  hasFan: boolean
  /** The box learned this room's breathing rate on earlier nights. */
  learned: boolean
  /** Without Subah Tak: no warning, no alarm, nobody told. */
  unwatched?: boolean
  /** Minutes after the bedtime warning someone in the room changes something. */
  heedAfter?: number
  heed?: Partial<RoomControls>
  heedText?: string
  /** Minutes into each alarm step when someone answers. */
  roomAnswers?: number
  familyAnswers?: number
  neighbourAnswers?: number
  family?: string
  neighbour?: string
  /** What happens in the room once someone has answered. */
  afterAnswer?: { after: number; change: Partial<RoomControls>; text: string }
  /** Minutes after the heater goes on when the box loses the internet, and gets it back. */
  offline?: [number, number]
}

export type ChainKey = 'room' | 'family' | 'neighbour' | 'everyone' | 'clear'
export type StepState = 'waiting' | 'running' | 'done' | 'answered'

export interface Said {
  kind: 'bedtime' | 'safe' | 'alarm' | 'family' | 'neighbour' | 'all-clear' | 'heads-up'
  hi: string
  en: string
  at: number
}

export interface Frame {
  t: number
  v: number
  pm25: number
  gas: number
  air: number
  temp: number
  rh: number
  /** What the cloud's forecast says; missing while the box is offline. */
  f?: Forecast
  /** The room as it is, with the fan on if anyone switched it on. */
  c: RoomControls
  online: boolean
  /** The room phone's siren. */
  alarm: boolean
  /** The box acting on its own (its local danger line). */
  local: boolean
  chain: Record<ChainKey, StepState>
  said?: Said
  telegram?: Said
}

export type BeatKind = 'start' | 'forecast' | 'warning' | 'heads-up' | 'action' | 'safe' | 'bed' | 'offline' | 'online' | 'local' | 'alarm' | 'fan' | 'family' | 'neighbour' | 'everyone' | 'answer' | 'clear' | 'morning'
export interface Beat {
  /** Index of the frame it happens on. */
  i: number
  t: number
  kind: BeatKind
  title: string
  text: string
  service: string
  tone: 'ok' | 'warn' | 'bad' | 'muted' | 'good'
  say?: Said
  /** How long a player lingers on it, ms. */
  hold: number
}

export interface NightRun {
  setup: Setup
  frames: Frame[]
  beats: Beat[]
  start: number
  end: number
  crossAt?: number
  peak: number
  minutesAbove: number
  warnedAt?: number
  warnedFor?: number
  window?: [number, number]
  safeAt?: number
  alarmAt?: number
  answeredBy?: string
  answeredAt?: number
  clearAt?: number
  fanMinutes: number
  /** What the box did on its own: how often it crossed its line, how long it ran the fan. */
  local: { times: number; fanMinutes: number }
  actions: { t: number; text: string }[]
}

export const clock = (t: number) => new Date(t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase()

export function runNight(s: Setup, opts: { every?: number } = {}): NightRun {
  const every = opts.every ?? 1
  const start = DAY + s.on * HOUR
  const end = DAY + 31 * HOUR
  const off = s.hours === null ? Infinity : start + s.hours * HOUR
  const bedtime = start + 50 * MIN
  const sim = new RoomSim(start, DEFAULT_BASELINE, 11)
  let c: RoomControls = { heater: s.heater, window: s.window, door: s.door, fan: s.fan, sleepers: s.sleepers, size: s.size }
  const known = s.learned ? airChanges(c) : undefined

  const frames: Frame[] = []
  const beats: Beat[] = []
  const actions: { t: number; text: string }[] = []
  const pending: { at: number; change: Partial<RoomControls>; text: string }[] = []
  const samples: { t: number; v: number }[] = []
  const cloud: { t: number; v: number }[] = []
  const chain: Record<ChainKey, StepState> = { room: 'waiting', family: 'waiting', neighbour: 'waiting', everyone: 'waiting', clear: 'waiting' }

  let f: Forecast | undefined
  let soon = 0
  let calm = 0
  let first = false
  let warnedAt: number | undefined
  let warnedFor: number | undefined
  let window: [number, number] | undefined
  let safeAt: number | undefined
  let alarmAt: number | undefined
  let answeredBy: string | undefined
  let answeredAt: number | undefined
  let clearAt: number | undefined
  let clearSince: number | undefined
  let chainFan = false
  let local = false
  let localClear: number | undefined
  let localTimes = 0
  let localFanMinutes = 0
  let incident = false
  let stage: { key: ChainKey | 'watch'; since: number } | undefined
  let said: Said | undefined
  let telegram: Said | undefined
  let fanMinutes = 0
  let heaterOff = false
  let crossAt: number | undefined
  let minutesAbove = 0
  let peak = 0
  let wasOnline = true
  // tonight's story as the ingest Lambda keeps it; it starts afresh once an alert closes
  let epWarned: number | undefined
  let epSafe: number | undefined

  for (let m = 0; start + m * MIN < end; m++) {
    const t = start + (m + 1) * MIN
    const i = frames.length
    const beat = (kind: BeatKind, title: string, text: string, service: string, tone: Beat['tone'], hold = 2400, say?: Said) => beats.push({ i, t, kind, title, text, service, tone, hold, say })
    if (m === 0)
      beat(
        'start',
        s.heater === 'angithi' ? tr('Angithi lit, room shut', 'अंगीठी जली, कमरा बंद') : tr('Gas heater on, room shut', 'गैस हीटर चालू, कमरा बंद'),
        tr(
          `${s.sleepers} people, a ${s.size > 1.8 ? 'large' : s.size > 1.2 ? 'medium' : 'small'} room, window ${s.window === 'closed' ? 'shut' : s.window === 'crack' ? 'a little open' : 'open'}, door ${s.door === 'closed' ? 'shut' : 'ajar'}. The box reads the air every 2 seconds.`,
          `${s.sleepers} लोग, ${s.size > 1.8 ? 'बड़ा' : s.size > 1.2 ? 'मझोला' : 'छोटा'} कमरा, खिड़की ${s.window === 'closed' ? 'बंद' : s.window === 'crack' ? 'थोड़ी खुली' : 'खुली'}, दरवाज़ा ${s.door === 'closed' ? 'बंद' : 'थोड़ा खुला'}। बॉक्स हर 2 सेकंड हवा पढ़ता है।`,
        ),
        tr('Room box → IoT Core', 'कमरे का बॉक्स → IoT Core'),
        'muted',
        2600,
      )

    // what people do, when they do it
    for (const p of pending.filter((x) => x.at <= t)) {
      c = { ...c, ...p.change }
      actions.push({ t, text: p.text })
      beat('action', p.text, tr('The box sees the air change within a minute; the forecast follows.', 'बॉक्स एक मिनट में हवा का बदलाव देख लेता है; पूर्वानुमान भी बदल जाता है।'), tr('In the room', 'कमरे में'), 'good', 2600)
    }
    pending.splice(0, pending.length, ...pending.filter((x) => x.at > t))
    if (t >= off && !heaterOff && c.heater !== 'off') {
      heaterOff = true
      c = { ...c, heater: 'off' }
      actions.push({ t, text: tr('Heater switched off', 'हीटर बंद किया गया') })
      beat('action', tr(`Heater off after ${s.hours} h`, `${s.hours} घंटे बाद हीटर बंद`), tr('The source stops; the room slowly breathes it out.', 'गैस बनना रुक गया; कमरा धीरे-धीरे उसे बाहर निकालता है।'), tr('In the room', 'कमरे में'), 'muted', 1800)
    }

    const online = !s.offline || m < s.offline[0] || m >= s.offline[1]
    if (!online && wasOnline)
      beat('offline', tr('Wi-Fi drops', 'वाई-फ़ाई चला गया'), tr('Nothing reaches the cloud now. The box keeps reading and keeps its own danger line.', 'अब क्लाउड तक कुछ नहीं पहुँचता। बॉक्स पढ़ता रहता है और अपनी ख़तरे की रेखा पर नज़र रखता है।'), tr('Room box, alone', 'कमरे का बॉक्स, अकेला'), 'warn', 2800)

    const fanOn = c.fan || chainFan || (local && s.hasFan)
    if (fanOn) fanMinutes++
    if (local && s.hasFan && !c.fan && !chainFan) localFanMinutes++
    const r = sim.step(MIN, { ...c, fan: fanOn })
    const v = Math.max(0, Math.round(smokeGasIndex(r, DEFAULT_BASELINE).value * 10) / 10)
    peak = Math.max(peak, v)
    samples.push({ t, v })
    if (online) cloud.push({ t, v })
    const recent = samples.slice(-5)
    if (recent.reduce((a, b) => a + b.v, 0) / recent.length >= 100) {
      minutesAbove++
      crossAt ??= t
    }

    // the box's own line, exactly as the firmware: fan on at 100, off once under 50 for two minutes
    if (!s.unwatched) {
      if (v >= 100 && !local) {
        local = true
        localClear = undefined
        localTimes++
        if (!online && localTimes === 1)
          beat(
            'local',
            s.hasFan ? tr('The box switches the fan on by itself', 'बॉक्स ख़ुद पंखा चला देता है') : tr('The box shows KHATRA on its screen', 'बॉक्स अपनी स्क्रीन पर KHATRA दिखाता है'),
            s.hasFan
              ? tr('Its own danger line is crossed and no command can arrive, so the relay closes anyway.', 'उसकी अपनी ख़तरे की रेखा पार हो गई है और कोई आदेश नहीं आ सकता, इसलिए रिले ख़ुद चालू हो जाता है।')
              : tr('No fan is fitted, so all it can do offline is warn on the LCD.', 'पंखा लगा नहीं है, इसलिए इंटरनेट के बिना यह बस LCD पर चेतावनी दिखा सकता है।'),
            tr('Room box, alone', 'कमरे का बॉक्स, अकेला'),
            'bad',
            3200,
          )
      } else if (local && v < 50) {
        localClear ??= t
        if (t - localClear > 2 * MIN) local = false
      } else localClear = undefined
    }

    if (online && !wasOnline)
      beat(
        'online',
        tr('Wi-Fi is back', 'वाई-फ़ाई लौट आया'),
        localTimes
          ? tr(
              `The cloud catches up. While offline the box crossed its line ${localTimes === 1 ? 'once' : `${localTimes} times`}${s.hasFan ? ` and ran the fan for ${localFanMinutes} minutes on its own` : ''}.`,
              `क्लाउड फिर से जुड़ गया। इंटरनेट न होने पर बॉक्स ने अपनी रेखा ${localTimes === 1 ? 'एक बार' : `${localTimes} बार`} पार होते देखी${s.hasFan ? ` और ${localFanMinutes} मिनट ख़ुद पंखा चलाया` : ''}।`,
            )
          : tr('The cloud catches up with the room.', 'क्लाउड फिर से कमरे से जुड़ गया।'),
        'IoT Core → Lambda',
        'ok',
        3400,
      )
    wasOnline = online

    if (online && !s.unwatched && (m % every === 0 || incident || epWarned !== undefined)) {
      f = forecast(cloud.filter((p) => p.t > t - 40 * MIN), { knownAirChanges: known })
      soon = f.status === 'danger-soon' ? soon + 1 : 0
      calm = f.status === 'safe' || f.status === 'clear' ? calm + 1 : 0
      if (!first && (f.status === 'danger-soon' || f.status === 'safe') && (f.fit?.r2 ?? 0) >= 0.9) {
        first = true
        if (f.status === 'safe')
          beat(
            'forecast',
            tr('First forecast: safe till morning', 'पहला पूर्वानुमान: सुबह तक सुरक्षित'),
            tr(`The curve settles at about ${Math.round(f.settle ?? 0)}, under the line of 100. Nothing needs saying, so nobody is disturbed.`, `वक्र लगभग ${Math.round(f.settle ?? 0)} पर थमता है, 100 की रेखा से नीचे। कुछ कहने की ज़रूरत नहीं, इसलिए किसी को परेशान नहीं किया जाता।`),
            'Lambda · forecast',
            'ok',
            3400,
          )
        else
          beat(
            'forecast',
            tr(`First forecast: crosses about ${clockEn(f.at!)}`, `पहला पूर्वानुमान: लगभग ${clockEn(f.at!)} पर रेखा पार`),
            tr(
              `${Math.round((t - start) / MIN)} minutes of readings fitted to C(t) = A + B·e^(−kt). It waits for four forecasts in a row to agree before it speaks.`,
              `${Math.round((t - start) / MIN)} मिनट की रीडिंग C(t) = A + B·e^(−kt) पर बैठाई गईं। बोलने से पहले यह लगातार चार पूर्वानुमानों के एक जैसे आने का इंतज़ार करता है।`,
            ),
            'Lambda · forecast',
            'warn',
            2600,
          )
      }
      const steady = soon >= 4 && (f.fit?.r2 ?? 0) >= 0.9
      if (steady && (!epWarned || epSafe) && !incident) {
        epWarned = t
        epSafe = undefined
        if (!warnedAt) {
          warnedAt = t
          warnedFor = f.at
          window = f.window
        }
        said = { kind: 'bedtime', ...messages.bedtimeWarning(f.at!, s.heater), at: t }
        beat(
          'warning',
          t < bedtime ? tr(`Bedtime warning: poisonous by ${clockEn(f.at!)}`, `सोने से पहले चेतावनी: ${clockEn(f.at!)} तक ज़हरीली`) : tr(`Warning: poisonous by ${clockEn(f.at!)}`, `चेतावनी: ${clockEn(f.at!)} तक ज़हरीली`),
          tr('Said in Hindi on the room phone, before anyone sleeps, with what to change.', 'किसी के सोने से पहले कमरे के फ़ोन पर हिन्दी में कहा गया, साथ में क्या बदलना है।'),
          'EventBridge → Step Functions → Polly',
          'warn',
          4800,
          said,
        )
        telegram = {
          kind: 'heads-up',
          hi: `🌙 ${s.person}: आज रात कमरे की हवा लगभग ${clockHi(f.at!)} तक ख़तरनाक हो सकती है। हमने उन्हें खिड़की खोलने को कह दिया है।`,
          en: `Heads-up: tonight ${s.person}'s room could turn dangerous by about ${clockEn(f.at!)}. We have asked them to open the window.`,
          at: t,
        }
        beat('heads-up', tr(`${s.family ?? 'The family'} gets a heads-up`, `${s.family ?? 'परिवार'} को पहले से सूचना`), tr('A quiet Telegram message, so someone can call before bed.', 'टेलीग्राम पर एक शांत संदेश, ताकि सोने से पहले कोई फ़ोन कर सके।'), 'Telegram', 'muted', 2200)
        if (s.heedAfter !== undefined && s.heed) pending.push({ at: t + s.heedAfter * MIN, change: s.heed, text: s.heedText ?? tr('Something changed in the room', 'कमरे में कुछ बदला') })
      }
      if (epWarned && !epSafe && !incident && calm >= 6 && safeAfterWarning(f, cloud.filter((p) => p.t > t - 40 * MIN))) {
        epSafe = t
        safeAt ??= t
        said = { kind: 'safe', ...messages.safeTonight(), at: t }
        beat(
          'safe',
          tr('Now safe till morning', 'अब सुबह तक सुरक्षित'),
          tr(`Six calm forecasts in a row and the air settles at about ${Math.round(f.settle ?? 0)}. The room phone says so, and goodnight.`, `लगातार छह शांत पूर्वानुमान, और हवा लगभग ${Math.round(f.settle ?? 0)} पर थमती है। कमरे का फ़ोन यही कहता है, और शुभ रात्रि।`),
          'Step Functions → Polly',
          'good',
          3800,
          said,
        )
      }
      if (f.status === 'danger-now' && !incident) {
        incident = true
        alarmAt = t
        chain.room = 'running'
        stage = { key: 'room', since: t }
        said = { kind: 'alarm', ...messages.alarm(s.heater), at: t }
        beat(
          'alarm',
          tr('The air crosses the danger line', 'हवा ख़तरे की रेखा पार करती है'),
          tr('One AirDangerous event starts the night alert chain. The room phone sounds a siren and speaks.', 'एक AirDangerous इवेंट रात की अलर्ट कड़ी शुरू करता है। कमरे का फ़ोन सायरन बजाता है और बोलता है।'),
          'EventBridge → Step Functions',
          'bad',
          4400,
          said,
        )
        if (s.hasFan) {
          chainFan = true
          beat('fan', tr('Exhaust fan switched on', 'एग्ज़ॉस्ट फ़ैन चालू'), tr('A command goes back down to the box over IoT Core and the relay closes.', 'IoT Core से बॉक्स तक आदेश जाता है और रिले चालू हो जाता है।'), tr('IoT Core → room box', 'IoT Core → कमरे का बॉक्स'), 'warn', 2200)
        }
      }
    } else if (!online) f = undefined

    // the alert chain, step by step, with the waits the workflow uses
    if (stage && online) {
      if (v < 50) clearSince ??= t
      else clearSince = undefined
      const clear = clearSince !== undefined && t - clearSince >= 2 * MIN
      const into = (t - stage.since) / MIN
      const answer = (who: string, step: ChainKey) => {
        chain[step] = 'answered'
        answeredBy = who
        answeredAt = t
        stage = { key: 'watch', since: t }
        beat(
          'answer',
          tr(`${who} answered`, `${who} ने जवाब दिया`),
          tr('One tap sends the task token back to Step Functions, so nobody further is woken. The workflow keeps watching the air.', 'एक टैप से टास्क टोकन Step Functions को लौट जाता है, इसलिए आगे किसी को नहीं जगाया जाता। हवा पर नज़र बनी रहती है।'),
          step === 'room' ? tr('Room phone → Step Functions', 'कमरे का फ़ोन → Step Functions') : 'Telegram → Step Functions',
          'good',
          3400,
        )
        if (s.afterAnswer) pending.push({ at: t + s.afterAnswer.after * MIN, change: s.afterAnswer.change, text: s.afterAnswer.text })
      }
      const close = () => {
        chain.clear = 'done'
        clearAt = t
        chainFan = false
        stage = undefined
        incident = false
        epWarned = undefined
        epSafe = undefined
        said = { kind: 'all-clear', ...messages.allClear(s.person), at: t }
        telegram = said
        beat(
          'clear',
          tr('Air clean: the alert closes itself', 'हवा साफ़: अलर्ट अपने-आप बंद'),
          tr('Clear for two minutes. Everyone who was told hears the all-clear, and the fan goes off.', 'दो मिनट तक साफ़। जिन्हें बताया गया था, उन सबको "सब ठीक" का संदेश जाता है, और पंखा बंद हो जाता है।'),
          'Step Functions → Polly · Telegram',
          'good',
          3600,
          said,
        )
      }
      const next = (key: ChainKey, msg: Said, title: string, text: string) => {
        stage = { key, since: t }
        chain[key] = 'running'
        telegram = msg
        beat(key as BeatKind, title, text, 'Telegram', 'bad', 3400, msg)
      }
      const familyMsg = { kind: 'family' as const, ...messages.family(s.person), at: t }
      const neighbourMsg = { kind: 'neighbour' as const, ...messages.neighbour(s.person), at: t }
      if (stage.key === 'room') {
        if (s.roomAnswers !== undefined && into >= s.roomAnswers) answer(s.person, 'room')
        else if (into >= 1) {
          chain.room = 'done'
          if (clear) close()
          else
            next(
              'family',
              familyMsg,
              tr(`${s.family ?? 'The family'}: a Hindi voice note`, `${s.family ?? 'परिवार'}: हिन्दी में वॉइस नोट`),
              tr('Nobody in the room answered for a minute. The family has two minutes to tap "I am on it".', 'कमरे से एक मिनट तक किसी ने जवाब नहीं दिया। परिवार के पास "मैं संभाल रहा हूँ" दबाने के लिए दो मिनट हैं।'),
            )
        }
      } else if (stage.key === 'family') {
        if (s.familyAnswers !== undefined && into >= s.familyAnswers) answer(s.family ?? tr('The family', 'परिवार'), 'family')
        else if (into >= 2) {
          chain.family = 'done'
          if (clear) close()
          else
            next(
              'neighbour',
              neighbourMsg,
              tr(`${s.neighbour ?? 'The neighbour'}: please knock`, `${s.neighbour ?? 'पड़ोसी'}: दरवाज़ा खटखटाइए`),
              tr('No answer from the family in two minutes. The neighbour next door has three.', 'दो मिनट में परिवार से जवाब नहीं आया। बगल वाले पड़ोसी के पास तीन मिनट हैं।'),
            )
        }
      } else if (stage.key === 'neighbour') {
        if (s.neighbourAnswers !== undefined && into >= s.neighbourAnswers) answer(s.neighbour ?? tr('The neighbour', 'पड़ोसी'), 'neighbour')
        else if (into >= 3) {
          chain.neighbour = 'done'
          chain.everyone = 'done'
          stage = { key: 'watch', since: t }
          telegram = familyMsg
          beat(
            'everyone',
            tr('Everyone told together', 'सबको एक साथ बताया गया'),
            tr('Nobody answered in time, so everyone linked to the room hears it at once. The chain keeps watching.', 'समय पर किसी ने जवाब नहीं दिया, इसलिए कमरे से जुड़े सब लोगों को एक साथ ख़बर जाती है। नज़र बनी रहती है।'),
            'Telegram',
            'bad',
            3200,
            familyMsg,
          )
        }
      } else if (clear) close()
    }

    if (t >= bedtime && t < bedtime + MIN && !s.unwatched)
      beat(
        'bed',
        tr('Lights off', 'बत्ती बंद'),
        epWarned && !epSafe && !incident
          ? tr('Everyone is asleep. The warning was said; whether anyone acted on it decides the rest of the night.', 'सब सो गए। चेतावनी दी जा चुकी है; किसी ने उस पर कुछ किया या नहीं, इसी से बाक़ी रात तय होगी।')
          : tr('Everyone is asleep.', 'सब सो गए।'),
        tr('In the room', 'कमरे में'),
        'muted',
        1800,
      )

    frames.push({
      t,
      v,
      pm25: r.pm25,
      gas: r.gas,
      air: r.air,
      temp: r.temp,
      rh: r.rh,
      f,
      c: { ...c, fan: fanOn },
      online,
      alarm: chain.room === 'running' || stage?.key === 'family' || stage?.key === 'neighbour' || (stage?.key === 'watch' && !answeredBy),
      local: local && !s.unwatched,
      chain: { ...chain },
      said,
      telegram,
    })
  }

  const run: NightRun = { setup: s, frames, beats, start, end, crossAt, peak, minutesAbove, warnedAt, warnedFor, window, safeAt, alarmAt, answeredBy, answeredAt, clearAt, fanMinutes, local: { times: localTimes, fanMinutes: localFanMinutes }, actions }
  if (!s.unwatched)
    beats.push({
      i: frames.length - 1,
      t: end,
      kind: 'morning',
      title: tr('7 AM. Everyone is up.', 'सुबह 7 बजे। सब जाग गए।'),
      text: summary(run),
      service: tr('Morning report', 'सुबह की रिपोर्ट'),
      tone: 'good',
      hold: 3000,
    })
  return run
}

/** The night in one sentence, for the morning report and the last beat. */
export function summary(r: NightRun): string {
  const off = r.setup.offline
  if (off && r.local.times)
    return tr(
      `No internet from ${clock(r.start + off[0] * MIN)} to ${clock(r.start + off[1] * MIN)}. The box crossed its own line ${r.local.times === 1 ? 'once' : `${r.local.times} times`}${r.setup.hasFan ? ` and ran the fan for ${r.local.fanMinutes} minutes by itself` : ''}, so the air never stayed above the danger line.`,
      `${clock(r.start + off[0] * MIN)} से ${clock(r.start + off[1] * MIN)} तक इंटरनेट नहीं था। बॉक्स ने अपनी रेखा ${r.local.times === 1 ? 'एक बार' : `${r.local.times} बार`} पार होते देखी${r.setup.hasFan ? ` और ${r.local.fanMinutes} मिनट ख़ुद पंखा चलाया` : ''}, इसलिए हवा ख़तरे की रेखा के ऊपर टिकी नहीं रही।`,
    )
  if (r.alarmAt && r.clearAt) {
    const mins = Math.max(1, Math.round(((r.answeredAt ?? r.alarmAt) - r.alarmAt) / MIN))
    return tr(
      `The air crossed the line at ${clock(r.alarmAt)}. ${r.answeredBy ? `${r.answeredBy} answered ${mins} min after the alarm` : 'Nobody answered'}, and the room was clean again by ${clock(r.clearAt)}.`,
      `हवा ने ${clock(r.alarmAt)} पर रेखा पार की। ${r.answeredBy ? `अलार्म के ${mins} मिनट बाद ${r.answeredBy} ने जवाब दिया` : 'किसी ने जवाब नहीं दिया'}, और ${clock(r.clearAt)} तक कमरा फिर साफ़ हो गया।`,
    )
  }
  if (r.warnedAt && r.safeAt)
    return tr(
      `Warned at ${clock(r.warnedAt)} that the air would turn poisonous by ${clockEn(r.warnedFor!)}. ${r.actions[0]?.text ?? 'Something changed'}, and it stayed safe all night.`,
      `${clock(r.warnedAt)} पर चेतावनी दी गई कि ${clockEn(r.warnedFor!)} तक हवा ज़हरीली हो जाएगी। ${r.actions[0]?.text ?? 'कुछ बदला गया'}, और पूरी रात कमरा सुरक्षित रहा।`,
    )
  if (r.peak < 100 && !r.warnedAt)
    return tr(`The air peaked at ${Math.round(r.peak)}, under the danger line. Nothing needed saying, so nobody was disturbed.`, `हवा ज़्यादा से ज़्यादा ${Math.round(r.peak)} तक गई, ख़तरे की रेखा से नीचे। कुछ कहने की ज़रूरत नहीं पड़ी, इसलिए किसी को परेशान नहीं किया गया।`)
  return tr(`The air peaked at ${Math.round(r.peak)} and spent ${r.minutesAbove} minutes above the danger line.`, `हवा ${Math.round(r.peak)} तक गई और ${r.minutesAbove} मिनट ख़तरे की रेखा के ऊपर रही।`)
}

export interface Scenario {
  id: string
  name: string
  hi: string
  blurb: string
  setup: Setup
}

/** The four nights, named in the language chosen when they are read. */
export const scenarios = (): Scenario[] => [
  {
    id: 'ignored',
    name: tr('Warning ignored', 'चेतावनी अनसुनी'),
    hi: 'चेतावनी अनसुनी',
    blurb: tr('The bedtime warning is said, nobody acts, and the alert chain has to wake the room.', 'सोने से पहले चेतावनी दी जाती है, कोई कुछ नहीं करता, और अलर्ट की कड़ी को कमरा जगाना पड़ता है।'),
    setup: {
      id: 'ignored',
      person: tr('Sunita ji', 'सुनीता जी'),
      heater: 'gas-heater',
      size: 1,
      window: 'closed',
      door: 'closed',
      fan: false,
      sleepers: 3,
      on: 21,
      hours: null,
      hasFan: false,
      learned: true,
      family: tr('Priya (daughter, Bengaluru)', 'प्रिया (बेटी, बेंगलुरु)'),
      neighbour: tr('Ramesh ji (next door)', 'रमेश जी (बगल वाले)'),
      neighbourAnswers: 2,
      afterAnswer: { after: 2, change: { window: 'open', door: 'ajar', heater: 'off' }, text: tr('Window and door opened, heater off', 'खिड़की और दरवाज़ा खोले, हीटर बंद') },
    },
  },
  {
    id: 'heeded',
    name: tr('Warning heard', 'चेतावनी सुनी'),
    hi: 'चेतावनी सुनी',
    blurb: tr('The voice says it at bedtime, someone opens the window a crack, and the night stays safe.', 'सोने से पहले आवाज़ चेतावनी देती है, कोई खिड़की थोड़ी खोल देता है, और रात सुरक्षित रहती है।'),
    setup: {
      id: 'heeded',
      person: tr('Sunita ji', 'सुनीता जी'),
      heater: 'gas-heater',
      size: 1,
      window: 'closed',
      door: 'closed',
      fan: false,
      sleepers: 3,
      on: 21,
      hours: null,
      hasFan: false,
      learned: true,
      family: tr('Priya (daughter, Bengaluru)', 'प्रिया (बेटी, बेंगलुरु)'),
      heedAfter: 6,
      heed: { window: 'crack' },
      heedText: tr('Window opened a crack', 'खिड़की थोड़ी खोली गई'),
    },
  },
  {
    id: 'offline',
    name: tr('Wi-Fi drops', 'इंटरनेट बंद'),
    hi: 'इंटरनेट बंद',
    blurb: tr('A coal angithi and no internet from 9:10 PM until morning. The box has to protect the room on its own.', 'कोयले की अंगीठी, और रात 9:10 से सुबह तक इंटरनेट नहीं। बॉक्स को अकेले कमरे को बचाना है।'),
    setup: {
      id: 'offline',
      person: tr('Dadi', 'दादी'),
      heater: 'angithi',
      size: 1,
      window: 'closed',
      door: 'closed',
      fan: false,
      sleepers: 2,
      on: 21,
      hasFan: true,
      learned: true,
      family: tr('Rahul (grandson, Delhi)', 'राहुल (पोता, दिल्ली)'),
      hours: 8,
      offline: [10, 560],
    },
  },
  {
    id: 'safe',
    name: tr('A safe room', 'सुरक्षित कमरा'),
    hi: 'सुरक्षित कमरा',
    blurb: tr('A bigger room, the door ajar, the heater off at 11 PM. Subah Tak stays quiet.', 'बड़ा कमरा, दरवाज़ा थोड़ा खुला, रात 11 बजे हीटर बंद। सुबह तक चुप रहता है।'),
    setup: {
      id: 'safe',
      person: tr('Sharma ji', 'शर्मा जी'),
      heater: 'gas-heater',
      size: 1.44,
      window: 'closed',
      door: 'ajar',
      fan: false,
      sleepers: 2,
      on: 21,
      hours: 2,
      hasFan: false,
      learned: true,
    },
  },
]

/** A short, stable name for a sentence, so its recorded voice can be found: FNV-1a over the text. */
export function clipOf(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}
