// three.js is large, so the 3D room loads on its own after the page has drawn.
import { lazy, Suspense } from 'react'
import type { RoomState } from './Room3D.tsx'

const Inner = lazy(() => import('./Room3D.tsx').then((m) => ({ default: m.Room3D })))

export function Room3D(props: { state: RoomState; height?: number | string; mode?: 'cinematic' | 'interactive' }) {
  return (
    <Suspense
      fallback={
        <div className="grid place-items-center text-[0.8125rem] text-faint" style={{ height: props.height ?? 440 }}>
          Loading the room in 3D…
        </div>
      }
    >
      <Inner {...props} />
    </Suspense>
  )
}
