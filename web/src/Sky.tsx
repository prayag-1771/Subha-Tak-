// The sky over the mohalla, by the hour. One function turns a time of night into colours and daylight, and every
// night scene on the site uses it: the overview as you scroll, and the live room from its own clock.
import { useMemo, type CSSProperties } from 'react'

type RGB = [number, number, number]
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB
// hours run past midnight: 24 is midnight, 31 is 7 AM
const KEYS: [number, RGB, RGB, RGB][] = (
  [
    [21, '#24104a', '#6a2a78', '#e0607a'],
    [22.5, '#180c3c', '#43226e', '#8d3f86'],
    [24.5, '#0f0a30', '#241a5c', '#4b3590'],
    [27.5, '#0d0c34', '#1f2468', '#3f4fa0'],
    [29.3, '#2a2470', '#8a4790', '#f08a6e'],
    [30.2, '#7d5bb0', '#f58f76', '#ffc06a'],
    [31, '#ffb13a', '#ffc65e', '#ffe6b4'],
  ] as [number, string, string, string][]
).map(([h, a, b, c]) => [h, hex(a), hex(b), hex(c)])

export const clamp = (v: number, a = 0, b = 1) => Math.min(Math.max(v, a), b)
const mix = (a: RGB, b: RGB, k: number) => a.map((x, i) => Math.round(x + (b[i] - x) * k)) as RGB
const css = (c: RGB, a = 1) => `rgba(${c.join(',')},${a})`

export interface SkyState {
  top: string
  /** sideways and downward washes of sky colour, to set words on */
  veil: string
  veilDown: string
  veilUp: string
  gradient: string
  /** 0 at night, 1 once the sun is up */
  dawn: number
  /** whether words over this sky should be dark */
  day: boolean
}
export function skyAt(hour: number): SkyState {
  const h = clamp(hour, 21, 31)
  let i = KEYS.findIndex((k) => k[0] >= h)
  if (i < 1) i = 1
  const a = KEYS[i - 1]
  const b = KEYS[i]
  const k = (h - a[0]) / (b[0] - a[0])
  const [top, mid, low] = [1, 2, 3].map((n) => mix(a[n] as RGB, b[n] as RGB, k))
  const veil = mix(top, mid, 0.45)
  return {
    top: css(top),
    veil: `linear-gradient(90deg, ${css(veil, 0.92)} 0%, ${css(veil, 0.74)} 30%, ${css(veil, 0)} 62%)`,
    veilDown: `linear-gradient(180deg, ${css(veil, 0.95)} 0%, ${css(veil, 0.85)} 58%, ${css(veil, 0)} 100%)`,
    veilUp: `linear-gradient(0deg, ${css(veil, 0.96)} 0%, ${css(veil, 0.9)} 58%, ${css(veil, 0)} 100%)`,
    gradient: `linear-gradient(180deg, ${css(top)} 0%, ${css(mid)} 34%, ${css(low)} 62%, ${css(low)} 100%)`,
    dawn: clamp((h - 29) / 1.9),
    day: h > 30.15,
  }
}

/** The hour on a room's clock, on the 21-to-31 scale. Daytime counts as morning, early evening as 9 PM. */
export function hourOf(t: number): number {
  const d = new Date(t + 5.5 * 3_600_000)
  const h = d.getUTCHours() + d.getUTCMinutes() / 60
  return h < 12 ? clamp(h + 24, 24, 31) : h < 17 ? 31 : Math.max(h, 21)
}

/** Gradient, stars, the moon crossing over, and the sun coming up behind the roofs. */
export function Sky({ hour, sunX = 30 }: { hour: number; sunX?: number }) {
  const s = skyAt(hour)
  const stars = useMemo(() => {
    let x = 77
    const r = () => ((x = (x * 16807) % 2147483647) / 2147483647)
    return Array.from({ length: 90 }, () => ({ left: `${r() * 100}%`, top: `${r() * 46}%`, size: 1 + r() * 2, delay: `${-r() * 6}s`, blink: r() > 0.6 }))
  }, [])
  const night = clamp((hour - 21) / 10)
  const up = clamp((hour - 29.4) / 1.6)
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: s.gradient }} aria-hidden>
      <div style={{ opacity: 1 - clamp((hour - 28.5) / 1.4) }}>
        {stars.map((p, i) => (
          <span key={i} className="absolute rounded-full bg-[#fff1de]" style={{ left: p.left, top: p.top, width: p.size, height: p.size, animation: p.blink ? `twinkle 4s ease-in-out ${p.delay} infinite` : undefined } as CSSProperties} />
        ))}
      </div>
      <svg
        viewBox="0 0 100 100"
        className="absolute max-lg:hidden h-[clamp(64px,9vw,128px)] w-[clamp(64px,9vw,128px)] -translate-x-1/2"
        style={{ left: `${52 + night * 50}%`, top: `${9 - Math.sin(night * Math.PI) * 5 + night * 14}%`, opacity: 1 - up }}
      >
        <path d="M62 8a44 44 0 1 0 30 58A36 36 0 0 1 62 8z" fill="#fff1de" />
      </svg>
      <div
        className="absolute h-[clamp(220px,34vw,520px)] w-[clamp(220px,34vw,520px)] -translate-x-1/2 rounded-full"
        style={{ left: `${sunX}%`, top: `${74 - up * 62}%`, opacity: clamp(up * 2.5), background: 'radial-gradient(circle, #fff6dd 0 52%, #ffe39a 52.5% 62%, rgba(255,227,154,0.45) 62.5% 80%, rgba(255,227,154,0.2) 80.5% 100%)' }}
      />
    </div>
  )
}
