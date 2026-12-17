// A small set of line icons (24×24, 1.75 stroke) so the pages never rely on emoji.
import type { SVGProps } from 'react'

const base = (props: SVGProps<SVGSVGElement>) => ({
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...props,
})

export const Window = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="4" y="3" width="16" height="18" rx="1.5" />
    <path d="M12 3v18M4 12h16" />
  </svg>
)
export const WindowOpen = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4 3h16v18H4z" />
    <path d="M4 3l5 3v12l-5 3M20 3l-5 3v12l5 3" />
    <path d="M10 10c1.5-1 3-1 4.5 0M10 14c1.5-1 3-1 4.5 0" />
  </svg>
)
export const Flame = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M12 21c3.9 0 6.5-2.6 6.5-6.2 0-3.4-2.4-5.8-4.4-8.3-.4 2-1.4 3.3-2.6 3.8C11.8 7.7 10.6 5 8.8 3 8.6 6.5 5.5 9.4 5.5 14.8 5.5 18.4 8.1 21 12 21z" />
  </svg>
)
export const FlameOff = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M9 4.5C8 7.6 5.5 10 5.5 14.8 5.5 18.4 8.1 21 12 21c2.4 0 4.3-1 5.4-2.6M18.3 13.4c-.6-2.6-2.4-4.6-4.2-6.9-.3 1.4-.8 2.4-1.5 3.1" />
    <path d="M3 3l18 18" />
  </svg>
)
export const Fan = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="1.6" />
    <path d="M12 10.4c0-3.4 1-6.4 3.4-6.4 2 0 2.6 2.4 1 4.2-1.3 1.4-3 2-4.4 2.2zM13.4 12.9c2.9 1.7 5 4 3.8 6.1-1 1.7-3.4 1-4.1-1.3-.5-1.8-.2-3.6.3-4.8zM10.6 12.9c-2.9 1.7-6 2.3-7.2.2-1-1.7.8-3.5 3.1-2.9 1.8.5 3.2 1.7 4.1 2.7z" />
  </svg>
)
export const Bell = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
  </svg>
)
export const Phone = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
    <path d="M10.5 18.5h3" />
  </svg>
)
export const Users = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 20c.6-3.4 3-5.4 6-5.4s5.4 2 6 5.4M16 4.8a3.2 3.2 0 0 1 0 6.2M18 14.8c1.6.7 2.6 2.4 3 5.2" />
  </svg>
)
export const Door = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M5 21V4.5L14 3v18M5 21h14M14 5h5v16" />
    <circle cx="11.2" cy="12.5" r=".6" fill="currentColor" />
  </svg>
)
export const Check = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M5 12.5l4.2 4.2L19 7" />
  </svg>
)
export const Speaker = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />
  </svg>
)
export const Play = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none" />
  </svg>
)
export const Moon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
  </svg>
)
export const Sun = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" />
  </svg>
)
export const ArrowRight = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
)
export const Cloud = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M7 18.5h10.5a4 4 0 0 0 .6-7.9A6 6 0 0 0 6.6 9.3 4.6 4.6 0 0 0 7 18.5z" />
  </svg>
)
export const Chip = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="6" y="6" width="12" height="12" rx="2" />
    <path d="M9 2.5v3.5M15 2.5v3.5M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5" />
  </svg>
)
