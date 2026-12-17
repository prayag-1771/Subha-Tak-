import clsx from 'clsx'
import { useEffect, useState } from 'react'
import type { RoomView } from './api.ts'

export function Logo() {
  return (
    <a href="/" className="flex items-center gap-2">
      <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden>
        <path d="M4 22h24" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M9 22a7 7 0 0 1 14 0" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M16 8v3M7.5 12.5l2 2M24.5 12.5l-2 2" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
      <span className="text-[0.9375rem] font-semibold tracking-[-0.02em]">Subah Tak</span>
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
    <span
      className="micro inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-1 text-[0.625rem] whitespace-nowrap text-muted"
      title="Readings arrive through AWS IoT Core; the figure is how long ago the last one was scored."
    >
      <span className={clsx('h-1.5 w-1.5 rounded-full', live ? 'pulse-soft bg-ok' : 'bg-muted')} aria-hidden />
      AWS IoT Core · us-east-1 · {age === undefined ? '—' : age < 60 ? `${age} s` : 'idle'}
    </span>
  )
}

const PAGES = [
  ['/', 'Overview'],
  ['/family/demo', 'Family view'],
  ['/room/demo', 'Room phone'],
] as const

export function TopBar({ room }: { room?: RoomView }) {
  const path = window.location.pathname
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-6 px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex">
          {PAGES.map(([href, label]) => {
            const active = href === '/' ? path === '/' : path.startsWith(href.split('/demo')[0])
            return (
              <a key={href} href={href} className={clsx('micro rounded-[4px] px-2.5 py-1.5', active ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink')}>
                {label}
              </a>
            )
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <LivePill room={room} />
        </div>
      </div>
    </header>
  )
}
