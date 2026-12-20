import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { BatchWriteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { GetThingShadowCommand, IoTDataPlaneClient, PublishCommand, UpdateThingShadowCommand } from '@aws-sdk/client-iot-data-plane'
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge'
import { shadowDesired, thingName, type Baseline, type BoxState, type Forecast, type Heater, type Oxygen, type Reading, type RoomControls, type RoomDescription } from '../../core/src/index.ts'

export const env = {
  rooms: process.env.ROOMS_TABLE!,
  readings: process.env.READINGS_TABLE!,
  incidents: process.env.INCIDENTS_TABLE!,
  validation: process.env.VALIDATION_TABLE!,
  bucket: process.env.AUDIO_BUCKET!,
  bus: process.env.EVENT_BUS!,
  iotEndpoint: process.env.IOT_ENDPOINT!,
}

export const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })
const iot = new IoTDataPlaneClient({ endpoint: `https://${env.iotEndpoint}` })
const events = new EventBridgeClient({})

export interface Contact {
  chatId: number
  name: string
  role: 'family' | 'neighbour'
}

export interface Room {
  roomId: string
  kind: 'sim' | 'device'
  name: string
  person: string
  heater: Heater
  /** Whether the room has an exhaust fan the box can switch on. */
  hasFan: boolean
  /** A baby, an elderly person, a pregnant woman or someone with heart or lung disease sleeps here: warn earlier. */
  sensitive?: boolean
  baseline?: Baseline
  calibration?: Reading[]
  knownAirChanges?: number
  /** Floor area relative to a small 10 × 10 ft bedroom, and how many sleep here: the oxygen estimate needs both. */
  size?: number
  sleepers?: number
  /** How the room is built, as the family described it. */
  description?: RoomDescription
  /** Air changes an hour the air model (SageMaker) gives that description, with the window and door shut, before any curve is measured. */
  described?: number
  describedBy?: { model: string; at: number }
  learned?: { at: number; r2: number; minutes: number; source: string }
  contacts?: Contact[]
  /** Short code a family member sends to the Telegram bot to link this room. */
  linkCode: string
  state?: {
    t: number
    index: number
    driver: Forecast['driver']
    parts: { smoke: number; gas: number; air: number }
    reading: Reading
    forecast: Forecast
    /** Estimated oxygen: no sensor measures it, it follows from the heater, the room and how fast the air changes. */
    oxygen?: Oxygen
    /** The oxygen line last handed to the box (exhaust units), so it can run the fan for the oxygen if the internet goes. */
    boxLine?: { on: number; off: number; sentAt: number }
    updatedAt: number
  }
  episode?: {
    startedAt: number
    warnedAt?: number
    warnedFor?: number
    /** What the warning was about: the air reaching its line, or the oxygen reaching the cut-off. */
    warnedCause?: 'air' | 'oxygen'
    safeAt?: number
    incidentId?: string
    clearSince?: number
    cleanSince?: number
    soonStreak?: number
    calmStreak?: number
    /** Room-clock time each streak began: a streak must also last, since a real box reads every 2 s. */
    soonSince?: number
    calmSince?: number
    /** The box's own danger flags in its last reading: it reached its air line or its oxygen line and ran the fan by itself. */
    boxDanger?: boolean
  }
  /** Step Functions task token while the alert chain waits for someone to respond (written by notify only). */
  waiting?: { token: string; step: string; since: number; incidentId: string }
  /** Last time a page looked at this room (the simulated room only plays while someone is watching). */
  viewedAt?: number
  /** Set by the alert chain when it closes an incident; ingest reads it to end the incident (avoids a write race). */
  closedIncidentId?: string
  /** The last thing the room's phone should say or show; the room page polls it. */
  lastMessage?: { id: string; kind: string; hi: string; en: string; audioUrl?: string; at: number; alarm: boolean; by?: string }
  validation?: {
    active: boolean
    runId: string
    startedAt: number
    forecastMadeAt?: number
    forecastAt?: number
    window?: [number, number]
  }
  sim?: {
    running: boolean
    speed: number
    night: number
    nightStartedAt: number
    controls: RoomControls
    levels: { t: number; smoke: number; gas: number; air: number; temp: number; rh: number; o2?: number }
    leaseUntil?: number
    /** Changes every time a new night starts, so a run that began before a reset never overwrites it. */
    epoch: number
  }
}

export async function getRoom(roomId: string): Promise<Room | undefined> {
  const r = await ddb.send(new GetCommand({ TableName: env.rooms, Key: { roomId } }))
  return r.Item as Room | undefined
}

export async function putRoom(room: Room): Promise<void> {
  await ddb.send(new PutCommand({ TableName: env.rooms, Item: room }))
}

