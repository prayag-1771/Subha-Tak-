// The drawings. Flat, three or four inks each, like the labels printed on Indian matchboxes: the site is about
// what happens after somebody strikes a match, so every page gets its own box.
import type { ReactNode } from 'react'

const INK = '#24104a'
const CREAM = '#fff1de'
const SUN = '#ffb52e'
const RED = '#c4202f'
const DEEP = '#8f1220'
const TEAL = '#0f6b63'
const SEA = '#2f9a8e'
const PINK = '#f08a9a'

const rays = (cx: number, cy: number, r1: number, r2: number, n: number, fill: string, from = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = from + (i / n) * Math.PI * 2
    const w = (Math.PI / n) * 0.5
    const p = (r: number, t: number) => `${(cx + Math.cos(t) * r).toFixed(1)},${(cy + Math.sin(t) * r).toFixed(1)}`
    return <polygon key={i} points={`${p(r1, a - w)} ${p(r2, a - w)} ${p(r2, a + w)} ${p(r1, a + w)}`} fill={fill} />
  })

/** A lit window in a dark wall, three people asleep under one razai. */
export function WindowArt() {
  return (
    <svg viewBox="0 0 320 220" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="320" height="220" fill="#3a1d72" />
      {rays(160, 112, 20, 260, 16, '#4a2889')}
      <rect x="78" y="26" width="164" height="168" rx="4" fill={INK} />
      <rect x="86" y="34" width="148" height="152" fill={SUN} />
      <circle cx="160" cy="66" r="15" fill={CREAM} />
      <path d="M160 34v17" stroke={INK} strokeWidth="3" />
      <path d="M86 186v-34c8-16 24-22 36-12 8-14 28-16 38-2 10-14 30-12 38 2 12-10 28-4 36 12v34z" fill={RED} />
      <path d="M86 168c24-10 48 10 74 0s50 10 74 0v18H86z" fill={DEEP} />
      {[112, 160, 208].map((x) => (
        <g key={x}>
          <circle cx={x} cy="134" r="13" fill="#b5694a" />
          <path d={`M${x - 14} 133a14 14 0 0 1 28 0c-8-7-20-7-28 0z`} fill={INK} />
        </g>
      ))}
      <path d="M78 26H48c6 50 6 110-4 168h34z" fill={SEA} />
      <path d="M78 26h-9c4 50 4 110-1 168h10z" fill={TEAL} />
      <path d="M242 26h30c-6 50-6 110 4 168h-34z" fill={SEA} />
      <path d="M242 26h9c-4 50-4 110 1 168h-10z" fill={TEAL} />
      <rect x="34" y="18" width="252" height="10" rx="5" fill={CREAM} />
      <rect x="66" y="194" width="188" height="12" rx="2" fill={CREAM} />
    </svg>
  )
}

