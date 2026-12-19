// One whole night, played in the browser with the code the cloud runs: the room model (core/room.ts) makes the
// readings, the Smoke-Gas Index scores them, the forecast engine fits each minute, and the same rules as the ingest
// Lambda decide when to warn, when to call the room safe and when to start the alert chain. The chain then steps
// through the room, the family, the neighbour and everyone with the waits the Step Functions workflow uses.
// Nothing here is drawn by hand: change the setup and the night, its times and its words change with it.
import { DEFAULT_BASELINE, RoomSim, airChanges, clockEn, clockHi, forecast, messages, smokeGasIndex, type Forecast, type Heater, type RoomControls } from '../../core/src/index.ts'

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
        `${s.heater === 'angithi' ? 'Angithi lit' : 'Gas heater on'}, room shut`,
        `${s.sleepers} people, a ${s.size > 1.8 ? 'large' : s.size > 1.2 ? 'medium' : 'small'} room, window ${s.window === 'closed' ? 'shut' : s.window === 'crack' ? 'a little open' : 'open'}, door ${s.door === 'closed' ? 'shut' : 'ajar'}. The box reads the air every 2 seconds.`,
        'Room box → IoT Core',
        'muted',
        2600,
      )

    // what people do, when they do it
    for (const p of pending.filter((x) => x.at <= t)) {
      c = { ...c, ...p.change }
      actions.push({ t, text: p.text })
      beat('action', p.text, 'The box sees the air change within a minute; the forecast follows.', 'In the room', 'good', 2600)
    }
    pending.splice(0, pending.length, ...pending.filter((x) => x.at > t))
    if (t >= off && !heaterOff && c.heater !== 'off') {
      heaterOff = true
      c = { ...c, heater: 'off' }
      actions.push({ t, text: 'Heater switched off' })
      beat('action', `Heater off after ${s.hours} h`, 'The source stops; the room slowly breathes it out.', 'In the room', 'muted', 1800)
    }

    const online = !s.offline || m < s.offline[0] || m >= s.offline[1]
    if (!online && wasOnline) beat('offline', 'Wi-Fi drops', 'Nothing reaches the cloud now. The box keeps reading and keeps its own danger line.', 'Room box, alone', 'warn', 2800)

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
          beat('local', s.hasFan ? 'The box switches the fan on by itself' : 'The box shows KHATRA on its screen', s.hasFan ? 'Its own danger line is crossed and no command can arrive, so the relay closes anyway.' : 'No fan is fitted, so all it can do offline is warn on the LCD.', 'Room box, alone', 'bad', 3200)
      } else if (local && v < 50) {
        localClear ??= t
        if (t - localClear > 2 * MIN) local = false
      } else localClear = undefined
    }

    if (online && !wasOnline)
      beat(
        'online',
        'Wi-Fi is back',
        localTimes ? `The cloud catches up. While offline the box crossed its line ${localTimes === 1 ? 'once' : `${localTimes} times`}${s.hasFan ? ` and ran the fan for ${localFanMinutes} minutes on its own` : ''}.` : 'The cloud catches up with the room.',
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
            'First forecast: safe till morning',
            `The curve settles at about ${Math.round(f.settle ?? 0)}, under the line of 100. Nothing needs saying, so nobody is disturbed.`,
            'Lambda · forecast',
            'ok',
            3400,
          )
        else
          beat(
            'forecast',
            `First forecast: crosses about ${clockEn(f.at!)}`,
            `${Math.round((t - start) / MIN)} minutes of readings fitted to C(t) = A + B·e^(−kt). It waits for four forecasts in a row to agree before it speaks.`,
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
        beat('warning', `${t < bedtime ? 'Bedtime warning' : 'Warning'}: poisonous by ${clockEn(f.at!)}`, 'Said in Hindi on the room phone, before anyone sleeps, with what to change.', 'EventBridge → Step Functions → Polly', 'warn', 4800, said)
        telegram = {
          kind: 'heads-up',
          hi: `🌙 ${s.person}: आज रात कमरे की हवा लगभग ${clockHi(f.at!)} तक ख़तरनाक हो सकती है। हमने उन्हें खिड़की खोलने को कह दिया है।`,
          en: `Heads-up: tonight ${s.person}'s room could turn dangerous by about ${clockEn(f.at!)}. We have asked them to open the window.`,
          at: t,
        }
        beat('heads-up', `${s.family ?? 'The family'} gets a heads-up`, 'A quiet Telegram message, so someone can call before bed.', 'Telegram', 'muted', 2200)
        if (s.heedAfter !== undefined && s.heed) pending.push({ at: t + s.heedAfter * MIN, change: s.heed, text: s.heedText ?? 'Something changed in the room' })
      }
      if (epWarned && !epSafe && !incident && calm >= 6 && (f.settle ?? 0) < 85) {
        epSafe = t
        safeAt ??= t
        said = { kind: 'safe', ...messages.safeTonight(), at: t }
        beat('safe', 'Now safe till morning', `Six calm forecasts in a row and the air settles at about ${Math.round(f.settle ?? 0)}. The room phone says so, and goodnight.`, 'Step Functions → Polly', 'good', 3800, said)
      }
      if (f.status === 'danger-now' && !incident) {
        incident = true
        alarmAt = t
        chain.room = 'running'
        stage = { key: 'room', since: t }
        said = { kind: 'alarm', ...messages.alarm(s.heater), at: t }
        beat('alarm', 'The air crosses the danger line', 'One AirDangerous event starts the night alert chain. The room phone sounds a siren and speaks.', 'EventBridge → Step Functions', 'bad', 4400, said)
        if (s.hasFan) {
          chainFan = true
          beat('fan', 'Exhaust fan switched on', 'A command goes back down to the box over IoT Core and the relay closes.', 'IoT Core → room box', 'warn', 2200)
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
        beat('answer', `${who} answered`, 'One tap sends the task token back to Step Functions, so nobody further is woken. The workflow keeps watching the air.', step === 'room' ? 'Room phone → Step Functions' : 'Telegram → Step Functions', 'good', 3400)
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
        beat('clear', 'Air clean: the alert closes itself', 'Clear for two minutes. Everyone who was told hears the all-clear, and the fan goes off.', 'Step Functions → Polly · Telegram', 'good', 3600, said)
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
          else next('family', familyMsg, `${s.family ?? 'The family'}: a Hindi voice note`, 'Nobody in the room answered for a minute. The family has two minutes to tap "I am on it".')
        }
      } else if (stage.key === 'family') {
        if (s.familyAnswers !== undefined && into >= s.familyAnswers) answer(s.family ?? 'The family', 'family')
        else if (into >= 2) {
          chain.family = 'done'
          if (clear) close()
          else next('neighbour', neighbourMsg, `${s.neighbour ?? 'The neighbour'}: please knock`, 'No answer from the family in two minutes. The neighbour next door has three.')
        }
      } else if (stage.key === 'neighbour') {
        if (s.neighbourAnswers !== undefined && into >= s.neighbourAnswers) answer(s.neighbour ?? 'The neighbour', 'neighbour')
        else if (into >= 3) {
          chain.neighbour = 'done'
          chain.everyone = 'done'
          stage = { key: 'watch', since: t }
          telegram = familyMsg
          beat('everyone', 'Everyone told together', 'Nobody answered in time, so everyone linked to the room hears it at once. The chain keeps watching.', 'Telegram', 'bad', 3200, familyMsg)
        }
      } else if (clear) close()
    }

    if (t >= bedtime && t < bedtime + MIN && !s.unwatched)
      beat('bed', 'Lights off', epWarned && !epSafe && !incident ? 'Everyone is asleep. The warning was said; whether anyone acted on it decides the rest of the night.' : 'Everyone is asleep.', 'In the room', 'muted', 1800)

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
      title: '7 AM. Everyone is up.',
      text: summary(run),
      service: 'Morning report',
      tone: 'good',
      hold: 3000,
    })
  return run
}

