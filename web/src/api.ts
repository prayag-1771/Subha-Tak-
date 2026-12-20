import { useEffect, useRef, useState } from 'react'
import type { Forecast, Heater, Oxygen, Reading, RoomControls, RoomDescription } from '../../core/src/index.ts'

export interface RoomView {
  roomId: string
  kind: 'sim' | 'device'
  name: string
  person: string
  heater: Heater
  hasFan: boolean
  /** Someone more vulnerable sleeps here: the room's danger line is 80 instead of 100. */
  sensitive?: boolean
  knownAirChanges?: number
  size?: number
  sleepers?: number
  described?: number
  description?: RoomDescription
  describedBy?: { model: string; at: number }
  learned?: { at: number; r2: number; minutes: number; source: string }
  contacts: { name: string; role: 'family' | 'neighbour' }[]
  linkCode?: string
  state?: {
    t: number
    index: number
    driver: Forecast['driver']
    parts: { smoke: number; gas: number; air: number }
    reading: Reading
    forecast: Forecast
    /** The oxygen estimate (its night trace stays in the cloud). */
    oxygen?: Omit<Oxygen, 'trace'>
    /** The oxygen line last handed to the box, in exhaust units. */
    boxLine?: { on: number; off: number; sentAt: number }
    updatedAt: number
  }
  episode?: { startedAt: number; warnedAt?: number; warnedFor?: number; warnedCause?: 'air' | 'oxygen'; safeAt?: number; incidentId?: string }
  waiting?: { step: string; since: number }
  validation?: { active: boolean; runId: string; startedAt: number; forecastMadeAt?: number; forecastAt?: number; window?: [number, number] }
  lastMessage?: { id: string; kind: string; hi: string; en: string; audioUrl?: string; at: number; alarm: boolean; by?: string }
  sim?: { running: boolean; speed: number; night: number; nightStartedAt: number; controls: RoomControls }
}

export interface ReadingRow {
  t: number
  index: number
  driver: Forecast['driver']
  pm25: number
  pm1?: number
  pm10?: number
  gas: number
  air: number
  temp: number
  rh: number
  fan?: boolean
}

export interface Incident {
  incidentId: string
  /** What started it: the air over its line, or the oxygen estimate at the cut-off. */
  cause?: 'air' | 'oxygen'
  status: 'open' | 'acknowledged' | 'closed' | 'unresolved'
  startedAt: number
  openedAt: number
  ackBy?: string
  ackAt?: number
  closedAt?: number
  steps: { at: number; step: string; sent?: number; fan?: boolean; by?: string; waitingAt?: string }[]
}

export interface SensorCheck {
  runId: string
  type: 'sensor'
  at: number
  oursPm25: number
  referencePm25: number
  differencePct: number
  source: string
  samples: number
}

export interface ValidationRun {
  type?: undefined
  runId: string
  startedAt: number
  forecastMadeAt?: number
  forecastAt?: number
  window?: [number, number]
  actualAt: number
  errorMin: number | null
  leadMin: number
  insideWindow: boolean
  knownAirChanges: number | null
}

interface Config {
  apiUrl: string
  botUsername?: string
  /** The phone stack's endpoint for the call simulator (SubahTakPhone), when it is deployed. */
  phoneUrl?: string
  /** Ask Subah Tak's answering function (SubahTakAsk), when it is deployed. */
  askUrl?: string
  /** The health worker's view (SubahTakWard stack): its API, sign-in and map key. Absent until that stack is deployed. */
  ward?: { apiUrl: string; region: string; userPoolId: string; clientId: string; loginDomain: string; mapKey?: string }
}

let configPromise: Promise<Config> | undefined
export function config(): Promise<Config> {
  configPromise ??= fetch('/config.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .catch(() => ({ apiUrl: import.meta.env.VITE_API_URL ?? '' }))
  return configPromise
}

export async function get<T>(path: string): Promise<T> {
  const { apiUrl } = await config()
  const r = await fetch(`${apiUrl}${path}`, { cache: 'no-store' })
  if (!r.ok) throw new Error(`${r.status}`)
  return r.json()
}

export async function post<T>(path: string, body: unknown = {}, pin?: string): Promise<T> {
  const { apiUrl } = await config()
  const r = await fetch(`${apiUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(pin ? { 'x-admin-pin': pin } : {}) },
    body: JSON.stringify(body),
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((data as { error?: string }).error ?? `${r.status}`)
  return data as T
}

/** What scripts/train-air.mjs recorded about the air model it trained and SageMaker serves (web/public/air-model.json). */
export interface AirModelCard {
  endpoint: string
  model: string
  trainedAt: number
  algorithm: string
  trainedOn: 'sagemaker' | 'local'
  instance: string
  billableSeconds?: number
  serverless: { memoryMb: number; maxConcurrency: number }
  features: string[]
  validationRmse?: number
  rows: { simulated: number; learned: number; train: number; validation: number; test: number; real: number }
  test: Record<'model' | 'formula' | 'assumed', { medianPct: number; within30Pct: number; p90Pct: number }>
  latencyMs: { warm: number; first: number }
  examples: { label: string; room: RoomDescription; ach: number }[]
}

export const airModelCard = () =>
  fetch('/air-model.json', { cache: 'no-store' })
    .then((r) => (r.ok ? (r.json() as Promise<AirModelCard>) : undefined))
    .catch(() => undefined)

/** The air model's (SageMaker) shut-room rate for each described room, in one call; undefined when it cannot be reached. */
export async function describeRooms(rooms: RoomDescription[]): Promise<{ ach: number[]; ms: number; model: string } | undefined> {
  try {
    return await post<{ ach: number[]; ms: number; model: string }>('/air', { rooms })
  } catch {
    return undefined
  }
}

/** Poll an endpoint; keeps the last good value through a failed request. */
export function usePoll<T>(load: () => Promise<T>, everyMs: number, key = ''): { data?: T; error?: string; refresh: () => void } {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const loadRef = useRef(load)
  loadRef.current = load
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    const run = () =>
      loadRef
        .current()
        .then((d) => alive && (setData(d), setError(undefined)))
        .catch((e) => alive && setError(String(e)))
    run()
    const id = setInterval(run, everyMs)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [everyMs, key, tick])
  return { data, error, refresh: () => setTick((t) => t + 1) }
}
