import { LINES, mqRise } from './risk.ts'

/**
 * The box's own link to AWS IoT Core: the same rules for the ESP8266 firmware (firmware/subah_tak_wifi), the
 * virtual box (scripts/virtual-box.mjs) and the cloud. The topics a box may use and its least-privilege policy,
 * the serial line the Mega prints, the commands it takes back, what goes in its thing's shadow, and its jobs.
 * The Mega itself is here too (MegaBox), line for line as firmware/subah_tak_box, so a box with no hardware
 * behaves as the real one would.
 */

/** The IoT thing of a room's box. The box connects with it as its MQTT client id. */
export const thingName = (roomId: string) => `subahtak-${roomId}`

/** What the cloud wants the box to hold, or what the box says it holds. */
export interface BoxState {
  /** The cloud's own fan request. The box also runs the fan by itself on its own lines. */
  fan?: boolean
  /** The screen's second line: plain characters, at most 16. */
  screen?: string
  /** The room's oxygen line in exhaust units: the fan goes on at `on`, and off once under `off` for two minutes. */
  oxygen?: { on: number; off: number }
  /** The box's own danger line on the Smoke-Gas Index: 100, or 80 where someone more vulnerable sleeps. */
  line?: 80 | 100
}

/** What the box reports besides: how often it sends a reading over Wi-Fi, how it is connected, its firmware. */
export interface BoxReported extends BoxState {
  interval?: number
  link?: 'wifi' | 'virtual'
  firmware?: string
}

/** The screen's second line for each thing the cloud says in the room. The LCD has no Devanagari: short Hinglish. */
export const SCREEN_LINES: Record<string, string> = { bedtime: 'KHIDKI KHOLIYE', alarm: 'UTHIYE! KHATRA', 'all-clear': 'HAWA SAAF HAI', safe: 'AAJ RAAT SAFE' }

/** Seconds between readings sent over Wi-Fi. The Mega reads every 2 s; by default every reading goes. */
export const INTERVAL = { min: 2, max: 300, standard: 2 }

const record = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {})
const finite = (x: unknown) => (typeof x === 'number' || (typeof x === 'string' && x.trim() !== '')) && Number.isFinite(Number(x))

/** A line the 16×2 LCD can show: printable ASCII, 16 characters at most. */
export const screenText = (s: string) =>
  s
    .replace(/[^\x20-\x7e]/g, '')
    .trim()
    .slice(0, 16)
    .trim()

/** Only the fields a box understands, each checked: from a shadow's desired state, a delta, or anything else. */
export function boxState(x: unknown): BoxState {
  const o = record(x)
  const out: BoxState = {}
  if (typeof o.fan === 'boolean') out.fan = o.fan
  if (typeof o.screen === 'string' && screenText(o.screen)) out.screen = screenText(o.screen)
  const ox = record(o.oxygen)
  if (finite(ox.on) && Number(ox.on) > 0) {
    const on = Math.round(Number(ox.on))
    // as the firmware: without a second number, the fan goes off under half the line
    const off = finite(ox.off) ? Math.min(on, Math.max(0, Math.round(Number(ox.off)))) : Math.round(on / 2)
    out.oxygen = { on, off }
  }
  if (o.line === 80 || o.line === 100) out.line = o.line
  return out
}

/** A command the cloud publishes on subahtak/<room>/command, as the state it asks for (the bridge reads the same). */
export function stateFromCommand(msg: unknown): BoxState {
  const m = record(msg)
  if (m.type === 'fan') return { fan: Boolean(m.on) }
  if (m.type === 'say' && typeof m.kind === 'string' && SCREEN_LINES[m.kind]) return { screen: SCREEN_LINES[m.kind] }
  if (m.type === 'oxygen-line') return boxState({ oxygen: { on: m.on, off: m.off } })
  return {}
}

