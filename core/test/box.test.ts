import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DEFAULT_CONTROLS,
  INTERVAL,
  MegaBox,
  RoomSim,
  ROOM_VAR,
  SCREEN_LINES,
  THING_VAR,
  boxJob,
  boxPolicy,
  boxState,
  boxTopicLists,
  boxTopics,
  parseMegaLine,
  secretsHeader,
  sendNow,
  serialLines,
  shadowDesired,
  shadowReported,
  shadowView,
  stateFromCommand,
  thingName,
} from '../src/index.ts'

const MIN = 60_000
const ARN = 'arn:aws:iot:us-east-1:123456789012'

// IoT policy matching: `*` is any run of characters, `?` one character; policy variables are filled in first
const allows = (pattern: string, resource: string, vars: Record<string, string>) => {
  let p = pattern
  for (const [k, v] of Object.entries(vars)) p = p.split(k).join(v)
  const re = new RegExp(
    `^${p
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.')}$`,
  )
  return re.test(resource)
}
const permitted = (action: string, resource: string, thing: string, room: string) => {
  const vars = { [THING_VAR]: thing, [ROOM_VAR]: room }
  return boxPolicy(ARN).Statement.some((s) => s.Action === action && [s.Resource].flat().some((r) => allows(r, resource, vars)))
}

test('a box connects only as its own thing, with its certificate attached to it', () => {
  const connect = boxPolicy(ARN).Statement.find((s) => s.Action === 'iot:Connect')!
  assert.equal(connect.Resource, `${ARN}:client/${THING_VAR}`)
  assert.deepEqual(connect.Condition, { Bool: { 'iot:Connection.Thing.IsAttached': 'true' } })
  assert.ok(permitted('iot:Connect', `${ARN}:client/subahtak-vbox1`, 'subahtak-vbox1', 'vbox1'))
  assert.ok(!permitted('iot:Connect', `${ARN}:client/subahtak-demo`, 'subahtak-vbox1', 'vbox1'))
})

test('the policy allows every topic the box uses, and none of another room', () => {
  const thing = thingName('vbox1')
  assert.equal(thing, 'subahtak-vbox1')
  const { publish, subscribe } = boxTopicLists(thing, 'vbox1', 'subahtak-vbox1-line80-1')
  for (const topic of publish) assert.ok(permitted('iot:Publish', `${ARN}:topic/${topic}`, thing, 'vbox1'), `publish ${topic}`)
  for (const topic of subscribe) {
    assert.ok(permitted('iot:Subscribe', `${ARN}:topicfilter/${topic}`, thing, 'vbox1'), `subscribe ${topic}`)
    assert.ok(permitted('iot:Receive', `${ARN}:topic/${topic}`, thing, 'vbox1'), `receive ${topic}`)
  }
  const other = boxTopics('subahtak-demo', 'demo')
  for (const topic of [other.telemetry, other.shadowUpdate, other.jobsStartNext]) assert.ok(!permitted('iot:Publish', `${ARN}:topic/${topic}`, thing, 'vbox1'), `must not publish ${topic}`)
  for (const topic of [other.command, other.shadowDelta, other.jobsNotifyNext]) assert.ok(!permitted('iot:Subscribe', `${ARN}:topicfilter/${topic}`, thing, 'vbox1'), `must not hear ${topic}`)
  // a box hears its commands but cannot send itself one, nor write anywhere under its room but the readings
  assert.ok(!permitted('iot:Publish', `${ARN}:topic/subahtak/vbox1/command`, thing, 'vbox1'))
  assert.ok(!permitted('iot:Subscribe', `${ARN}:topicfilter/subahtak/+/command`, thing, 'vbox1'))
  assert.ok(!permitted('iot:Subscribe', `${ARN}:topicfilter/#`, thing, 'vbox1'))
})

test('a line from the Mega becomes the same reading the bridge sends', () => {
  const line = '{"pm1":31,"pm25":48,"pm10":55,"gas":236,"air":251,"temp":19.5,"rh":61,"fan":1,"localDanger":0,"oxyDanger":1,"oxyLine":42,"line":80,"warm":1}'
  const p = parseMegaLine(line)
  assert.equal(p?.kind, 'reading')
  if (p?.kind !== 'reading') return
  assert.deepEqual(p.reading, { pm25: 48, pm10: 55, pm1: 31, gas: 236, air: 251, temp: 19.5, rh: 61, fan: true, localDanger: false, oxyDanger: true })
  assert.deepEqual(p.holds, { fan: true, localDanger: false, oxyDanger: true, oxyLine: 42, line: 80 })
  assert.equal(parseMegaLine(line.replace('"warm":1', '"warm":0'))?.kind, 'warming')
  assert.equal(parseMegaLine(line.replace('"temp":19.5', '"temp":-99.0'))?.kind, 'sensor-fault')
  assert.equal(parseMegaLine('Subah Tak'), undefined, 'boot text')
  assert.equal(parseMegaLine('{"pm1":31,"pm25":4'), undefined, 'half a line')
  // older firmware without the line field still reads
  const old = parseMegaLine(line.replace(',"line":80', ''))
  assert.ok(old?.kind === 'reading' && old.holds.line === undefined)
})

