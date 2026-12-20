// Page furniture every page shares: panels with a small label, tags, figures, the page heading and the footer.
import clsx from 'clsx'
import { ArrowUpRight } from 'lucide-react'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { isHi, t } from './lang.ts'

/** Fades and lifts content in. */
export function Rise({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  )
}
/** The same, when the reader gets to it. */
export function Reveal({ children, className, id, delay = 0 }: { children: ReactNode; className?: string; id?: string; delay?: number }) {
  return (
    <motion.div id={id} className={className} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '0px 0px -40px 0px' }} transition={{ duration: 0.6, delay, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  )
}

/** A panel: a small label on top, what it shows below. `right` holds a tag or an action. */
export function Panel({ label, right, children, className, id, tour }: { label?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; id?: string; tour?: string }) {
  return (
    <section id={id} data-tour={tour} className={clsx('panel min-w-0 p-5', className)}>
      {(label || right) && (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <h3 className="mono text-faint">{label}</h3>
          {right}
        </header>
      )}
      {children}
    </section>
  )
}

export type Tone = 'muted' | 'ember' | 'danger' | 'ok' | 'good' | 'tg'
const TONE: Record<Tone, string> = {
  muted: 'border-line-strong text-muted',
  ember: 'border-ember/50 text-ember',
  danger: 'border-danger/60 text-bad',
  ok: 'border-ok/50 text-ok',
  good: 'border-good/50 text-good',
  tg: 'border-tg/50 text-tg',
}
export function Tag({ children, tone = 'muted', className, title }: { children: ReactNode; tone?: Tone; className?: string; title?: string }) {
  return (
    <span title={title} className={clsx('mono inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 whitespace-nowrap', TONE[tone], className)}>
      {children}
    </span>
  )
}

/** One figure on a tile: the number big, what it means small. */
export function Stat({ value, label, tone, className, big }: { value: ReactNode; label: ReactNode; tone?: 'bad' | 'ok' | 'ember' | 'good'; className?: string; big?: boolean }) {
  return (
    <div className={clsx('tile px-4 py-3', className)}>
      <p className={clsx('tnum leading-tight font-bold', big ? 'text-[2rem]' : 'text-[1.5rem]', tone === 'bad' && 'text-bad', tone === 'ok' && 'text-ok', tone === 'ember' && 'text-ember', tone === 'good' && 'text-good')}>{value}</p>
      <p className="text-[0.8125rem] leading-snug text-faint">{label}</p>
    </div>
  )
}

/** The top of every page below the header: where you are, what the page is, one line on why. */
export function PageHead({ crumb, title, hi, children, right }: { crumb: string; title: ReactNode; hi?: string; children?: ReactNode; right?: ReactNode }) {
  return (
    <section className="wrap grid gap-6 pt-8 pb-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:pt-12">
      <Rise>
        <p className="mono text-ember">{crumb}</p>
        <h1 className="title mt-3 max-w-[22ch] text-[clamp(2.25rem,4.2vw,3.75rem)]">{title}</h1>
        {hi && !isHi() && <p className="hindi mt-3 text-[1.1875rem] text-muted">{hi}</p>}
        {children && <div className="mt-3 max-w-[68ch] text-[1.0625rem] leading-relaxed text-muted">{children}</div>}
      </Rise>
      {right && <Rise delay={0.08}>{right}</Rise>}
    </section>
  )
}

