// Page furniture shared by every page except the story itself.
import { ArrowUpRight } from 'lucide-react'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { Rooftops } from './Art.tsx'
import { TopBar } from './TopBar.tsx'
import type { RoomView } from './api.ts'

/** Fades and lifts content in. */
export function Rise({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  )
}

/** The coloured band that opens a page: one field to the edges, the page's own label picture bleeding off the right. */
export function PageBand({ field, ink = '#fff1de', title, hi, art, room, live = false, children }: { field: string; ink?: string; title: ReactNode; hi?: string; art?: ReactNode; room?: RoomView; live?: boolean; children?: ReactNode }) {
  return (
    <div className="relative isolate overflow-hidden" style={{ background: field, color: ink }}>
      <TopBar room={room} live={live} />
      <div className="wrap grid items-center gap-x-14 gap-y-6 pt-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:pt-4">
        <Rise className="relative z-10 pb-10 lg:pb-28">
          <h1 className="title text-[clamp(2.5rem,5.4vw,4.75rem)]">{title}</h1>
          {hi && <p className="mt-4 text-[1.375rem] leading-snug font-semibold">{hi}</p>}
          {children && <p className="mt-5 max-w-[56ch] text-[1.125rem] leading-relaxed opacity-90">{children}</p>}
        </Rise>
        {art && (
          <Rise delay={0.12} className="self-end lg:-mr-[6vw]">
            <div className="aspect-[320/220] max-lg:mx-auto max-lg:max-w-[460px] [&>svg]:block [&>svg]:overflow-visible">{art}</div>
          </Rise>
        )}
      </div>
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

export function Foot() {
  return (
    <footer className="relative isolate overflow-hidden bg-[#24104a] text-cream">
      <div className="wrap grid gap-10 pt-16 pb-48 md:grid-cols-[1.4fr_1fr]">
        <div>
          <p className="title text-[clamp(2.25rem,4.6vw,3.75rem)]">Everyone wakes up. That is the whole idea.</p>
          <p className="mt-5 max-w-[52ch] text-[1.0625rem] leading-relaxed text-[#cdbde8]">
            Subah Tak warns people before they sleep. It is not a certified carbon monoxide alarm, and it does not replace one. In an emergency call{' '}
            <a href="tel:112" className="font-bold text-cream underline underline-offset-4">
              112
            </a>
            .
          </p>
        </div>
        <nav className="flex flex-col gap-2.5 text-[1.125rem] font-semibold md:items-end" aria-label="More pages">
          {LINKS.map(([href, label]) => (
            <a key={href} href={href} className="hover:text-sun">
              {label}
            </a>
          ))}
          <a href="https://github.com/prayag-1771/Subha-Tak-" className="inline-flex items-center gap-1.5 hover:text-sun">
            Code on GitHub <ArrowUpRight size={16} />
          </a>
        </nav>
      </div>
      <Rooftops className="absolute inset-x-0 bottom-0 -z-10 h-[190px] w-full" />
    </footer>
  )
}
