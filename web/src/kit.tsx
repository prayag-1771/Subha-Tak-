// Page furniture shared by every page except the story itself.
import clsx from 'clsx'
import { ArrowUpRight } from 'lucide-react'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { TopBar } from './TopBar.tsx'
import type { RoomView } from './api.ts'

/** Fades and lifts content in. */
export function Rise({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  )
}
/** The same, when the reader gets to it. */
export function Reveal({ children, className, id, delay = 0 }: { children: ReactNode; className?: string; id?: string; delay?: number }) {
  return (
    <motion.div id={id} className={className} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '0px 0px -60px 0px' }} transition={{ duration: 0.8, delay, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  )
}

/** The opening of a page: the room behind, the words on its dark side. */
export function Opening({ picture, title, hi, room, live = false, children, className }: { picture: ReactNode; title: ReactNode; hi?: string; room?: RoomView; live?: boolean; children?: ReactNode; className?: string }) {
  return (
    <section className={clsx('no-print relative isolate flex min-h-[620px] flex-col overflow-hidden bg-night text-cream lg:min-h-[min(78vh,720px)]', className)}>
      <div className="absolute inset-0 -z-10">{picture}</div>
      <TopBar room={room} live={live} />
      <div className="wrap flex flex-1 items-start py-6 lg:items-center lg:py-10">
        <Rise className="max-w-[620px]">
          <h1 className="title text-[clamp(2.5rem,5vw,4.5rem)]">{title}</h1>
          {hi && <p className="mt-4 text-[1.375rem] leading-snug">{hi}</p>}
          {children && <div className="mt-5 max-w-[52ch] text-[1.125rem] leading-relaxed text-cream/85">{children}</div>}
        </Rise>
      </div>
    </section>
  )
}

/** A finished photograph of the room, with the words' side darkened. */
export function Still({ name, at = '50% 50%', dim = true, className }: { name: string; at?: string; dim?: boolean; className?: string }) {
  return (
    <div className={clsx('absolute inset-0', className)} aria-hidden>
      <img src={`/film/${name}.webp`} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" style={{ objectPosition: at }} />
      {dim && <div className="absolute inset-0 bg-gradient-to-t from-night/85 via-night/45 to-night/25 lg:bg-gradient-to-r lg:from-night/85 lg:via-night/35 lg:to-transparent" />}
    </div>
  )
}

const LINKS = [
  ['/family/demo', 'Live room'],
  ['/plan', 'Plan tonight'],
  ['/system', 'How it runs'],
  ['/safety', 'Safety'],
  ['/room/demo', 'Room phone'],
] as const

/** The last picture: morning light on an empty floor. Everybody is up. */
export function Foot() {
  return (
    <footer className="no-print relative isolate overflow-hidden bg-night text-cream">
      <img src="/film/morning-floor.webp" alt="" loading="lazy" decoding="async" className="absolute inset-0 -z-10 h-full w-full object-cover object-[50%_60%]" aria-hidden />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-night/85 via-night/40 to-night/10 max-lg:from-night/80 max-lg:to-night/60" aria-hidden />
      <div className="wrap grid gap-12 pt-28 pb-14 md:grid-cols-[1.5fr_1fr] lg:pt-44">
        <div>
          <p className="title text-[clamp(2.25rem,4.4vw,4rem)]">Everyone wakes up. That is the whole idea.</p>
          <p className="mt-5 max-w-[50ch] leading-relaxed text-cream/80">
            Subah Tak warns people before they sleep. It is not a certified carbon monoxide alarm, and it does not replace one. In an emergency call{' '}
            <a href="tel:112" className="link font-semibold text-cream">
              112
            </a>
            .
          </p>
        </div>
        <nav className="flex flex-col gap-2 self-end text-[1.0625rem] md:items-end" aria-label="More pages">
          {LINKS.map(([href, label]) => (
            <a key={href} href={href} className="underline-offset-4 hover:underline">
              {label}
            </a>
          ))}
          <a href="https://github.com/prayag-1771/Subha-Tak-" className="inline-flex items-center gap-1.5 underline-offset-4 hover:underline">
            Code on GitHub <ArrowUpRight size={16} />
          </a>
        </nav>
      </div>
    </footer>
  )
}
