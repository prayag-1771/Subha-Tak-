// Shared by the design samples: the live room, and tonight as an hourly forecast (past hours from the
// readings, future hours from the fitted curve), the way a weather app shows the next few hours.
import { get, usePoll, type ReadingRow, type RoomView } from '../api.ts'

const HOUR = 3_600_000
const IST = 5.5 * HOUR

export type Level = 'clear' | 'stuffy' | 'heavy' | 'danger'
export const levelOf = (v: number): Level => (v >= 100 ? 'danger' : v >= 80 ? 'heavy' : v >= 45 ? 'stuffy' : 'clear')
export const LEVEL_TEXT: Record<Level, { en: string; hi: string }> = {
  clear: { en: 'Clear', hi: 'साफ़' },
  stuffy: { en: 'Stuffy', hi: 'भारी' },
  heavy: { en: 'Heavy', hi: 'बहुत भारी' },
  danger: { en: 'Danger', hi: 'ख़तरा' },
}

export interface Hour {
  t: number
  value: number
  when: 'past' | 'now' | 'future'
  level: Level
}

/** 10 PM to 7 AM for the night that contains `now` (IST). */
function night(now: number): [number, number] {
  const ist = new Date(now + IST)
  const evening = ist.getUTCHours() >= 12 ? 0 : -1
  const tenPm = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + evening, 22) - IST
  return [tenPm, tenPm + 9 * HOUR]
}

export function hourly(room?: RoomView, rows: ReadingRow[] = []): Hour[] {
  const now = room?.state?.t
  if (!now) return []
  const [start, end] = night(now)
  const f = room.state!.forecast
  const k = f.airChangesPerHour
  const A = f.settle
  const out: Hour[] = []
  for (let t = start; t <= end; t += HOUR) {
    let value: number
    let when: Hour['when']
    if (t + HOUR <= now) {
      const inHour = rows.filter((r) => r.t >= t && r.t < t + HOUR)
      value = inHour.length ? inHour.reduce((a, r) => a + r.index, 0) / inHour.length : 0
      when = 'past'
    } else if (t <= now) {
      value = room.state!.index
      when = 'now'
    } else {
      value = k && A !== undefined && f.status !== 'learning' ? A + (f.now - A) * Math.exp((-k * (t - now)) / HOUR) : room.state!.index
      when = 'future'
    }
    out.push({ t, value: Math.max(0, value), when, level: levelOf(value) })
  }
  return out
}

export const hourLabel = (t: number) => {
  const h = new Date(t + IST).getUTCHours()
  return h === 0 ? '12 AM' : h === 12 ? '12 PM' : h > 12 ? `${h - 12} PM` : `${h} AM`
}

export function useDemo(roomId = 'demo') {
  const { data: room } = usePoll(() => get<RoomView>(`/rooms/${roomId}`), 3000, roomId)
  const { data: rows } = usePoll(() => get<ReadingRow[]>(`/rooms/${roomId}/readings?minutes=600`), 15_000, roomId)
  return { room, rows: rows ?? [] }
}
