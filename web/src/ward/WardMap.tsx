// The areas and their rooms on a map: Amazon Location Service's dark Monochrome tiles drawn by MapLibre GL, with a key
// that only fetches tiles and only from this site. Each room is a dot coloured by tonight's risk, ringed blue when its
// box is online. Without a key, or if the tiles will not load, the same rooms are drawn as plain positions in SVG.
import clsx from 'clsx'
import type { GeoJSONSource, Map as MapLibre, Marker, Popup } from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState } from 'react'
import { clockEn, type AreaReport, type RiskLevel, type RoomRisk } from '../../../core/src/index.ts'
import { isHi, t } from '../lang.ts'
import './ward.css'

/** Risk colours: the site's status tokens. The level is always written beside the dot too (legend, list, hover). */
export const LEVEL_COLOR: Record<RiskLevel, string> = { now: '#ff4b3a', likely: '#ff4b3a', possible: '#ffb169', ok: '#8fd6a3', off: '#6d665d' }
const LEVEL_SIZE: Record<RiskLevel, number> = { now: 7, likely: 6, possible: 5, ok: 4, off: 3.5 }

export const levelText = (l: RiskLevel) =>
  ({
    now: t('Danger now', 'अभी ख़तरा'),
    likely: t('Likely tonight', 'आज रात संभावित'),
    possible: t('If turned up high', 'तेज़ आँच पर संभव'),
    ok: t('Should stay safe', 'सुरक्षित रहना चाहिए'),
    off: t('No heater tonight', 'आज हीटर नहीं'),
  })[l]

export const roomName = (r: RoomRisk) => t(`House ${r.room.house}, lane ${r.room.lane}`, `मकान ${r.room.house}, गली ${r.room.lane}`)

/** One line on when the room could reach its line, or how low it stays. */
export function whenText(r: RoomRisk): string {
  const line = r.line === 18 ? '18%' : `${r.line}%`
  if (r.level === 'now') return t('Its box sees danger now: the alarm chain is running', 'इसका बॉक्स अभी ख़तरा देख रहा है: अलार्म की कड़ी चल रही है')
  if (r.level === 'off') return t('No heater lit tonight', 'आज रात हीटर नहीं जलेगा')
  if (r.level === 'likely') return t(`Oxygen could reach ${line} from ${clockEn(r.dangerAt!)}, likely by ${clockEn(r.likelyAt!)}`, `ऑक्सीजन ${clockEn(r.dangerAt!)} से ${line} तक गिर सकती है, ${clockEn(r.likelyAt!)} तक संभावित`)
  if (r.level === 'possible') return t(`On high, oxygen could reach ${line} from ${clockEn(r.dangerAt!)}`, `तेज़ आँच पर ऑक्सीजन ${clockEn(r.dangerAt!)} से ${line} तक गिर सकती है`)
  return t(`Lowest about ${r.lowest.toFixed(1)}% by 6 AM, even on high`, `तेज़ आँच पर भी सुबह 6 बजे तक लगभग ${r.lowest.toFixed(1)}% से नीचे नहीं`)
}

const STYLE = (region: string, key: string) => `https://maps.geo.${region}.amazonaws.com/v2/styles/Monochrome/descriptor?color-scheme=Dark&political-view=IND&key=${encodeURIComponent(key)}`

interface Props {
  areas: AreaReport[]
  selected?: string
  room?: string
  mapKey?: string
  region?: string
  onArea: (id: string) => void
  onRoom: (id: string) => void
}

export function WardMap(p: Props) {
  const [failed, setFailed] = useState(false)
  if (!p.mapKey || !p.region || failed) return <PlainMap {...p} reason={p.mapKey ? 'failed' : 'nokey'} />
  return <TileMap {...p} mapKey={p.mapKey} region={p.region} onFail={() => setFailed(true)} />
}

function roomsGeo(areas: AreaReport[]) {
  return {
    type: 'FeatureCollection' as const,
    features: areas.flatMap((a) =>
      a.rooms.map((r) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [r.room.lng, r.room.lat] },
        properties: { id: r.room.id, color: LEVEL_COLOR[r.level], size: LEVEL_SIZE[r.level], box: r.boxOnline, now: r.level === 'now' },
      })),
    ),
  }
}