/** A small line of a night's values, drawn into a 100 × 30 box. */
export function Spark({ values, className, stroke = 'currentColor', line }: { values: number[]; className?: string; stroke?: string; line?: number }) {
  if (values.length < 2) return <svg className={className} viewBox="0 0 100 30" />
  const lo = line !== undefined ? 0 : Math.min(...values)
  const hi = Math.max(...values, lo + 1, line !== undefined ? line * 1.25 : 0)
  const y = (v: number) => (28 - ((v - lo) / (hi - lo)) * 26).toFixed(2)
  const d = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${y(v)}`).join(' ')
  return (
    <svg className={className} viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden>
      {line !== undefined && <line x1="0" x2="100" y1={y(line)} y2={y(line)} stroke="var(--danger)" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" opacity="0.7" />}
      <polyline points={d} fill="none" stroke={stroke} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

/** Every nth value, so a long night stays a light line. */
export const thin = (v: number[], max = 90) => v.filter((_, i) => i % Math.max(1, Math.ceil(v.length / max)) === 0)

const PAGES = [
  ['/', 'Live room', 'लाइव कमरा'],
  ['/night', 'Play a night', 'एक रात चलाइए'],
  ['/plan', 'Plan tonight', 'आज रात की योजना'],
  ['/street', 'Neighbourhood', 'मोहल्ला'],
  ['/accuracy', 'Accuracy', 'कितना सही'],
  ['/system', 'How it works', 'कैसे काम करता है'],
  ['/box', 'The box', 'बॉक्स'],
  ['/call', 'Bedtime call', 'फ़ोन कॉल'],
  ['/ward', 'Health workers', 'स्वास्थ्य कर्मी'],
  ['/ask', 'Ask', 'पूछिए'],
  ['/safety', 'Safety', 'सुरक्षा'],
] as const
/** The pages, named in the reader's language. */
export const links = () => PAGES.map(([href, en, hi]) => [href, t(en, hi)] as const)

/** The end of every page: what this is not, the numbers to call, and the way around. */
export function Foot() {
  return (
    <footer className="no-print mt-10 border-t border-line">
      <div className="wrap grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <p className="flex items-center gap-2.5 text-[1.0625rem] font-bold">
            <LogoMark /> Subah Tak <span className="hindi font-medium text-muted">सुबह तक</span>
          </p>
          <p className="mt-3 max-w-[48ch] text-[0.9375rem] leading-relaxed text-muted">
            {t(
              'A bedtime forecast for rooms heated by an LPG heater or a coal angithi. It estimates smoke and gas with low-cost sensors. Use it alongside a certified carbon monoxide alarm, not in place of one.',
              'एलपीजी हीटर या कोयले की अंगीठी से गरम किए जाने वाले कमरों के लिए सोने से पहले का पूर्वानुमान। यह सस्ते सेंसरों से धुएँ और गैस का अनुमान लगाता है। इसे प्रमाणित कार्बन मोनोऑक्साइड अलार्म के साथ इस्तेमाल कीजिए, उसकी जगह नहीं।',
            )}
          </p>
          <p className="mt-4 text-[0.9375rem] text-muted">
            {t('Emergency', 'आपातकाल')}{' '}
            <a href="tel:112" className="link font-semibold text-ink">
              112
            </a>{' '}
            · {t('Ambulance', 'एम्बुलेंस')}{' '}
            <a href="tel:108" className="link font-semibold text-ink">
              108
            </a>{' '}
            · {t('LPG leak', 'एलपीजी रिसाव')}{' '}
            <a href="tel:1906" className="link font-semibold text-ink">
              1906
            </a>
          </p>
        </div>
        <nav className="grid content-start gap-2 text-[0.9375rem]" aria-label="Pages">
          <p className="mono mb-1 text-faint">{t('Pages', 'पन्ने')}</p>
          {links().map(([href, label]) => (
            <a key={href} href={href} className="text-muted hover:text-ink">
              {label}
            </a>
          ))}
          <a href="/room/demo" className="text-muted hover:text-ink">
            {t('Room phone', 'कमरे का फ़ोन')}
          </a>
        </nav>
        <div className="grid content-start gap-2 text-[0.9375rem]">
          <p className="mono mb-1 text-faint">{t('Built for', 'किसके लिए बना')}</p>
          <p className="text-muted">
            {t(
              'WeMakeDevs × AWS Winter Hacks, December 2026. Runs on AWS IoT Core, Lambda, DynamoDB, EventBridge, Step Functions, Polly, S3 and Amplify.',
              'WeMakeDevs × AWS Winter Hacks, दिसंबर 2026। AWS IoT Core, Lambda, DynamoDB, EventBridge, Step Functions, Polly, S3 और Amplify पर चलता है।',
            )}
          </p>
          <p className="text-muted">{t('The sensor kit comes from our earlier project, BreatheIQ.', 'सेंसर किट हमारे पिछले प्रोजेक्ट BreatheIQ से ली गई है।')}</p>
          <a href="https://github.com/prayag-1771/Subha-Tak-" className="inline-flex items-center gap-1.5 text-ink hover:underline">
            {t('Code on GitHub', 'GitHub पर कोड')} <ArrowUpRight size={15} />
          </a>
        </div>
      </div>
    </footer>
  )
}

/** A window with first light in it. */
export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <rect x="3" y="2.5" width="18" height="19" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 2.5v19M3 12h18" stroke="currentColor" strokeWidth="1.4" opacity=".55" />
      <circle cx="16.5" cy="7" r="2.6" fill="var(--ember)" />
    </svg>
  )
}
