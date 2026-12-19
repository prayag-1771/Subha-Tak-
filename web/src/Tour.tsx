// A guided tour for a first-time visitor or a judge: it dims the page, lights up one part at a time and says in
// two lines what that part is and which AWS service is behind it. Arrow keys move it; Escape closes it.
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { t } from './lang.ts'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { scrollToY } from './scroll.ts'

export interface TourStep {
  target?: string
  title: string
  text: ReactNode
  service?: string
}

export function Tour({ steps, open, onClose }: { steps: TourStep[]; open: boolean; onClose: () => void }) {
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<DOMRect>()
  const step = steps[i]

  useEffect(() => {
    if (open) setI(0)
  }, [open])

  // bring the part into view, then follow it while the page settles
  useLayoutEffect(() => {
    if (!open) return
    const el = step?.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null
    if (el) {
      const r = el.getBoundingClientRect()
      const room = window.innerHeight - 260
      const y = window.scrollY + r.top - Math.max(72, (room - r.height) / 2)
      scrollToY(Math.max(0, y), 0.9)
    }
    let id = 0
    const follow = () => {
      setRect(el ? el.getBoundingClientRect() : undefined)
      id = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(id)
  }, [open, i, step?.target])

  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' || e.key === 'Enter') setI((n) => (n < steps.length - 1 ? n + 1 : (onClose(), n)))
      if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open, steps.length, onClose])

  if (!open || !step) return null
  const pad = 8
  const r = rect && { x: rect.left - pad, y: rect.top - pad, w: rect.width + pad * 2, h: rect.height + pad * 2 }
  const vw = window.innerWidth
  const vh = window.innerHeight
  const cardW = Math.min(420, vw - 32)
  let left = vw / 2 - cardW / 2
  let top = vh / 2 - 110
  if (r) {
    left = Math.min(Math.max(16, r.x + r.w / 2 - cardW / 2), vw - cardW - 16)
    const below = r.y + r.h + 14
    top = below + 220 < vh ? below : r.y - 14 - 220 > 0 ? r.y - 14 - 220 : vh - 236
  }
  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label={t('Tour of Subah Tak', 'सुबह तक का टूर')}>
      <svg className="absolute inset-0 h-full w-full" onClick={onClose}>
        <defs>
          <mask id="tour-hole">
            <rect width="100%" height="100%" fill="white" />
            {r && <rect x={r.x} y={r.y} width={r.w} height={r.h} rx="18" fill="black" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(6,5,4,0.72)" mask="url(#tour-hole)" />
        {r && <rect x={r.x} y={r.y} width={r.w} height={r.h} rx="18" fill="none" stroke="var(--ember)" strokeWidth="2" />}
      </svg>
      <AnimatePresence mode="wait">
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="panel absolute p-5 shadow-2xl"
          style={{ left, top, width: cardW }}
        >
          <div className="flex items-start justify-between gap-3">
            <p className="mono text-ember">
              {t(`${i + 1} of ${steps.length}`, `${steps.length} में से ${i + 1}`)}
              {step.service && <span className="text-faint"> · {step.service}</span>}
            </p>
            <button type="button" onClick={onClose} className="-mt-1 -mr-1 grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink" aria-label={t('Close the tour', 'टूर बंद कीजिए')}>
              <X size={16} />
            </button>
          </div>
          <p className="mt-2 text-[1.25rem] leading-tight font-bold">{step.title}</p>
          <div className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{step.text}</div>
          <div className="mt-4 flex items-center gap-2">
            <button type="button" className="btn btn-line min-h-10 px-3" onClick={() => setI((n) => Math.max(0, n - 1))} disabled={i === 0} aria-label={t('Back', 'पीछे')}>
              <ArrowLeft size={16} />
            </button>
            <button type="button" className="btn btn-main min-h-10 flex-1" onClick={() => (i < steps.length - 1 ? setI(i + 1) : onClose())}>
              {i < steps.length - 1 ? t('Next', 'आगे') : t('Done', 'हो गया')} <ArrowRight size={16} />
            </button>
          </div>
          <div className="mt-3 flex gap-1" aria-hidden>
            {steps.map((_, k) => (
              <span key={k} className={`h-1 flex-1 rounded-full ${k <= i ? 'bg-ember' : 'bg-surface-3'}`} />
            ))}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
