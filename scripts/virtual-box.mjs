#!/usr/bin/env node
// A room box with no hardware. It connects to AWS IoT Core exactly as the ESP8266 does (MQTT over TLS on port 8883,
// the box's own X.509 certificate, its thing as the client id), plays a room from the core simulator through a
// software Mega (core/src/box.ts, line for line as firmware/subah_tak_box), and does what firmware/subah_tak_wifi
// does: readings out, commands and shadow deltas in, what it applied reported to the shadow, jobs run.
//
//   node scripts/virtual-box.mjs --profile <aws-profile> --room <id> [--minutes 5] [--speed 20] [--heater gas-heater|angithi] [--ignore]
//
// Provision the room's box first (scripts/provision-box.mjs). --speed 1 is a real box in real time; faster, the
// room's clock runs ahead of the wall clock, as the demo room's does, so a night fits in a few minutes. The
// heater goes on once the cloud has learned the room's clean air. By default the family listens: a few room
// minutes after the screen says KHIDKI KHOLIYE someone opens the window a crack. With --ignore nobody does, and
// the cloud's night alarm chain runs for this room.
import { createRequire } from 'node:module'
import path from 'node:path'
import { ROOT, api, arg, flag } from './lib.mjs'
import { readBox, roomArg } from './box-lib.mjs'
import { DEFAULT_CONTROLS, INTERVAL, MegaBox, RoomSim, boxJob, boxState, boxTopics, flagsOf, parseMegaLine, sendNow, serialLines, shadowReported, stateFromCommand } from '../core/src/index.ts'

let mqtt
try {
  mqtt = createRequire(path.join(ROOT, 'bridge', 'package.json'))('mqtt')
} catch {
  throw new Error("the virtual box uses the bridge's MQTT library: cd bridge && npm install")
}

const room = roomArg()
const box = readBox(room)
const topics = boxTopics(box.thing, room)
const minutes = Number(arg('minutes', 5))
const speed = Math.max(1, Number(arg('speed', 20)))
const heater = arg('heater') === 'angithi' ? 'angithi' : 'gas-heater'
const listens = !flag('ignore')
const READ_MS = 2000 // the Mega reads every 2 s
const MIN = 60_000

// the room's clock: never behind the cloud's last reading of this room, so a second run carries on from the first
const known = await api(`/rooms/${room}`).catch(() => undefined)
let t = Math.max(Date.now(), (known?.state?.t ?? 0) + 1000)
const startedAt = Date.now()
const roomStart = t
const sim = new RoomSim(t, undefined, Date.now() & 0xffff)
const mega = new MegaBox(t, { baselineReadings: 10 }) // the real Mega takes 30 clean readings after its warm-up
const controls = { ...DEFAULT_CONTROLS, heater: 'off' }
const applied = {} // what this box has put on its Mega; it reports exactly this
let interval = INTERVAL.standard
let last
let heaterAt, warnedAt, alarmAt
const counts = { readings: 0, commands: 0, deltas: 0, jobs: 0 }

