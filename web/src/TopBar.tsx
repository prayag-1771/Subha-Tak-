// The header on every page: the name, the pages, how fresh the demo room's last reading is, and the room phone.
import clsx from 'clsx'
import { Languages, Menu, Smartphone, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { RoomView } from './api.ts'
import { links, LogoMark } from './kit.tsx'
import { isHi, setLang, t } from './lang.ts'

export function Logo() {
  return (
    <a href="/" className="flex shrink-0 items-center gap-2.5 text-[1.0625rem] font-bold tracking-tight" aria-label={t('Subah Tak, home', 'सुबह तक, मुख्य पन्ना')}>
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
    <span className={clsx('mono inline-flex items-center gap-2 whitespace-nowrap text-muted', className)} title={t('Readings arrive through AWS IoT Core; this is how long ago the last one was scored.', 'रीडिंग AWS IoT Core से आती हैं; यह बताता है कि आख़िरी रीडिंग कितनी देर पहले जाँची गई।')}>
      <span className="relative flex h-2 w-2">
        {live && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />}
        <span className={clsx('relative inline-flex h-2 w-2 rounded-full', live ? 'bg-ok' : 'bg-faint')} />
      </span>
      {age === undefined ? t('Connecting', 'जुड़ रहे हैं') : live ? t(`Live · ${age} s ago`, `लाइव · ${age} सेकंड पहले`) : age < 3600 ? t('Paused · nobody watching', 'रुका है · कोई देख नहीं रहा') : t('Paused', 'रुका है')}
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
          {links().map(([href, label]) => (
            <a key={href} href={href} aria-current={active(href) ? 'page' : undefined} className={clsx('whitespace-nowrap transition-colors', active(href) ? 'text-ink' : 'text-muted hover:text-ink')}>
              {label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2.5">
          {watching && <LivePill room={room} className="max-md:hidden" />}
          {onTour && (
            <button type="button" onClick={onTour} className="hidden h-9 items-center gap-1.5 rounded-full bg-ember px-3.5 text-[0.875rem] font-semibold text-accent-ink transition hover:brightness-110 sm:inline-flex">
              <Sparkles size={15} /> {t('60-second tour', '60 सेकंड का टूर')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setLang(isHi() ? 'en' : 'hi')}
            lang={isHi() ? 'en' : 'hi'}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong px-3 text-[0.875rem] font-medium whitespace-nowrap hover:bg-surface-2"
            title={t('पूरी साइट हिन्दी में', 'The whole site in English')}
          >
            <Languages size={15} /> <span className={isHi() ? '' : 'hindi'}>{isHi() ? 'English' : 'हिन्दी'}</span>
          </button>
          <a href="/room/demo" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong px-3.5 text-[0.875rem] font-medium whitespace-nowrap hover:bg-surface-2">
            <Smartphone size={15} /> <span className="max-sm:hidden">{t('Room phone', 'कमरे का फ़ोन')}</span>
          </a>
          <details className="relative xl:hidden">
            <summary className="grid h-9 w-9 cursor-pointer list-none place-items-center rounded-full border border-line-strong hover:bg-surface-2" aria-label="Menu">
              <Menu size={17} />
            </summary>
            <div className="panel absolute top-11 right-0 z-50 grid w-60 p-2 shadow-2xl">
              {links().map(([href, label]) => (
                <a key={href} href={href} className={clsx('rounded-lg px-4 py-2.5 text-[1rem] hover:bg-surface-2', active(href) ? 'text-ink' : 'text-muted')}>
                  {label}
                </a>
              ))}
              {onTour && (
                <button type="button" onClick={onTour} className="rounded-lg px-4 py-2.5 text-left text-[1rem] text-ember hover:bg-surface-2">
                  {t('60-second tour', '60 सेकंड का टूर')}
                </button>
              )}
            </div>
          </details>
        </div>
      </div>
    </header>
  )
}
