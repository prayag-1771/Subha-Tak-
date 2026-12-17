import type { ReactNode } from 'react'
import type { Forecast } from '../../core/src/index.ts'

export const STATUS: Record<Forecast['status'], { label: string; hi: string; tone: string; dot: string }> = {
  learning: { label: 'Learning the room', hi: 'कमरे को समझ रहे हैं', tone: 'text-moon', dot: 'bg-moon' },
  clear: { label: 'Clear air', hi: 'हवा साफ़ है', tone: 'text-safe', dot: 'bg-safe' },
  safe: { label: 'Safe tonight', hi: 'आज रात सुरक्षित', tone: 'text-safe', dot: 'bg-safe' },
  'danger-soon': { label: 'Will turn dangerous', hi: 'हवा ज़हरीली होने वाली है', tone: 'text-ember', dot: 'bg-ember' },
  'danger-now': { label: 'Dangerous now', hi: 'हवा अभी ख़तरनाक है', tone: 'text-danger', dot: 'bg-danger' },
}

export function Card({ title, aside, children, className = '' }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-panel/80 p-4 sm:p-5 ${className}`}>
      {(title || aside) && (
        <header className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold tracking-wide text-moon/90 uppercase">{title}</h2>
          {aside && <div className="text-xs text-muted">{aside}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

/** Every number says whether a sensor measured it or the model estimated it. */
export function Label({ kind }: { kind: 'measured' | 'estimate' | 'learned' }) {
  const style = {
    measured: 'border-safe/40 text-safe',
    estimate: 'border-ember/40 text-ember',
    learned: 'border-moon/40 text-moon',
  }[kind]
  return <span className={`ml-1.5 rounded-full border px-1.5 py-px text-[10px] font-medium tracking-wide uppercase ${style}`}>{kind}</span>
}

export function Meter({ value }: { value: number }) {
  const pct = Math.min(value, 150) / 1.5
  const color = value >= 100 ? 'bg-danger' : value >= 60 ? 'bg-ember' : 'bg-safe'
  return (
    <div className="relative h-3 w-full overflow-hidden rounded-full bg-ink">
      <div className={`h-full rounded-full transition-all duration-700 ${color}`} style={{ width: `${pct}%` }} />
      <div className="absolute top-0 h-full w-0.5 bg-danger" style={{ left: `${100 / 1.5}%` }} title="danger line" />
    </div>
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
