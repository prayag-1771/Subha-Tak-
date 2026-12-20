// The always-on demo room. Once a minute EventBridge starts this function; it plays the next stretch
// of a winter night at `speed`× and publishes each reading to AWS IoT Core on the same topic a real
// box uses, so the simulated room goes through exactly the same rule, forecast and alert chain.
import { UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { DEFAULT_BASELINE, DEFAULT_CONTROLS, O2_OUTSIDE, RoomSim, learnAirChanges, nightLeak } from '../../core/src/index.ts'
import { ddb, env, getRoom, log, patchRoom, publish, recentReadings, type Room } from './shared.ts'

const FRAME_SIM_MS = 30_000
const RUN_MS = 54_000
const IDLE_MS = 20 * 60_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const istHour = (t: number) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(new Date(t)))

/** 10 PM IST on the evening of the given instant's IST date. */
export function tenPmIst(t: number): number {
  const ist = new Date(t + 5.5 * 3_600_000)
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 22, 0) - 5.5 * 3_600_000
}

/** Save where the night got to, unless the room was reset (a new night started) while this run played. */
async function saveLevels(roomId: string, levels: NonNullable<Room['sim']>['levels'], epoch: number) {
  await ddb
    .send(
      new UpdateCommand({
        TableName: env.rooms,
        Key: { roomId },
        UpdateExpression: 'SET sim.levels = :l REMOVE sim.leaseUntil',
        ConditionExpression: 'sim.epoch = :e',
        ExpressionAttributeValues: { ':l': levels, ':e': epoch },
      }),
    )
    .catch(() => log('sim-save-skipped', { roomId, reason: 'room was reset during this run' }))
}

/** Only one run plays the night at a time: take a short lease, or leave if another run holds it. */
async function takeLease(roomId: string): Promise<boolean> {
  const now = Date.now()
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: env.rooms,
        Key: { roomId },
        UpdateExpression: 'SET sim.leaseUntil = :until',
        ConditionExpression: 'attribute_not_exists(sim.leaseUntil) OR sim.leaseUntil < :now',
        ExpressionAttributeValues: { ':until': now + RUN_MS + 15_000, ':now': now },
      }),
    )
    return true
  } catch {
    return false
  }
}

/** Morning: learn the room from last night's sealed build-up, then set the room up for the next night. */
export async function nextNight(room: Room, now: number) {
  const sim = room.sim!
  const rows = await recentReadings(room.roomId, sim.nightStartedAt, 5000, now)
  // learn only from the first clean build-up: stop at the danger line, or as soon as the curve turns
  // (a window opened, the fan came on), because after that the room is no longer breathing as it does sealed
  let end = rows.length
  let top = 0
  for (let i = 0; i < rows.length; i++) {
    top = Math.max(top, rows[i].index)
    if (rows[i].index >= 100 || (top > 20 && rows[i].index < 0.9 * top)) {
      end = i
      break
    }
  }
  const learned = learnAirChanges(rows.slice(0, end).map((r) => ({ t: r.t, v: r.index })))
  if (learned) {
    await patchRoom(room.roomId, {
      knownAirChanges: learned.airChangesPerHour,
      learned: { at: Date.now(), r2: learned.r2, minutes: learned.minutes, source: `night ${sim.night}` },
    })
    log('learned', { roomId: room.roomId, ...learned })
  }
  // the next 10 PM on the room's clock, never one this night has already passed
  let start = tenPmIst(now)
  if (start <= now) start += 24 * 3_600_000
  await ddb.send(
    new UpdateCommand({
      TableName: env.rooms,
      Key: { roomId: room.roomId },
      UpdateExpression: 'SET sim.night = :n, sim.nightStartedAt = :s, sim.controls = :c, sim.levels = :l, sim.epoch = :e',
      ExpressionAttributeValues: {
        ':n': sim.night + 1,
        ':s': start,
        ':c': { ...DEFAULT_CONTROLS, heater: sim.controls.heater === 'off' ? DEFAULT_CONTROLS.heater : sim.controls.heater },
        ':l': { t: start, smoke: 0, gas: 0, air: 0, temp: 13, rh: 55, o2: O2_OUTSIDE },
        ':e': Date.now(),
      },
    }),
  )
}

export async function handler(): Promise<void> {
  const roomId = 'demo'
  let room = await getRoom(roomId)
  if (!room?.sim?.running) return
  // nobody has looked at the demo for a while: let the night wait (saves credits); a page view wakes it
  if (Date.now() - (room.viewedAt ?? 0) > IDLE_MS) return log('sim-idle', { lastViewed: room.viewedAt ?? null })
  if (!(await takeLease(roomId))) return log('sim-skipped', { reason: 'another run is playing the night' })
  room = (await getRoom(roomId))!
  const night = room.sim!.epoch
  const sim = new RoomSim(room.sim!.levels.t, room.baseline ?? DEFAULT_BASELINE, Date.now() & 0xffff)
  sim.state = { o2: O2_OUTSIDE, ...room.sim!.levels }
  // a described room leaks as it is built, a little differently each night with the cold and the wind
  const leak = room.description ? nightLeak(room.description, room.sim!.night) : undefined
  const end = Date.now() + RUN_MS
  for (let i = 0; Date.now() < end; i++) {
    if (i > 0 && i % 6 === 0) {
      room = await getRoom(roomId)
      if (!room?.sim?.running || room.sim.epoch !== night) break // paused, or reset to a new night
    }
    const s = room!.sim!
    const reading = sim.step(FRAME_SIM_MS, { ...s.controls, leak })
    await publish(`subahtak/${roomId}/telemetry`, reading)
    const hour = istHour(reading.t)
    if (hour >= 7 && hour < 12 && reading.t - s.nightStartedAt > 3 * 3_600_000) {
      await nextNight(room!, reading.t)
      // hand the lease back, so the next tick starts the new night at once instead of waiting it out
      await ddb.send(new UpdateCommand({ TableName: env.rooms, Key: { roomId }, UpdateExpression: 'SET sim.leaseUntil = :zero', ExpressionAttributeValues: { ':zero': 0 } }))
      return
    }
    await sleep(FRAME_SIM_MS / Math.max(1, s.speed))
  }
  await saveLevels(roomId, { ...sim.state }, night)
}
