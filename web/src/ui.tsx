// Panel primitives. Every panel names the AWS service or the sensor behind what it shows, so the page
// reads as the system it is, not a mock-up.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Cloud, Cpu, FlaskConical, Hourglass, OctagonAlert, ShieldCheck } from 'lucide-react'
import type { Forecast } from '../../core/src/index.ts'

const SERVICE_ROLE: Record<string, string> = {
  'IoT Core': 'AWS IoT Core carries the room box readings in and the fan command back out over MQTT.',
  Lambda: 'AWS Lambda scores every reading and re-runs the bedtime forecast.',
  DynamoDB: 'Amazon DynamoDB keeps readings, the room state, incidents and test runs.',
  EventBridge: 'Amazon EventBridge carries BedtimeWarning, ForecastSafe and AirDangerous.',
  'Step Functions': 'AWS Step Functions runs the bedtime flow and the night alert chain.',
  Polly: 'Amazon Polly speaks every message in Hindi (neural voice Kajal).',
  S3: 'Amazon S3 keeps the voice messages.',
  Bedrock: 'Amazon Bedrock may reword the bedtime warning; the template is the fallback.',
  'API Gateway': 'Amazon API Gateway serves this page its data.',
  Amplify: 'AWS Amplify Hosting serves this page.',
  CloudWatch: 'Amazon CloudWatch collects logs, metrics and alarms.',
  Telegram: 'Telegram delivers the Hindi voice alerts to family and a neighbour.',
}

export function ServiceChip({ name }: { name: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap text-muted"
      title={SERVICE_ROLE[name] ?? name}
    >
      <Cloud size={10} aria-hidden />
      {name}
    </span>
  )
}

export type Source = 'SENSOR' | 'SIM'
export function SourceChip({ kind }: { kind: Source }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] leading-4 text-muted"
      title={kind === 'SENSOR' ? 'Measured by the room box' : 'From the simulated room (same pipeline as the box)'}
    >
      {kind === 'SENSOR' ? <Cpu size={10} className="text-accent" aria-hidden /> : <FlaskConical size={10} aria-hidden />}
      {kind === 'SENSOR' ? 'Sensor' : 'Simulated'}
    </span>
  )
}

export function Card({
  title,
  service,
  source,
  actions,
  children,
  className,
  bodyClass,
}: {
  title?: ReactNode
  service?: string | string[]
  source?: Source
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClass?: string
}) {
  return (
    <section
      className={clsx(
        'relative min-w-0 overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.015] shadow-[0_30px_60px_-34px_rgba(0,0,0,0.9)] backdrop-blur-xl',
        className,
      )}
    >
      {(title || service || source || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-5 pt-4 pb-1">
          <h3 className="min-w-0 truncate text-[0.95rem] font-semibold tracking-[-0.01em] text-ink">{title}</h3>
          <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-1.5">
            {actions}
            {(Array.isArray(service) ? service : service ? [service] : []).map((s) => (
              <ServiceChip key={s} name={s} />
            ))}
            {source && <SourceChip kind={source} />}
          </div>
        </header>
      )}
      <div className={bodyClass ?? 'p-5'}>{children}</div>
    </section>
  )
}

export function Pill({ tone, children, icon }: { tone: 'ok' | 'warn' | 'bad' | 'muted' | 'accent'; children: ReactNode; icon?: ReactNode }) {
  return (
    <span
      className={clsx(
        'micro inline-flex items-center gap-1 rounded-full border px-2 py-[2px] text-[0.625rem] leading-4 whitespace-nowrap',
        tone === 'ok' && 'border-ok/40 bg-ok/10 text-ok',
        tone === 'warn' && 'border-warn/40 bg-warn/10 text-warn',
        tone === 'bad' && 'border-bad/40 bg-bad/10 text-bad',
        tone === 'muted' && 'border-line-strong text-muted',
        tone === 'accent' && 'border-accent/40 bg-accent/10 text-accent',
      )}
    >
      {icon}
      {children}
    </span>
  )
}

/** Measured by a sensor, estimated by the model, or learned from an earlier night. */
export function Label({ kind }: { kind: 'measured' | 'estimate' | 'learned' }) {
  return (
    <span
      className={clsx(
        'micro ml-1.5 inline-block rounded-[3px] px-1 align-middle text-[0.5625rem] leading-4',
        kind === 'measured' && 'bg-ok/10 text-ok',
        kind === 'estimate' && 'bg-warn/10 text-warn',
        kind === 'learned' && 'bg-accent/10 text-accent',
      )}
    >
      {kind}
    </span>
  )
}

export const STATUS: Record<Forecast['status'], { label: string; hi: string; tone: 'ok' | 'warn' | 'bad' | 'muted'; icon: ReactNode }> = {
  learning: { label: 'Learning the room', hi: 'कमरे को समझ रहे हैं', tone: 'muted', icon: <Hourglass size={10} aria-hidden /> },
  clear: { label: 'Clear air', hi: 'हवा साफ़ है', tone: 'ok', icon: <ShieldCheck size={10} aria-hidden /> },
  safe: { label: 'Safe till morning', hi: 'सुबह तक सुरक्षित', tone: 'ok', icon: <CheckCircle2 size={10} aria-hidden /> },
  'danger-soon': { label: 'Will turn dangerous', hi: 'हवा ज़हरीली होने वाली है', tone: 'warn', icon: <AlertTriangle size={10} aria-hidden /> },
  'danger-now': { label: 'Dangerous now', hi: 'हवा अभी ख़तरनाक है', tone: 'bad', icon: <OctagonAlert size={10} aria-hidden /> },
}

export function StatusPill({ status }: { status: Forecast['status'] }) {
  const s = STATUS[status]
  return (
    <Pill tone={s.tone} icon={s.icon}>
      {s.label}
    </Pill>
  )
}

/** Numbered section with a large title, for the home page. */
export function Section({ num, label, title, lead, children }: { num: string; label: string; title: ReactNode; lead?: ReactNode; children: ReactNode }) {
  return (
    <section className="py-12 sm:py-16">
      <div className="mb-8 max-w-3xl">
        <p className="micro mb-3 text-accent">
          {num} / {label}
        </p>
        <h2 className="text-[1.75rem] leading-[1.1] font-semibold tracking-[-0.025em] text-balance sm:text-[2.5rem]">{title}</h2>
        {lead && <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-pretty text-muted">{lead}</p>}
      </div>
      {children}
    </section>
  )
}

export function duration(ms: number): { en: string; hi: string } {
  const m = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(m / 60)
  const mm = m % 60
  return { en: h ? `${h} h ${mm} min` : `${mm} min`, hi: h ? `${h} घंटे ${mm} मिनट` : `${mm} मिनट` }
}

export const realTime = (t: number) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' })