const clock = (ms) => new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })
const since = () => {
  const s = Math.round((Date.now() - startedAt) / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
const log = (msg) => console.log(`[${since()} | room ${clock(t)}] ${msg}`)

// ── the cloud ──
const client = mqtt.connect(`mqtts://${box.endpoint}:8883`, { clientId: box.thing, cert: box.cert, key: box.key, ca: box.ca, reconnectPeriod: 0, keepalive: 60, connectTimeout: 15_000 })
let backoff = 1000
let retry
let stopping = false

/** What this box holds, plus how it sends; `desiredLine` when a job set the line, so the shadow does not pull it back. */
function report(desiredLine) {
  const doc = shadowReported({ ...applied, interval, link: 'virtual', firmware: 'virtual-box 1' })
  if (desiredLine) doc.state.desired = { line: desiredLine }
  client.publish(topics.shadowUpdate, JSON.stringify(doc))
}

/** Put a state on the Mega with the same serial commands the ESP8266 sends; false if there was nothing to apply. */
function apply(state, why) {
  const s = boxState(state)
  const lines = serialLines(s)
  if (!lines.length) return false
  for (const line of lines) mega.command(line)
  Object.assign(applied, s)
  log(`${why} → Mega ${lines.join(' ')} · screen "${mega.lcd()[1]}"${mega.fan ? ' · fan on' : ''}`)
  return true
}

function runJob(jobId, doc) {
  counts.jobs++
  const job = boxJob(doc)
  let status = 'REJECTED'
  let statusDetails = { reason: 'unknown operation or value' }
  if (job?.operation === 'set-line') {
    apply({ line: job.line }, `job ${jobId}`)
    ;[status, statusDetails] = ['SUCCEEDED', { line: String(job.line) }]
  } else if (job?.operation === 'set-interval') {
    interval = job.seconds
    log(`job ${jobId} → a reading every ${interval} s over Wi-Fi`)
    ;[status, statusDetails] = ['SUCCEEDED', { interval: String(interval) }]
  } else log(`job ${jobId} rejected: ${JSON.stringify(doc)}`)
  client.publish(topics.jobUpdate(jobId), JSON.stringify({ status, statusDetails }))
  report(job?.operation === 'set-line' ? job.line : undefined)
}

client.on('connect', () => {
  backoff = 1000
  log(`connected to AWS IoT Core as ${box.thing} (MQTT, TLS, port 8883, its own certificate)`)
  client.subscribe([topics.command, topics.shadowGetAccepted, topics.shadowDelta, topics.jobsNotifyNext, topics.jobsStartNextAccepted], (err, granted) => {
    if (err || granted?.some((g) => g.qos === 128)) return log(`subscribe refused: ${err?.message ?? granted.filter((g) => g.qos === 128).map((g) => g.topic)}`)
    client.publish(topics.shadowGet, '{}') // what the cloud wanted while this box was away
    client.publish(topics.jobsStartNext, '{}') // any job queued meanwhile
    report()
  })
})
client.on('close', () => {
  if (stopping || retry) return
  log(`offline; trying again in ${backoff / 1000} s (the Mega carries on by itself)`)
  retry = setTimeout(
    () => {
      retry = undefined
      client.reconnect()
    },
    backoff + Math.random() * 1000,
  )
  backoff = Math.min(backoff * 2, 60_000)
})
client.on('error', (e) => log(`mqtt: ${e.message}`))
client.on('message', (topic, payload) => {
  let msg
  try {
    msg = JSON.parse(payload.toString())
  } catch {
    return
  }
  if (topic === topics.command) {
    counts.commands++
    if (apply(stateFromCommand(msg), `command ${msg.type}${msg.kind ? ` ${msg.kind}` : ''}`)) report()
  } else if (topic === topics.shadowDelta) {
    counts.deltas++
    if (apply(msg.state, `shadow delta ${JSON.stringify(msg.state)}`)) report()
  } else if (topic === topics.shadowGetAccepted) {
    const was = Number(msg.state?.reported?.interval)
    if (was >= INTERVAL.min && was <= INTERVAL.max) interval = was
    apply(msg.state?.desired, 'shadow: catching up on what the cloud wants')
    report()
  } else if (topic === topics.jobsNotifyNext) {
    if (msg.execution?.jobId) client.publish(topics.jobsStartNext, '{}')
  } else if (topic === topics.jobsStartNextAccepted) {
    if (msg.execution?.jobId) runJob(msg.execution.jobId, msg.execution.jobDocument)
  }
})

// ── the room and the Mega, every 2 s ──
function family() {
  controls.fan = mega.fan // the relay runs the room's exhaust fan
  if (!heaterAt && counts.readings >= 12) {
    heaterAt = t
    controls.heater = heater
    log(`the ${heater === 'angithi' ? 'angithi is lit' : 'gas heater goes on'}; window and door shut, ${controls.sleepers} people in the room`)
  }
  if (!listens) return
  if (mega.screen === 'KHIDKI KHOLIYE' && !warnedAt) warnedAt = t
  if (warnedAt && controls.window === 'closed' && t - warnedAt > 10 * MIN) {
    controls.window = 'crack'
    log('someone reads KHIDKI KHOLIYE and opens the window a crack')
  }
  if ((mega.screen === 'UTHIYE! KHATRA' || mega.localDanger || mega.oxyDanger) && !alarmAt) alarmAt = t
  if (alarmAt && controls.heater !== 'off' && t - alarmAt > 3 * MIN) {
    Object.assign(controls, { window: 'open', heater: 'off' })
    log('someone wakes up, opens the window and takes the heater out')
  }
}

function tick() {
  t = speed === 1 ? Date.now() : t + READ_MS * speed
  family()
  const line = mega.read(sim.step(READ_MS * speed, controls))
  const p = parseMegaLine(line)
  if (p?.kind !== 'reading') return
  if (applied.line === undefined && p.holds.line) {
    applied.line = p.holds.line // the line the Mega holds, as the ESP8266 learns it
    if (client.connected) report()
  }
  if (!client.connected || !sendNow(last, Date.now(), interval, p.reading)) return // offline: nothing is queued
  const changed = !last || flagsOf(p.reading) !== last.flags
  client.publish(topics.telemetry, JSON.stringify({ t, ...p.reading }))
  last = { at: Date.now(), flags: flagsOf(p.reading) }
  counts.readings++
  if (counts.readings % 15 === 1 || changed)
    log(
      `reading ${counts.readings}: PM2.5 ${p.reading.pm25} · gas ${p.reading.gas} · air ${p.reading.air} · ${p.reading.temp} °C${p.reading.fan ? ' · fan on' : ''}${p.reading.localDanger ? ' · box alarm (air)' : ''}${p.reading.oxyDanger ? ' · box alarm (oxygen)' : ''}`,
    )
}

const timer = setInterval(tick, READ_MS)
console.log(`Virtual box for room "${room}" (${box.thing}) at ${speed}× for ${minutes} min. Ctrl+C stops it.`)

async function stop() {
  if (stopping) return
  stopping = true
  clearInterval(timer)
  clearTimeout(retry)
  await new Promise((r) => client.end(false, r))
  const cloud = await api(`/rooms/${room}`).catch(() => undefined)
  console.log(`
  Ran ${since()} real time, ${Math.round((t - roomStart) / MIN)} min on the room's clock (${clock(roomStart)} to ${clock(t)} IST).
  Sent ${counts.readings} readings; heard ${counts.commands} commands, ${counts.deltas} shadow deltas, ${counts.jobs} jobs.
  The box: screen "${mega.lcd()[1]}", fan ${mega.fan ? 'on' : 'off'}, danger line ${mega.line}, oxygen line ${mega.oxyOn || 'none yet'}; the room: window ${controls.window}, heater ${controls.heater}.
  The cloud: ${cloud?.state ? `index ${cloud.state.index.toFixed(1)}, forecast ${cloud.state.forecast.status}${cloud.episode?.warnedAt ? ', warned at bedtime' : ''}${cloud.episode?.incidentId ? ', alarm chain open' : ''}` : 'no state for this room yet'}.`)
  process.exit(0)
}
setTimeout(stop, minutes * MIN)
process.on('SIGINT', stop)
