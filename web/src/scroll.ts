// Smooth, eased scrolling for the whole site (left off for people who ask for less motion).
import Lenis from 'lenis'

let lenis: Lenis | undefined
export function startSmoothScroll() {
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) lenis = new Lenis({ autoRaf: true, lerp: 0.09 })
}
export function scrollToY(y: number, seconds = 1.6) {
  if (lenis) lenis.scrollTo(y, { duration: seconds })
  else window.scrollTo(0, y)
}
