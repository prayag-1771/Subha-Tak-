import type { ReactNode } from 'react'
import type { Forecast } from '../../core/src/index.ts'

export const STATUS: Record<Forecast['status'], { label: string; hi: string; tone: string; dot: string }> = {
  learning: { label: 'Learning the room', hi: 'कमरे को समझ रहे हैं', tone: 'text-moon', dot: 'bg-moon' },
  clear: { label: 'Clear air', hi: 'हवा साफ़ है', tone: 'text-safe', dot: 'bg-safe' },
  safe: { label: 'Safe till morning', hi: 'सुबह तक सुरक्षित', tone: 'text-safe', dot: 'bg-safe' },
  'danger-soon': { label: 'Will turn dangerous', hi: 'हवा ज़हरीली होने वाली है', tone: 'text-sunrise', dot: 'bg-sunrise' },
  'danger-now': { label: 'Dangerous now', hi: 'हवा अभी ख़तरनाक है', tone: 'text-danger', dot: 'bg-danger' },
}

export function Card({ title, aside, children, className = '' }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`surface p-5 sm:p-6 ${className}`}>
      {(title || aside) && (
        <header className="mb-4 flex items-baseline justify-between gap-3">
          <h2 className="eyebrow">{title}</h2>
          {aside && <div className="text-xs text-faint">{aside}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

/** Every number says whether a sensor measured it or the model estimated it. */
export function Label({ kind }: { kind: 'measured' | 'estimate' | 'learned' }) {
  const style = { measured: 'text-safe bg-safe/10', estimate: 'text-sunrise bg-sunrise/10', learned: 'text-moon bg-moon/10' }[kind]
  return <span className={`ml-2 inline-block rounded-md px-1.5 py-0.5 align-middle text-[10px] font-medium tracking-wide uppercase ${style}`}>{kind}</span>
}

export function StatusPill({ status }: { status: Forecast['status'] }) {
  const s = STATUS[status]
  return (
    <span className={`inline-flex items-center gap-2 rounded-full bg-white/[0.06] px-3 py-1 text-sm ${s.tone}`}>
      <span className={`h-2 w-2 rounded-full ${s.dot} breathe`} />
      {s.label}
    </span>
  )
}

export function duration(ms: number): { en: string; hi: string } {
  const m = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(m / 60)
  const mm = m % 60
  return {
    en: h ? `${h} h ${mm} min` : `${mm} min`,
    hi: h ? `${h} घंटे ${mm} मिनट` : `${mm} मिनट`,
  }
}