test('commands turn into the same serial lines the bridge writes', () => {
  assert.deepEqual(serialLines(stateFromCommand({ type: 'fan', on: true })), ['F1'])
  assert.deepEqual(serialLines(stateFromCommand({ type: 'fan', on: false })), ['F0'])
  for (const [kind, text] of Object.entries(SCREEN_LINES)) assert.deepEqual(serialLines(stateFromCommand({ type: 'say', kind, hi: 'खिड़की खोलिए', audioUrl: 'https://x' })), [`L${text}`])
  assert.deepEqual(serialLines(stateFromCommand({ type: 'say', kind: 'family' })), [], 'nothing for the screen')
  assert.deepEqual(serialLines(stateFromCommand({ type: 'oxygen-line', on: 41.6, off: 20.2 })), ['O42,20'])
  assert.deepEqual(serialLines(stateFromCommand({ type: 'oxygen-line', on: 'x' })), [])
  assert.deepEqual(serialLines({ fan: true, screen: 'HAWA SAAF HAI', oxygen: { on: 40, off: 20 }, line: 80 }), ['F1', 'LHAWA SAAF HAI', 'O40,20', 'D80'])
})

test('the shadow holds only what a box understands', () => {
  assert.deepEqual(shadowDesired({ fan: true }), { state: { desired: { fan: true } } })
  assert.deepEqual(shadowDesired({ screen: 'खिड़की KHIDKI KHOLIYE NOW', line: 90 as 80 }), { state: { desired: { screen: 'KHIDKI KHOLIYE N' } } }, 'ASCII, 16 characters, no other lines')
  assert.equal(shadowDesired({ line: 90 as 80 }), undefined)
  assert.deepEqual(boxState({ oxygen: { on: 50 }, extra: 1 }), { oxygen: { on: 50, off: 25 } }, 'off defaults to half, as the firmware')
  assert.deepEqual(boxState({ oxygen: { on: 30, off: 45 } }), { oxygen: { on: 30, off: 30 } })
  assert.deepEqual(shadowReported({ fan: false, line: 100, interval: 1, link: 'virtual', firmware: 'virtual-box 1' }), { state: { reported: { fan: false, line: 100, interval: INTERVAL.min, link: 'virtual', firmware: 'virtual-box 1' } } })
})

test('a shadow shows what is still on its way to the box', () => {
  const doc = {
    state: { desired: { fan: true, screen: 'KHIDKI KHOLIYE', oxygen: { on: 40, off: 20 }, line: 80 }, reported: { fan: true, screen: 'AAJ RAAT SAFE', oxygen: { on: 40, off: 20 }, line: 100, interval: 10, link: 'wifi' } },
    metadata: { desired: { fan: { timestamp: 100 }, oxygen: { on: { timestamp: 300 }, off: { timestamp: 300 } } }, reported: { fan: { timestamp: 200 }, interval: { timestamp: 250 } } },
    version: 7,
    timestamp: 400,
  }
  const v = shadowView('subahtak-vbox1', doc)
  assert.deepEqual(v.pending.sort(), ['line', 'screen'])
  assert.equal(v.reported.interval, 10)
  assert.equal(v.version, 7)
  assert.equal(v.desiredAt, 300_000)
  assert.equal(v.reportedAt, 250_000)
  assert.deepEqual(shadowView('x', {}).pending, [])
})

test('jobs: a danger line of 80 or 100, or a reporting interval in range, nothing else', () => {
  assert.deepEqual(boxJob({ operation: 'set-line', line: 80 }), { operation: 'set-line', line: 80 })
  assert.equal(boxJob({ operation: 'set-line', line: 60 }), undefined)
  assert.deepEqual(boxJob({ operation: 'set-interval', seconds: 10 }), { operation: 'set-interval', seconds: 10 })
  assert.equal(boxJob({ operation: 'set-interval', seconds: 1 }), undefined)
  assert.equal(boxJob({ operation: 'reboot' }), undefined)
  assert.equal(boxJob(null), undefined)
})

test('a reading goes once per interval, and at once when the box acts by itself', () => {
  const quiet = { fan: false, localDanger: false, oxyDanger: false }
  assert.ok(sendNow(undefined, 0, 10, quiet))
  const last = { at: 0, flags: '000' }
  assert.ok(!sendNow(last, 4000, 10, quiet))
  assert.ok(sendNow(last, 10_000, 10, quiet))
  assert.ok(sendNow(last, 4000, 10, { ...quiet, localDanger: true, fan: true }), 'the fan went on by itself')
})

