// The health worker's cold-night list, for a signed-in worker (the HTTP API's JWT authorizer lets nobody else in).
// Tonight's temperatures come from Open-Meteo, asked once an evening with nothing but the areas' coordinates and kept
// in DynamoDB; the described rooms' air from the SageMaker air model; one sample room from the site's live demo room.
// The rooms are the seeded sample: no real household is stored anywhere.
import { createHash } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb'
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { DEMO_ROOM_ID, boxReportOf, nightOf, openMeteoUrl, parseOpenMeteo, sampleAreas, savedNight, wardReport, type Area, type LiveRoom, type Night, type NightWeather, type WardData } from '../../core/src/index.ts'
import { AIR_MODEL, describeAir } from './air.ts'

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })
const TABLE = process.env.CACHE_TABLE!
const MAIN_API = process.env.MAIN_API_URL ?? ''
const DAY = 86_400_000

const json = (status: number, body: unknown) => ({ statusCode: status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) })
const log = (metric: string, fields: Record<string, unknown>) => console.log(JSON.stringify({ metric, ...fields }))

async function cached<T>(key: string): Promise<T | undefined> {
  const r = await ddb.send(new GetCommand({ TableName: TABLE, Key: { key } })).catch(() => undefined)
  return r?.Item?.value as T | undefined
}
async function keep(key: string, value: unknown, days: number) {
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { key, value, at: Date.now(), expires: Math.floor((Date.now() + days * DAY) / 1000) } })).catch((e) => log('cache-write-failed', { key, error: String(e) }))
}

/** Tonight's hours for every area: kept from earlier this evening, or fetched now, or the saved night, labelled as such. */
async function tonight(areas: Area[], n: Night): Promise<Record<string, NightWeather | undefined>> {
  const key = `weather#${n.date}`
  const kept = await cached<Record<string, NightWeather>>(key)
  if (kept && areas.every((a) => kept[a.id])) return Object.fromEntries(Object.entries(kept).map(([id, w]) => [id, { ...w, source: 'cached' as const }]))
  try {
    const t0 = Date.now()
    const r = await fetch(openMeteoUrl(areas), { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'subahtak-ward' } })
    if (!r.ok) throw new Error(`open-meteo ${r.status}`)
    const got = parseOpenMeteo(await r.json(), n, Date.now())
    const out = Object.fromEntries(areas.map((a, i) => [a.id, got[i] ?? savedNight(n, a.id, 'fallback')]))
    log('open-meteo', { ms: Date.now() - t0, areas: got.filter(Boolean).length })
    if (got.every(Boolean)) await keep(key, out, 3)
    return out
  } catch (e) {
    log('open-meteo-failed', { error: String(e) })
    return Object.fromEntries(areas.map((a) => [a.id, savedNight(n, a.id, 'fallback')]))
  }
}

/** The air model's rate for every described room, asked once a week for the same rooms; undefined when it cannot be reached. */
async function described(areas: Area[]): Promise<{ rates: Map<string, number>; model?: string }> {
  const rooms = areas.flatMap((a) => a.rooms).filter((r) => r.description)
  const key = `air#${createHash('sha256')
    .update(JSON.stringify(rooms.map((r) => r.description)))
    .digest('hex')
    .slice(0, 24)}`
  let ach = await cached<number[]>(key)
  if (!ach) {
    const t0 = Date.now()
    ach = await describeAir(rooms.map((r) => r.description!)).catch((e) => (log('air-failed', { error: String(e) }), undefined))
    log('air', { ms: Date.now() - t0, rooms: rooms.length, ok: Boolean(ach) })
    if (ach) await keep(key, ach, 7)
  }
  if (!ach || ach.length !== rooms.length) return { rates: new Map() }
  return { rates: new Map(rooms.map((r, i) => [r.id, ach![i]])), model: AIR_MODEL }
}

/** The site's demo room, read through the main API the way any page reads it. */
async function demoRoom(): Promise<LiveRoom | undefined> {
  if (!MAIN_API) return undefined
  try {
    const r = await fetch(`${MAIN_API}/rooms/demo`, { signal: AbortSignal.timeout(4000) })
    return r.ok ? ((await r.json()) as LiveRoom) : undefined
  } catch (e) {
    log('demo-failed', { error: String(e) })
    return undefined
  }
}

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer) {
  if (event.requestContext.http.method !== 'GET' || !event.rawPath.startsWith('/ward')) return json(404, { error: 'not found' })
  const claims = event.requestContext.authorizer?.jwt?.claims ?? {}
  const now = Date.now()
  const n = nightOf(now)
  const areas = sampleAreas()
  const [weather, air, live] = await Promise.all([tonight(areas, n), described(areas), demoRoom()])
  for (const a of areas)
    for (const r of a.rooms) {
      const ach = air.rates.get(r.id)
      if (ach) r.described = ach
    }
  // one sample room stands for the site's live demo room: its box, its heater, its family
  const demo = areas.flatMap((a) => a.rooms).find((r) => r.id === DEMO_ROOM_ID)
  if (demo && live) {
    demo.box = true
    demo.phone = true
    demo.tonight = { ...boxReportOf(live, n, now), from: 'demo' }
    if (live.heater) demo.heater = live.heater
    demo.sensitive = Boolean(live.sensitive)
    demo.sleepers = live.sim?.controls?.sleepers ?? demo.sleepers
    demo.size = live.sim?.controls?.size ?? 1
  }
  const all = areas.flatMap((a) => a.rooms)
  const data: WardData = {
    night: n,
    generatedAt: now,
    // an ID token carries the worker's email; an access token only the user's id
    worker: String(claims.email ?? claims.username ?? 'worker'),
    air: { model: air.model, described: all.filter((r) => r.described).length, rooms: all.length },
    demo: { linked: Boolean(demo && live), online: Boolean(demo?.tonight?.online && live) },
    areas: wardReport(areas, weather, n),
  }
  log('ward', { areas: data.areas.length, weather: data.areas[0]?.weather.source, air: data.air.model ?? 'formula', demo: data.demo?.online })
  return json(200, data)
}
