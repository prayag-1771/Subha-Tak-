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
      className="inline-flex items-center gap-1.5 rounded-full bg-black/30 px-3 py-1 text-[0.75rem] whitespace-nowrap text-muted backdrop-blur"
      title="Readings arrive through AWS IoT Core; the figure is how long ago the last one was scored."
    >
      <span className={clsx('h-1.5 w-1.5 rounded-full', live ? 'pulse-soft bg-ok' : 'bg-muted')} aria-hidden />
      Live from AWS · {age === undefined ? '—' : age < 60 ? `${age} s ago` : 'paused'}
    </span>
  )
}

const PAGES = [
  ['/', 'Overview'],
  ['/family/demo', 'Family view'],
  ['/plan', 'Plan tonight'],
  ['/system', 'System'],
  ['/safety', 'Safety'],
  ['/room/demo', 'Room phone'],
] as const

export function TopBar({ room, overlay = false, live = true }: { room?: RoomView; overlay?: boolean; live?: boolean }) {
  const path = window.location.pathname
  return (
    <header className={overlay ? 'absolute inset-x-0 top-0 z-40' : 'sticky top-0 z-40 border-b border-white/[0.06] bg-bg/80 backdrop-blur-xl'}>
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-6 px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex">
          {PAGES.map(([href, label]) => {
            const active = href === '/' ? path === '/' : path.startsWith(href.split('/demo')[0])
            return (
              <a key={href} href={href} className={clsx('rounded-full px-3 py-1.5 text-[0.875rem]', active ? 'bg-white/10 text-ink' : 'text-muted hover:text-ink')}>
                {label}
              </a>
            )
          })}
        </nav>
        <details className="group relative md:hidden">
          <summary className="cursor-pointer list-none rounded-full bg-white/[0.08] px-3 py-1.5 text-[0.8125rem] text-ink">Menu</summary>
          <div className="absolute top-10 left-0 z-50 grid w-48 gap-0.5 rounded-2xl border border-white/10 bg-[#0c111c]/95 p-1.5 shadow-2xl backdrop-blur-xl">
            {PAGES.map(([href, label]) => (
              <a key={href} href={href} className="rounded-xl px-3 py-2 text-[0.875rem] text-muted hover:bg-white/[0.06] hover:text-ink">
                {label}
              </a>
            ))}
          </div>
        </details>
        <div className="ml-auto flex items-center gap-2">
          {live && <LivePill room={room} />}
        </div>
      </div>
    </header>
  )
}