test('the virtual Mega warms up, learns clean air, and prints the firmware line', () => {
  const box = new MegaBox(0)
  let t = 0
  const clean = { pm25: 35, gas: 180, air: 210, temp: 18, rh: 55 }
  for (; t <= 120_000; t += 2000) assert.equal(parseMegaLine(box.read({ t, ...clean }))?.kind, 'warming')
  assert.equal(box.lcd()[1], 'Garam ho raha...')
  for (let i = 0; i < 30; i++, t += 2000) box.read({ t, ...clean })
  const p = parseMegaLine(box.read({ t, ...clean }))
  assert.equal(p?.kind, 'reading')
  assert.equal(box.lcd()[1], 'Subah Tak')
  box.command('LKHIDKI KHOLIYE and more')
  assert.equal(box.lcd()[1], 'KHIDKI KHOLIYE a', 'the firmware keeps 16 characters')
})

test('the virtual Mega runs the fan by itself at its own line, earlier at 80', () => {
  const run = (line?: string) => {
    const sim = new RoomSim(0, undefined, 3)
    const box = new MegaBox(0, { warmupMs: 0, baselineReadings: 10 })
    if (line) box.command(line)
    const off = { ...DEFAULT_CONTROLS, heater: 'off' as const }
    for (let i = 0; i < 10; i++) box.read(sim.step(2000, off))
    for (let m = 0; m < 12 * 60; m++) {
      const r = sim.step(MIN, { ...DEFAULT_CONTROLS, fan: box.fan })
      box.read(r)
      if (box.localDanger) return { at: m, box }
    }
    return { at: undefined, box }
  }
  const standard = run()
  const sensitive = run('D80')
  assert.ok(standard.at !== undefined && sensitive.at !== undefined, 'a shut room with a gas heater crosses both lines')
  assert.ok(sensitive.at! < standard.at!, `80 (${sensitive.at} min) comes before 100 (${standard.at} min)`)
  assert.ok(standard.box.fan && standard.box.lcd()[1] === 'KHATRA! KHIDKI!')
  assert.equal(sensitive.box.line, 80)
})

test('the virtual Mega holds the oxygen line and the cloud fan, as the firmware', () => {
  const box = new MegaBox(0, { warmupMs: 0, baselineReadings: 1 })
  box.read({ t: 1, pm25: 35, gas: 180, air: 210, temp: 18, rh: 55 })
  box.command('O20,10')
  box.read({ t: 2000, pm25: 35 + 0.25 * 250, gas: 180, air: 210, temp: 18, rh: 55 }) // exhaust 25
  assert.ok(box.oxyDanger && box.fan && box.lcd()[1] === 'O2 KAM! KHIDKI!')
  let t = 4000
  for (; t < 4000 + 125_000; t += 2000) box.read({ t, pm25: 35, gas: 180, air: 210, temp: 18, rh: 55 })
  assert.ok(!box.oxyDanger, 'off after two minutes under the second number')
  box.command('F1')
  assert.ok(box.fan)
  box.command('F0')
  assert.ok(!box.fan)
  box.command('D60x')
  assert.equal(box.line, 60, 'as toFloat: the number before the junk')
  box.command('D40')
  assert.equal(box.line, 60, 'out of range is ignored')
})

test('the secrets header carries the certificate and escapes the Wi-Fi name', () => {
  const pem = (k: string) => `-----BEGIN ${k}-----\nAAAA\n-----END ${k}-----\n`
  const h = secretsHeader({ thing: 'subahtak-vbox1', room: 'vbox1', endpoint: 'abc-ats.iot.us-east-1.amazonaws.com', ca: pem('CERTIFICATE'), cert: pem('CERTIFICATE'), key: pem('RSA PRIVATE KEY'), ssid: 'Ghar "2"', password: 'a\\b' })
  assert.match(h, /#define THING_NAME "subahtak-vbox1"/)
  assert.match(h, /#define WIFI_SSID "Ghar \\"2\\""/)
  assert.match(h, /#define WIFI_PASSWORD "a\\\\b"/)
  assert.match(h, /static const char DEVICE_KEY\[\] PROGMEM = R"PEM\(\n-----BEGIN RSA PRIVATE KEY-----/)
  assert.throws(() => secretsHeader({ thing: 'x"y', room: 'vbox1', endpoint: 'e', ca: pem('C'), cert: pem('C'), key: pem('K') }))
  assert.throws(() => secretsHeader({ thing: 'x', room: 'vbox1', endpoint: 'e', ca: 'nope', cert: pem('C'), key: pem('K') }))
})
