// What a phone left by the bed all night needs from the browser: a screen that does not lock, a warning when
// it is off the charger, and a way to put it on the home screen like an app.
import { useEffect, useRef, useState } from 'react'

/** Keeps the screen on while `on`, and takes the lock back whenever the page is shown again. */
export function useWakeLock(on: boolean) {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator
  const [held, setHeld] = useState(false)
  const lock = useRef<WakeLockSentinel | null>(null)
  useEffect(() => {
    if (!on || !supported) return
    let gone = false
    const take = async () => {
      if (document.visibilityState !== 'visible' || (lock.current && !lock.current.released)) return
      try {
        const l = await navigator.wakeLock.request('screen')
        if (gone) return void l.release()
        lock.current = l
        setHeld(true)
        l.addEventListener('release', () => setHeld(false))
      } catch {
        setHeld(false)
      }
    }
    void take()
    document.addEventListener('visibilitychange', take)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', take)
      void lock.current?.release()
      lock.current = null
      setHeld(false)
    }
  }, [on, supported])
  return { supported, held }
}

interface Battery extends EventTarget {
  level: number
  charging: boolean
}

/** The battery, where the browser tells (Chrome on Android does; Safari does not). */
export function useBattery() {
  const [b, setB] = useState<{ level: number; charging: boolean }>()
  useEffect(() => {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<Battery>
    }
    if (!nav.getBattery) return
    let bat: Battery | undefined
    const read = () => bat && setB({ level: bat.level, charging: bat.charging })
    void nav
      .getBattery()
      .then((x) => {
        bat = x
        read()
        x.addEventListener('levelchange', read)
        x.addEventListener('chargingchange', read)
      })
      .catch(() => undefined)
    return () => {
      bat?.removeEventListener('levelchange', read)
      bat?.removeEventListener('chargingchange', read)
    }
  }, [])
  return b
}

interface InstallEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallEvent | undefined
const listeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallEvent
    listeners.forEach((f) => f())
  })
  window.addEventListener('appinstalled', () => {
    deferred = undefined
    listeners.forEach((f) => f())
  })
}

/** Whether the page can be installed, and how: a real prompt on Chrome and Edge, instructions on an iPhone. */
export function useInstall() {
  const [, tick] = useState(0)
  useEffect(() => {
    const f = () => tick((n) => n + 1)
    listeners.add(f)
    return () => void listeners.delete(f)
  }, [])
  const standalone = typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
  const ios = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent)
  return {
    installed: standalone,
    canPrompt: Boolean(deferred),
    ios: ios && !standalone,
    install: async () => {
      if (!deferred) return false
      await deferred.prompt()
      const { outcome } = await deferred.userChoice
      deferred = undefined
      tick((n) => n + 1)
      return outcome === 'accepted'
    },
  }
}

/**
 * Goes dim after `after` ms without a touch or key. While dim, touches do not count: only `wake()` (the dim
 * screen's own tap) brings it back, so the tap that wakes the screen never presses a button under it.
 */
export function useIdle(after: number, enabled: boolean) {
  const [idle, setIdle] = useState(false)
  const dim = useRef(false)
  const timer = useRef(0)
  const restart = useRef<() => void>(() => {})
  useEffect(() => {
    const go = (v: boolean) => {
      dim.current = v
      setIdle(v)
    }
    if (!enabled) return void go(false)
    restart.current = () => {
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => go(true), after)
    }
    restart.current()
    const touch = () => {
      if (!dim.current) restart.current()
    }
    const evs = ['pointerdown', 'keydown', 'wheel'] as const
    evs.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    return () => {
      clearTimeout(timer.current)
      evs.forEach((e) => window.removeEventListener(e, touch))
    }
  }, [after, enabled])
  const wake = () => {
    dim.current = false
    setIdle(false)
    restart.current()
  }
  const sleep = () => {
    clearTimeout(timer.current)
    dim.current = true
    setIdle(true)
  }
  return { idle, wake, sleep }
}