/** The serial commands that put a state on the Mega: F1 / F0, L<text>, O<on>,<off>, D<line>. */
export function serialLines(s: BoxState): string[] {
  const out: string[] = []
  if (s.fan !== undefined) out.push(s.fan ? 'F1' : 'F0')
  if (s.screen) out.push(`L${s.screen}`)
  if (s.oxygen) out.push(`O${s.oxygen.on},${s.oxygen.off}`)
  if (s.line) out.push(`D${s.line}`)
  return out
}

/** The update the cloud sends to a thing's classic shadow: only what it wants changed. Undefined if nothing valid. */
export function shadowDesired(s: BoxState): { state: { desired: BoxState } } | undefined {
  const desired = boxState(s)
  return Object.keys(desired).length ? { state: { desired } } : undefined
}

/** The update a box sends once it has applied something. */
export function shadowReported(s: BoxReported): { state: { reported: BoxReported } } {
  const reported: BoxReported = boxState(s)
  if (finite(s.interval)) reported.interval = clampInterval(Number(s.interval))
  if (s.link === 'wifi' || s.link === 'virtual') reported.link = s.link
  if (typeof s.firmware === 'string') reported.firmware = s.firmware.slice(0, 40)
  return { state: { reported } }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** A shadow, as a page shows it: what the cloud wants, what the box holds, what is still on its way, and when. */
export interface BoxShadowView {
  thing: string
  desired: BoxState
  reported: BoxReported
  /** Fields the cloud wants that the box has not reported yet. */
  pending: (keyof BoxState)[]
  version?: number
  /** Epoch ms of the latest desired and reported change. */
  desiredAt?: number
  reportedAt?: number
}

/** The latest timestamp anywhere under a shadow's metadata branch, in ms. */
function latest(meta: unknown): number | undefined {
  const m = record(meta)
  let best: number | undefined
  if (finite(m.timestamp)) best = Number(m.timestamp) * 1000
  for (const [k, v] of Object.entries(m)) {
    if (k === 'timestamp') continue
    const t = latest(v)
    if (t !== undefined && (best === undefined || t > best)) best = t
  }
  return best
}

export function shadowView(thing: string, doc: unknown): BoxShadowView {
  const d = record(doc)
  const state = record(d.state)
  const meta = record(d.metadata)
  const desired = boxState(state.desired)
  const reported = shadowReported(record(state.reported) as BoxReported).state.reported
  const pending = (Object.keys(desired) as (keyof BoxState)[]).filter((k) => !same(desired[k], reported[k]))
  return { thing, desired, reported, pending, version: finite(d.version) ? Number(d.version) : undefined, desiredAt: latest(meta.desired), reportedAt: latest(meta.reported) }
}

// ── jobs ──

/** A job a box takes: set its own danger line, or how often it sends a reading over Wi-Fi. */
export type BoxJob = { operation: 'set-line'; line: 80 | 100 } | { operation: 'set-interval'; seconds: number }

const clampInterval = (s: number) => Math.min(INTERVAL.max, Math.max(INTERVAL.min, Math.round(s)))

/** A job document, checked. Undefined when the box should reject it. */
export function boxJob(doc: unknown): BoxJob | undefined {
  const d = record(doc)
  if (d.operation === 'set-line' && (d.line === 80 || d.line === 100)) return { operation: 'set-line', line: d.line }
  if (d.operation === 'set-interval' && finite(d.seconds) && Number(d.seconds) >= INTERVAL.min && Number(d.seconds) <= INTERVAL.max) return { operation: 'set-interval', seconds: clampInterval(Number(d.seconds)) }
  return undefined
}

// ── topics and the policy ──

/** Every topic one box uses. Room and thing are its own; nothing here reaches another room. */
export function boxTopics(thing: string, room: string) {
  const shadow = `$aws/things/${thing}/shadow`
  const jobs = `$aws/things/${thing}/jobs`
  return {
    telemetry: `subahtak/${room}/telemetry`,
    command: `subahtak/${room}/command`,
    shadowGet: `${shadow}/get`,
    shadowGetAccepted: `${shadow}/get/accepted`,
    shadowUpdate: `${shadow}/update`,
    shadowDelta: `${shadow}/update/delta`,
    jobsNotifyNext: `${jobs}/notify-next`,
    jobsStartNext: `${jobs}/start-next`,
    jobsStartNextAccepted: `${jobs}/start-next/accepted`,
    jobUpdate: (jobId: string) => `${jobs}/${jobId}/update`,
  }
}

/** What a box publishes to, and what it subscribes to. `jobId` is a job's id, or `*` in the policy. */
export function boxTopicLists(thing: string, room: string, jobId = '*') {
  const t = boxTopics(thing, room)
  return {
    publish: [t.telemetry, t.shadowGet, t.shadowUpdate, t.jobsStartNext, t.jobUpdate(jobId)],
    subscribe: [t.command, t.shadowGetAccepted, t.shadowDelta, t.jobsNotifyNext, t.jobsStartNextAccepted],
  }
}

/** IoT policy variables: the thing the connecting certificate is attached to, and its `room` attribute. */
export const THING_VAR = '${iot:Connection.Thing.ThingName}'
export const ROOM_VAR = '${iot:Connection.Thing.Attributes[room]}'

/**
 * One policy for every box, least privilege through policy variables: a certificate connects only as the thing
 * it is attached to (client id = thing name), publishes only its own room's readings, and hears only its own
 * room's commands, its own shadow and its own jobs. `arn` is arn:aws:iot:<region>:<account>.
 */
export function boxPolicy(arn: string) {
  const { publish, subscribe } = boxTopicLists(THING_VAR, ROOM_VAR)
  return {
    Version: '2012-10-17',
    Statement: [
      { Effect: 'Allow', Action: 'iot:Connect', Resource: `${arn}:client/${THING_VAR}`, Condition: { Bool: { 'iot:Connection.Thing.IsAttached': 'true' } } },
      { Effect: 'Allow', Action: 'iot:Publish', Resource: publish.map((x) => `${arn}:topic/${x}`) },
      { Effect: 'Allow', Action: 'iot:Subscribe', Resource: subscribe.map((x) => `${arn}:topicfilter/${x}`) },
      { Effect: 'Allow', Action: 'iot:Receive', Resource: subscribe.map((x) => `${arn}:topic/${x}`) },
    ],
  }
}

// ── the Mega's serial line ──

/** What goes to subahtak/<room>/telemetry, the same fields the laptop bridge sends. */
export interface Telemetry {
  t: number
  pm25: number
  pm10: number
  pm1: number
  gas: number
  air: number
  temp: number
  rh: number
  fan: boolean
  localDanger: boolean
  oxyDanger: boolean
}

/** What the Mega says it holds, from the same line: for spotting a Mega that restarted and lost its lines. */
export interface MegaHolds {
  fan: boolean
  localDanger: boolean
  oxyDanger: boolean
  oxyLine: number
  /** Firmware that keeps the danger line prints it; older firmware does not. */
  line?: number
}

export type MegaParsed = { kind: 'reading'; reading: Omit<Telemetry, 't'>; holds: MegaHolds } | { kind: 'warming' } | { kind: 'sensor-fault' }

/** One line from the Mega, read the way the bridge reads it. Undefined for boot text or half a line. */
export function parseMegaLine(raw: string): MegaParsed | undefined {
  let j: Record<string, unknown>
  try {
    j = record(JSON.parse(raw))
  } catch {
    return undefined
  }
  const n = (k: string) => Number(j[k])
  if (!['pm25', 'gas', 'air', 'temp', 'rh', 'warm'].every((k) => finite(j[k]))) return undefined
  if (!n('warm')) return { kind: 'warming' } // MQ heaters still warming up
  if (n('temp') === -99 || n('rh') === -1) return { kind: 'sensor-fault' } // the DHT read failed this time
  const flag = (k: string) => Boolean(n(k))
  const reading = {
    pm25: n('pm25'),
    pm10: finite(j.pm10) ? n('pm10') : 0,
    pm1: finite(j.pm1) ? n('pm1') : 0,
    gas: n('gas'),
    air: n('air'),
    temp: n('temp'),
    rh: n('rh'),
    fan: flag('fan'),
    localDanger: flag('localDanger'),
    oxyDanger: flag('oxyDanger'),
  }
  const holds: MegaHolds = { fan: reading.fan, localDanger: reading.localDanger, oxyDanger: reading.oxyDanger, oxyLine: finite(j.oxyLine) ? n('oxyLine') : 0, line: finite(j.line) ? n('line') : undefined }
  return { kind: 'reading', reading, holds }
}

/**
 * Send this reading over Wi-Fi now? Once per interval, and at once when the fan or the box's own alarms change,
 * so the cloud hears the box act by itself without waiting for the next slot.
 */
export function sendNow(last: { at: number; flags: string } | undefined, now: number, intervalS: number, r: Pick<Telemetry, 'fan' | 'localDanger' | 'oxyDanger'>): boolean {
  if (!last) return true
  if (flagsOf(r) !== last.flags) return true
  return now - last.at >= intervalS * 1000 - 50 // a little slack: the Mega's 2 s are not exact
}
export const flagsOf = (r: Pick<Telemetry, 'fan' | 'localDanger' | 'oxyDanger'>) => `${+r.fan}${+r.localDanger}${+r.oxyDanger}`

// ── the Mega, as firmware/subah_tak_box runs it ──

/**
 * The room box's Arduino Mega in software, for the virtual box: the same clean-air baseline, the same local
 * danger line and oxygen line, the same commands and the same JSON line. Time is the room's clock (ms).
 */
export class MegaBox {
  cloudFan = false
  localDanger = false
  oxyDanger = false
  oxyOn = 0
  oxyOff = 0
  line = 100
  screen = 'Subah Tak'
  private base = { gas: 0, air: 0, pm: 0 }
  private count = 0
  private clearSince?: number
  private oxyClearSince?: number
  private readonly bootAt: number
  private readonly warmupMs: number
  private readonly baselineReadings: number
  last?: { pm25: number }

  /** `baselineReadings`: the firmware takes 30 clean readings after a two-minute warm-up. */
  constructor(bootAt: number, opts: { warmupMs?: number; baselineReadings?: number } = {}) {
    this.bootAt = bootAt
    this.warmupMs = opts.warmupMs ?? 120_000
    this.baselineReadings = opts.baselineReadings ?? 30
  }

  get fan() {
    return this.cloudFan || this.localDanger || this.oxyDanger
  }
  get warm() {
    return this.count >= this.baselineReadings
  }

  /** One command line, exactly as handleCommand in the firmware. */
  command(raw: string) {
    const cmd = raw.trim()
    if (cmd === 'F1') this.cloudFan = true
    else if (cmd === 'F0') this.cloudFan = false
    else if (cmd.startsWith('L')) this.screen = cmd.slice(1, 17)
    else if (cmd.startsWith('O')) {
      const comma = cmd.indexOf(',')
      this.oxyOn = parseFloat(comma > 0 ? cmd.slice(1, comma) : cmd.slice(1)) || 0
      this.oxyOff = comma > 0 ? parseFloat(cmd.slice(comma + 1)) || 0 : this.oxyOn / 2
    } else if (cmd.startsWith('D')) {
      const l = parseFloat(cmd.slice(1)) || 0
      if (l >= 50 && l <= 100) this.line = l
    }
  }

  /** Read the room (its sensors' raw values at room time t) and return the JSON line the firmware prints. */
  read(r: { t: number; pm25: number; gas: number; air: number; temp: number; rh: number; pm1?: number; pm10?: number }): string {
    if (r.t - this.bootAt > this.warmupMs && this.count < this.baselineReadings) {
      this.count++
      this.base.gas += (r.gas - this.base.gas) / this.count
      this.base.air += (r.air - this.base.air) / this.count
      this.base.pm += (r.pm25 - this.base.pm) / this.count
    }
    if (this.warm) {
      const smoke = (r.pm25 - this.base.pm) / LINES.pm25
      const gas = (mqRise(r.gas, this.base.gas) - 1) / (LINES.gasRise - 1)
      const air = (mqRise(r.air, this.base.air) - 1) / (LINES.airRise - 1)
      const level = Math.max(smoke, gas, air)
      if (level * 100 >= this.line) {
        this.localDanger = true
        this.clearSince = undefined
      } else if (this.localDanger && level * 100 < this.line / 2) {
        this.clearSince ??= r.t
        if (r.t - this.clearSince > 120_000) this.localDanger = false
      }
      // the heater's exhaust on the index scale: smoke and combustible gas, not the stale-air sensor
      const exhaust = 100 * Math.max(smoke, gas, 0)
      if (this.oxyOn > 0 && exhaust >= this.oxyOn) {
        this.oxyDanger = true
        this.oxyClearSince = undefined
      } else if (this.oxyDanger && exhaust < this.oxyOff) {
        this.oxyClearSince ??= r.t
        if (r.t - this.oxyClearSince > 120_000) this.oxyDanger = false
      } else this.oxyClearSince = undefined
    }
    this.last = { pm25: r.pm25 }
    const pm1 = r.pm1 ?? Math.round(r.pm25 * 0.7)
    const pm10 = r.pm10 ?? Math.round(r.pm25 * 1.15)
    return `{"pm1":${pm1},"pm25":${r.pm25},"pm10":${pm10},"gas":${r.gas},"air":${r.air},"temp":${r.temp.toFixed(1)},"rh":${r.rh.toFixed(0)},"fan":${+this.fan},"localDanger":${+this.localDanger},"oxyDanger":${+this.oxyDanger},"oxyLine":${this.oxyOn.toFixed(0)},"line":${this.line.toFixed(0)},"warm":${+this.warm}}`
  }

  /** The 16×2 screen. */
  lcd(): [string, string] {
    const top = `PM2.5 ${this.last?.pm25 ?? 0}${this.fan ? ' FAN' : ''}`
    const bottom = this.localDanger ? 'KHATRA! KHIDKI!' : this.oxyDanger ? 'O2 KAM! KHIDKI!' : !this.warm ? 'Garam ho raha...' : this.screen
    return [top, bottom]
  }
}

// ── the firmware's secrets header ──

const cString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

/**
 * firmware/subah_tak_wifi/secrets.h, written by scripts/provision-box.mjs and never committed: the Wi-Fi, the
 * IoT endpoint, the thing and room, Amazon's root CA, and the box's own certificate and private key.
 */
export function secretsHeader(s: { thing: string; room: string; endpoint: string; ca: string; cert: string; key: string; ssid?: string; password?: string }): string {
  if (!/^[a-zA-Z0-9:_-]{1,128}$/.test(s.thing) || !/^[a-z0-9-]{1,32}$/.test(s.room) || !/^[a-z0-9.-]+$/.test(s.endpoint)) throw new Error('thing, room or endpoint has characters it should not')
  for (const pem of [s.ca, s.cert, s.key]) if (!pem.includes('-----BEGIN') || pem.includes(')PEM"')) throw new Error('not a PEM block')
  const pem = (name: string, body: string) => `static const char ${name}[] PROGMEM = R"PEM(\n${body.trim()}\n)PEM";`
  return [
    '// Written by scripts/provision-box.mjs for one box. Never commit this file (it is in .gitignore).',
    '#pragma once',
    '',
    `#define WIFI_SSID ${cString(s.ssid ?? 'your-wifi-name')}`,
    `#define WIFI_PASSWORD ${cString(s.password ?? 'your-wifi-password')}`,
    `#define IOT_ENDPOINT ${cString(s.endpoint)}`,
    `#define THING_NAME ${cString(s.thing)}`,
    `#define ROOM_ID ${cString(s.room)}`,
    '',
    pem('AWS_ROOT_CA', s.ca),
    '',
    pem('DEVICE_CERT', s.cert),
    '',
    pem('DEVICE_KEY', s.key),
    '',
  ].join('\n')
}
