import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CALL_LINES,
  CALL_SIZES,
  COLD_NIGHT_C,
  QUESTIONS,
  bedtimeCallAt,
  bedtimeDanger,
  callDescription,
  callForecast,
  callParts,
  e164,
  messages,
  neighbourAnswer,
  neighbourCall,
  nextMorning,
  nextQuestion,
  overnightLow,
  planCalls,
  playNight,
  readAnswers,
  shutAirChanges,
  type CallAnswers,
  type HourlyTemps,
} from '../src/index.ts'
// the planner's own night, so the call is checked against what the site says
import { BUILT_START, DEFAULT, SIZE, describeRoom, simulate, type Plan } from '../../web/src/night.ts'

const HOUR = 3_600_000
const IST = 5.5 * HOUR
/** 9:30 PM India time on 20 Dec 2026. */
const NIGHT = Date.UTC(2026, 11, 20, 16, 0)
const all = (a: CallAnswers) => readAnswers(a)!

test('the call asks the questions in order, re-asks a key it does not take, and stops early when nothing will burn', () => {
  const asked: string[] = []
  const a: CallAnswers = {}
  for (let q = nextQuestion(a); q; q = nextQuestion(a)) {
    asked.push(q.id)
    a[q.id] = q.keys[0]
  }
  assert.deepEqual(asked, ['heater', 'size', 'window', 'sleepers', 'build'])
  assert.equal(nextQuestion({ heater: '3' }), undefined)
  assert.equal(nextQuestion({ heater: '1', size: '7' })?.id, 'size', 'size has no key 7')
  assert.equal(nextQuestion({ heater: '1', size: '1', window: '1', sleepers: '0' })?.id, 'sleepers', 'nobody sleeping is not an answer')
  assert.equal(readAnswers({ heater: '1', size: '1' }), undefined)
  for (const q of QUESTIONS) for (const k of q.keys) assert.ok(q.hi.includes(k === '0' ? '0' : k) || q.id === 'sleepers', `${q.id} says key ${k}`)
})

test("the keys become the planner's room", () => {
  assert.deepEqual(all({ heater: '2', size: '3', window: '2', sleepers: '5', build: '2' }), { heater: 'angithi', size: 'large', window: 'crack', sleepers: 5, build: 'tin-roof' })
  assert.equal(all({ heater: '1', size: '1', window: '1', sleepers: '2', build: '0' }).build, undefined, '0 is "not sure"')
  assert.equal(all({ heater: '3' }).heater, 'off')
  for (const k of Object.keys(CALL_SIZES) as (keyof typeof CALL_SIZES)[]) assert.equal(CALL_SIZES[k], SIZE[k].f, `${k} is the planner's ${k}`)
})

test('with the house not described, the call names the same danger and time the planner does', () => {
  const day = Math.floor((Date.now() + IST) / (24 * HOUR)) * 24 * HOUR - IST
  const cases: [CallAnswers, Partial<Plan>][] = [
    [{ heater: '1', size: '1', window: '1', sleepers: '3', build: '0' }, {}],
    [
      { heater: '2', size: '1', window: '1', sleepers: '4', build: '0' },
      { heater: 'angithi', sleepers: 4 },
    ],
    [
      { heater: '1', size: '2', window: '1', sleepers: '2', build: '0' },
      { size: 'medium', sleepers: 2 },
    ],
    [
      { heater: '2', size: '3', window: '2', sleepers: '6', build: '0' },
      { heater: 'angithi', size: 'large', window: 'crack', sleepers: 6 },
    ],
    [
      { heater: '1', size: '1', window: '2', sleepers: '1', build: '0' },
      { window: 'crack', sleepers: 1 },
    ],
  ]
  for (const [a, p] of cases) {
    const input: Plan = { ...DEFAULT, ...p, on: 21 }
    const plan = simulate(input)
    const call = callForecast(all(a), { now: day + 21 * HOUR })
    assert.equal(call.night!.dangerAt, plan.dangerAt, `same night for ${JSON.stringify(a)}`)
    assert.equal(bedtimeDanger(call.night!)?.at, plan.first?.at, `same bedtime warning for ${JSON.stringify(a)}`)
    if (plan.first) {
      const said = plan.first.cause === 'oxygen' ? messages.oxygenWarning(plan.first.at, input.heater) : messages.bedtimeWarning(plan.first.at, input.heater)
      assert.ok(
        call.lines.some((l) => l.hi === said.hi && l.en === said.en),
        "the call speaks the box's own sentence",
      )
    }
    assert.equal(call.risky, plan.dangerAt !== undefined || plan.first !== undefined)
  }
})

