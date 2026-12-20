import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_BASELINE, DEFAULT_CONTROLS, RoomSim, warmthOf, type RoomControls } from '../src/index.ts'

const MIN = 60_000
const series = (temps: number[], rh?: number[]) => temps.map((temp, i) => ({ t: i * MIN, temp, rh: rh?.[i] }))

test('a heater going on is dated to where the rise began', () => {
  const w = warmthOf(series([12, 12, 12, 12, 12, 13, 14, 15, 16, 17, 18, 18, 18, 18, 18]))
  assert.equal(w.onAt, 4 * MIN)
  assert.equal(w.from, 12)
  assert.equal(w.peak, 18)
  assert.equal(w.offAt, undefined)
})

test('cooling after warming is dated to the warmest moment, and cleared if the room warms again', () => {
  const cooled = warmthOf(series([12, 12, 12, 14, 16, 18, 18, 18, 17, 16, 15, 14, 14, 14, 14]))
  assert.equal(cooled.offAt, 7 * MIN)
  const back = warmthOf(series([12, 12, 12, 14, 16, 18, 18, 18, 16, 15, 15, 15, 17, 18, 19, 19, 19, 19]))
  assert.equal(back.offAt, undefined)
  assert.equal(back.onAt, 2 * MIN)
  assert.equal(back.peak, 19)
})

test("the DHT11's one-degree wobble and failed reads are not a heater", () => {
  assert.deepEqual(warmthOf(series([12, 13, 12, 13, 12, 13, 12, 13, 12, 13, 12, 13])), {})
  assert.deepEqual(warmthOf(series([12, 12, -99, 12, 12, 12, 12, 12])), {})
  // one bad spike is smoothed away by the median
  assert.deepEqual(warmthOf(series([12, 12, 12, 20, 12, 12, 12, 12, 12])), {})
  assert.deepEqual(warmthOf(series([12, 14])), {})
})

test('humidity is carried from the start of the warmth to its peak', () => {
  const w = warmthOf(series([12, 12, 12, 13, 15, 17, 18, 18, 18], [55, 55, 55, 58, 61, 64, 66, 66, 66]))
  assert.equal(w.rhFrom, 55)
  assert.equal(w.rhPeak, 66)
})

test('the simulated room warms while its heater burns and cools once it is off', () => {
  const start = Date.UTC(2026, 11, 20, 15, 30)
  const room = new RoomSim(start, DEFAULT_BASELINE)
  const c: RoomControls = { ...DEFAULT_CONTROLS, sleepers: 2 }
  const rows = []
  for (let i = 0; i < 180; i++) rows.push(room.step(MIN, i < 90 ? c : { ...c, heater: 'off' }))
  const w = warmthOf(rows)
  assert.ok(w.onAt !== undefined && w.onAt <= start + 5 * MIN, 'heater found at the start')
  assert.ok(w.offAt !== undefined && Math.abs(w.offAt - (start + 90 * MIN)) <= 5 * MIN, 'cooling found when it went off')
  assert.ok((w.peak ?? 0) - (w.from ?? 0) >= 2)
})
