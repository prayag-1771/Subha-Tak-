#!/usr/bin/env node
// Laptop bridge for the room box: Arduino over USB serial ⇄ AWS IoT Core over MQTT (TLS, X.509).
//
//   node bridge.mjs --port COM5 [--room box]        (run without --port to list serial ports)
//
// Each JSON line from the box gets a timestamp and goes to subahtak/<room>/telemetry. Commands from
// the cloud alert chain (subahtak/<room>/command) come back as fan switching and the LCD's second line.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { SerialPort } from 'serialport'
import { ReadlineParser } from '@serialport/parser-readline'
import mqtt from 'mqtt'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 ? process.argv[i + 1] : fallback
}
const certs = path.join(path.dirname(fileURLToPath(import.meta.url)), 'certs')
const room = arg('room', 'box')
const portPath = arg('port')

if (!portPath) {
  const ports = await SerialPort.list()
  console.log('Serial ports:', ports.map((p) => `${p.path}${p.manufacturer ? ` (${p.manufacturer})` : ''}`).join(', ') || 'none found')
  console.log('Run again with --port <one of these>')
  process.exit(0)
}

const read = (f) => readFileSync(path.join(certs, f))
const endpoint = read('endpoint.txt').toString().trim()
const client = mqtt.connect(`mqtts://${endpoint}:8883`, {
  clientId: `subahtak-${room}-${Math.random().toString(16).slice(2, 8)}`,
  cert: read('box.cert.pem'),
  key: read('box.private.key'),
  ca: read('AmazonRootCA1.pem'),
  reconnectPeriod: 3000,
})
const telemetry = `subahtak/${room}/telemetry`
const commands = `subahtak/${room}/command`

const port = new SerialPort({ path: portPath, baudRate: 115200 })
const lines = port.pipe(new ReadlineParser({ delimiter: '\n' }))
const send = (line) => port.write(`${line}\n`)

// LCD has 16 characters and no Devanagari: short Hinglish lines
const lcdLine = (msg) => ({ bedtime: 'KHIDKI KHOLIYE', alarm: 'UTHIYE! KHATRA', 'all-clear': 'HAWA SAAF HAI', safe: 'AAJ RAAT SAFE' })[msg.kind] ?? ''

client.on('connect', () => {
  console.log(`connected to AWS IoT Core as room "${room}"`)
  client.subscribe(commands)
})
client.on('error', (e) => console.error('mqtt:', e.message))
client.on('message', (_topic, payload) => {
  const msg = JSON.parse(payload.toString())
  if (msg.type === 'fan') send(msg.on ? 'F1' : 'F0')
  if (msg.type === 'say' && lcdLine(msg)) send(`L${lcdLine(msg)}`)
  // the room's oxygen line in exhaust units: the box runs the fan by itself at it if the internet goes
  if (msg.type === 'oxygen-line' && Number.isFinite(msg.on) && Number.isFinite(msg.off)) send(`O${Math.round(msg.on)},${Math.round(msg.off)}`)
  console.log('command:', msg.type, msg.kind ?? (msg.type === 'oxygen-line' ? `${msg.on}/${msg.off}` : msg.on ? 'on' : 'off'))
})

let sent = 0
lines.on('data', (raw) => {
  let r
  try {
    r = JSON.parse(raw)
  } catch {
    return // boot text or a partial line
  }
  if (!r.warm) return void process.stdout.write('.') // MQ heaters still warming up
  if (r.temp === -99 || r.rh === -1) return // DHT read failed this time
  client.publish(
    telemetry,
    JSON.stringify({ t: Date.now(), pm25: r.pm25, pm10: r.pm10, pm1: r.pm1, gas: r.gas, air: r.air, temp: r.temp, rh: r.rh, fan: Boolean(r.fan), localDanger: Boolean(r.localDanger), oxyDanger: Boolean(r.oxyDanger) }),
  )
  if (++sent % 15 === 1) console.log(`sent ${sent} readings · PM2.5 ${r.pm25} · gas ${r.gas} · air ${r.air} · ${r.temp} °C ${r.rh}%${r.fan ? ' · fan on' : ''}`)
})
port.on('error', (e) => console.error('serial:', e.message))
