// The last thing said in the room: the Hindi sentence, its English, and a play button for the Polly recording.
import clsx from 'clsx'
import { Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Panel, Tag } from './kit.tsx'
import { say, stop, type Speaker } from './speech.ts'

const KIND: Record<string, string> = { bedtime: 'Bedtime warning', alarm: 'Alarm', 'all-clear': 'All clear', safe: 'Safe tonight', family: 'To the family', neighbour: 'To the neighbour', 'heads-up': 'Heads-up' }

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

export function Voice({ hi, en, url, kind, by, className, tour, label = 'Last thing said in the room' }: { hi: string; en: string; url?: string; kind?: string; by?: string; className?: string; tour?: string; label?: string }) {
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
      toast('No recording for this sentence yet, and this browser has no Hindi voice.')
    }
  }
  return (
    <Panel label={label} right={<Tag>{voice === 'browser' ? 'Browser voice' : by === 'bedrock' ? 'Bedrock · Polly' : 'Polly · Kajal'}</Tag>} className={clsx('min-h-0 overflow-hidden', className)} tour={tour}>
      <div className="flex items-start gap-4">
        <button type="button" onClick={toggle} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-ink text-bg transition hover:scale-105" aria-label={playing ? 'Stop the voice' : 'Play the voice'}>
          {playing ? <Pause size={18} /> : <Play size={18} className="translate-x-px" />}
        </button>
        <div className="min-w-0">
          {kind && <p className="mono mb-1 text-ember">{KIND[kind] ?? kind}</p>}
          <p className="hindi line-clamp-2 text-[1.0625rem] leading-snug text-ink">{hi}</p>
          <p className="mt-1 line-clamp-1 text-[0.875rem] text-muted" title={en}>
            {en}
          </p>
        </div>
      </div>
      <Waveform playing={playing} className="mt-4" />
    </Panel>
  )
}
