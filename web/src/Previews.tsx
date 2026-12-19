// Two screens the system talks through, drawn as they look: the family's Telegram chat with the bot, and the
// old phone kept by the bed. The replay drives both minute by minute; the live room shows the real sentences.
import clsx from 'clsx'
import { BellRing, Check, Play, WifiOff } from 'lucide-react'
import { isHi, t } from './lang.ts'
import { clockEn, clockHi } from '../../core/src/index.ts'

export interface Chat {
  hi: string
  en: string
  /** An alert carries a voice note and the "I'm on it" button. */
  alert?: boolean
  time?: string
}

export function TelegramPreview({ chats, person, className, note }: { chats: Chat[]; person: string; className?: string; note?: string }) {
  return (
    <div className={clsx('overflow-hidden rounded-[18px] border border-[#1f2b38] bg-[#0e1621] text-[#e9eef3]', className)}>
      <div className="flex items-center gap-3 border-b border-[#1f2b38] bg-[#17212b] px-4 py-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-[#ff8a3d] to-[#e2552a] text-[0.9375rem] font-bold text-[#0e0d0c]">ST</span>
        <span className="min-w-0">
          <span className="block text-[0.9375rem] leading-tight font-semibold">Subah Tak</span>
          <span className="block text-[0.75rem] text-[#7f91a4]">{t(`bot · ${person}'s room`, `बॉट · ${person} का कमरा`)}</span>
        </span>
      </div>
      <div className="grid max-h-[340px] gap-2.5 overflow-y-auto p-3.5" style={{ backgroundImage: 'radial-gradient(circle at 20% 10%, rgba(42,171,238,0.06), transparent 50%)' }}>
        {chats.length === 0 && (
          <p className="py-8 text-center text-[0.875rem] text-[#7f91a4]">{note ?? t('No messages tonight. The bot only writes when something needs doing.', 'आज रात कोई संदेश नहीं। बॉट तभी लिखता है जब कुछ करना ज़रूरी हो।')}</p>
        )}
        {chats.map((c, k) => (
          <div key={k} className="max-w-[94%]">
            <div className="rounded-[14px] rounded-tl-[4px] bg-[#182533] px-3.5 py-2.5">
              {c.alert && (
                <div className="mb-2 flex items-center gap-2.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#2aabee] text-white">
                    <Play size={13} fill="currentColor" className="translate-x-px" />
                  </span>
                  <span className="flex h-5 flex-1 items-center gap-[2px]" aria-hidden>
                    {Array.from({ length: 34 }, (_, i) => (
                      <span key={i} className="w-[2px] flex-1 rounded-full bg-[#5c7a96]" style={{ height: `${25 + 70 * Math.abs(Math.sin(i * 2.1) * Math.cos(i * 0.6))}%` }} />
                    ))}
                  </span>
                  <span className="text-[0.75rem] text-[#7f91a4]">0:09</span>
                </div>
              )}
              <p className="hindi text-[0.9375rem] leading-snug">{c.hi}</p>
              {!isHi() && <p className="mt-1 text-[0.8125rem] leading-snug text-[#9fb0c2]">{c.en}</p>}
              {c.time && <p className="mt-1 text-right text-[0.6875rem] text-[#6c8095]">{c.time}</p>}
            </div>
            {c.alert && (
              <span className="mt-1 flex items-center justify-center gap-1.5 rounded-[10px] bg-[#1d2c3b] px-2 py-2 text-[0.8125rem] font-medium">
                <Check size={13} /> मैं संभाल रहा हूँ{isHi() ? '' : ' · I am on it'}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export type PhoneState = { kind: 'learning' } | { kind: 'safe' } | { kind: 'soon'; at: number; oxygen?: boolean } | { kind: 'alarm' } | { kind: 'clear' } | { kind: 'offline' }

/** The phone by the bed, small: what it shows and says right now. */
export function PhonePreview({ state, index, time, className }: { state: PhoneState; index: number; time: string; className?: string }) {
  const alarm = state.kind === 'alarm'
  return (
    <div className={clsx('mx-auto w-full max-w-[230px] rounded-[30px] border-[6px] border-[#2b2824] bg-[#0b0a09] p-1.5 shadow-2xl', className)}>
      <div className={clsx('flex aspect-[9/16] flex-col rounded-[22px] p-4 text-center', alarm ? 'alarm-flash text-white' : 'bg-gradient-to-b from-[#1c1916] to-[#0e0d0c]')}>
        <p className="mono text-left text-[10px] opacity-70">{time}</p>
        <div className="my-auto">
          {state.kind === 'alarm' && (
            <>
              <BellRing size={30} className="pulse-soft mx-auto" />
              <p className="hindi mt-2 text-[2.25rem] leading-tight font-bold">जागिए!</p>
              <p className="hindi mt-1 text-[0.8125rem] leading-snug">खिड़की और दरवाज़ा खोलिए, हीटर बंद कीजिए।</p>
              <p className="mt-3 rounded-[10px] bg-white px-2 py-2 text-[0.8125rem] font-bold text-[#8f1310]">मैं जाग गया हूँ</p>
            </>
          )}
          {state.kind === 'soon' && (
            <>
              <p className="mono text-[10px] text-ember">{state.oxygen ? 'ऑक्सीजन कम हो सकती है' : 'ज़हरीली हो सकती है'}</p>
              <p className="tnum mt-1 text-[2.5rem] leading-none font-extrabold">{clockEn(state.at).replace(/ (AM|PM)$/, '')}</p>
              <p className="hindi mt-2 text-[0.8125rem] leading-snug text-muted">लगभग {clockHi(state.at)} तक। खिड़की थोड़ी खोल दीजिए।</p>
            </>
          )}
          {(state.kind === 'safe' || state.kind === 'clear') && (
            <>
              <p className="hindi text-[1.75rem] leading-tight font-bold text-good">{state.kind === 'safe' ? 'सुबह तक सुरक्षित' : 'हवा साफ़ है'}</p>
              <p className="hindi mt-2 text-[0.8125rem] text-muted">चैन से सोइए।</p>
            </>
          )}
          {state.kind === 'learning' && <p className="hindi text-[1.375rem] leading-tight font-bold text-muted">कमरे को समझ रहे हैं…</p>}
          {state.kind === 'offline' && (
            <>
              <WifiOff size={28} className="mx-auto text-warn" />
              <p className="mt-2 text-[0.875rem] leading-snug text-muted">{t('No internet. The box on the wall is watching on its own.', 'इंटरनेट नहीं है। दीवार पर लगा बॉक्स अपने-आप नज़र रख रहा है।')}</p>
            </>
          )}
        </div>
        <div className={clsx('rounded-[12px] px-3 py-2 text-left', alarm ? 'bg-black/25' : 'bg-white/5')}>
          <p className="text-[10px] opacity-70">हवा अभी{isHi() ? '' : ' · air now'}</p>
          <p className="tnum text-[1.25rem] leading-none font-bold">{Math.round(index)}</p>
        </div>
      </div>
    </div>
  )
}
