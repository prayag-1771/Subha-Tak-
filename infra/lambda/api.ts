// HTTP API for the two web pages (the phone in the room and the family's dashboard) and for setup.
// Reads are open; setup, calibration and experiment routes need the admin PIN kept in SSM.
import { PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import type { APIGatewayProxyEventV2 } from 'aws-lambda'
import { DEFAULT_BASELINE, DEFAULT_CONTROLS, isRoomDescription, learnAirChanges, shadowView, thingName, type RoomControls } from '../../core/src/index.ts'
import { acknowledge } from './ack.ts'
import { AIR_MODEL, describeAir } from './air.ts'
import { boxShadow, clearReadings, dangerLine, ddb, desire, env, getRoom, json, newLinkCode, patchRoom, putRoom, recentReadings, type Room } from './shared.ts'
import { param } from './voice.ts'
import { nextNight, tenPmIst } from './simulator.ts'

const MIN = 60_000

function publicRoom(room: Room, admin: boolean) {
  const { contacts, waiting, calibration, closedIncidentId, linkCode, ...rest } = room
  // the night's 2-minute trace only feeds the oxygen fit; pages don't need it
  const state = rest.state?.oxygen ? { ...rest.state, oxygen: { ...rest.state.oxygen, trace: undefined } } : rest.state
  return {
    ...rest,
    state,
    contacts: (contacts ?? []).map((c) => ({ name: c.name, role: c.role })),
    waiting: waiting ? { step: waiting.step, since: waiting.since } : undefined,
    // the demo room's code is public so anyone can try the Telegram alerts; a real room's needs the PIN
    linkCode: admin || room.kind === 'sim' ? linkCode : undefined,
  }
}

/** Update fields inside `sim` one by one, so the simulator's own writes to sim.levels are never overwritten. */
async function setSim(roomId: string, fields: Record<string, unknown>) {
  const keys = Object.keys(fields)
  if (!keys.length) return
  await ddb.send(
    new UpdateCommand({
      TableName: env.rooms,
      Key: { roomId },
      UpdateExpression: `SET ${keys.map((_, i) => `sim.#f${i} = :v${i}`).join(', ')}`,
      ExpressionAttributeNames: Object.fromEntries(keys.map((k, i) => [`#f${i}`, k])),
      ExpressionAttributeValues: Object.fromEntries(keys.map((k, i) => [`:v${i}`, fields[k]])),
    }),
  )
}

async function query(table: string, roomId: string, limit: number) {
  const r = await ddb.send(new QueryCommand({ TableName: table, KeyConditionExpression: 'roomId = :r', ExpressionAttributeValues: { ':r': roomId }, ScanIndexForward: false, Limit: limit }))
  return r.Items ?? []
}

export async function handler(event: APIGatewayProxyEventV2) {
  const method = event.requestContext.http.method
  const parts = event.rawPath.split('/').filter(Boolean) // rooms/{id}/...
  if (method === 'OPTIONS') return json(204, {})
  if (parts[0] === 'air' && method === 'POST') return air(event)
  if (parts[0] !== 'rooms' || !parts[1] || !/^[a-z0-9-]{1,32}$/.test(parts[1])) return json(404, { error: 'not found' })
  const roomId = parts[1]
  const action = parts.slice(2).join('/')
  const body = event.body ? JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body) : {}
  const pin = await param('/subahtak/admin-pin', true)
  const admin = Boolean(pin) && event.headers?.['x-admin-pin'] === pin
  const room = await getRoom(roomId)

  if (method === 'GET') {
    if (!room) return json(404, { error: 'room not found' })
    if (action === '') {
      // keep the simulated night playing while someone is watching (one write a minute at most)
      if (room.kind === 'sim' && Date.now() - (room.viewedAt ?? 0) > 60_000) await patchRoom(roomId, { viewedAt: Date.now() })
      return json(200, publicRoom(room, admin))
    }
    if (action === 'readings') {
      const minutes = Math.min(Number(event.queryStringParameters?.minutes ?? 120), 12 * 60)
      const until = room.state?.t ?? Date.now()
      const rows = await recentReadings(roomId, until - minutes * MIN, 3000, until)
      return json(
        200,
        rows.map(({ t, index, driver, pm25, pm1, pm10, gas, air, temp, rh, fan }) => ({ t, index, driver, pm25, pm1, pm10, gas, air, temp, rh, fan })),
      )
    }
    if (action === 'incidents') return json(200, await query(env.incidents, roomId, 10))
    if (action === 'validation') return json(200, await query(env.validation, roomId, 50))
    if (action === 'box') {
      // a box on Wi-Fi: what the cloud wants it to hold against what it reports holding (its thing's shadow)
      const doc = await boxShadow(roomId)
      return doc ? json(200, shadowView(thingName(roomId), doc)) : json(404, { error: 'this room has no box shadow' })
    }
    return json(404, { error: 'not found' })
  }

  if (method !== 'POST') return json(405, { error: 'method not allowed' })

  // ── open to anyone with the room link ──
  if (action === 'ack') return json(200, { released: await acknowledge(roomId, String(body.by ?? 'room')) })
  if (action === 'controls') {
    if (room?.kind !== 'sim' || !room.sim) return json(400, { error: 'controls only apply to the simulated room' })
    const allowed: Partial<RoomControls> = {}
    if (['closed', 'crack', 'open'].includes(body.window)) allowed.window = body.window
    if (['closed', 'ajar'].includes(body.door)) allowed.door = body.door
    if (['gas-heater', 'angithi', 'off'].includes(body.heater)) allowed.heater = body.heater
    if (typeof body.fan === 'boolean') allowed.fan = body.fan
    const controls = { ...room.sim.controls, ...allowed }
    await setSim(roomId, { controls })
    if (typeof body.hasFan === 'boolean') await patchRoom(roomId, { hasFan: body.hasFan })
    if (typeof body.sensitive === 'boolean') await patchRoom(roomId, { sensitive: body.sensitive })
    return json(200, { controls })
  }

  // ── setup and experiments need the admin PIN ──
  if (!admin) return json(403, { error: 'admin PIN required' })

  if (action === 'setup') {
    const kind = body.kind === 'sim' ? 'sim' : 'device'
    const now = Date.now()
    const keep = room && !body.reset
    const next: Room = {
      roomId,
      kind,
      name: String(body.name ?? room?.name ?? 'Sunita ji ka kamra'),
      person: String(body.person ?? room?.person ?? 'Sunita ji'),
      heater: ['gas-heater', 'angithi'].includes(body.heater) ? body.heater : (room?.heater ?? 'gas-heater'),
      hasFan: typeof body.hasFan === 'boolean' ? body.hasFan : (room?.hasFan ?? true),
      sensitive: typeof body.sensitive === 'boolean' ? body.sensitive : room?.sensitive,
      linkCode: room?.linkCode ?? newLinkCode(),
      contacts: room?.contacts ?? [],
      baseline: kind === 'sim' ? DEFAULT_BASELINE : keep ? room?.baseline : undefined,
      knownAirChanges: keep ? room?.knownAirChanges : undefined,
      learned: keep ? room?.learned : undefined,
    }
    if (kind === 'sim') {
      const start = tenPmIst(now)
      next.sim = {
        running: body.running !== false,
        speed: Math.min(Math.max(Number(body.speed ?? 20), 1), 60),
        night: 1,
        epoch: now,
        nightStartedAt: start,
        controls: { ...DEFAULT_CONTROLS, heater: next.heater },
        levels: { t: start, smoke: 0, gas: 0, air: 0, temp: 13, rh: 55, o2: 20.9 },
      }
    }
    if (body.reset) await clearReadings(roomId)
    await putRoom(next)
    // a box on Wi-Fi keeps the room's danger line itself, so it holds the right one with the internet down
    if (typeof body.sensitive === 'boolean') await desire(next, { line: dangerLine(next) })
    return json(200, publicRoom(next, true))
  }
  if (!room) return json(404, { error: 'room not found' })

  if (action === 'sim') {
    if (!room.sim) return json(400, { error: 'not a simulated room' })
    const change: Record<string, unknown> = {}
    if (body.action === 'pause') change.running = false
    if (body.action === 'start') change.running = true
    if (body.speed) change.speed = Math.min(Math.max(Number(body.speed), 1), 60)
    if (body.action === 'next-night') {
      // for demos: end tonight now and start the next one at 10 PM on the room's clock
      await nextNight(room, room.state?.t ?? room.sim.levels.t)
      await setSim(roomId, { ...change, running: true })
      return json(200, { nextNight: true })
    }
    await setSim(roomId, change)
    return json(200, { ...room.sim, ...change })
  }
  if (action === 'calibrate') {
    // the next ten readings, taken in clean air, become this box's baseline
    await patchRoom(roomId, { baseline: undefined, calibration: [] })
    return json(200, { calibrating: true })
  }
  if (action === 'describe') {
    // how the room is built: the air model turns it into a rate the oxygen estimate can use before the curve says enough
    if (!isRoomDescription(body.description)) return json(400, { error: 'describe the room: size, build, windows, frame, vent, doorGap, floor' })
    const t0 = Date.now()
    const [ach] = (await describeAir([body.description])) ?? []
    if (ach === undefined) return json(503, { error: 'the air model is not deployed (scripts/train-air.mjs)' })
    await patchRoom(roomId, { description: body.description, described: ach, describedBy: { model: AIR_MODEL, at: Date.now() } })
    return json(200, { described: ach, model: AIR_MODEL, ms: Date.now() - t0 })
  }
  if (action === 'learn') {
    const from = Number(body.from)
    const to = Number(body.to ?? room.state?.t ?? Date.now())
    const rows = (await recentReadings(roomId, from, 5000)).filter((r) => r.t <= to)
    const learned = learnAirChanges(
      rows.map((r) => ({ t: r.t, v: r.index })),
      { minMinutes: Number(body.minMinutes ?? 10) },
    )
    if (!learned) return json(422, { error: 'that stretch does not pin the room down (needs a long, clean curve)' })
    await patchRoom(roomId, { knownAirChanges: learned.airChangesPerHour, learned: { at: Date.now(), r2: learned.r2, minutes: learned.minutes, source: 'calibration run' } })
    return json(200, learned)
  }
  if (action === 'forget') {
    await patchRoom(roomId, { knownAirChanges: undefined, learned: undefined })
    return json(200, { forgotten: true })
  }
  if (action === 'validation/start') {
    const validation = { active: true, runId: new Date().toISOString(), startedAt: room.state?.t ?? Date.now() }
    await patchRoom(roomId, { validation })
    return json(200, validation)
  }
  if (action === 'sensor-check') {
    // independent check of the dust sensor: our median PM2.5 over the last 3 minutes next to a
    // reference reading taken at the same time (a government station, or a calibrated monitor)
    const reference = Number(body.referencePm25)
    if (!(reference > 0)) return json(400, { error: 'referencePm25 must be a positive number' })
    const until = room.state?.t ?? Date.now()
    const rows = await recentReadings(roomId, until - 3 * MIN)
    if (rows.length < 5) return json(422, { error: 'need at least 5 readings from the last 3 minutes' })
    const sorted = rows.map((r) => r.pm25).sort((a, b) => a - b)
    const ours = sorted[sorted.length >> 1]
    const item = {
      roomId,
      runId: `check#${new Date().toISOString()}`,
      type: 'sensor',
      at: until,
      oursPm25: ours,
      referencePm25: reference,
      differencePct: Math.round(((ours - reference) / reference) * 1000) / 10,
      source: String(body.source ?? 'reference monitor').slice(0, 80),
      samples: rows.length,
    }
    await ddb.send(new PutCommand({ TableName: env.validation, Item: item }))
    return json(200, item)
  }
  if (action === 'validation/stop') {
    await patchRoom(roomId, { validation: room.validation ? { ...room.validation, active: false } : undefined })
    return json(200, { stopped: true })
  }
  return json(404, { error: 'not found' })
}

/** POST /air {rooms: [description, …]}: the air model's rate for each, for the planner and the 200-night test. Open, like the reads. */
async function air(event: APIGatewayProxyEventV2) {
  const raw = event.body ? (event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body) : ''
  if (raw.length > 200_000) return json(413, { error: 'too many rooms' })
  const rooms = (JSON.parse(raw || '{}') as { rooms?: unknown[] }).rooms
  if (!Array.isArray(rooms) || !rooms.length || rooms.length > 250 || !rooms.every(isRoomDescription)) return json(400, { error: 'send {rooms: [...]}, 1 to 250 room descriptions' })
  const t0 = Date.now()
  const ach = await describeAir(rooms)
  if (!ach) return json(503, { error: 'the air model is not deployed (scripts/train-air.mjs)' })
  return json(200, { ach, model: AIR_MODEL, ms: Date.now() - t0 })
}
