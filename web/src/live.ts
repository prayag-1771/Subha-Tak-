// One room, live: its state, tonight's readings and alerts, the controls anyone may press on the demo room, and the
// same verdict in English and Hindi for every page that shows it.
import { clockEn, clockHi, type Forecast } from '../../core/src/index.ts'
import { get, post, usePoll, type Incident, type ReadingRow, type RoomView } from './api.ts'
import { hourOf } from './night.ts'

export function useRoom(roomId: string, minutes = 600) {
  const { data: room, refresh, error } = usePoll(() => get<RoomView>(`/rooms/${roomId}`), 3000, roomId)
  const { data: rows } = usePoll(() => get<ReadingRow[]>(`/rooms/${roomId}/readings?minutes=${minutes}`), 6000, `${roomId}${minutes}`)
  const { data: incidents } = usePoll(() => get<Incident[]>(`/rooms/${roomId}/incidents`), 5000, roomId)
  const control = async (change: Record<string, unknown>) => {
    await post(`/rooms/${roomId}/controls`, change).catch(() => undefined)
    refresh()
  }
  return { room, rows: rows ?? [], incidents: incidents ?? [], incident: incidents?.[0], control, refresh, error }
}

export interface Now {
  t: number
  hour: number
  index: number
  status: Forecast['status']
  at?: number
  window?: [number, number]
  settle?: number
  minutes?: number
  heater: 'gas-heater' | 'angithi' | 'off'
  win: 'closed' | 'crack' | 'open'
  door: 'closed' | 'ajar'
  fan: boolean
  sleepers: number
  alarm: boolean
  verdict: string
  hindi: string
}

export function verdictOf(status: Forecast['status'], at?: number): { en: string; hi: string } {
  if (status === 'danger-soon' && at) return { en: `Poisonous by ${clockEn(at)}`, hi: `हवा लगभग ${clockHi(at)} तक ज़हरीली हो सकती है।` }
  if (status === 'danger-now') return { en: 'Dangerous right now', hi: 'अभी खिड़की खोलिए और कमरे से बाहर निकलिए।' }
  if (status === 'learning') return { en: 'Learning the room', hi: 'कमरे की हवा को समझा जा रहा है।' }
  if (status === 'clear') return { en: 'Clean air', hi: 'कमरे की हवा साफ़ है।' }
  return { en: 'Safe till morning', hi: 'आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए।' }
}

export function readRoom(room?: RoomView): Now | undefined {
  const s = room?.state
  if (!room || !s) return undefined
  const f = s.forecast
  const c = room.sim?.controls
  const at = f.status === 'danger-soon' ? f.at : undefined
  const v = verdictOf(f.status, at)
  return {
    t: s.t,
    hour: hourOf(s.t),
    index: s.index,
    status: f.status,
    at,
    window: f.window,
    settle: f.settle,
    minutes: at ? Math.max(0, Math.round((at - s.t) / 60_000)) : undefined,
    heater: c?.heater ?? room.heater,
    win: c?.window ?? 'closed',
    door: c?.door ?? 'closed',
    fan: Boolean(c?.fan ?? s.reading?.fan),
    sleepers: c?.sleepers ?? 3,
    alarm: Boolean(room.episode?.incidentId) || f.status === 'danger-now',
    verdict: v.en,
    hindi: v.hi,
  }
}

/** Air changes per hour; past about 20 the window is simply open and the number means nothing to a reader. */
export const breath = (k?: number) => (!k ? '—' : k > 20 ? 'Wide open' : `${k.toFixed(2)} /h`)

export const hm = (minutes: number) => (minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${Math.round(minutes)} min`)

/** What a visitor may do to the simulated room. It is shared, so everyone watching sees the change. */
export const MOVES: { key: string; label: string; change: Record<string, unknown>; done: (n: Now) => boolean }[] = [
  { key: 'open', label: 'Open the window', change: { window: 'open' }, done: (n) => n.win === 'open' },
  { key: 'crack', label: 'Open it a crack', change: { window: 'crack' }, done: (n) => n.win === 'crack' },
  { key: 'off', label: 'Heater off', change: { heater: 'off' }, done: (n) => n.heater === 'off' },
  { key: 'fan', label: 'Exhaust fan on', change: { fan: true }, done: (n) => n.fan },
]
export const SHUT = { window: 'closed', door: 'closed', heater: 'gas-heater', fan: false }

export const HEATER_NAME = { 'gas-heater': 'LPG heater', angithi: 'Coal angithi', off: 'Heater off' } as const
