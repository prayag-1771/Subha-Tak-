import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ACH, featureRow, isRoomDescription, learnedRoom, leakArea, nightLeak, randomRoom, rng, shutAirChanges, type RoomDescription } from '../src/index.ts'

const town: RoomDescription = { size: 1, build: 'pucca', windows: 1, frame: 'aluminium', vent: 'shut', doorGap: false, floor: 'ground' }

test('a tight brick room changes its air about as slowly as the old airtight assumption', () => {
  const tight: RoomDescription = { ...town, frame: 'tight', vent: 'none' }
  const ach = shutAirChanges(tight)
  assert.ok(ach > 0.12 && ach < 0.3, `got ${ach}`)
  assert.ok(Math.abs(ach - ACH.sealed) < 0.1)
})

test('every leakier answer means faster air, never slower', () => {
  const base = shutAirChanges(town)
  assert.ok(shutAirChanges({ ...town, build: 'tin-roof' }) > base)
  assert.ok(shutAirChanges({ ...town, build: 'kutcha' }) > shutAirChanges({ ...town, build: 'tin-roof' }))
  assert.ok(shutAirChanges({ ...town, frame: 'wood' }) > base)
  assert.ok(shutAirChanges({ ...town, windows: 2 }) > base)
  assert.ok(shutAirChanges({ ...town, vent: 'open' }) > 3 * base, 'an open roshandan is a hole in the wall')
  assert.ok(shutAirChanges({ ...town, doorGap: true }) > base)
  assert.ok(shutAirChanges({ ...town, floor: 'upper' }) > base, 'more wind upstairs')
  assert.ok(shutAirChanges(town, { dT: 25, wind: 3 }) > shutAirChanges(town, { dT: 8, wind: 0 }), 'a cold windy night drives more air through')
})

test('a bigger room leaks more in all but changes a smaller share of its air', () => {
  const big = { ...town, size: 2.24 }
  assert.ok(leakArea(big) > leakArea(town))
  assert.ok(shutAirChanges(big) < shutAirChanges(town))
})

test('the model reads the answers as numbers, least leaky first, in the trained order', () => {
  assert.deepEqual(featureRow(town), [1, 0, 1, 1, 1, 0, 0])
  assert.deepEqual(featureRow({ size: 1.44, build: 'kutcha', windows: 2, frame: 'wood', vent: 'open', doorGap: true, floor: 'upper' }), [1.44, 2, 2, 2, 2, 1, 1])
})

test('the public API only takes a well-formed description', () => {
  assert.ok(isRoomDescription(town))
  assert.ok(!isRoomDescription({ ...town, build: 'glass' }))
  assert.ok(!isRoomDescription({ ...town, windows: 1.5 }))
  assert.ok(!isRoomDescription({ ...town, size: 40 }))
  assert.ok(!isRoomDescription(null))
})

test('random rooms and nights are repeatable, and the same room leaks differently on different nights', () => {
  assert.deepEqual(randomRoom(rng(3)), randomRoom(rng(3)))
  assert.notEqual(nightLeak(town, 1), nightLeak(town, 2))
})

test("a box learns a described room's rate from one shut night's curve, close to the truth", () => {
  const rooms = Array.from({ length: 60 }, (_, i) => learnedRoom(i + 1)).filter((x) => x.learned)
  assert.ok(rooms.length > 40, `only ${rooms.length} of 60 learned`)
  const off = rooms.map((x) => Math.abs(Math.log(x.learned! / x.truth))).sort((a, b) => a - b)
  assert.ok(off[off.length >> 1] < Math.log(1.1), 'median within 10%')
})
