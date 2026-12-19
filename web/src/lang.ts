// The site in Hindi or English. Each piece of text is written in both, side by side where it is used:
// t('Live room', 'लाइव कमरा'). The choice is kept in the browser; switching it redraws the whole page.
import { useSyncExternalStore } from 'react'

export type Lang = 'en' | 'hi'

function first(): Lang {
  try {
    const q = new URLSearchParams(window.location.search).get('lang')
    if (q === 'hi' || q === 'en') return q
    const saved = localStorage.getItem('subahtak-lang')
    if (saved === 'hi' || saved === 'en') return saved
  } catch {
    /* private mode */
  }
  return 'en'
}

let lang: Lang = typeof window === 'undefined' ? 'en' : first()
const listeners = new Set<() => void>()
const mark = () => {
  if (typeof document !== 'undefined') document.documentElement.lang = lang === 'hi' ? 'hi' : 'en'
}
mark()

export const t = (en: string, hi: string) => (lang === 'hi' ? hi : en)

// the demo's people, as their names are written in Hindi
const NAMES: Record<string, string> = { 'Sunita ji': 'सुनीता जी', Dadi: 'दादी', 'Sharma ji': 'शर्मा जी', 'Priya (daughter, Bengaluru)': 'प्रिया (बेटी, बेंगलुरु)', 'Ramesh ji (next door)': 'रमेश जी (बगल वाले)' }
/** A person's name in the reader's language, for the demo's own people; anyone else is left as written. */
export const nameOf = (n: string) => (lang === 'hi' ? (NAMES[n] ?? n) : n)
export const isHi = () => lang === 'hi'

export function setLang(next: Lang) {
  lang = next
  try {
    localStorage.setItem('subahtak-lang', next)
  } catch {
    /* private mode */
  }
  mark()
  listeners.forEach((f) => f())
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => void listeners.delete(f)
    },
    () => lang,
    () => 'en',
  )
}
