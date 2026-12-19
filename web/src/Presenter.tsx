// Demo controls for the simulated room, for whoever is presenting it: set the scene in one tap (anyone,
// the same controls the room page offers), and with the team's admin PIN change the speed, pause, or end
// tonight and start the next night. Everything goes through the real API, so the whole AWS pipeline reacts.
import clsx from 'clsx'
import { Baby, Fan, FastForward, Pause, Play, SkipForward, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { clockEn } from '../../core/src/index.ts'
import { post } from './api.ts'
import { Tag } from './kit.tsx'
import type { useRoom } from './live.ts'
import { isHi, nameOf, t } from './lang.ts'

type Live = ReturnType<typeof useRoom>

export const SCENES: { key: string; name: string; hi: string; change: Record<string, unknown> }[] = [
  { key: '1', name: 'LPG heater, room shut', hi: 'गैस हीटर, कमरा बंद', change: { heater: 'gas-heater', window: 'closed', door: 'closed', fan: false } },
  { key: '2', name: 'Coal angithi, room shut', hi: 'अंगीठी, कमरा बंद', change: { heater: 'angithi', window: 'closed', door: 'closed', fan: false } },
  { key: '3', name: 'Window open a crack', hi: 'खिड़की थोड़ी खुली', change: { window: 'crack' } },
  { key: '4', name: 'Window open, heater off', hi: 'खिड़की खुली, हीटर बंद', change: { window: 'open', heater: 'off' } },
]

const PIN_KEY = 'subahtak-pin'
const loadPin = () => {
  try {
    return localStorage.getItem(PIN_KEY) ?? ''
  } catch {
    return ''
  }
}

export async function setScene(live: Live, k: number) {
  const s = SCENES[k]
  if (!s || live.room?.kind !== 'sim') return
  await live.control(s.change)
  toast(isHi() ? s.hi : `${s.name} · ${s.hi}`)
}

export function Presenter({ live, open, onClose }: { live: Live; open: boolean; onClose: () => void }) {
  const { room } = live
  const sim = room?.sim
  const [pin, setPin] = useState(loadPin)
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')

  const admin = async (label: string, body: Record<string, unknown>) => {
    if (!room) return
    try {
      localStorage.setItem(PIN_KEY, pin)
    } catch {
      /* private mode: keep it in memory */
    }
    setBusy(label)
    try {
      await post(`/rooms/${room.roomId}/sim`, body, pin)
      setNote(t(`${label}: done.`, `${label}: हो गया।`))
      live.refresh()
    } catch (e) {
      const msg = String(e).replace('Error: ', '')
      setNote(msg === 'admin PIN required' ? t('That PIN is not right.', 'यह PIN सही नहीं है।') : `${label}: ${msg}`)
    }
    setBusy('')
  }
  const toggle = async (field: 'hasFan' | 'sensitive', value: boolean, said: string) => {
    await live.control({ [field]: value })
    toast(said)
  }

  return (
    <>
      <div className={clsx('fixed inset-0 z-[60] bg-black/50 transition-opacity', open ? 'opacity-100' : 'pointer-events-none opacity-0')} onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-label={t('Demo controls', 'डेमो कंट्रोल')}
        aria-hidden={!open}
        className={clsx(
          'fixed top-0 right-0 z-[61] flex h-dvh w-[min(420px,100vw)] flex-col overflow-y-auto border-l border-line bg-surface p-5 shadow-2xl transition-transform duration-300',
          open ? 'translate-x-0' : 'pointer-events-none translate-x-full',
        )}
      >
        <header className="flex items-start justify-between gap-3">
          <div>
            <p className="mono text-ember">{t('Demo controls', 'डेमो कंट्रोल')}</p>
            <p className="mt-1 text-[1.25rem] font-bold">{room?.person ? nameOf(room.person) : t('The demo room', 'डेमो कमरा')}</p>
            <p className="mt-0.5 text-[0.875rem] text-muted">
              {sim
                ? t(
                    `Night ${sim.night} · ${room?.state ? clockEn(room.state.t) : '--'} on its clock · ${sim.speed}× · ${sim.running ? 'running' : 'paused'}`,
                    `रात ${sim.night} · उसकी घड़ी में ${room?.state ? clockEn(room.state.t) : '--'} · ${sim.speed}× · ${sim.running ? 'चल रही' : 'रुकी हुई'}`,
                  )
                : t('Not a simulated room', 'यह नकली कमरा नहीं है')}
            </p>
          </div>
          <button type="button" onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line-strong text-muted hover:text-ink" aria-label={t('Close demo controls', 'डेमो कंट्रोल बंद कीजिए')}>
            <X size={16} />
          </button>
        </header>
        <p className="mt-3 rounded-[10px] bg-surface-2 px-3 py-2 text-[0.8125rem] leading-snug text-faint">
          {t('The demo room is shared: everyone watching it sees these changes, through the real AWS pipeline.', 'डेमो कमरा सबका साझा है: इसे देख रहे सभी लोग ये बदलाव असली AWS पाइपलाइन से देखते हैं।')}
        </p>

        <p className="mono mt-5 text-faint">{t('Set the scene', 'हालात चुनिए')}</p>
        <div className="mt-2 grid gap-2">
          {SCENES.map((s, k) => (
            <button key={s.key} type="button" onClick={() => void setScene(live, k)} className="tile flex items-center gap-3 px-3 py-2.5 text-left transition hover:bg-surface-3">
              <kbd className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line-strong font-mono text-[0.8125rem]">{s.key}</kbd>
              <span className="min-w-0">
                <span className="block font-semibold">{t(s.name, s.hi)}</span>
                {!isHi() && <span className="hindi block text-[0.875rem] text-muted">{s.hi}</span>}
              </span>
            </button>
          ))}
        </div>
        <div className="mt-3 grid gap-2">
          <label className="tile flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5">
            <span className="flex items-center gap-2.5">
              <Fan size={16} className="text-muted" /> {t('The room has an exhaust fan', 'कमरे में एग्ज़ॉस्ट पंखा है')}
            </span>
            <input
              type="checkbox"
              checked={Boolean(room?.hasFan)}
              onChange={(e) => void toggle('hasFan', e.target.checked, e.target.checked ? t('The box can switch the fan on', 'बॉक्स पंखा चला सकता है') : t('No fan: only the alarm and people', 'पंखा नहीं: बस अलार्म और लोग'))}
              className="h-5 w-5 accent-[var(--ember)]"
            />
          </label>
          <label className="tile flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5">
            <span className="flex items-center gap-2.5">
              <Baby size={16} className="text-muted" /> {t('A baby or an elderly person sleeps here', 'यहाँ बच्चा या बुज़ुर्ग सोता है')}
            </span>
            <input
              type="checkbox"
              checked={Boolean(room?.sensitive)}
              onChange={(e) => void toggle('sensitive', e.target.checked, e.target.checked ? t('Danger line moved to 80: warnings come earlier', 'ख़तरे की रेखा 80 पर: चेतावनी पहले आएगी') : t('Danger line back at 100', 'ख़तरे की रेखा वापस 100 पर'))}
              className="h-5 w-5 accent-[var(--ember)]"
            />
          </label>
        </div>

        <div className="mt-6 flex items-center justify-between">
          <p className="mono text-faint">{t('Team only', 'सिर्फ़ टीम के लिए')}</p>
          <Tag>{t('Admin PIN', 'एडमिन PIN')}</Tag>
        </div>
        <input
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder={t('Admin PIN', 'एडमिन PIN')}
          inputMode="numeric"
          type="password"
          autoComplete="off"
          className="mt-2 h-11 w-full rounded-[10px] border border-line-strong bg-surface-2 px-3 font-mono text-[1rem] text-ink outline-none focus:border-ember"
        />
        <p className="mt-3 text-[0.875rem] text-muted">{t('Speed of the night', 'रात की रफ़्तार')}</p>
        <div className="mt-1.5 grid grid-cols-4 gap-1.5">
          {[10, 20, 40, 60].map((v) => (
            <button
              key={v}
              type="button"
              disabled={!pin || Boolean(busy)}
              onClick={() => void admin(`${v}×`, { speed: v })}
              className={clsx('h-10 rounded-[10px] border font-mono text-[0.9375rem] disabled:opacity-40', sim?.speed === v ? 'border-ember text-ember' : 'border-line-strong text-ink hover:bg-surface-2')}
            >
              {v}×
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[0.8125rem] text-faint">
          {t('At 60× a whole night takes nine minutes; a shut room with a heater crosses the line in two or three.', '60× पर पूरी रात नौ मिनट में बीतती है; हीटर वाला बंद कमरा दो-तीन मिनट में रेखा पार कर लेता है।')}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!pin || Boolean(busy)}
            onClick={() => void admin(sim?.running ? t('Pause', 'रोकिए') : t('Resume', 'फिर चलाइए'), { action: sim?.running ? 'pause' : 'start' })}
            className="btn btn-line h-11 justify-center disabled:opacity-40"
          >
            {sim?.running ? <Pause size={16} /> : <Play size={16} />} {sim?.running ? t('Pause', 'रोकिए') : t('Resume', 'फिर चलाइए')}
          </button>
          <button type="button" disabled={!pin || Boolean(busy)} onClick={() => void admin(t('Next night', 'अगली रात'), { action: 'next-night' })} className="btn btn-ember h-11 justify-center disabled:opacity-40">
            <SkipForward size={16} /> {t('Next night', 'अगली रात')}
          </button>
        </div>
        <p className="mt-1.5 text-[0.8125rem] text-faint">
          {t(
            'Next night ends tonight now: the room learns from it, then a new night starts at 10 PM with the heater on and everything shut.',
            '"अगली रात" आज की रात अभी ख़त्म कर देता है: कमरा उससे सीखता है, फिर रात 10 बजे हीटर जलाकर और सब बंद करके नई रात शुरू होती है।',
          )}
        </p>
        {note && <p className="mt-3 text-[0.875rem] text-ink">{note}</p>}

        <p className="mono mt-auto pt-6 text-faint">
          <FastForward size={12} className="mr-1 inline" /> {t('Keys: P opens this, 1 to 4 set the scene, Esc closes', 'कुंजियाँ: P से यह खुलता है, 1 से 4 हालात चुनते हैं, Esc बंद करता है')}
        </p>
      </aside>
    </>
  )
}
