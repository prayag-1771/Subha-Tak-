// Panel primitives. Every panel names the AWS service or the sensor behind what it shows, so the page
// reads as the system it is, not a mock-up.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Cpu, FlaskConical, Hourglass, OctagonAlert, ShieldCheck } from 'lucide-react'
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
    <span className="text-[0.8125rem] leading-5 whitespace-nowrap text-faint" title={SERVICE_ROLE[name] ?? name}>
      {name}
    </span>
  )
}

export type Source = 'SENSOR' | 'SIM'
export function SourceChip({ kind }: { kind: Source }) {
  return (
    <span
      className="inline-flex items-center gap-1 text-[0.8125rem] leading-5 text-faint"
      title={kind === 'SENSOR' ? 'Measured by the room box' : 'From the simulated room (same pipeline as the box)'}
    >
      {kind === 'SENSOR' ? <Cpu size={12} aria-hidden /> : <FlaskConical size={12} aria-hidden />}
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
        'panel relative min-w-0 overflow-hidden',
        className,
      )}
    >
      {(title || service || source || actions) && (
        <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-5 pb-0 sm:px-6">
          <h3 className="title min-w-0 text-[1.375rem] text-ink">{title}</h3>
          <div className="flex shrink-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            {actions}
            {service && (
              <span className="flex gap-1.5">
                {(Array.isArray(service) ? service : [service]).map((s, i) => (
                  <span key={s} className="flex gap-1.5">
                    {i > 0 && <span className="text-faint">+</span>}
                    <ServiceChip name={s} />
                  </span>
                ))}
              </span>
            )}
            {source && <SourceChip kind={source} />}
          </div>
        </header>
      )}
      <div className={bodyClass ?? 'p-5 sm:px-6'}>{children}</div>
    </section>
  )
}

export function Pill({ tone, children, icon }: { tone: 'ok' | 'warn' | 'bad' | 'muted' | 'accent'; children: ReactNode; icon?: ReactNode }) {
  return (
    <span
      className={clsx(
        'micro inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 leading-5 whitespace-nowrap',
        tone === 'ok' && 'bg-ok/12 text-ok',
        tone === 'warn' && 'bg-warn/12 text-warn',
        tone === 'bad' && 'bg-bad/12 text-bad',
        tone === 'muted' && 'bg-surface-2 text-muted',
        tone === 'accent' && 'bg-accent/12 text-accent',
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
        'micro ml-1.5 inline-block rounded-md px-1.5 align-middle font-sans text-[0.75rem] leading-5 tracking-normal',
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

export function duration(ms: number): { en: string; hi: string } {
  const m = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(m / 60)
  const mm = m % 60
  return { en: h ? `${h} h ${mm} min` : `${mm} min`, hi: h ? `${h} घंटे ${mm} मिनट` : `${mm} मिनट` }
}

export const realTime = (t: number) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' })
