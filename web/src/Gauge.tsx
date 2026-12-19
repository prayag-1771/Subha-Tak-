// The Smoke-Gas Index as a dial from 0 to 150: fresh air, heavy air, and past the danger line at 100. A small
// marker shows where tonight's fitted curve says the room will settle.
const MAX = 150
const C = { x: 200, y: 204 }
const ang = (v: number) => Math.PI - (Math.min(Math.max(v, 0), MAX) / MAX) * Math.PI
const pt = (v: number, r: number) => [C.x + r * Math.cos(ang(v)), C.y - r * Math.sin(ang(v))]
const arc = (a: number, b: number, r: number) => {
  const [x0, y0] = pt(a, r)
  const [x1, y1] = pt(b, r)
  return `M${x0.toFixed(1)},${y0.toFixed(1)}A${r},${r} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}`
}
export const tone = (v: number) => (v >= 100 ? 'var(--danger)' : v >= 60 ? 'var(--ember)' : 'var(--ok)')

export function Gauge({ value, settle, className, bare }: { value: number; settle?: number; className?: string; bare?: boolean }) {
  const v = Math.max(value, 0.5)
  const [sx, sy] = pt(settle ?? 0, 150)
  return (
    <svg viewBox="-26 -16 452 252" className={className} role="img" aria-label={`Smoke-Gas Index ${Math.round(value)} of a danger line at 100`}>
      <path d={arc(0, 60, 176)} stroke="var(--ok)" strokeWidth="5" fill="none" opacity="0.55" />
      <path d={arc(60.8, 100, 176)} stroke="var(--ember)" strokeWidth="5" fill="none" opacity="0.65" />
      <path d={arc(100.8, MAX, 176)} stroke="var(--danger)" strokeWidth="5" fill="none" opacity="0.8" />
      <path d={arc(0, MAX, 150)} stroke="var(--surface-2)" strokeWidth="22" fill="none" strokeLinecap="round" />
      <path d={arc(0, v, 150)} stroke={tone(value)} strokeWidth="22" fill="none" strokeLinecap="round" style={{ transition: 'd 0.8s ease, stroke 0.8s ease' }} />
      {[0, 25, 50, 75, 100, 125, 150].map((t) => {
        const [x0, y0] = pt(t, 184)
        const [x1, y1] = pt(t, 191)
        const [lx, ly] = pt(t, 203)
        return (
          <g key={t}>
            <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={t === 100 ? 'var(--danger)' : 'var(--border-strong)'} strokeWidth={t === 100 ? 2.5 : 1.5} />
            {!bare && (
              <text x={lx} y={ly + 4} textAnchor="middle" fontSize="12" fill={t === 100 ? 'var(--bad)' : 'var(--faint)'} fontWeight={t === 100 ? 700 : 400}>
                {t}
              </text>
            )}
          </g>
        )
      })}
      {settle !== undefined && (
        <g>
          <circle cx={sx} cy={sy} r="9" fill="var(--bg)" stroke="var(--text)" strokeWidth="2.5" strokeDasharray="3 3" />
        </g>
      )}
      <text x={C.x} y={bare ? C.y - 4 : C.y - 22} textAnchor="middle" fontSize={bare ? 110 : 88} fontWeight="800" letterSpacing="-3" fill={value >= 100 ? 'var(--bad)' : 'var(--text)'} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {Math.round(value)}
      </text>
      {!bare && (
        <text x={C.x} y={C.y + 8} textAnchor="middle" fontSize="14" fill="var(--muted)">
          Smoke-Gas Index
        </text>
      )}
    </svg>
  )
}
