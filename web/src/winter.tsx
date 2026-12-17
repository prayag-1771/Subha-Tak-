// Winter pieces shared by every page: 8-bit snow on card tops and along the ground, pixel snowflakes, falling
// snow, and the big title with snow sitting on its letters.
import clsx from 'clsx'
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react'

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

/** Stepped mounds of snow, in "pixels" of one cell. Heights come from a few soft bumps plus noise. */
function mounds(cols: number, rows: number, seed: number, bumps: number) {
  const r = seeded(seed)
  const centres = Array.from({ length: bumps }, () => ({ c: r() * cols, w: cols * (0.08 + r() * 0.16), h: 0.45 + r() * 0.55 }))
  return Array.from({ length: cols }, (_, i) => {
    let v = 0.28
    for (const b of centres) v = Math.max(v, b.h * Math.exp(-(((i - b.c) / b.w) ** 2)))
    v += (r() - 0.5) * 0.12
    return Math.max(1, Math.min(rows, Math.round(v * rows)))
  })
}

function stepPath(h: number[], rows: number, lift = 0) {
  let d = `M0 ${rows}`
  h.forEach((v, i) => (d += `V${rows - Math.max(0, v - lift)}H${i + 1}`))
  return d + `V${rows}Z`
}

/** Snow resting on the top edge of a card. Put it inside a `relative` box. */
export function SnowCap({ seed = 3, className }: { seed?: number; className?: string }) {
  const cols = 72
  const rows = 5
  const h = useMemo(() => mounds(cols, rows, seed, 3).map((v, i) => (i < 2 || i > cols - 3 ? 1 : v)), [seed])
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      className={clsx('pointer-events-none absolute -top-[15px] left-[3%] h-[16px] w-[94%]', className)}
    >
      <path d={stepPath(h, rows)} fill="#cfe3f5" />
      <path d={stepPath(h, rows, 1)} fill="#ffffff" transform="translate(0 -0)" />
    </svg>
  )
}

/** The snowy ground along the bottom of a scene: a pale back row and a white front row. */
export function SnowGround({ className, seed = 11 }: { className?: string; seed?: number }) {
  const cols = 240
  const rows = 16
  const back = useMemo(() => mounds(cols, rows, seed, 7), [seed])
  const front = useMemo(() => mounds(cols, rows, seed + 7, 6).map((v) => Math.max(1, Math.round(v * 0.62))), [seed])
  return (
    <svg aria-hidden viewBox={`0 0 ${cols} ${rows}`} preserveAspectRatio="none" shapeRendering="crispEdges" className={clsx('pointer-events-none', className)}>
      <path d={stepPath(back, rows)} fill="#e4f1fc" />
      <path d={stepPath(front, rows)} fill="#cfe3f5" />
      <path d={stepPath(front, rows, 1)} fill="#ffffff" />
    </svg>
  )
}

// An 8-bit snowflake: six-fold arms drawn on a 15 × 15 grid, with a white outline.
const FLAKE = (() => {
  const on = new Set<string>()
  const put = (x: number, y: number) => on.add(`${x},${y}`)
  const c = 7
  for (let i = -6; i <= 6; i++) {
    put(c + i, c)
    put(c, c + i)
  }
  for (let i = -4; i <= 4; i++) {
    put(c + i, c + i)
    put(c + i, c - i)
  }
  for (const s of [-1, 1]) {
    for (const k of [4, 5]) {
      const t = k === 4 ? 1 : 2
      put(c + s * k, c - t)
      put(c + s * k, c + t)
      put(c - t, c + s * k)
      put(c + t, c + s * k)
    }
  }
  const px = [...on].map((p) => p.split(',').map(Number) as [number, number])
  const rim = new Set<string>()
  for (const [x, y] of px) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) rim.add(`${x + dx},${y + dy}`)
  return { px, rim: [...rim].map((p) => p.split(',').map(Number) as [number, number]) }
})()

export function Flake({ size = 40, className, style }: { size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="-1 -1 17 17" shapeRendering="crispEdges" className={clsx('pointer-events-none', className)} style={style}>
      {FLAKE.rim.map(([x, y]) => (
        <rect key={`r${x},${y}`} x={x} y={y} width={1} height={1} fill="#ffffff" />
      ))}
      {FLAKE.px.map(([x, y]) => (
        <rect key={`p${x},${y}`} x={x} y={y} width={1} height={1} fill="#2f6fd0" />
      ))}
    </svg>
  )
}

/** Square flakes drifting down, like the Winter Hacks sky. Stops when off screen or when motion is reduced. */
export function Snowfall({ className, count = 90 }: { className?: string; count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const g = cv.getContext('2d')
    if (!g) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const r = seeded(7)
    const flakes = Array.from({ length: count }, () => ({ x: r(), y: r(), s: [3, 3, 4, 4, 5, 6][Math.floor(r() * 6)], v: 0.025 + r() * 0.05, p: r() * 6.28 }))
    let w = 0
    let h = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const size = () => {
      w = cv.clientWidth
      h = cv.clientHeight
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
    }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(cv)
    let on = true
    const io = new IntersectionObserver(([e]) => (on = e.isIntersecting))
    io.observe(cv)
    let last = performance.now()
    let raf = 0
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      if (!on) return
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      for (const f of flakes) {
        if (!still) {
          f.y += f.v * dt * (f.s / 4)
          f.p += dt * 0.8
          if (f.y > 1.02) {
            f.y = -0.02
            f.x = r()
          }
        }
        const x = Math.round((f.x * w + Math.sin(f.p) * 14) / 2) * 2
        const y = Math.round((f.y * h) / 2) * 2
        g.fillStyle = f.s >= 5 ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.8)'
        g.fillRect(x, y, f.s, f.s)
      }
    }
    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
    }
  }, [count])
  return <canvas ref={ref} aria-hidden className={clsx('pointer-events-none', className)} />
}