test('with the house described, the call plays the same room and night as the planner told the same answers', () => {
  const day = Math.floor((Date.now() + IST) / (24 * HOUR)) * 24 * HOUR - IST
  const cases: [CallAnswers, Partial<Plan>][] = [
    [{ heater: '1', size: '1', window: '1', sleepers: '3', build: '1' }, { built: { ...BUILT_START, build: 'pucca' } }],
    [
      { heater: '2', size: '2', window: '1', sleepers: '4', build: '2' },
      { heater: 'angithi', size: 'medium', sleepers: 4, built: { ...BUILT_START, build: 'tin-roof' } },
    ],
    [
      { heater: '2', size: '3', window: '2', sleepers: '2', build: '3' },
      { heater: 'angithi', size: 'large', window: 'crack', sleepers: 2, built: { ...BUILT_START, build: 'kutcha' } },
    ],
  ]
  for (const [a, p] of cases) {
    const input: Plan = { ...DEFAULT, ...p, on: 21 }
    const room = all(a)
    assert.deepEqual(callDescription(room), describeRoom(input), 'the call fills in what it did not ask as the planner starts a room')
    const leak = Math.round(shutAirChanges(describeRoom(input)!) * 100) / 100
    const plan = simulate(input, leak)
    const call = callForecast(room, { now: day + 21 * HOUR })
    assert.equal(call.ach, leak)
    assert.equal(call.night!.dangerAt, plan.dangerAt, `same night for ${JSON.stringify(a)}`)
    assert.equal(bedtimeDanger(call.night!)?.at, plan.first?.at, `same bedtime warning for ${JSON.stringify(a)}`)
  }
})

test('a shut small room with a gas heater and three sleepers is risky, and the call says what is enough', () => {
  const f = callForecast(all({ heater: '1', size: '1', window: '1', sleepers: '3', build: '1' }), { now: NIGHT })
  assert.equal(f.risky, true)
  assert.equal(f.cause, 'oxygen', 'in the shut room the oxygen runs short first')
  assert.ok(f.at! > NIGHT && f.at! < nextMorning(NIGHT))
  assert.ok(f.fix === 'window' || f.fix === 'heater-out')
  assert.ok(f.lines[2].hi.includes('खिड़की'))
  const opened = callForecast(all({ heater: '1', size: '1', window: '2', sleepers: '3', build: '1' }), { now: NIGHT })
  if (f.fix === 'window') assert.equal(opened.risky, false, 'the fix the call names is the one that works')
  else assert.equal(opened.risky, true)
})

test('nothing burning: no forecast, just the advice', () => {
  const f = callForecast(all({ heater: '3' }), { now: NIGHT })
  assert.equal(f.risky, false)
  assert.deepEqual(f.lines, [CALL_LINES.noHeater, CALL_LINES.closing])
})

test('every call ends with what to do, the emergency number and that it is not a certified alarm', () => {
  for (const heater of ['1', '2']) {
    for (const window of ['1', '2']) {
      for (const sleepers of ['1', '4', '9']) {
        const f = callForecast(all({ heater, size: '2', window, sleepers, build: '3' }), { now: NIGHT })
        const last = f.lines[f.lines.length - 1]
        assert.equal(last, CALL_LINES.closing)
        assert.ok(last.hi.includes('112') && last.en.includes('112'))
        assert.ok(last.en.includes('not a certified alarm'))
        for (const l of f.lines) {
          assert.ok(l.hi.length > 10 && l.en.length > 10)
          assert.doesNotMatch(`${l.en} ${l.hi}`, /ppm|grams?|\bmg\b|carbon monoxide/i, 'no emission quantities, oxygen and ventilation only')
        }
      }
    }
  }
})

test('a leakier house is never forecast to turn dangerous sooner than a tighter one', () => {
  for (const heater of ['1', '2']) {
    const at = (build: string) => callForecast(all({ heater, size: '1', window: '1', sleepers: '4', build }), { now: NIGHT }).at ?? Infinity
    assert.ok(at('3') >= at('2') && at('2') >= at('1'), `heater ${heater}: kutcha ${at('3')}, tin ${at('2')}, pucca ${at('1')}`)
  }
})

test("the air model's rate is used when it answers, the leakage rules when it does not", () => {
  const room = all({ heater: '2', size: '1', window: '1', sleepers: '3', build: '2' })
  const rules = callForecast(room, { now: NIGHT })
  assert.equal(rules.achSource, 'described')
  assert.equal(rules.ach, Math.round(shutAirChanges(callDescription(room)!) * 100) / 100)
  const model = callForecast(room, { now: NIGHT, ach: 1.9 })
  assert.equal(model.achSource, 'model')
  assert.equal(model.ach, 1.9)
  assert.equal(callForecast(all({ heater: '2', size: '1', window: '1', sleepers: '3', build: '0' }), { now: NIGHT, ach: 1.9 }).achSource, 'assumed', 'no description, no model')
})

test('a baby or an elderly person sleeping there is warned no later', () => {
  const room = all({ heater: '2', size: '2', window: '1', sleepers: '2', build: '1' })
  const usual = callForecast(room, { now: NIGHT })
  const vulnerable = callForecast(room, { now: NIGHT, sensitive: true })
  assert.ok((vulnerable.at ?? Infinity) <= (usual.at ?? Infinity))
})

