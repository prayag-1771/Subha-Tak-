import { useEffect, useRef, useState } from 'react'
import type { Forecast, Heater, Reading, RoomControls } from '../../core/src/index.ts'

export interface RoomView {
  roomId: string
  kind: 'sim' | 'device'
  name: string
  person: string
  heater: Heater
  hasFan: boolean
  knownAirChanges?: number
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
    updatedAt: number
  }
  episode?: { startedAt: number; warnedAt?: number; warnedFor?: number; safeAt?: number; incidentId?: string }
  waiting?: { step: string; since: number }
  lastMessage?: { id: string; kind: string; hi: string; en: string; audioUrl?: string; at: number; alarm: boolean; by?: string }
  sim?: { running: boolean; speed: number; night: number; nightStartedAt: number; controls: RoomControls }
}

export interface ReadingRow {
  t: number
  index: number
  driver: Forecast['driver']
  pm25: number
  gas: number
  air: number
  temp: number
  rh: number
  fan?: boolean
}

export interface Incident {
  incidentId: string
  status: 'open' | 'acknowledged' | 'closed' | 'unresolved'
  startedAt: number
  openedAt: number
  ackBy?: string
  ackAt?: number
  closedAt?: number
  steps: { at: number; step: string; sent?: number; fan?: boolean; by?: string }[]
}

export interface ValidationRun {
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

export async function post<T>(path: string, body: unknown = {}): Promise<T> {
  const { apiUrl } = await config()
  const r = await fetch(`${apiUrl}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`${r.status}`)
  return r.json()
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
