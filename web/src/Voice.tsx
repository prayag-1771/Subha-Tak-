// The last thing said in the room: the Hindi sentence, its English, and a play button for the Polly recording.
import clsx from 'clsx'
import { Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Panel, Tag } from './kit.tsx'
import { isHi, t } from './lang.ts'
import { say, stop, type Speaker } from './speech.ts'

const kindName = (k: string) =>
  ({
    bedtime: t('Bedtime warning', 'सोने से पहले की चेतावनी'),
    alarm: t('Alarm', 'अलार्म'),
    'all-clear': t('All clear', 'सब ठीक'),
    safe: t('Safe tonight', 'आज रात सुरक्षित'),
    family: t('To the family', 'परिवार को'),
    neighbour: t('To the neighbour', 'पड़ोसी को'),
    'heads-up': t('Heads-up', 'पहले से सूचना'),
  })[k] ?? k

export function Waveform({ playing, bars = 64, className }: { playing: boolean; bars?: number; className?: string }) {
  return (
    <span className={clsx('flex h-6 items-center gap-[3px]', className)} aria-hidden>
      {Array.from({ length: bars }, (_, i) => (
        <span
          key={i}
          className={clsx('w-[3px] flex-1 rounded-full transition-colors', playing ? 'bar-dance bg-ember' : 'bg-line-strong')}
          style={{ height: `${22 + 70 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.43))}%`, animationDelay: `${(i % 9) * 0.08}s` }}
        />
      ))}
    </span>
  )
}

export function Voice({ hi, en, url, kind, by, className, tour, label = t('Last thing said in the room', 'कमरे में आख़िरी बार क्या कहा गया') }: { hi: string; en: string; url?: string; kind?: string; by?: string; className?: string; tour?: string; label?: string }) {
  const [playing, setPlaying] = useState(false)
  const [voice, setVoice] = useState<Speaker>()
  useEffect(() => () => stop(), [])
  useEffect(() => {
    stop()
    setPlaying(false)
  }, [hi])
  const toggle = async () => {
    if (playing) {
      stop()
      setPlaying(false)
      return
    }
    setPlaying(true)
    const v = await say(hi, url, () => setPlaying(false))
    setVoice(v)
    if (v === 'none') {
      setPlaying(false)
      toast(t('No recording for this sentence yet, and this browser has no Hindi voice.', 'इस वाक्य की रिकॉर्डिंग अभी नहीं है, और इस ब्राउज़र में हिन्दी आवाज़ नहीं है।'))
    }
  }
  return (
    <Panel label={label} right={<Tag>{voice === 'browser' ? t('Browser voice', 'ब्राउज़र की आवाज़') : by === 'bedrock' ? 'Bedrock · Polly' : 'Polly · Kajal'}</Tag>} className={clsx('min-h-0 overflow-hidden', className)} tour={tour}>
      <div className="flex items-start gap-4">
        <button type="button" onClick={toggle} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-ink text-bg transition hover:scale-105" aria-label={playing ? t('Stop the voice', 'आवाज़ रोकिए') : t('Play the voice', 'आवाज़ सुनिए')}>
          {playing ? <Pause size={18} /> : <Play size={18} className="translate-x-px" />}
        </button>
        <div className="min-w-0">
          {kind && <p className="mono mb-1 text-ember">{kindName(kind)}</p>}
          <p className="hindi line-clamp-2 text-[1.0625rem] leading-snug text-ink">{hi}</p>
          {!isHi() && (
            <p className="mt-1 line-clamp-1 text-[0.875rem] text-muted" title={en}>
              {en}
            </p>
          )}
        </div>
      </div>
      <Waveform playing={playing} className="mt-4" />
    </Panel>
  )
}