/** Set a few top-level attributes without rewriting the whole room (other writers touch other fields). */
export async function patchRoom(roomId: string, fields: Partial<Room>): Promise<void> {
  const keys = Object.keys(fields).filter((k) => (fields as Record<string, unknown>)[k] !== undefined)
  const removed = Object.keys(fields).filter((k) => (fields as Record<string, unknown>)[k] === undefined)
  if (!keys.length && !removed.length) return
  const names: Record<string, string> = {}
  const values: Record<string, unknown> = {}
  keys.forEach((k, i) => {
    names[`#k${i}`] = k
    values[`:v${i}`] = (fields as Record<string, unknown>)[k]
  })
  removed.forEach((k, i) => (names[`#r${i}`] = k))
  const set = keys.length ? `SET ${keys.map((_, i) => `#k${i} = :v${i}`).join(', ')}` : ''
  const remove = removed.length ? ` REMOVE ${removed.map((_, i) => `#r${i}`).join(', ')}` : ''
  await ddb.send(
    new UpdateCommand({
      TableName: env.rooms,
      Key: { roomId },
      UpdateExpression: `${set}${remove}`.trim(),
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: keys.length ? values : undefined,
    }),
  )
}

export interface StoredReading extends Reading {
  roomId: string
  index: number
  driver: Forecast['driver']
  expires: number
}

export async function recentReadings(roomId: string, sinceT: number, limit = 1500, untilT = Number.MAX_SAFE_INTEGER): Promise<StoredReading[]> {
  const out: StoredReading[] = []
  let start: Record<string, unknown> | undefined
  do {
    const r = await ddb.send(
      new QueryCommand({
        TableName: env.readings,
        KeyConditionExpression: 'roomId = :r AND t BETWEEN :s AND :e',
        ExpressionAttributeValues: { ':r': roomId, ':s': sinceT, ':e': untilT },
        ExclusiveStartKey: start,
      }),
    )
    out.push(...((r.Items ?? []) as StoredReading[]))
    start = r.LastEvaluatedKey
  } while (start && out.length < limit)
  return out
}

/** Remove every stored reading of a room (a reset starts its night from a clean slate). */
export async function clearReadings(roomId: string): Promise<number> {
  const rows = await recentReadings(roomId, 0, 100_000)
  for (let i = 0; i < rows.length; i += 25) {
    await ddb.send(
      new BatchWriteCommand({
        RequestItems: { [env.readings]: rows.slice(i, i + 25).map((r) => ({ DeleteRequest: { Key: { roomId, t: r.t } } })) },
      }),
    )
  }
  return rows.length
}

export async function publish(topic: string, payload: unknown): Promise<void> {
  await iot.send(new PublishCommand({ topic, qos: 0, payload: Buffer.from(JSON.stringify(payload)) }))
}

/**
 * What the cloud wants a room's box to hold (fan, screen line, oxygen line, danger line), written to its thing's
 * classic shadow beside the command it publishes, so a box that was offline catches up when it reconnects. Only
 * rooms with a real box: the demo room's simulator reads its controls instead. Never fails the caller.
 */
export async function desire(room: Pick<Room, 'roomId' | 'kind'>, state: BoxState): Promise<void> {
  const doc = shadowDesired(state)
  if (room.kind !== 'device' || !doc) return
  try {
    await iot.send(new UpdateThingShadowCommand({ thingName: thingName(room.roomId), payload: Buffer.from(JSON.stringify(doc)) }))
  } catch (e) {
    log('shadow-failed', { roomId: room.roomId, error: String(e) })
  }
}

/** A room's box shadow as stored, or undefined when it has none. */
export async function boxShadow(roomId: string): Promise<unknown> {
  try {
    const r = await iot.send(new GetThingShadowCommand({ thingName: thingName(roomId) }))
    return r.payload ? JSON.parse(Buffer.from(r.payload).toString()) : undefined
  } catch (e) {
    if ((e as { name?: string }).name === 'ResourceNotFoundException') return undefined
    throw e
  }
}

export type EventType = 'BedtimeWarning' | 'ForecastSafe' | 'AirDangerous'

export async function emit(type: EventType, detail: Record<string, unknown>): Promise<void> {
  await events.send(new PutEventsCommand({ Entries: [{ EventBusName: env.bus, Source: 'subahtak.room', DetailType: type, Detail: JSON.stringify(detail) }] }))
}

export function json(status: number, body: unknown) {
  return {
    statusCode: status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    body: JSON.stringify(body),
  }
}

/** One structured log line per notable event; CloudWatch metric filters read these. */
export function log(metric: string, fields: Record<string, unknown>): void {
  console.log(JSON.stringify({ metric, ...fields }))
}

export function newLinkCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('')
}

/** What the oxygen estimate needs to know about a room: what the family told us, or the demo room's settings. */
export const oxygenSetup = (room: Room) => ({ heater: room.heater, size: room.size ?? room.sim?.controls.size ?? 1, sleepers: room.sleepers ?? room.sim?.controls.sleepers ?? 2 })

/** The room's danger line on the Smoke-Gas Index: 100, or 80 where someone more vulnerable sleeps. */
export const dangerLine = (room: Pick<Room, 'sensitive'>) => (room.sensitive ? 80 : 100)
