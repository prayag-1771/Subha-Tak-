// The night scene behind the words: sky, then the 3D house in its mohalla across the full width, then a soft veil
// in the sky's own colour so text stays readable. Nothing sits in a box; the page happens inside the scene.
import clsx from 'clsx'
import { useRef } from 'react'
import type { RoomState } from './Room3D.tsx'
import { Room3D } from './Room3DLazy.tsx'
import { Sky, skyAt } from './Sky.tsx'

export function Stage({ hour, state, progress, response = 0.9, frame, foot = true, veil = true }: { hour: number; state: RoomState; progress?: number; response?: number; frame?: string; foot?: boolean; veil?: boolean }) {
  const at = useRef<HTMLDivElement>(null)
  const sky = skyAt(hour)
  return (
    <div className="absolute inset-0 -z-10 overflow-hidden">
      <Sky hour={hour} sunX={84} />
      <div className="absolute inset-0">
        <Room3D mode="mohalla" height="100%" state={state} frameRef={at} morning={sky.dawn} progress={progress} scrollTurn={progress === undefined} response={response} />
      </div>
      {/* where the room stands in the scene */}
      <div ref={at} className={clsx('pointer-events-none absolute', frame ?? 'inset-x-[-4%] top-[45%] bottom-[13%] lg:top-[6%] lg:right-[-6%] lg:bottom-[11%] lg:left-[41%]')} />
      {veil && (
        <>
          <div className="pointer-events-none absolute inset-0 max-lg:hidden" style={{ background: sky.veil }} />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[66%] lg:hidden" style={{ background: sky.veilDown }} />
        </>
      )}
      {foot && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[230px] lg:h-[190px]" style={{ background: sky.veilUp }} />}
    </div>
  )
}
