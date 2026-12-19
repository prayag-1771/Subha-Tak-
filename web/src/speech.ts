// Playing a Hindi sentence: the Amazon Polly recording when there is one (the live room's S3 link, or a clip
// recorded for the replayed nights and listed in /voice/index.json), otherwise the browser's own Hindi voice
// if it has one. Returns which voice spoke, so the page can say so honestly.
import { clipOf } from './replay.ts'

let manifest: Promise<Set<string>> | undefined
function recorded(): Promise<Set<string>> {
  manifest ??= fetch('/voice/index.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : []))
    .then((a: string[]) => new Set(a))
    .catch(() => new Set<string>())
  return manifest
}

let current: HTMLAudioElement | undefined
export type Speaker = 'polly' | 'browser' | 'none'

export function hindiVoice(): SpeechSynthesisVoice | undefined {
  if (!('speechSynthesis' in window)) return undefined
  return speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('hi'))
}

export async function say(hi: string, url?: string, onEnd?: () => void): Promise<Speaker> {
  stop()
  if (!url) {
    const clip = clipOf(hi)
    if ((await recorded()).has(clip)) url = `/voice/${clip}.mp3`
  }
  if (url) {
    const a = new Audio(url)
    current = a
    a.onended = () => onEnd?.()
    try {
      await a.play()
      return 'polly'
    } catch {
      /* fall back to the browser's voice */
    }
  }
  const v = hindiVoice()
  if (v) {
    const u = new SpeechSynthesisUtterance(hi.replace(/[🌙✅]/gu, ''))
    u.lang = 'hi-IN'
    u.voice = v
    u.rate = 0.95
    u.onend = () => onEnd?.()
    speechSynthesis.speak(u)
    return 'browser'
  }
  return 'none'
}

export function stop() {
  current?.pause()
  current = undefined
  if ('speechSynthesis' in window) speechSynthesis.cancel()
}
