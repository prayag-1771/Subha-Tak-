// The opening screen shared by the overview and the family view: the 3D room fills the whole screen like a film
// shot, the model sits in the right-hand box, and the words sit on the left.
import clsx from 'clsx'
import { motion } from 'motion/react'
import { Fragment, useRef, type ReactNode } from 'react'
import type { RoomView } from './api.ts'
import type { RoomState } from './Room3D.tsx'
import { Room3D } from './Room3DLazy.tsx'
import { TopBar } from './TopBar.tsx'

export function Hero({ state, room, children, caption }: { state: RoomState; room?: RoomView; children: ReactNode; caption?: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null)
  return (
    <section className="relative isolate overflow-hidden">
      <div className="absolute inset-0 -z-10">
        <Room3D mode="cinematic" height="100%" state={state} frameRef={frameRef} />
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-b from-transparent to-bg" />
      <TopBar room={room} overlay />
      <div className="mx-auto grid max-w-[1400px] items-center gap-2 px-5 pt-16 pb-14 sm:px-8 lg:min-h-[min(100dvh,920px)] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div ref={frameRef} className="relative h-[380px] sm:h-[500px] lg:order-2 lg:h-[min(74dvh,690px)]">
          {caption && (
            <motion.div className="absolute inset-x-0 bottom-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.2, duration: 1 }}>
              {caption}
            </motion.div>
          )}
        </div>
        <div className="lg:order-1">{children}</div>
      </div>
      <motion.div
        className="pointer-events-none absolute bottom-5 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 text-[0.75rem] text-faint lg:flex"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 3, duration: 1 }}
      >
        Scroll
        <span className="relative h-8 w-px overflow-hidden bg-white/10">
          <span className="scroll-cue absolute inset-x-0 top-0 h-3 bg-white/60" />
        </span>
      </motion.div>
    </section>
  )
}

/** Words that rise out of a blur one after another, like a title card. */
export function Words({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const words = text.split(' ')
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          <motion.span
            className={clsx('inline-block', className)}
            initial={{ opacity: 0, y: '0.3em', filter: 'blur(14px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 1.1, delay: delay + i * 0.08, ease: [0.2, 0.8, 0.2, 1] }}
          >
            {w}
          </motion.span>
          {i < words.length - 1 && ' '}
        </Fragment>
      ))}
    </>
  )
}

/** Fades and lifts content in after the title. */
export function Rise({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  )
}
