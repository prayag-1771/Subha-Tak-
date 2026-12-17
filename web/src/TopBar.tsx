import clsx from 'clsx'
import { useEffect, useState } from 'react'
import type { RoomView } from './api.ts'

export function Logo() {
  return (
    <a href="/" className="flex shrink-0 items-center gap-2.5">
      <svg width="26" height="26" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden>
        <path d="M0 0h16v16H0z" fill="#1b5fd6" />
        <path d="M6 4h4v1h1v1h1v4H4V6h1V5h1z" fill="#f7c23e" />
        <path d="M7 1h2v2H7zM2 4h2v1H2zM12 4h2v1h-2z" fill="#f7c23e" />
        <path d="M0 11h3v-1h5v1h4v-1h4v6H0z" fill="#e3f0fc" />
      </svg>
      <span className="title !text-[1.0625rem] text-ink">Subah Tak</span>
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
      className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[0.75rem] whitespace-nowrap text-muted max-sm:hidden"
      title="Readings arrive through AWS IoT Core; the figure is how long ago the last one was scored."
    >
      <span className={clsx('h-1.5 w-1.5 rounded-full', live ? 'pulse-soft bg-ok' : 'bg-muted')} aria-hidden />
      Live from AWS · {age === undefined ? '—' : age < 60 ? `${age} s ago` : 'paused'}
    </span>
  )
}

const PAGES = [
  ['/', 'Overview'],
  ['/family/demo', 'Live room'],
  ['/plan', 'Plan tonight'],
  ['/system', 'System'],
  ['/safety', 'Safety'],
  ['/room/demo', 'Room phone'],
] as const

export function TopBar({ room, live = true }: { room?: RoomView; live?: boolean }) {
  const path = window.location.pathname
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1300px] items-center gap-8 border-x border-dashed border-line px-5 sm:px-10 lg:px-16">
        <Logo />
        <nav className="hidden items-center gap-6 lg:flex" aria-label="Pages">
          {PAGES.map(([href, label]) => {
            const active = href === '/' ? path === '/' : path.startsWith(href.split('/demo')[0])
            return (
              <a
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  'border-b-2 py-1 font-mono text-[0.8125rem] tracking-[0.06em] whitespace-nowrap uppercase transition-colors',
                  active ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink',
                )}
              >
                {label}
              </a>
            )
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2.5">
          {live && <LivePill room={room} />}
          <details className="group relative lg:hidden">
            <summary className="btn btn-ghost cursor-pointer list-none !px-3 !py-2 !text-[0.8125rem]">Menu</summary>
            <div className="absolute top-11 right-0 z-50 grid w-52 gap-0.5 rounded-md border border-line bg-bg p-1.5 shadow-2xl">
              {PAGES.map(([href, label]) => (
                <a key={href} href={href} className="rounded px-3 py-2.5 text-[0.875rem] text-muted hover:bg-surface hover:text-ink">
                  {label}
                </a>
              ))}
            </div>
          </details>
        </div>
      </div>
    </header>
  )
}
