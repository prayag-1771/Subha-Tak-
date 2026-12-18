import clsx from 'clsx'
import { Menu } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { RoomView } from './api.ts'

/** The barred window with first light in it, and the name in its own language. */
export function Logo() {
  return (
    <a href="/" className="flex shrink-0 items-center gap-3" aria-label="Subah Tak, home">
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
        <path d="M4 22V17a9 9 0 0 1 18 0v5z" fill="#ff9a4d" />
        <path d="M9.67 3v20M16.33 3v20M3 13h20" stroke="currentColor" strokeWidth="1.4" />
        <rect x="2.5" y="2.5" width="21" height="21" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
      <span className="title translate-y-[2px] text-[1.5rem] leading-none whitespace-nowrap">सुबह तक</span>
    </a>
  )
}

/** Where the readings come from and how fresh they are. */
export function LivePill({ room }: { room?: RoomView }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const age = room?.state ? Math.max(0, Math.round((now - room.state.updatedAt) / 1000)) : undefined
  const live = age !== undefined && age < 30
  return (
    <span className="tnum inline-flex items-center gap-2 text-[0.9375rem] whitespace-nowrap opacity-85" title="Readings arrive through AWS IoT Core; the figure is how long ago the last one was scored.">
      <span className={clsx('h-2 w-2 rounded-full', live ? 'pulse-soft bg-[#8fcbd3]' : 'bg-current opacity-50')} aria-hidden />
      {age === undefined ? 'Connecting' : age < 60 ? `Live, ${age} s ago` : 'Paused'}
    </span>
  )
}

const PAGES = [
  ['/family/demo', 'Live room'],
  ['/plan', 'Plan tonight'],
  ['/system', 'How it runs'],
  ['/safety', 'Safety'],
  ['/room/demo', 'Room phone'],
] as const

/** Lies on the picture that opens every page. */
export function TopBar({ room, live = true }: { room?: RoomView; live?: boolean }) {
  const path = window.location.pathname
  return (
    <header className="wrap no-print relative z-30 flex h-[72px] shrink-0 items-center gap-8 text-cream">
      <Logo />
      <nav className="ml-auto hidden items-center gap-8 lg:flex" aria-label="Pages">
        {PAGES.map(([href, label]) => {
          const active = path.startsWith(href.split('/demo')[0])
          return (
            <a
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={clsx('border-b py-1 text-[1rem] whitespace-nowrap transition-[opacity,border-color]', active ? 'border-current' : 'border-transparent opacity-80 hover:opacity-100')}
            >
              {label}
            </a>
          )
        })}
      </nav>
      {live && (
        <span className="max-lg:ml-auto max-sm:hidden lg:ml-2">
          <LivePill room={room} />
        </span>
      )}
      <details className={clsx('relative lg:hidden', live ? 'max-sm:ml-auto' : 'ml-auto')}>
        <summary className="grid h-11 w-11 cursor-pointer list-none place-items-center rounded-[10px] border border-cream/40" aria-label="Menu">
          <Menu size={20} />
        </summary>
        <div className="glass absolute top-[52px] right-0 z-50 grid w-56 p-2">
          {PAGES.map(([href, label]) => (
            <a key={href} href={href} className="rounded-lg px-4 py-3 text-[1.0625rem] hover:bg-cream/10">
              {label}
            </a>
          ))}
        </div>
      </details>
    </header>
  )
}