/** The LPG heater with its three glowing plates and the red cylinder behind. */
export function HeaterArt() {
  return (
    <svg viewBox="0 0 320 220" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="320" height="220" fill={SUN} />
      {rays(150, 112, 30, 280, 18, '#ffc65e', 0.08)}
      <rect x="-2000" y="182" width="4000" height="60" fill={DEEP} />
      <path d="M214 182V88c0-24 14-34 34-34s34 10 34 34v94z" fill={RED} />
      <path d="M256 54c16 2 26 13 26 34v94h-18V88c0-18-2-28-8-34z" fill={DEEP} />
      <path d="M236 54V40h24v14" fill="none" stroke={INK} strokeWidth="7" />
      <rect x="236" y="106" width="24" height="30" rx="3" fill={CREAM} />
      <path d="M230 46c-34-24-60 2-46 30" fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" />
      <path d="M66 190V74c0-12 8-20 20-20h92c12 0 20 8 20 20v116z" fill={INK} />
      <path d="M182 54c10 2 16 10 16 20v116h-12V74c0-10 0-16-4-20z" fill="#120727" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${80 + i * 34} 72)`}>
          <rect width="30" height="62" rx="4" fill="#ff5a2c" />
          <rect x="4" y="5" width="22" height="52" rx="3" fill="#ffd35c" />
          {[0, 1, 2, 3].map((k) => (
            <path key={k} d={`M4 ${15 + k * 11}h22`} stroke="#ff7b2e" strokeWidth="3" />
          ))}
        </g>
      ))}
      <path d="M74 92h110M74 114h110" stroke={CREAM} strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="92" cy="160" r="9" fill={CREAM} />
      <path d="M92 152v8" stroke={INK} strokeWidth="3" />
      <rect x="112" y="154" width="66" height="12" rx="6" fill="#4a2889" />
      <path d="M70 190h22v8H70zM172 190h22v8h-22z" fill="#120727" />
    </svg>
  )
}

/** The red gas hose, tied into a message. */
export function HoseArt() {
  return (
    <svg viewBox="0 0 320 220" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="320" height="220" fill={TEAL} />
      <g fill="#157a71">
        <circle cx="70" cy="60" r="44" />
        <circle cx="124" cy="44" r="54" />
        <circle cx="180" cy="62" r="42" />
        <rect x="40" y="60" width="180" height="44" rx="22" />
      </g>
      <path d="M-70 250C40 250 56 90 122 90s50 92 0 92-30-128 60-128 56 50 86 92" fill="none" stroke={INK} strokeWidth="22" strokeLinecap="round" transform="translate(0 6)" opacity="0.35" />
      <path d="M-70 250C40 250 56 90 122 90s50 92 0 92-30-128 60-128 56 50 86 92" fill="none" stroke={RED} strokeWidth="20" strokeLinecap="round" />
      <path d="M22 198C52 150 70 86 120 85M146 74c8-14 20-24 38-25 22 0 34 16 46 36" fill="none" stroke={PINK} strokeWidth="4" strokeLinecap="round" />
      {[
        [60, 139, -52],
        [206, 70, 40],
      ].map(([x, y, r]) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${r})`}>
          <rect x="-8" y="-16" width="16" height="32" rx="3" fill={CREAM} />
          <rect x="3" y="-16" width="5" height="32" rx="2" fill="#d9c3a4" />
        </g>
      ))}
      <g transform="translate(252 96) rotate(8)">
        <rect width="62" height="108" rx="10" fill={INK} />
        <rect x="6" y="10" width="50" height="84" rx="4" fill={SUN} />
        <path d="M18 46v10M26 38v26M34 32v38M42 42v18" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      </g>
    </svg>
  )
}

/** A window thrown open to the morning, with a kite up. */
export function MorningArt() {
  return (
    <svg viewBox="0 0 320 220" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="320" height="220" fill={RED} />
      <rect x="84" y="20" width="152" height="172" fill="#ffd98a" />
      <clipPath id="open-window">
        <rect x="84" y="20" width="152" height="172" />
      </clipPath>
      <g clipPath="url(#open-window)">
        {rays(160, 146, 40, 230, 20, '#ffc65e')}
        <circle cx="160" cy="146" r="44" fill={CREAM} />
        <path d="M84 192v-40h28v-16h26v22h30v-14h34v22h34v26z" fill={INK} />
        <path d="M94 160h8v10h-8zM122 146h8v10h-8zM178 154h8v10h-8z" fill={SUN} />
      </g>
      <path d="M84 20 34 40v168l50-16z" fill={SEA} />
      <path d="M76 36 44 49v62l32-10zM76 116l-32 10v66l32-12z" fill={TEAL} />
      <path d="m236 20 50 20v168l-50-16z" fill={TEAL} />
      <path d="m244 36 32 13v62l-32-10zM244 116l32 10v66l-32-12z" fill="#0a4d47" />
      <rect x="72" y="190" width="176" height="14" rx="3" fill={CREAM} />
      <path d="M206 62c-30 34-10 70-44 96" fill="none" stroke={INK} strokeWidth="2" />
      <g transform="translate(206 56) rotate(18)">
        <path d="M0-30 26 0 0 30-26 0z" fill={RED} />
        <path d="M0-30 26 0H-26z" fill={INK} />
        <path d="m0 30 8 14h-16z" fill={SEA} />
      </g>
    </svg>
  )
}

