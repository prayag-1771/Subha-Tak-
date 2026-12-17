// The opening screen shared by the overview and the family view: a snowy morning sky with the live 3D room standing
// in the snow behind everything, the snow-capped title in front, and frosted cards over it.
import { motion } from 'motion/react'
import { useRef, type ReactNode } from 'react'
import type { RoomState } from './Room3D.tsx'
import { Room3D } from './Room3DLazy.tsx'
import { Flake, SnowGround, Snowfall } from './winter.tsx'

const FLAKES: [string, number, string][] = [
  ['left-[38%] top-[7%]', 26, '0s'],
  ['left-[3%] top-[36%]', 34, '-2s'],
  ['right-[3%] top-[12%]', 54, '-4s'],
  ['left-[52%] top-[58%]', 40, '-1s'],
  ['right-[30%] top-[6%]', 24, '-3s'],
  ['right-[4%] top-[62%]', 30, '-5s'],
]

export function Hero({ state, children, aside }: { state: RoomState; children: ReactNode; aside?: ReactNode }) {
  // an invisible box that says where the room stands: bigger than the space beside the words, and cut by the snow
  const frameRef = useRef<HTMLDivElement>(null)
  return (
    <section className="sky relative isolate overflow-hidden">
      <div className="absolute inset-0 -z-20">
        <Room3D mode="backdrop" height="100%" state={state} frameRef={frameRef} />
      </div>
      <div ref={frameRef} className="pointer-events-none absolute -right-[18%] bottom-[10px] left-[4%] -z-20 h-[430px] lg:top-[1%] lg:-right-[11%] lg:-bottom-[6%] lg:left-[39%] lg:h-auto" />
      {/* a veil of morning mist so the words stay easy to read over the room */}
      <div className="pointer-events-none absolute inset-0 -z-10 max-lg:hidden lg:bg-gradient-to-r lg:from-[#bfdff7] lg:from-30% lg:via-[#c9e5f9]/80 lg:via-46% lg:to-transparent lg:to-60%" />
      <Snowfall className="absolute inset-0 -z-10 h-full w-full" />
      {FLAKES.map(([at, size, delay], i) => (
        <Flake key={i} size={size} className={`drift absolute -z-10 max-sm:hidden ${at}`} style={{ animationDelay: delay }} />
      ))}
      <div className="mx-auto grid max-w-[1300px] gap-10 px-5 pt-10 pb-[400px] sm:px-10 lg:min-h-[min(calc(100dvh-57px),880px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,310px)] lg:px-16 lg:pt-12 lg:pb-28">
        <div className="min-w-0 max-w-[560px]">{children}</div>
        {aside && <div className="flex flex-col justify-end gap-8">{aside}</div>}
      </div>
      <SnowGround className="absolute inset-x-0 -bottom-px h-[72px] w-full sm:h-[96px]" />
    </section>
  )
}

/** Fades and lifts content in. */
export function Rise({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  )
}