test('the phone speaks the forecast in two prompts, losing nothing, the advice always last', () => {
  for (const a of [{ heater: '1', size: '1', window: '1', sleepers: '3', build: '0' }, { heater: '1', size: '3', window: '2', sleepers: '1', build: '3' }, { heater: '3' }]) {
    const f = callForecast(all(a), { now: NIGHT })
    const { p1, p2 } = callParts(f.lines)
    assert.equal(`${p1} ${p2}`, f.lines.map((l) => l.hi).join(' '))
    assert.equal(p2, CALL_LINES.closing.hi)
    assert.ok(p1.length > 20 && p1.length < 1500, `${p1.length} characters`)
  }
})

test('the night is played from the call until 7 AM India time', () => {
  const n = playNight({ heater: 'gas-heater', window: 'closed', door: 'closed', fan: false, sleepers: 3 }, NIGHT)
  assert.ok(n.o2Min < 20.9 && n.peak > 0)
  assert.equal(nextMorning(NIGHT), Date.UTC(2026, 11, 21, 1, 30))
  assert.equal(nextMorning(Date.UTC(2026, 11, 20, 20, 0)), Date.UTC(2026, 11, 21, 1, 30), '1:30 AM: this morning')
  assert.equal(bedtimeCallAt(Date.UTC(2026, 11, 20, 6, 0)), NIGHT, 'in the day the call is tonight at 9:30 PM')
  assert.equal(bedtimeCallAt(Date.UTC(2026, 11, 20, 17, 0, 30)), Date.UTC(2026, 11, 20, 17, 0), 'in the evening it is now')
})

test('the neighbour hears the same words as on Telegram, and 1 or 2 moves the chain', () => {
  const c = neighbourCall('Sunita ji')
  assert.ok(c.prompt.hi.includes(messages.neighbour('Sunita ji').hi))
  assert.ok(c.prompt.hi.includes('1 दबाइए') && c.prompt.hi.includes('2 दबाइए'))
  assert.ok(c.going.hi.includes('112'))
  assert.equal(neighbourAnswer('1'), 'going')
  assert.equal(neighbourAnswer('2'), 'cannot')
  assert.equal(neighbourAnswer('5'), undefined)
  assert.equal(neighbourAnswer(undefined), undefined)
})

test("the overnight low reads Open-Meteo's hours in India time, from now to 7 AM", () => {
  const time: string[] = []
  const temperature_2m: (number | null)[] = []
  for (let h = 0; h < 48; h++) {
    const t = Date.UTC(2026, 11, 20, 0) + h * HOUR // India-time clock, as Open-Meteo writes it with timezone=Asia/Kolkata
    time.push(new Date(t).toISOString().slice(0, 16))
    // 20 °C at 3 PM, coldest 5 °C at 6 AM, and -10 °C at noon next day, outside tonight
    const hour = h % 24
    temperature_2m.push(h === 36 ? -10 : hour === 6 && h > 24 ? 5 : hour === 23 ? null : 12)
  }
  const f: HourlyTemps = { utc_offset_seconds: 19_800, hourly: { time, temperature_2m } }
  assert.equal(overnightLow(f, NIGHT), 5)
  assert.equal(overnightLow({ ...f, hourly: { time: [], temperature_2m: [] } }, NIGHT), undefined)
  assert.ok(COLD_NIGHT_C >= 5)
})

test("tonight's calls: cold areas only, samples never dialled, nobody dialled without a number", () => {
  const areas = [
    { id: 'a', name: 'A', nameHi: 'ए', lat: 26.8, lon: 80.9 },
    { id: 'b', name: 'B', nameHi: 'बी', lat: 31.1, lon: 77.2 },
  ]
  const families = [
    { id: 'f1', areaId: 'a', phone: '+91-90000-00001', sample: true },
    { id: 'f2', areaId: 'a', phone: '+91-90000-00002' },
    { id: 'f3', areaId: 'b', phone: '+91-90000-00003', sample: true },
  ]
  const lows = { a: 6.5, b: 11 }
  const off = planCalls(areas, families, lows, { numberClaimed: false })
  assert.deepEqual(
    off.map((p) => [p.id, p.cold, p.toCall.length, p.toDial.length]),
    [
      ['a', true, 2, 0],
      ['b', false, 0, 0],
    ],
  )
  const on = planCalls(areas, families, lows, { numberClaimed: true })
  assert.deepEqual(on[0].toDial, ['f2'])
  assert.equal(planCalls(areas, families, { a: COLD_NIGHT_C }, { numberClaimed: false })[0].cold, true, 'the line itself counts as cold')
  assert.equal(planCalls(areas, families, {}, { numberClaimed: false })[0].cold, false, 'no forecast, no call')
  assert.equal(e164('+91-90000-00001'), '+919000000001')
})