/** An old phone propped by the bed, calling out. */
export function PhoneArt() {
  return (
    <svg viewBox="0 0 320 220" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="320" height="220" fill="#e86a8a" />
      {[34, 64, 94, 124].map((r, i) => (
        <path key={r} d={`M${160 - r * 1.15} ${96 - r * 0.55}a${r * 1.3} ${r * 1.3} 0 0 0 0 ${r * 1.1}M${160 + r * 1.15} ${96 - r * 0.55}a${r * 1.3} ${r * 1.3} 0 0 1 0 ${r * 1.1}`} fill="none" stroke={i % 2 ? CREAM : SUN} strokeWidth="9" strokeLinecap="round" transform={`translate(0 ${4})`} />
      ))}
      <path d="M0 178h320v42H0z" fill="#7a3a1c" />
      <path d="M0 178h320v8H0z" fill="#a3532c" />
      <g transform="translate(122 22)">
        <rect width="76" height="160" rx="12" fill={INK} />
        <rect x="66" y="6" width="10" height="148" rx="5" fill="#120727" />
        <rect x="7" y="14" width="60" height="78" rx="4" fill={SUN} />
        <path d="M22 66h32l-5-8V46a11 11 0 0 0-22 0v12zM32 70a6 6 0 0 0 12 0z" fill={RED} />
        {[0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={9 + c * 20} y={102 + r * 13} width="16" height="9" rx="3" fill={CREAM} />))}
      </g>
      <g transform="translate(232 128)">
        <path d="M0 0h40l-5 54H5z" fill="#cfd6e4" />
        <path d="M28 0h12l-5 54H25z" fill="#9aa5bd" />
        <path d="M3 18h34" stroke="#eef2fa" strokeWidth="3" />
      </g>
    </svg>
  )
}

/** The test: a sealed box, an incense stick, the sensor, and a clock. */
export function BenchArt() {
  return (
    <svg viewBox="0 0 320 220" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="320" height="220" fill="#f7933b" />
      {rays(160, 20, 40, 320, 22, '#ffa654')}
      <rect y="186" width="320" height="34" fill={INK} />
      <rect x="66" y="44" width="188" height="144" rx="6" fill="#bfe3dc" />
      <path d="M66 50a6 6 0 0 1 6-6h176a6 6 0 0 1 6 6v46c-30 16-52-8-82 4s-44 18-66 6-28 2-40-6z" fill="#8a7fa8" />
      <path d="M66 50a6 6 0 0 1 6-6h176a6 6 0 0 1 6 6v20c-34 12-56-6-92 4s-60-2-96 4z" fill="#5c4d86" />
      <path d="M122 150c-16-22 18-28 4-54" fill="none" stroke="#5c4d86" strokeWidth="8" strokeLinecap="round" />
      <path d="M122 154 100 182" stroke={RED} strokeWidth="5" strokeLinecap="round" />
      <circle cx="122" cy="153" r="5" fill={SUN} />
      <path d="M84 188c0-9 8-14 18-14s18 5 18 14z" fill={DEEP} />
      <rect x="176" y="142" width="58" height="46" rx="5" fill={TEAL} />
      <rect x="183" y="149" width="30" height="16" rx="2" fill="#b9ff9d" />
      <circle cx="224" cy="157" r="5" fill={CREAM} />
      <path d="M184 176h42" stroke={CREAM} strokeWidth="4" strokeDasharray="5 5" />
      <path d="M80 60v112" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity="0.6" />
      <rect x="56" y="34" width="208" height="14" rx="4" fill={CREAM} />
    </svg>
  )
}

