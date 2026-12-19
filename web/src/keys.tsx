// Keyboard shortcuts for a page, and the list of them that "?" opens. Keys are ignored while typing in a
// field or with Ctrl, Cmd or Alt held, so they never fight the browser or a form.
import { Keyboard, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { t } from './lang.ts'

export interface Shortcut {
  /** As KeyboardEvent.key gives it, lower case for letters: 'g', '1', ' ', 'ArrowRight'. */
  key: string
  /** What the list shows for it: 'G', 'Space', '← →'. */
  shows?: string
  label: string
  run: () => void
  /** Listed but handled elsewhere on the page (the replay's own player keys). */
  listOnly?: boolean
}

export function Shortcuts({ keys }: { keys: Shortcut[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(keys)
  ref.current = keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null
      if (el?.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '?') {
        e.preventDefault()
        setOpen((o) => !o)
        return
      }
      if (e.key === 'Escape') setOpen(false)
      const k = ref.current.find((s) => !s.listOnly && s.key === (e.key.length === 1 ? e.key.toLowerCase() : e.key))
      if (k) {
        e.preventDefault()
        setOpen(false)
        k.run()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  if (!open)
    return keys.length ? (
      // below the footer, out of the way of the page
      <div className="no-print wrap hidden pb-6 lg:block">
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 text-[0.8125rem] text-faint transition hover:text-ink">
          <Keyboard size={14} /> {t('Keyboard shortcuts', 'कीबोर्ड शॉर्टकट')} <kbd className="rounded border border-line-strong bg-surface-2 px-1.5 font-mono text-[0.75rem] text-ink">?</kbd>
        </button>
      </div>
    ) : null
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4" onClick={() => setOpen(false)}>
      <div role="dialog" aria-label={t('Keyboard shortcuts', 'कीबोर्ड शॉर्टकट')} className="panel w-full max-w-sm p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between">
          <p className="mono flex items-center gap-2 text-faint">
            <Keyboard size={14} /> {t('Keyboard', 'कीबोर्ड')}
          </p>
          <button type="button" onClick={() => setOpen(false)} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink" aria-label={t('Close', 'बंद कीजिए')}>
            <X size={16} />
          </button>
        </header>
        <ul className="mt-3 grid gap-1.5">
          {[...keys, { key: '?', shows: '?', label: t('This list', 'यह सूची'), run: () => undefined }].map((s) => (
            <li key={s.key + s.label} className="flex items-center justify-between gap-4 text-[0.9375rem]">
              <span className="text-muted">{s.label}</span>
              <kbd className="min-w-8 rounded-md border border-line-strong bg-surface-2 px-2 py-0.5 text-center font-mono text-[0.8125rem] text-ink">{s.shows ?? s.key.toUpperCase()}</kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
