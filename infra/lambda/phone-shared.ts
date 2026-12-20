// What the phone functions share: the registrations table (sample areas, families and neighbours), the switch that
// keeps real calls off, the overnight lows from Open-Meteo, and tonight's call plan.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { BatchWriteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'
import { COLD_NIGHT_C, overnightLow, planCalls, type CallArea, type AreaPlan, type Family, type HourlyTemps } from '../../core/src/index.ts'

export const phoneEnv = {
  table: process.env.PHONE_TABLE!,
  instanceId: process.env.CONNECT_INSTANCE_ID ?? '',
  bedtimeFlowId: process.env.BEDTIME_FLOW_ID ?? '',
  neighbourFlowId: process.env.NEIGHBOUR_FLOW_ID ?? '',
  apiUrl: process.env.API_URL ?? '',
  bucket: process.env.CLIPS_BUCKET ?? '',
}
/** The phone number calls would come from, once one is attached to the Connect instance (scripts/phone-number.mjs explains what that needs). */
export const NUMBER_PARAM = '/subahtak/phone/number'
/** Real calls stay off unless this reads "on" as well as a number being set. Nothing in this repository sets it. */
export const CALLS_PARAM = '/subahtak/phone/calls'

export const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })
const ssm = new SSMClient({})

export function log(metric: string, fields: Record<string, unknown>): void {
  console.log(JSON.stringify({ metric, ...fields }))
}

async function param(name: string): Promise<string | undefined> {
  try {
    return (await ssm.send(new GetParameterCommand({ Name: name }))).Parameter?.Value || undefined
  } catch {
    return undefined
  }
}

/** Whether a call may really be dialled tonight: a number is attached and calls are switched on. Neither is, in this deployment. */
export async function dialling(): Promise<{ number?: string; on: boolean }> {
  const [number, calls] = await Promise.all([param(NUMBER_PARAM), param(CALLS_PARAM)])
  return { number, on: Boolean(number) && calls === 'on' }
}

// ── sample registrations: real towns (only their coordinates go to Open-Meteo), made-up families with numbers that are obviously not real ──
export const SAMPLE_AREAS: CallArea[] = [
  { id: 'lucknow', name: 'Lucknow', nameHi: 'लखनऊ', lat: 26.85, lon: 80.95, sample: true },
  { id: 'kanpur', name: 'Kanpur', nameHi: 'कानपुर', lat: 26.45, lon: 80.33, sample: true },
  { id: 'varanasi', name: 'Varanasi', nameHi: 'वाराणसी', lat: 25.32, lon: 82.97, sample: true },
  { id: 'patna', name: 'Patna', nameHi: 'पटना', lat: 25.59, lon: 85.14, sample: true },
  { id: 'amritsar', name: 'Amritsar', nameHi: 'अमृतसर', lat: 31.63, lon: 74.87, sample: true },
  { id: 'shimla', name: 'Shimla', nameHi: 'शिमला', lat: 31.1, lon: 77.17, sample: true },
]
const PER_AREA: Record<string, number> = { lucknow: 4, kanpur: 3, varanasi: 2, patna: 3, amritsar: 3, shimla: 2 }
export const SAMPLE_FAMILIES: Family[] = SAMPLE_AREAS.flatMap((a, i) =>
  Array.from({ length: PER_AREA[a.id] }, (_, k) => {
    const n = i * 10 + k + 1
    return { id: `${a.id}-${k + 1}`, areaId: a.id, phone: `+91-90000-000${String(n).padStart(2, '0')}`, sample: true, sensitive: k === 0 }
  }),
)
/** The demo room's neighbour, for the alert chain's phone step. */
export const SAMPLE_NEIGHBOURS = [{ roomId: 'demo', id: 'ramesh', name: 'Ramesh ji (next door)', phone: '+91-90000-00099', sample: true }]
export type Neighbour = (typeof SAMPLE_NEIGHBOURS)[number]

