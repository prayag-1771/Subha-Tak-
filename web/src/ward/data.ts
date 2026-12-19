// Where the health worker's list comes from: the ward API for a signed-in worker, or the same rules run here in the
// browser on the bundled sample and a saved forecast, so the page always has something true to show.
import { nightOf, sampleAreas, savedNight, wardReport, type RoomDescription, type WardData } from '../../../core/src/index.ts'
import { describeRooms } from '../api.ts'
import type { Session, WardConfig } from './auth.ts'

/** The worker's list from AWS. Throws 'signed-out' when the token is no longer accepted. */
export async function liveWard(c: WardConfig, s: Session): Promise<WardData> {
  const r = await fetch(`${c.apiUrl}/ward`, { headers: { authorization: `Bearer ${s.access}` }, cache: 'no-store' })
  if (r.status === 401 || r.status === 403) throw new Error('signed-out')
  if (!r.ok) throw new Error(`${r.status}`)
  return r.json()
}

const AIR_CACHE = 'subahtak-ward-air'

/** The air model's rates for the sample's described rooms, kept a week in this browser so a visit asks SageMaker once. */
async function sampleAir(rooms: RoomDescription[]): Promise<{ ach: number[]; model: string } | undefined> {
  const key = JSON.stringify(rooms).length + ':' + rooms.length
  try {
    const kept = JSON.parse(localStorage.getItem(AIR_CACHE) ?? 'null') as { key: string; at: number; ach: number[]; model: string } | null
    if (kept && kept.key === key && Date.now() - kept.at < 7 * 86_400_000 && kept.ach.length === rooms.length) return kept
  } catch {
    /* private mode */
  }
  const r = await describeRooms(rooms)
  if (!r || r.ach.length !== rooms.length) return undefined
  try {
    localStorage.setItem(AIR_CACHE, JSON.stringify({ key, at: Date.now(), ach: r.ach, model: r.model }))
  } catch {
    /* private mode */
  }
  return r
}

/**
 * The sample view: the bundled sample areas on the saved forecast, worked out by the same rules as the cloud. With
 * `withAir` the described rooms first ask the SageMaker air model through the site's open API; without it, or when
 * that cannot be reached, the leak formula answers for them.
 */
export async function sampleWard(withAir: boolean): Promise<WardData> {
  const now = Date.now()
  const n = nightOf(now)
  const areas = sampleAreas()
  const told = areas.flatMap((a) => a.rooms).filter((r) => r.description)
  const air = withAir ? await sampleAir(told.map((r) => r.description!)) : undefined
  if (air) told.forEach((r, i) => (r.described = air.ach[i]))
  const weather = Object.fromEntries(areas.map((a) => [a.id, savedNight(n, a.id, 'sample')]))
  return {
    night: n,
    generatedAt: now,
    air: { model: air?.model, described: air ? told.length : 0, rooms: areas.reduce((s, a) => s + a.rooms.length, 0) },
    areas: wardReport(areas, weather, n),
  }
}
