import clsx from 'clsx'
import { Menu } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { RoomView } from './api.ts'

/** An arched window with the sun coming up in it, and the name in its own language first. */
export function Logo() {
  return (
    <a href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Subah Tak, home">
      <svg width="30" height="34" viewBox="0 0 30 34" aria-hidden>
        <path d="M2 31V15a13 13 0 0 1 26 0v16z" fill="#ffb52e" />
        <path d="M6 31V15a9 9 0 0 1 18 0v16z" fill="#0f6b63" />
        <path d="M6 27a9 9 0 0 1 18 0z" fill="#fff1de" />
        <path d="M0 30h30v4H0z" fill="currentColor" />
      </svg>
      <span className="title text-[1.625rem] leading-none whitespace-nowrap">सुबह तक</span>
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
    <span className="tnum inline-flex items-center gap-2 text-[0.9375rem] font-semibold whitespace-nowrap max-sm:hidden" title="Readings arrive through AWS IoT Core; the figure is how long ago the last one was scored.">
      <span className={clsx('h-2.5 w-2.5 rounded-full', live ? 'pulse-soft bg-[#4fd3bd]' : 'bg-current opacity-50')} aria-hidden />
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

/** Sits on the page's own colour and borrows its ink. */
export function TopBar({ room, live = true }: { room?: RoomView; live?: boolean }) {
  const path = window.location.pathname
  return (
    <header className="wrap no-print relative z-30 flex h-[76px] items-center gap-8">
      <Logo />
      <nav className="ml-auto hidden items-center gap-7 lg:flex" aria-label="Pages">
        {PAGES.map(([href, label]) => {
          const active = path.startsWith(href.split('/demo')[0])
          return (
            <a
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={clsx('text-[1.0625rem] font-semibold whitespace-nowrap decoration-[3px] underline-offset-8 hover:underline', active && 'underline')}
            >
              {label}
            </a>
          )
        })}
      </nav>
      {live && (
        <span className="max-lg:ml-auto">
          <LivePill room={room} />
        </span>
      )}
      <details className={clsx('relative lg:hidden', !live && 'ml-auto')}>
        <summary className="grid h-11 w-11 cursor-pointer list-none place-items-center rounded-full border-2 border-current" aria-label="Menu">
          <Menu size={20} />
        </summary>
        <div className="absolute top-[52px] right-0 z-50 grid w-56 rounded-2xl bg-white p-2 text-[#24104a] shadow-2xl">
          {PAGES.map(([href, label]) => (
            <a key={href} href={href} className="rounded-xl px-4 py-3 text-[1.0625rem] font-semibold hover:bg-[#efe8f9]">
              {label}
            </a>
          ))}
        </div>
      </details>
    </header>
  )
}