/** The night in one sentence, for the morning report and the last beat. */
export function summary(r: NightRun): string {
  const off = r.setup.offline
  if (off && r.local.times)
    return `No internet from ${clock(r.start + off[0] * MIN)} to ${clock(r.start + off[1] * MIN)}. The box crossed its own line ${r.local.times === 1 ? 'once' : `${r.local.times} times`}${r.setup.hasFan ? ` and ran the fan for ${r.local.fanMinutes} minutes by itself` : ''}, so the air never stayed above the danger line.`
  if (r.alarmAt && r.clearAt)
    return `The air crossed the line at ${clock(r.alarmAt)}. ${r.answeredBy ? `${r.answeredBy} answered ${Math.max(1, Math.round(((r.answeredAt ?? r.alarmAt) - r.alarmAt) / MIN))} min after the alarm` : 'Nobody answered'}, and the room was clean again by ${clock(r.clearAt)}.`
  if (r.warnedAt && r.safeAt) return `Warned at ${clock(r.warnedAt)} that the air would turn poisonous by ${clockEn(r.warnedFor!)}. ${r.actions[0]?.text ?? 'Something changed'}, and it stayed safe all night.`
  if (r.peak < 100 && !r.warnedAt) return `The air peaked at ${Math.round(r.peak)}, under the danger line. Nothing needed saying, so nobody was disturbed.`
  return `The air peaked at ${Math.round(r.peak)} and spent ${r.minutesAbove} minutes above the danger line.`
}

export interface Scenario {
  id: string
  name: string
  hi: string
  blurb: string
  setup: Setup
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'ignored',
    name: 'Warning ignored',
    hi: 'चेतावनी अनसुनी',
    blurb: 'The bedtime warning is said, nobody acts, and the alert chain has to wake the room.',
    setup: {
      id: 'ignored',
      person: 'Sunita ji',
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
      family: 'Priya (daughter, Bengaluru)',
      neighbour: 'Ramesh ji (next door)',
      neighbourAnswers: 2,
      afterAnswer: { after: 2, change: { window: 'open', door: 'ajar', heater: 'off' }, text: 'Window and door opened, heater off' },
    },
  },
  {
    id: 'heeded',
    name: 'Warning heard',
    hi: 'चेतावनी सुनी',
    blurb: 'The voice says it at bedtime, someone opens the window a crack, and the night stays safe.',
    setup: {
      id: 'heeded',
      person: 'Sunita ji',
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
      family: 'Priya (daughter, Bengaluru)',
      heedAfter: 6,
      heed: { window: 'crack' },
      heedText: 'Window opened a crack',
    },
  },
  {
    id: 'offline',
    name: 'Wi-Fi drops',
    hi: 'इंटरनेट बंद',
    blurb: 'A coal angithi and no internet from 9:10 PM until morning. The box has to protect the room on its own.',
    setup: {
      id: 'offline',
      person: 'Dadi',
      heater: 'angithi',
      size: 1,
      window: 'closed',
      door: 'closed',
      fan: false,
      sleepers: 2,
      on: 21,
      hasFan: true,
      learned: true,
      family: 'Rahul (grandson, Delhi)',
      hours: 8,
      offline: [10, 560],
    },
  },
  {
    id: 'safe',
    name: 'A safe room',
    hi: 'सुरक्षित कमरा',
    blurb: 'A bigger room, the door ajar, the heater off at 11 PM. Subah Tak stays quiet.',
    setup: {
      id: 'safe',
      person: 'Sharma ji',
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
