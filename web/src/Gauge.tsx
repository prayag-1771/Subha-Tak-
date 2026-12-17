// The Smoke-Gas Index as an instrument: a 240° dial from clean air to well past the danger line,
// with bands, a needle that eases to the reading, and the danger line marked where it sits.
const C = { x: 150, y: 150 }
const R = 112
const MAX = 150
const SPAN = 240

const angle = (v: number) => -SPAN / 2 + (Math.min(Math.max(v, 0), MAX) / MAX) * SPAN
const pt = (a: number, r = R) => {
  const rad = (a * Math.PI) / 180
  return [C.x + r * Math.sin(rad), C.y - r * Math.cos(rad)] as const
}
const arc = (v1: number, v2: number, r = R) => {
  const a1 = angle(v1)
  const a2 = angle(v2)
  const [x1, y1] = pt(a1, r)
  const [x2, y2] = pt(a2, r)
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 ${a2 - a1 > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}

const BANDS: [number, number, string][] = [
  [0, 50, '#199e70'],
  [50, 80, '#c9a227'],
  [80, 100, '#d97a26'],
  [100, 150, '#b4232c'],
]

export function Gauge({ value, label = 'Smoke-Gas Index' }: { value: number; label?: string }) {
  const a = angle(value)
  return (
    <svg viewBox="0 0 300 232" className="h-auto w-full" role="img" aria-label={`${label} ${Math.round(value)} of 100`}>
      {BANDS.map(([v1, v2, color]) => (
        <path key={v1} d={arc(v1 + 0.6, v2 - 0.6)} stroke={color} strokeWidth="14" fill="none" opacity={value >= v1 ? 0.95 : 0.28} />
      ))}
      {[0, 25, 50, 75, 100, 125, 150].map((v) => {
        const [x1, y1] = pt(angle(v), R - 12)
        const [x2, y2] = pt(angle(v), R - 20)
        const [lx, ly] = pt(angle(v), R - 34)
        return (
          <g key={v}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={v === 100 ? 'var(--danger)' : 'var(--faint)'} strokeWidth={v === 100 ? 2.5 : 1.5} />
            <text x={lx} y={ly + 4} textAnchor="middle" fontSize="11" fill={v === 100 ? 'var(--bad)' : 'var(--faint)'} fontFamily="Geist Mono, monospace">
              {v}
            </text>
          </g>
        )
      })}
      <g style={{ transform: `rotate(${a}deg)`, transformOrigin: `${C.x}px ${C.y}px`, transition: 'transform 900ms cubic-bezier(.2,.8,.2,1)' }}>
        <line x1={C.x} y1={C.y + 14} x2={C.x} y2={C.y - R + 24} stroke="var(--text)" strokeWidth="3" strokeLinecap="round" />
      </g>
      <circle cx={C.x} cy={C.y} r="8" fill="var(--bg)" stroke="var(--text)" strokeWidth="3" />
      <text x={C.x} y={C.y + 52} textAnchor="middle" fontSize="40" fontWeight="600" letterSpacing="-1.5" fill="var(--text)" fontFamily="Inter, sans-serif" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {Math.round(value)}
      </text>
      <text x={C.x} y={C.y + 72} textAnchor="middle" fontSize="10.5" letterSpacing="1.6" fill="var(--muted)" fontFamily="Geist Mono, monospace">
        {label.toUpperCase()}
      </text>
    </svg>
  )
}