/** A box of matches: the printed sleeve, and the tray of red heads it slides off. */
export function Matchbox({ href, name, hi, field, ink = CREAM, art, children }: { href: string; name: string; hi: string; field: string; ink?: string; art: ReactNode; children: ReactNode }) {
  return (
    <a href={href} className="matchbox group block rounded-xl">
      <span className="relative block pb-5">
        {/* the tray */}
        <span className="absolute inset-x-2.5 bottom-0 flex h-28 items-end justify-around overflow-hidden rounded-b-lg border-x-[6px] border-b-[6px] border-[#d8b98c] bg-[#b98f5c] px-1" aria-hidden>
          {Array.from({ length: 22 }, (_, i) => (
            <span key={i} className="relative -mb-1 w-[2.6%] rounded-t-full bg-[#f4dfb8]" style={{ height: 60 - ((i * 7) % 5) }}>
              <span className="absolute -inset-x-[22%] bottom-0 h-5 rounded-full bg-[#c4202f]" />
            </span>
          ))}
        </span>
        {/* the sleeve */}
        <span className="sleeve relative block overflow-hidden rounded-lg p-2.5" style={{ background: field, color: ink }}>
          <span className="block rounded-[5px] border-2 p-1" style={{ borderColor: ink }}>
            <span className="block aspect-[16/10] overflow-hidden rounded-[3px]">{art}</span>
            <span className="flex items-baseline justify-between gap-3 px-2.5 pt-2.5 pb-1.5">
              <span className="title text-[1.75rem] leading-none">{name}</span>
              <span className="title text-[1.1875rem] leading-none whitespace-nowrap">{hi}</span>
            </span>
          </span>
        </span>
      </span>
      <span className="mt-4 block text-[1.0625rem] leading-relaxed">{children}</span>
    </a>
  )
}

/** A struck match, its stick running off the page. */
export function MatchArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 620 400" className={className} style={{ overflow: 'visible' }} aria-hidden>
      <g transform="translate(150 236) rotate(14)">
        <rect x="0" y="-13" width="1400" height="26" fill="#c98b4b" />
        <rect x="0" y="3" width="1400" height="10" fill="#9c6430" />
        <path d="M0-13h118l-26 9 34 5-30 12H0z" fill={INK} />
        <rect x="-26" y="-22" width="62" height="44" rx="22" fill={INK} />
      </g>
      <path d="M156-34c10 74 96 116 96 206 0 56-44 98-100 98S52 228 52 172c0-52 34-74 46-120 14 18 18 30 18 48 24-26 42-74 40-134z" fill="#ee4f2b" />
      <path d="M154 72c8 44 56 66 56 118 0 34-26 58-58 58s-58-24-58-58c0-30 20-44 28-70 8 10 10 18 10 28 14-18 22-42 22-76z" fill={SUN} />
      <path d="M153 152c4 22 26 32 26 56a27 27 0 0 1-54 0c0-22 22-30 28-56z" fill="#fff8e6" />
    </svg>
  )
}

/** A row of rooftops at night, for the bottom of the site. */
export function Rooftops({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1440 220" className={className} preserveAspectRatio="xMidYMax slice" aria-hidden>
      <path d="M0 220V120h90V92h70v36h60V80h130v50h70v-28h110v40h60V84h60V60h70v24h80v56h90v-36h110v26h60V70h140v60h70V98h100v34h70V88h130v132z" fill="#3a1d72" />
      <path d="M0 220v-62h120v-22h110v34h90v-44h60v-22h80v22h50v50h120v-30h150v24h70v-54h110v62h100v-34h130v24h80v-46h90v-20h70v20h60v98z" fill="#2d1560" />
      <g fill="#ffb52e">
        {[60, 262, 402, 560, 742, 852, 1022, 1176, 1290].map((x, i) => (
          <rect key={x} x={x} y={166 + (i % 3) * 8} width="14" height="20" rx="1" opacity={i % 2 ? 0.95 : 0.55} />
        ))}
      </g>
      <g fill="#180a38">
        <path d="M396 106h22v-22a11 6 0 0 0-22 0zM1240 92h26V68a13 6 0 0 0-26 0zM700 152h24v-22a12 6 0 0 0-24 0z" />
      </g>
    </svg>
  )
}
