// The night alert chain as six steps: who is told, in what order, how long each has to answer, and where tonight's
// alert has got to. The live room fills it from its incident; a replayed night from its own frame.
import clsx from 'clsx'
import { Check } from 'lucide-react'
import type { Incident } from './api.ts'
import { t } from './lang.ts'

export type StepState = 'waiting' | 'running' | 'done' | 'answered' | 'nobody' | 'skipped'
export interface ChainStep {
  name: string
  text: string
  service: string
  state: StepState
}

export const steps = () =>
  [
    { key: 'line', name: t('Danger reached', 'ख़तरा आ पहुँचा'), text: t('Air over its line or oxygen at 18%', 'हवा रेखा के ऊपर या ऑक्सीजन 18%'), service: 'EventBridge' },
    { key: 'room', name: t('The room', 'कमरा'), text: t('Siren, Hindi voice, fan on · 1 min', 'सायरन, हिन्दी आवाज़, पंखा चालू · 1 मिनट'), service: 'Polly · IoT Core' },
    { key: 'family', name: t('Family', 'परिवार'), text: t('Telegram voice note · 2 min', 'टेलीग्राम वॉइस नोट · 2 मिनट'), service: 'Telegram' },
    { key: 'neighbour', name: t('Neighbour', 'पड़ोसी'), text: t('Asked to knock · 3 min', 'दरवाज़ा खटखटाने को कहा · 3 मिनट'), service: 'Telegram' },
    { key: 'everyone', name: t('Everyone', 'सब लोग'), text: t('Told together, keeps watching', 'सबको एक साथ, नज़र बनी रहती है'), service: 'Telegram' },
    { key: 'clear', name: t('Air is clean', 'हवा साफ़'), text: t('Clear 2 min, closes itself', '2 मिनट साफ़, अपने-आप बंद'), service: 'Step Functions' },
  ] as const

const word = (s: StepState) =>
  ({
    waiting: t('Waiting', 'इंतज़ार'),
    running: t('Now', 'अभी'),
    done: t('Done', 'हो गया'),
    answered: t('Answered', 'जवाब मिला'),
    nobody: t('Nobody linked yet', 'अभी कोई जुड़ा नहीं'),
    skipped: t('Not needed', 'ज़रूरत नहीं पड़ी'),
  })[s]

export function ChainSteps({ steps, compact }: { steps: ChainStep[]; compact?: boolean }) {
  return (
    <ol className={clsx('grid gap-x-5 gap-y-5', compact ? 'grid-cols-2 sm:grid-cols-3' : 'sm:grid-cols-3 lg:grid-cols-6')}>
      {steps.map((s, k) => (
        <li key={s.name} className={clsx('relative pt-7 transition-opacity', s.state === 'skipped' && 'opacity-50')}>
          {!compact && k < steps.length - 1 && <span className={clsx('absolute top-[7px] right-[-20px] left-4 hidden h-[2px] lg:block', s.state === 'done' || s.state === 'answered' ? 'bg-ember/60' : 'bg-line-strong')} aria-hidden />}
          <span
            className={clsx(
              'absolute top-0 left-0 grid h-4 w-4 place-items-center rounded-full',
              s.state === 'running' && 'bg-danger shadow-[0_0_0_6px_rgba(255,75,58,0.2)] pulse-soft',
              s.state === 'done' && (k === steps.length - 1 ? 'bg-good' : 'bg-ember'),
              s.state === 'answered' && 'bg-good text-bg',
              (s.state === 'waiting' || s.state === 'nobody' || s.state === 'skipped') && 'border-2 border-line-strong bg-surface',
            )}
            aria-hidden
          >
            {s.state === 'answered' && <Check size={11} strokeWidth={3} />}
          </span>
          <p className="text-[1rem] leading-tight font-bold">{s.name}</p>
          {!compact && <p className="mt-1 text-[0.875rem] leading-snug text-muted">{s.text}</p>}
          <p className={clsx('mono mt-2', s.state === 'running' ? 'text-bad' : s.state === 'answered' ? 'text-good' : s.state === 'done' ? 'text-ink' : 'text-faint')}>
            {word(s.state)} · <span className="normal-case">{s.service}</span>
          </p>
        </li>
      ))}
    </ol>
  )
}

/** The live room's alert, read from its incident. A step that ran but reached nobody is not shown as done. */
export function liveSteps(incident?: Incident): ChainStep[] {
  const ran = (step: string) => incident?.steps.find((x) => x.step === step)
  const ack = ran('ack')
  const closed = incident?.status === 'closed' || incident?.status === 'unresolved'
  const open = incident && !closed
  const order = ['room-alarm', 'family', 'neighbour', 'everyone']
  const reached = order.filter((s) => ran(s))
  const lastReached = reached[reached.length - 1]
  const answeredKey = ack ? (ack.waitingAt === 'room' ? 'room-alarm' : (ack.waitingAt ?? lastReached)) : undefined
  const state = (key: string): StepState => {
    if (!incident) return 'waiting'
    const s = ran(key)
    if (!s) return closed || ack ? 'skipped' : 'waiting'
    if (s.sent === 0) return 'nobody'
    if (ack && key === answeredKey) return 'answered'
    if (open && key === lastReached && !ack) return 'running'
    return 'done'
  }
  const STEPS = steps()
  return [
    { ...STEPS[0], state: incident ? 'done' : 'waiting' },
    { ...STEPS[1], state: state('room-alarm') },
    { ...STEPS[2], state: state('family') },
    { ...STEPS[3], state: state('neighbour') },
    { ...STEPS[4], state: state('everyone') },
    { ...STEPS[5], state: incident?.status === 'closed' ? 'done' : open ? 'waiting' : incident ? 'skipped' : 'waiting' },
  ]
}