/** The page title in wide heavy capitals, each line with snow on top of its letters. */
export function SnowTitle({ lines, className }: { lines: string[]; className?: string }) {
  return (
    <h1 className={clsx('display text-ink', className)} aria-label={lines.join(' ')}>
      {lines.map((l, i) => (
        <span key={i} className="relative block w-max" aria-hidden>
          <span className="snowcap">{l}</span>
          {l}
        </span>
      ))}
    </h1>
  )
}

/** A section heading in the Winter Hacks style: a small mono label over a wide, heavy title. */
export function Heading({ label, title, lead, aside, className }: { label: string; title: ReactNode; lead?: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={clsx('mb-10 grid items-end gap-x-12 gap-y-4 lg:grid-cols-[minmax(0,1fr)_auto]', className)}>
      <div className="max-w-3xl">
        <p className="eyebrow">{label}</p>
        <h2 className="title mt-3 text-[clamp(2rem,3.6vw,3.25rem)] text-balance text-ink">{title}</h2>
        {lead && <p className="mt-4 max-w-2xl text-[1.0625rem] leading-relaxed text-pretty text-muted">{lead}</p>}
      </div>
      {aside && <div className="max-w-[19rem] text-[0.9375rem] leading-relaxed text-pretty text-muted lg:text-right">{aside}</div>}
    </div>
  )
}

/** A full-width band with the thin frame lines of the Winter Hacks page down both sides. */
export function Band({ children, className, id, tint = false }: { children: ReactNode; className?: string; id?: string; tint?: boolean }) {
  return (
    <section id={id} className={clsx('border-t border-line', tint && 'bg-surface')}>
      <div className={clsx('mx-auto max-w-[1300px] border-x border-line px-5 py-16 sm:px-10 sm:py-24 lg:px-16', className)}>{children}</div>
    </section>
  )
}

/** The snowy strip that opens the inner pages: label, wide title, a lead and an optional Hindi line. */
export function PageHead({ label, title, hi, art, children }: { label: string; title: ReactNode; hi?: string; art?: ReactNode; children?: ReactNode }) {
  return (
    <header className="sky relative isolate overflow-hidden">
      <Snowfall className="absolute inset-0 -z-10 h-full w-full" count={60} />
      <Flake size={52} className="drift absolute top-[10%] right-[5%] -z-10 max-md:hidden" />
      <Flake size={30} className="drift absolute top-[14%] right-[27%] -z-10 max-md:hidden" style={{ animationDelay: '-3s' }} />
      <Flake size={24} className="drift absolute top-[22%] left-[2.5%] -z-10 max-md:hidden" style={{ animationDelay: '-5s' }} />
      {art && <div className="absolute inset-x-0 bottom-[50px] -z-10 mx-auto flex max-w-[1300px] items-end justify-end gap-4 px-16 max-lg:hidden">{art}</div>}
      <div className="mx-auto max-w-[1300px] px-5 pt-12 pb-28 sm:px-10 sm:pb-32 lg:px-16">
        <span className="chip">{label}</span>
        <h1 className="title mt-7 max-w-[52rem] text-[clamp(2.25rem,5.2vw,4.5rem)] !leading-[0.98] text-balance text-ink">{title}</h1>
        {hi && <p className="hindi mt-5 text-[1.25rem] font-semibold text-ink">{hi}</p>}
        {children && <p className="mt-5 max-w-2xl text-[1.0625rem] leading-relaxed text-pretty text-[#2b3a57]">{children}</p>}
      </div>
      <SnowGround className="absolute inset-x-0 -bottom-px h-[60px] w-full sm:h-[78px]" seed={label.length * 13 + 5} />
    </header>
  )
}

/** The white page body between the frame lines. */
export const FRAME = 'mx-auto max-w-[1300px] border-x border-line px-5 sm:px-10 lg:px-16'

const LINKS = [
  ['/', 'Overview'],
  ['/family/demo', 'Live room'],
  ['/plan', 'Plan tonight'],
  ['/system', 'System'],
  ['/safety', 'Safety'],
  ['https://github.com/prayag-1771/Subha-Tak-', 'GitHub'],
] as const

/** The footer of the inner pages. */
export function Foot() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className={clsx(FRAME, 'flex flex-wrap items-center justify-between gap-x-10 gap-y-4 py-8 text-[0.875rem] text-muted')}>
        <p>
          <span className="hindi font-semibold text-ink">सुबह तक</span> · Not a certified CO alarm. In an emergency call <a className="font-semibold text-ink underline-offset-4 hover:underline" href="tel:112">112</a>.
        </p>
        <nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Footer">
          {LINKS.map(([href, label]) => (
            <a key={href} href={href} className="underline-offset-4 hover:text-ink hover:underline">
              {label}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  )
}
