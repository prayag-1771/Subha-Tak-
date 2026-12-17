// three.js is large, so the 3D room loads on its own after the page has drawn.
import { lazy, Suspense } from 'react'
import type { RefObject } from 'react'
import type { Mode, RoomState } from './Room3D.tsx'

const Inner = lazy(() => import('./Room3D.tsx').then((m) => ({ default: m.Room3D })))

export function Room3D(props: { state: RoomState; height?: number | string; mode?: Mode; frameRef?: RefObject<HTMLElement | null>; scrollTurn?: boolean; response?: number; morning?: number; progress?: number }) {
  return (
    <Suspense
      fallback={
        <div style={{ height: props.height ?? 440 }} />
      }
    >
      <Inner {...props} />
    </Suspense>
  )
}