function TileMap(p: Props & { mapKey: string; region: string; onFail: () => void }) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibre>(undefined)
  const markers = useRef(new Map<string, { marker: Marker; label: HTMLSpanElement; count: HTMLSpanElement; dot: HTMLSpanElement }>())
  const [ready, setReady] = useState(false)
  const latest = useRef(p)
  latest.current = p
  const fail = useRef(p.onFail)
  fail.current = p.onFail
  const rooms = useMemo(() => new Map(p.areas.flatMap((a) => a.rooms.map((r) => [r.room.id, r] as const))), [p.areas])
  const roomsRef = useRef(rooms)
  roomsRef.current = rooms

  // the map itself, once
  useEffect(() => {
    let dead = false
    let loaded = false
    void (async () => {
      const [{ default: lib }] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css')])
      if (dead || !el.current) return
      const pts = latest.current.areas.map((a) => [a.area.lng, a.area.lat] as [number, number])
      const lngs = pts.map((x) => x[0])
      const lats = pts.map((x) => x[1])
      const m = new lib.Map({
        container: el.current,
        style: STYLE(p.region, p.mapKey),
        bounds: [
          [Math.min(...lngs, 74) - 1.5, Math.min(...lats, 25) - 1.2],
          [Math.max(...lngs, 85) + 1.5, Math.max(...lats, 31) + 1.2],
        ],
        maxZoom: 16,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
      })
      map.current = m
      m.touchZoomRotate.disableRotation()
      m.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right')
      // tiles that never come (a wrong key, a blocked referer) fall back to the plain map
      m.on('error', (e) => {
        if (!loaded && !dead) fail.current()
        console.warn('map', e.error?.message)
      })
      const timer = window.setTimeout(() => !loaded && !dead && fail.current(), 12_000)
      m.on('load', () => {
        loaded = true
        clearTimeout(timer)
        m.addSource('rooms', { type: 'geojson', data: roomsGeo(latest.current.areas) })
        m.addLayer({
          id: 'room-box',
          type: 'circle',
          source: 'rooms',
          minzoom: 9,
          filter: ['==', ['get', 'box'], true],
          paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['+', ['get', 'size'], 3], 15, ['+', ['*', ['get', 'size'], 2], 5]], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#7cc9dc', 'circle-stroke-width': 2 },
        })
        m.addLayer({
          id: 'room',
          type: 'circle',
          source: 'rooms',
          minzoom: 9,
          paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['get', 'size'], 15, ['*', ['get', 'size'], 2]], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#171614', 'circle-stroke-width': 2 },
        })
        m.addLayer({
          id: 'room-picked',
          type: 'circle',
          source: 'rooms',
          minzoom: 9,
          filter: ['==', ['get', 'id'], ''],
          paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['+', ['get', 'size'], 6], 15, ['+', ['*', ['get', 'size'], 2], 9]], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#f4eee6', 'circle-stroke-width': 2 },
        })
        let tip: Popup | undefined
        m.on('mousemove', 'room', (e) => {
          const id = e.features?.[0]?.properties?.id as string | undefined
          const r = id ? roomsRef.current.get(id) : undefined
          if (!r) return
          m.getCanvas().style.cursor = 'pointer'
          const box = document.createElement('div')
          const a = document.createElement('p')
          a.className = 'font-semibold'
          a.textContent = `${roomName(r)} · ${levelText(r.level)}`
          const b = document.createElement('p')
          b.className = 'text-muted'
          b.textContent = whenText(r)
          box.append(a, b)
          tip ??= new lib.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'ward-tip', maxWidth: '260px' })
          tip.setLngLat([r.room.lng, r.room.lat]).setDOMContent(box).addTo(m)
        })
        m.on('mouseleave', 'room', () => {
          m.getCanvas().style.cursor = ''
          tip?.remove()
        })
        m.on('click', 'room', (e) => {
          const id = e.features?.[0]?.properties?.id as string | undefined
          if (id) latest.current.onRoom(id)
        })
        // an area is a labelled marker until you zoom in on it
        for (const a of latest.current.areas) {
          const node = document.createElement('button')
          node.type = 'button'
          node.className = 'flex items-center gap-1.5 rounded-full border border-line-strong bg-surface/90 px-2.5 py-1 text-[0.8125rem] leading-none text-ink shadow-lg backdrop-blur hover:border-ink'
          const dot = document.createElement('span')
          dot.className = 'h-2.5 w-2.5 rounded-full'
          const label = document.createElement('span')
          label.className = 'font-semibold'
          const count = document.createElement('span')
          count.className = 'tnum text-muted'
          node.append(dot, label, count)
          node.addEventListener('click', () => latest.current.onArea(a.area.id))
          markers.current.set(a.area.id, { marker: new lib.Marker({ element: node }).setLngLat([a.area.lng, a.area.lat]).addTo(m), label, count, dot })
        }
        const zoom = () => markers.current.forEach(({ marker }) => (marker.getElement().style.display = m.getZoom() >= 10.5 ? 'none' : ''))
        m.on('zoom', zoom)
        zoom()
        setReady(true)
      })
    })()
    return () => {
      dead = true
      markers.current.clear()
      map.current?.remove()
      map.current = undefined
    }
    // the key and region do not change while the page is open
  }, [])

  // new data: recolour the rooms and relabel the areas
  useEffect(() => {
    const m = map.current
    if (!ready || !m) return
    ;(m.getSource('rooms') as GeoJSONSource | undefined)?.setData(roomsGeo(p.areas))
    for (const a of p.areas) {
      const mk = markers.current.get(a.area.id)
      if (!mk) continue
      mk.label.textContent = isHi() ? a.area.cityHi : a.area.city
      mk.count.textContent = t(`${a.counts.likely} likely`, `${a.counts.likely} संभावित`)
      mk.dot.style.background = a.counts.likely ? LEVEL_COLOR.likely : a.counts.possible ? LEVEL_COLOR.possible : LEVEL_COLOR.ok
    }
  }, [ready, p.areas])

  // the chosen area: fly in; the chosen room: ring it
  useEffect(() => {
    const m = map.current
    const a = p.areas.find((x) => x.area.id === p.selected)
    if (!ready || !m || !a) return
    m.flyTo({ center: [a.area.lng, a.area.lat], zoom: 13.4, duration: 1400, essential: false })
  }, [ready, p.selected, p.areas])
  useEffect(() => {
    const m = map.current
    if (ready && m?.getLayer('room-picked')) m.setFilter('room-picked', ['==', ['get', 'id'], p.room ?? ''])
  }, [ready, p.room])

  const overview = () => {
    const m = map.current
    if (!m) return
    const lngs = p.areas.map((a) => a.area.lng)
    const lats = p.areas.map((a) => a.area.lat)
    m.fitBounds(
      [
        [Math.min(...lngs) - 1.5, Math.min(...lats) - 1.2],
        [Math.max(...lngs) + 1.5, Math.max(...lats) + 1.2],
      ],
      { duration: 1200 },
    )
  }

  return (
    <div className="relative h-full min-h-[340px] overflow-hidden rounded-xl bg-surface-2">
      {/* maplibre's own css makes its container position: relative, so the map fills a box that is absolute */}
      <div className="absolute inset-0">
        <div ref={el} className="ward-map h-full w-full" aria-label={t('Map of the areas and their rooms', 'इलाक़ों और उनके कमरों का नक्शा')} role="region" />
      </div>
      {!ready && <p className="absolute inset-0 grid place-items-center text-[0.875rem] text-faint">{t('Loading the map…', 'नक्शा खुल रहा है…')}</p>}
      {ready && (
        <button type="button" onClick={overview} className="absolute top-2.5 left-2.5 rounded-full border border-line-strong bg-surface/90 px-3 py-1.5 text-[0.8125rem] backdrop-blur hover:border-ink">
          {t('All areas', 'सभी इलाक़े')}
        </button>
      )}
    </div>
  )
}

