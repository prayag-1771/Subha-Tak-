// One room, live: its state, tonight's readings and alerts, the controls anyone may press on the demo room, and the
// same verdict in English and Hindi for every page that shows it.
import { O2_CUTOFF, clockEn, clockHi, firstDanger, oxygenAlarm, oxygenFloor, type AirSource, type Forecast, type Oxygen } from '../../core/src/index.ts'
import { get, post, usePoll, type Incident, type ReadingRow, type RoomView } from './api.ts'
import { t } from './lang.ts'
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
  /** The first danger tonight, the air reaching its line or the oxygen reaching the cut-off, and its window. */
  at?: number
  window?: [number, number | undefined]
  cause?: 'air' | 'oxygen'
  /** Estimated oxygen, %: where it is, where it settles, and where the air-change rate behind it came from. */
  o2?: { now: number; floor: number; settle: number; at?: number; atHigh?: number; window?: [number, number | undefined]; ach: number; source: AirSource; airNeeded: number; burning: boolean }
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

export function verdictOf(status: Forecast['status'], at?: number, cause?: 'air' | 'oxygen'): { en: string; hi: string } {
  if (status === 'danger-soon' && at && cause === 'oxygen') return { en: t(`Oxygen low from ${clockEn(at)}`, `${clockEn(at)} से ऑक्सीजन कम`), hi: `कमरे की ऑक्सीजन ${clockHi(at)} से ही ख़तरनाक हद तक कम हो सकती है।` }
  if (status === 'danger-soon' && at) return { en: t(`Poisonous by ${clockEn(at)}`, `${clockEn(at)} तक ज़हरीली`), hi: `हवा लगभग ${clockHi(at)} तक ज़हरीली हो सकती है।` }
  if (status === 'danger-now' && cause === 'oxygen') return { en: t('Oxygen low right now', 'अभी ऑक्सीजन कम'), hi: 'अभी खिड़की खोलिए और कमरे से बाहर निकलिए।' }
  if (status === 'danger-now') return { en: t('Dangerous right now', 'अभी ख़तरनाक'), hi: 'अभी खिड़की खोलिए और कमरे से बाहर निकलिए।' }
  if (status === 'learning') return { en: t('Learning the room', 'कमरे को समझ रहे हैं'), hi: 'कमरे की हवा को समझा जा रहा है।' }
  if (status === 'clear') return { en: t('Clean air', 'हवा साफ़ है'), hi: 'कमरे की हवा साफ़ है।' }
  return { en: t('Safe till morning', 'सुबह तक सुरक्षित'), hi: 'आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए।' }
}

/** The same rule as the cloud: whichever danger comes first, the air reaching its line or the oxygen its cut-off. */
export function combine(f: Pick<Forecast, 'status' | 'at' | 'window'>, o?: Omit<Oxygen, 'trace'>): { status: Forecast['status']; at?: number; window?: [number, number | undefined]; cause?: 'air' | 'oxygen' } {
  const oxySoon = o?.atHigh !== undefined && o.now > O2_CUTOFF
  const oxyNow = !!o && oxygenAlarm(o)
  const first = firstDanger(f, oxySoon ? o : undefined)
  const status: Forecast['status'] = f.status === 'danger-now' || oxyNow ? 'danger-now' : first ? 'danger-soon' : f.status
  const cause = status === 'danger-now' ? (f.status === 'danger-now' ? 'air' : 'oxygen') : first?.cause
  return status === 'danger-soon' ? { status, at: first?.at, window: first?.window, cause } : { status, cause }
}

export function readRoom(room?: RoomView): Now | undefined {
  const s = room?.state
  if (!room || !s) return undefined
  const f = s.forecast
  const c = room.sim?.controls
  const o = s.oxygen
  const { status, at, window, cause } = combine(f, o)
  const v = verdictOf(status, at, cause)
  return {
    t: s.t,
    hour: hourOf(s.t),
    index: s.index,
    status,
    at,
    window,
    cause,
    o2: o && { now: o.now, floor: oxygenFloor(o), settle: o.settle, at: o.at, atHigh: o.atHigh, window: o.window, ach: o.ach, source: o.source, airNeeded: o.airNeeded, burning: o.burning },
    settle: f.settle,
    minutes: at ? Math.max(0, Math.round((at - s.t) / 60_000)) : undefined,
    heater: c?.heater ?? room.heater,
    win: c?.window ?? 'closed',
    door: c?.door ?? 'closed',
    fan: Boolean(c?.fan ?? s.reading?.fan),
    sleepers: c?.sleepers ?? 3,
    alarm: Boolean(room.episode?.incidentId) || status === 'danger-now',
    verdict: v.en,
    hindi: v.hi,
  }
}

/** Air changes per hour; past about 20 the window is simply open and the number means nothing to a reader. */
export const breath = (k?: number) => (!k ? '—' : k > 20 ? t('Wide open', 'पूरी खुली') : `${k.toFixed(2)} ${t('/h', '/घंटा')}`)

/** A forecast window in words: "likely 11:10 PM–1:20 AM", or "likely after 11:10 PM" when on the low setting it might never get there. */
export function likely(w?: [number, number | undefined]): string {
  if (!w) return ''
  if (w[1] === undefined) return t(` · likely after ${clockEn(w[0])}`, ` · शायद ${clockEn(w[0])} के बाद`)
  if (clockEn(w[0]) === clockEn(w[1])) return ''
  return t(` · likely ${clockEn(w[0])}–${clockEn(w[1])}`, ` · शायद ${clockEn(w[0])} से ${clockEn(w[1])} के बीच`)
}

/** Where the air-change rate behind an oxygen estimate came from, in words. */
export const sourceName = (s: AirSource) =>
  ({
    fit: t("from tonight's curve", 'आज रात के वक्र से'),
    learned: t('learned on earlier nights', 'पिछली रातों में सीखा'),
    described: t("from the room's description", 'कमरे के ब्योरे से'),
    assumed: t('assumed: a shut room', 'मान लिया: बंद कमरा'),
  })[s]

export const hm = (minutes: number) => (minutes >= 60 ? t(`${Math.floor(minutes / 60)} h ${minutes % 60} min`, `${Math.floor(minutes / 60)} घंटे ${minutes % 60} मिनट`) : t(`${Math.round(minutes)} min`, `${Math.round(minutes)} मिनट`))

/** What a visitor may do to the simulated room. It is shared, so everyone watching sees the change. */
export const moves = (): { key: string; label: string; change: Record<string, unknown>; done: (n: Now) => boolean }[] => [
  { key: 'open', label: t('Open the window', 'खिड़की खोलिए'), change: { window: 'open' }, done: (n) => n.win === 'open' },
  { key: 'crack', label: t('Open it a crack', 'थोड़ी-सी खोलिए'), change: { window: 'crack' }, done: (n) => n.win === 'crack' },
  { key: 'off', label: t('Heater off', 'हीटर बंद'), change: { heater: 'off' }, done: (n) => n.heater === 'off' },
  { key: 'fan', label: t('Exhaust fan on', 'एग्ज़ॉस्ट फ़ैन चालू'), change: { fan: true }, done: (n) => n.fan },
]
export const SHUT = { window: 'closed', door: 'closed', heater: 'gas-heater', fan: false }

const HEATERS = { 'gas-heater': ['LPG heater', 'एलपीजी हीटर'], angithi: ['Coal angithi', 'कोयले की अंगीठी'], off: ['Heater off', 'हीटर बंद'] } as const
export const heaterName = (h: keyof typeof HEATERS) => t(HEATERS[h][0], HEATERS[h][1])