/** Write the sample registrations once, the first time any phone function runs on an empty table. */
export async function ensureSamples(): Promise<void> {
  const r = await ddb.send(new QueryCommand({ TableName: phoneEnv.table, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': 'area' }, Limit: 1 }))
  if (r.Items?.length) return
  const items = [
    ...SAMPLE_AREAS.map((a) => ({ pk: 'area', sk: a.id, ...a })),
    ...SAMPLE_FAMILIES.map((f) => ({ pk: `family#${f.areaId}`, sk: f.id, ...f })),
    ...SAMPLE_NEIGHBOURS.map((n) => ({ pk: `neighbour#${n.roomId}`, sk: n.id, ...n })),
  ]
  for (let i = 0; i < items.length; i += 25) await ddb.send(new BatchWriteCommand({ RequestItems: { [phoneEnv.table]: items.slice(i, i + 25).map((Item) => ({ PutRequest: { Item } })) } }))
  log('samples-written', { items: items.length })
}

const query = async <T>(pk: string) => ((await ddb.send(new QueryCommand({ TableName: phoneEnv.table, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': pk } }))).Items ?? []) as T[]
export const areas = () => query<CallArea>('area')
export const familiesIn = (areaId: string) => query<Family>(`family#${areaId}`)
export const neighboursOf = (roomId: string) => query<Neighbour>(`neighbour#${roomId}`)

/** Tonight's coldest hour in each area, from Open-Meteo (free, no key). Only the areas' coordinates are sent. */
export async function overnightLows(list: CallArea[], from: number): Promise<Record<string, number | undefined>> {
  if (!list.length) return {}
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${list.map((a) => a.lat).join(',')}&longitude=${list.map((a) => a.lon).join(',')}&hourly=temperature_2m&timezone=Asia%2FKolkata&forecast_days=3`
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!r.ok) throw new Error(`Open-Meteo answered ${r.status}`)
  const body = (await r.json()) as HourlyTemps | HourlyTemps[]
  const each = Array.isArray(body) ? body : [body]
  return Object.fromEntries(list.map((a, i) => [a.id, each[i] ? overnightLow(each[i], from) : undefined]))
}

export interface RunArea extends Omit<AreaPlan, 'toCall' | 'toDial'> {
  wouldCall: number
  called: number
}
/** One night's check, as the site shows it: no phone numbers, only counts. */
export interface Run {
  at: number
  kind: 'scheduled' | 'check'
  threshold: number
  /** A number attached and calls switched on: false here, so every call is "would call". */
  dialling: boolean
  areas: RunArea[]
  families: number
  wouldCall: number
  called: number
  error?: string
}

/**
 * Check tonight: every area's overnight low against COLD_NIGHT_C, and who would be phoned. `place` dials one family
 * (only ever given families that are not samples, and only when dialling is on); otherwise the run logs who it would call.
 */
export async function checkTonight(kind: Run['kind'], place?: (f: Family) => Promise<boolean>): Promise<Run> {
  await ensureSamples()
  const now = Date.now()
  const list = await areas()
  const families = (await Promise.all(list.map((a) => familiesIn(a.id)))).flat()
  const dial = await dialling()
  let lows: Record<string, number | undefined> = {}
  let error: string | undefined
  try {
    lows = await overnightLows(list, now)
  } catch (e) {
    error = String(e).slice(0, 200)
    log('open-meteo-failed', { error })
  }
  const plans = planCalls(list, families, lows, { numberClaimed: dial.on && Boolean(place) })
  const out: RunArea[] = []
  for (const p of plans) {
    let called = 0
    for (const id of p.toDial) if (place && (await place(families.find((f) => f.id === id)!))) called++
    const wouldCall = p.toCall.length - called
    if (p.cold) console.log(`would call ${wouldCall} ${wouldCall === 1 ? 'family' : 'families'} in ${p.name} (overnight low ${p.low?.toFixed(1)} °C)`)
    const { toCall: _c, toDial: _d, ...rest } = p
    out.push({ ...rest, low: p.low === undefined ? undefined : Math.round(p.low * 10) / 10, wouldCall, called })
  }
  const run: Run = {
    at: now,
    kind,
    threshold: COLD_NIGHT_C,
    dialling: dial.on,
    areas: out,
    families: families.length,
    wouldCall: out.reduce((s, a) => s + a.wouldCall, 0),
    called: out.reduce((s, a) => s + a.called, 0),
    error,
  }
  log('tonight-checked', { kind, cold: out.filter((a) => a.cold).length, wouldCall: run.wouldCall, called: run.called, dialling: dial.on })
  await ddb.send(new PutCommand({ TableName: phoneEnv.table, Item: { pk: 'run', sk: kind === 'scheduled' ? 'latest' : 'check', ...run } }))
  if (kind === 'scheduled') await ddb.send(new PutCommand({ TableName: phoneEnv.table, Item: { pk: 'run', sk: `night#${new Date(now).toISOString()}`, ...run, expires: Math.floor(now / 1000) + 30 * 86_400 } }))
  return run
}

export async function getItem<T>(pk: string, sk: string): Promise<T | undefined> {
  const r = await ddb.send(new GetCommand({ TableName: phoneEnv.table, Key: { pk, sk } }))
  if (!r.Item) return undefined
  const { pk: _p, sk: _s, ...rest } = r.Item
  return rest as T
}
