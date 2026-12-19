// The header on every page: the name, the pages, how fresh the demo room's last reading is, and the room phone.
import clsx from 'clsx'
import { Menu, Smartphone, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { RoomView } from './api.ts'
import { LINKS, LogoMark } from './kit.tsx'

export function Logo() {
  return (
    <a href="/" className="flex shrink-0 items-center gap-2.5 text-[1.0625rem] font-bold tracking-tight" aria-label="Subah Tak, home">
      <LogoMark />
      Subah Tak
    </a>
  )
}

/** Where the readings come from and how fresh they are. */
export function LivePill({ room, className }: { room?: RoomView; className?: string }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const age = room?.state ? Math.max(0, Math.round((now - room.state.updatedAt) / 1000)) : undefined
  const live = age !== undefined && age < 45
  return (
    <span className={clsx('mono inline-flex items-center gap-2 whitespace-nowrap text-muted', className)} title="Readings arrive through AWS IoT Core; this is how long ago the last one was scored.">
      <span className="relative flex h-2 w-2">
        {live && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />}
        <span className={clsx('relative inline-flex h-2 w-2 rounded-full', live ? 'bg-ok' : 'bg-faint')} />
      </span>
      {age === undefined ? 'Connecting' : live ? `Live · ${age} s ago` : age < 3600 ? 'Paused · nobody watching' : 'Paused'}
    </span>
  )
}

/** `room` is left out on pages that do not watch the live room; then there is no live pill. */
export function Header(props: { room?: RoomView; onTour?: () => void }) {
  const { room, onTour } = props
  const watching = 'room' in props
  const path = window.location.pathname
  const active = (href: string) => (href === '/' ? path === '/' || path.startsWith('/family') : path.startsWith(href))
  return (
    <header className="no-print sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="wrap flex h-14 items-center gap-6">
        <Logo />
        <nav className="hidden items-center gap-5 text-[0.9375rem] xl:flex" aria-label="Pages">
          {LINKS.map(([href, label]) => (
            <a key={href} href={href} aria-current={active(href) ? 'page' : undefined} className={clsx('whitespace-nowrap transition-colors', active(href) ? 'text-ink' : 'text-muted hover:text-ink')}>
              {label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2.5">
          {watching && <LivePill room={room} className="max-md:hidden" />}
          {onTour && (
            <button type="button" onClick={onTour} className="hidden h-9 items-center gap-1.5 rounded-full bg-ember px-3.5 text-[0.875rem] font-semibold text-accent-ink transition hover:brightness-110 sm:inline-flex">
              <Sparkles size={15} /> 60-second tour
            </button>
          )}
          <a href="/room/demo" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong px-3.5 text-[0.875rem] font-medium whitespace-nowrap hover:bg-surface-2">
            <Smartphone size={15} /> <span className="max-sm:hidden">Room phone</span>
          </a>
          <details className="relative xl:hidden">
            <summary className="grid h-9 w-9 cursor-pointer list-none place-items-center rounded-full border border-line-strong hover:bg-surface-2" aria-label="Menu">
              <Menu size={17} />
            </summary>
            <div className="panel absolute top-11 right-0 z-50 grid w-60 p-2 shadow-2xl">
              {LINKS.map(([href, label]) => (
                <a key={href} href={href} className={clsx('rounded-lg px-4 py-2.5 text-[1rem] hover:bg-surface-2', active(href) ? 'text-ink' : 'text-muted')}>
                  {label}
                </a>
              ))}
              {onTour && (
                <button type="button" onClick={onTour} className="rounded-lg px-4 py-2.5 text-left text-[1rem] text-ember hover:bg-surface-2">
                  60-second tour
                </button>
              )}
            </div>
          </details>
        </div>
      </div>
    </header>
  )
}
