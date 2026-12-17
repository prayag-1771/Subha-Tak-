// The room, drawn live: the window as it is, the heater glowing, the exhaust fan spinning when the
// box switches it on, and the air hazing over as the Smoke-Gas Index climbs. Pure SVG + CSS.
import type { Heater } from '../../core/src/index.ts'

interface Props {
  index: number
  heater: Heater
  window: 'closed' | 'crack' | 'open' | 'unknown'
  fan: boolean
  hasFan: boolean
  sleepers?: number
  className?: string
}

export function RoomScene({ index, heater, window, fan, hasFan, sleepers = 3, className = '' }: Props) {
  const haze = Math.min(Math.max(index, 0) / 140, 0.82)
  const danger = index >= 100
  const airFlowing = window === 'crack' || window === 'open'
  const on = heater !== 'off'
  return (
    <svg viewBox="0 0 400 250" className={`h-auto w-full ${className}`} role="img" aria-label={`Room air at ${Math.round(index)} of 100`}>
      <defs>
        <radialGradient id="glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffb347" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#ff7a1a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="haze" cx="78%" cy="70%" r="85%">
          <stop offset="0%" stopColor={danger ? '#b4405a' : '#8d86a8'} stopOpacity="1" />
          <stop offset="100%" stopColor={danger ? '#5a1f35' : '#4b4a6a'} stopOpacity="0.85" />
        </radialGradient>
        <clipPath id="room">
          <rect x="8" y="8" width="384" height="234" rx="18" />
        </clipPath>
      </defs>
      <g clipPath="url(#room)">
        {/* wall and floor */}
        <rect x="0" y="0" width="400" height="250" fill="#161f44" />
        <rect x="0" y="198" width="400" height="52" fill="#10183a" />
        <line x1="0" y1="198" x2="400" y2="198" stroke="#263161" strokeWidth="2" />

        {/* window to the night outside */}
        <g transform="translate(36 40)">
          <rect width="112" height="92" rx="4" fill="#060a18" />
          <circle cx="80" cy="26" r="12" fill="#c9d4ff" />
          <circle cx="86" cy="22" r="10" fill="#060a18" />
          {[
            [18, 18],
            [44, 60],
            [96, 66],
            [30, 40],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.3" fill="#c9d4ff" opacity="0.8" />
          ))}
          {window === 'closed' || window === 'unknown' ? (
            <>
              <rect width="56" height="92" fill="#c9d4ff" opacity="0.07" stroke="#3a4680" strokeWidth="3" />
              <rect x="56" width="56" height="92" fill="#c9d4ff" opacity="0.07" stroke="#3a4680" strokeWidth="3" />
            </>
          ) : window === 'crack' ? (
            <>
              <rect width="56" height="92" fill="#c9d4ff" opacity="0.07" stroke="#3a4680" strokeWidth="3" />
              <rect x="74" width="38" height="92" fill="#c9d4ff" opacity="0.07" stroke="#3a4680" strokeWidth="3" />
            </>
          ) : (
            <>
              <path d="M0 0 L14 8 L14 84 L0 92 Z" fill="#c9d4ff" opacity="0.1" stroke="#3a4680" strokeWidth="2" />
              <path d="M112 0 L98 8 L98 84 L112 92 Z" fill="#c9d4ff" opacity="0.1" stroke="#3a4680" strokeWidth="2" />
            </>
          )}
          <rect width="112" height="92" rx="4" fill="none" stroke="#3a4680" strokeWidth="4" />
          {airFlowing &&
            [22, 46, 70].map((y, i) => (
              <path key={y} d={`M${window === 'open' ? 112 : 100} ${y} q 25 -8 50 0 t 50 0`} fill="none" stroke="#7fd3ff" strokeWidth="2" strokeLinecap="round" className="air-flow" style={{ animationDelay: `${i * 0.4}s` }} opacity="0.7" />
            ))}
        </g>

        {/* exhaust fan high on the wall */}
        {hasFan && (
          <g transform="translate(330 46)">
            <circle r="22" fill="#0f1633" stroke="#3a4680" strokeWidth="3" />
            <g className={fan ? 'fan-spin' : ''}>
              {[0, 120, 240].map((a) => (
                <ellipse key={a} rx="5" ry="15" cy="-8" fill={fan ? '#7fd3ff' : '#4a5690'} transform={`rotate(${a})`} />
              ))}
            </g>
            <circle r="4" fill="#c9d4ff" />
          </g>
        )}

        {/* bed with sleepers */}
        <g transform="translate(150 150)">
          <rect x="0" y="22" width="150" height="30" rx="6" fill="#2b3670" />
          <rect x="0" y="40" width="150" height="12" rx="4" fill="#232d5e" />
          <rect x="6" y="10" width="34" height="16" rx="7" fill="#c9d4ff" opacity="0.85" />
          {Array.from({ length: Math.min(sleepers, 3) }, (_, i) => (
            <ellipse key={i} cx={58 + i * 32} cy="22" rx="20" ry="11" fill="#4a5ba6" />
          ))}
          <text x="132" y="10" fontSize="14" fill="#c9d4ff" opacity="0.8">
            z
          </text>
          <text x="140" y="0" fontSize="11" fill="#c9d4ff" opacity="0.6">
            z
          </text>
        </g>

        {/* the heater */}
        <g transform="translate(332 150)">
          {on && <circle cx="0" cy="18" r="46" fill="url(#glow)" className="heater-glow" />}
          {heater === 'angithi' ? (
            <>
              <path d="M-26 22 Q0 52 26 22 Z" fill="#5a3a2a" stroke="#2a1a12" strokeWidth="2" />
              {[-12, 0, 12, -6, 6].map((x, i) => (
                <circle key={i} cx={x} cy={i < 3 ? 22 : 17} r="5" fill={on ? '#ff8a3d' : '#444'} />
              ))}
              <rect x="-4" y="38" width="8" height="10" fill="#2a1a12" />
            </>
          ) : (
            <>
              <rect x="-20" y="-6" width="40" height="52" rx="6" fill="#2a3160" stroke="#3a4680" strokeWidth="2" />
              {[4, 14, 24].map((y) => (
                <rect key={y} x="-13" y={y} width="26" height="6" rx="2" fill={on ? '#ff9a3d' : '#3b4270'} />
              ))}
              <rect x="-6" y="-14" width="12" height="9" rx="2" fill="#c0392b" />
            </>
          )}
          {on &&
            [-8, 4, 14].map((x, i) => (
              <path key={x} d={`M${x} -12 q -6 -10 0 -20 t 0 -20`} fill="none" stroke="#b9b4d6" strokeWidth="2" strokeLinecap="round" className="wisp" style={{ animationDelay: `${i * 0.7}s` }} opacity={0.25 + haze * 0.6} />
            ))}
        </g>

        {/* the air itself */}
        <rect x="0" y="0" width="400" height="250" fill="url(#haze)" opacity={haze} className="transition-opacity duration-1000" />
        {danger && <rect x="0" y="0" width="400" height="250" fill="#ff5a5f" opacity="0.12" className="danger-flash" />}
      </g>
      <rect x="8" y="8" width="384" height="234" rx="18" fill="none" stroke="#263161" strokeWidth="2" />
    </svg>
  )
}