/** The same rooms as plain positions: the chosen area large, every area small beside it. */
function PlainMap(p: Props & { reason: 'nokey' | 'failed' }) {
  const a = p.areas.find((x) => x.area.id === p.selected) ?? p.areas[0]
  if (!a) return null
  const W = 600
  const H = 380
  const lngs = a.rooms.map((r) => r.room.lng)
  const lats = a.rooms.map((r) => r.room.lat)
  const [x0, x1, y0, y1] = [Math.min(...lngs), Math.max(...lngs), Math.min(...lats), Math.max(...lats)]
  // keep north up and the scale the same both ways (a degree of longitude is shorter than one of latitude)
  const k = Math.cos((a.area.lat * Math.PI) / 180)
  const span = Math.max((x1 - x0) * k, y1 - y0, 0.004)
  const s = Math.min(W - 80, H - 60) / span
  const cx = (lng: number) => W / 2 + (lng - (x0 + x1) / 2) * k * s
  const cy = (lat: number) => H / 2 - (lat - (y0 + y1) / 2) * s
  const all = { x0: 73, x1: 87, y0: 24.5, y1: 32.5 }
  const ix = (lng: number) => 8 + ((lng - all.x0) / (all.x1 - all.x0)) * 124
  const iy = (lat: number) => 8 + ((all.y1 - lat) / (all.y1 - all.y0)) * 74
  return (
    <div className="relative h-full min-h-[340px] overflow-hidden rounded-xl bg-surface-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={t(`Positions of the sample rooms in ${a.area.city}`, `${a.area.cityHi} के नमूना कमरों की जगहें`)}>
        {[1, 2, 3].map((i) => (
          <circle key={i} cx={W / 2} cy={H / 2} r={i * 60} fill="none" stroke="var(--border)" strokeDasharray="2 5" />
        ))}
        {a.rooms.map((r) => {
          const x = cx(r.room.lng)
          const y = cy(r.room.lat)
          const size = LEVEL_SIZE[r.level] * 1.5
          return (
            <g key={r.room.id} className="cursor-pointer" onClick={() => p.onRoom(r.room.id)}>
              <title>{`${roomName(r)} · ${levelText(r.level)}. ${whenText(r)}`}</title>
              <circle cx={x} cy={y} r={14} fill="transparent" />
              {r.boxOnline && <circle cx={x} cy={y} r={size + 4} fill="none" stroke="var(--ok)" strokeWidth="2" />}
              {p.room === r.room.id && <circle cx={x} cy={y} r={size + 8} fill="none" stroke="var(--text)" strokeWidth="2" />}
              <circle cx={x} cy={y} r={size} fill={LEVEL_COLOR[r.level]} stroke="var(--surface-2)" strokeWidth="2" />
              <text x={x + size + 5} y={y + 4} fontSize="11" fill="var(--muted)" fontFamily="JetBrains Mono, monospace">
                {r.room.house}
              </text>
            </g>
          )
        })}
      </svg>
      <svg viewBox="0 0 140 90" className="absolute top-2.5 right-2.5 w-[140px] rounded-lg border border-line bg-surface/90" aria-hidden>
        {p.areas.map((x) => (
          <g key={x.area.id} className="cursor-pointer" onClick={() => p.onArea(x.area.id)}>
            <circle cx={ix(x.area.lng)} cy={iy(x.area.lat)} r={x.area.id === a.area.id ? 5 : 3.5} fill={x.counts.likely ? LEVEL_COLOR.likely : LEVEL_COLOR.ok} stroke={x.area.id === a.area.id ? 'var(--text)' : 'none'} strokeWidth="1.5" />
            <text x={ix(x.area.lng) + 6} y={iy(x.area.lat) + 3} fontSize="8" fill="var(--muted)">
              {isHi() ? x.area.cityHi : x.area.city}
            </text>
          </g>
        ))}
      </svg>
      <p className={clsx('absolute bottom-2.5 left-3 max-w-[70%] text-[0.75rem] leading-snug text-faint')}>
        {p.reason === 'nokey'
          ? t('No map key on this copy of the site: rooms drawn by position only, north up.', 'साइट की इस कॉपी पर नक्शे की चाबी नहीं है: कमरे सिर्फ़ अपनी जगह से बने हैं, उत्तर ऊपर।')
          : t('The map tiles did not load: rooms drawn by position only, north up.', 'नक्शे की टाइलें नहीं खुलीं: कमरे सिर्फ़ अपनी जगह से बने हैं, उत्तर ऊपर।')}
      </p>
    </div>
  )
}
