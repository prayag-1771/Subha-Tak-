// The phone kept in the room. Large and plain on purpose: the person reading it may be elderly and
// half asleep. Tonight's forecast, what to do about it, the voice, and the alarm.
import clsx from 'clsx'
import { BellRing, Heater, Play, Volume2, Wind } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { get, post, usePoll, type RoomView } from '../api.ts'
import { Film } from '../Film.tsx'
import { hourOf } from '../night.ts'
import NumberFlow from '@number-flow/react'
import { siren } from '../siren.ts'
import { LivePill, Logo } from '../TopBar.tsx'
import { duration } from '../ui.tsx'

function BigAction({ icon, hi, en, onClick, disabled }: { icon: ReactNode; hi: string; en: string; onClick: () => void; disabled: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="glass flex w-full items-center gap-4 px-4 py-4 text-left transition enabled:hover:border-cream/40 enabled:active:scale-[0.99] disabled:cursor-default">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[10px] bg-cream text-[#14161d]">{icon}</span>
      <span>
        <span className="block text-[1.3125rem] leading-snug font-medium">{hi}</span>
        <span className="block text-[0.9375rem] text-cream/75">{en}</span>
      </span>
    </button>
  )
}

function Segmented<T extends string>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="inline-flex gap-0.5 rounded-[10px] bg-cream/9 p-1">
      {options.map(([v, label]) => (
        <button key={v} onClick={() => onPick(v)} aria-pressed={value === v} className={clsx('min-h-9 rounded-[7px] px-3.5 text-[0.9375rem]', value === v ? 'bg-cream text-[#14161d]' : 'hover:bg-cream/10')}>
          {label}
        </button>
      ))}
    </div>
  )
}

export function RoomPage({ roomId }: { roomId: string }) {
  const { data: room, refresh } = usePoll(() => get<RoomView>(`/rooms/${roomId}`), 2000, roomId)
  const [sound, setSound] = useState(false)
  const [silenced, setSilenced] = useState<string>()
  const played = useRef<string | undefined>(undefined)
  const audio = useRef<HTMLAudioElement | undefined>(undefined)
  const msg = room?.lastMessage

  const play = (url?: string) => {
    if (!url) return
    audio.current?.pause()
    audio.current = new Audio(url)
    void audio.current.play().catch(() => undefined)
  }
  useEffect(() => {
    if (!sound || !msg || played.current === msg.id) return
    played.current = msg.id
    if (msg.alarm && silenced !== msg.id) siren.start()
    else siren.stop()
    play(msg.audioUrl)
  }, [sound, msg?.id])
  useEffect(() => () => siren.stop(), [])

  const enableSound = () => {
    siren.unlock()
    if (msg && Date.now() - msg.at > 2 * 60_000) played.current = msg.id
    setSound(true)
  }
  const ack = async () => {
    siren.stop()
    setSilenced(msg?.id)
    await post(`/rooms/${roomId}/ack`, { by: 'room' }).catch(() => undefined)
    refresh()
  }
  const control = async (change: Record<string, unknown>) => {
    await post(`/rooms/${roomId}/controls`, change).catch(() => undefined)
    refresh()
  }

  if (!room)
    return (
      <main className="relative isolate grid min-h-dvh place-items-center bg-night text-cream">
        <Film className="-z-10" hour={23} index={10} heater="gas-heater" window="closed" />
        <p className="title text-[2rem]">कमरे से जुड़ रहे हैं…</p>
      </main>
    )
  const f = room.state?.forecast
  const t = room.state?.t ?? Date.now()
  const status = f?.status ?? 'learning'
  const alarm = Boolean(room.episode?.incidentId) && msg?.kind === 'alarm' && silenced !== msg.id
  const c = room.sim?.controls
  const sim = room.kind === 'sim' && Boolean(c)
  const index = room.state?.index ?? 0
  const film = (
    <Film
      className="fixed! -z-10"
      scrim={alarm ? 'light' : 'words'}
      hour={hourOf(t)}
      index={index}
      heater={c?.heater ?? room.heater}
      window={c?.window ?? 'unknown'}
      alarm={alarm || status === 'danger-now'}
      up={hourOf(t) > 30.6 && index < 70}
    />
  )

  if (alarm) {
    return (
      <main className="relative isolate flex min-h-dvh flex-col justify-between bg-night px-5 pt-8 pb-8 text-cream">
        {film}
        <div className="absolute inset-0 -z-10 bg-[#8f0d10]/55 mix-blend-multiply" aria-hidden />
        <div className="mx-auto w-full max-w-[520px] text-center">
          <BellRing size={52} className="pulse-soft mx-auto" />
          <h1 className="title mt-4 text-[clamp(5rem,24vw,8rem)] leading-[1.2]!">जागिए!</h1>
          <p className="mt-2 text-[1.625rem] leading-snug font-medium text-balance">कमरे की हवा ख़तरनाक हो गई है। खिड़की और दरवाज़ा खोलिए, हीटर बंद कीजिए, बाहर निकलिए।</p>
          <p className="mt-4 text-[1.0625rem] text-cream/85">Wake up. Open the window and door, switch the heater off, get out of the room.</p>
        </div>
        <div className="mx-auto mt-10 w-full max-w-[520px]">
          <button onClick={ack} className="w-full rounded-[14px] bg-cream px-6 py-6 text-[#7d0f12] active:scale-[0.98]">
            <span className="block text-[2.125rem] leading-tight font-bold">मैं जाग गया हूँ</span>
            <span className="text-[1rem]">I am awake</span>
          </button>
          <p className="mt-4 text-center text-[0.9375rem] text-cream/80">The exhaust fan is on. The family and a neighbour are being told until someone responds.</p>
        </div>
      </main>
    )
  }

  return (
    <main className="relative isolate min-h-dvh bg-night text-cream">
      {film}
      <div className="flex min-h-dvh w-full max-w-[500px] flex-col px-5 pt-4 pb-10 lg:ml-[5vw] lg:px-0 lg:pt-6">
        <header className="flex items-center justify-between gap-3">
          <Logo />
          <LivePill room={room} />
        </header>

        <div className="mt-8 lg:mt-12">
          <p className="tnum text-[1.1875rem] text-ember" title={room.sim ? `simulated night at ${room.sim.speed}×` : 'room clock'}>
            {room.name}, {clockEn(t)}
          </p>
          {status === 'danger-soon' && f?.at ? (
            <>
              <p className="title tnum mt-1 text-[clamp(4.75rem,22vw,7rem)] leading-none">
                {clockEn(f.at).replace(/ (AM|PM)$/, '')}
                <span className="ml-2 text-[0.36em]">{clockEn(f.at).slice(-2)}</span>
              </p>
              <p className="mt-3 text-[1.75rem] leading-snug font-medium text-balance">इस कमरे की हवा लगभग {clockHi(f.at)} तक ज़हरीली हो सकती है।</p>
              <p className="tnum mt-2 text-[1rem] text-cream/80">
                In {duration(f.at - t).en}
                {f.window ? `, likely ${clockEn(f.window[0])} to ${clockEn(f.window[1])}` : ''}. An estimate.
              </p>
            </>
          ) : status === 'danger-now' ? (
            <p className="title mt-2 text-[3.25rem] leading-[1.25]!">हवा ख़तरनाक है। अभी खिड़की खोलिए।</p>
          ) : status === 'safe' || status === 'clear' ? (
            <>
              <p className="title mt-2 text-[clamp(3rem,14vw,4.25rem)] leading-[1.22]!">सुबह तक सुरक्षित</p>
              <p className="mt-2 text-[1.375rem] leading-snug">आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए। चैन से सोइए।</p>
              <p className="mt-2 text-[1rem] text-cream/80">Safe till morning, as things stand.</p>
            </>
          ) : (
            <>
              <p className="title mt-2 text-[2.5rem] leading-[1.3]!">कमरे को समझ रहे हैं।</p>
              <p className="mt-2 text-[1rem] text-cream/80">Learning how fast the room fills and breathes. The forecast arrives in a few minutes.</p>
            </>
          )}
        </div>

        <div className="mt-[24vh] grid gap-3 lg:mt-7">
          {!sound && (
            <button onClick={enableSound} className="btn btn-main min-h-14 w-full text-[1.125rem]">
              <Volume2 size={20} /> आवाज़ चालू कीजिए <span className="font-normal opacity-70">Turn on the voice</span>
            </button>
          )}
          {(status === 'danger-soon' || status === 'danger-now') && (
            <>
              <BigAction icon={<Wind size={22} />} hi="खिड़की थोड़ी खोल दीजिए" en="Open the window a little before you sleep" onClick={() => control({ window: 'crack' })} disabled={!sim} />
              <BigAction icon={<Heater size={22} />} hi="हीटर बंद करके बाहर रख दीजिए" en="Or switch the heater off and keep it outside" onClick={() => control({ heater: 'off' })} disabled={!sim} />
            </>
          )}
          <div className="glass flex items-center justify-between gap-4 px-5 py-3.5">
            <span className="text-[0.9375rem] leading-snug text-cream/80">
              Air now
              <span className="block text-[0.8125rem] text-cream/60">100 is the danger line</span>
            </span>
            <NumberFlow value={Math.round(index)} className="title tnum text-[2.5rem] leading-none" />
          </div>
          {msg && (
            <div className="glass flex items-start gap-4 px-4 py-4">
              <button onClick={() => play(msg.audioUrl)} disabled={!msg.audioUrl} className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-cream text-[#14161d] disabled:opacity-30" aria-label="Play the last message">
                <Play size={17} fill="currentColor" />
              </button>
              <p className="text-[1.0625rem] leading-relaxed">{msg.hi}</p>
            </div>
          )}
          {sim && c && (
            <div className="glass grid gap-2.5 px-5 py-4">
              <p className="text-[0.875rem] text-cream/65">Change the demo room</p>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[0.9375rem]">खिड़की</span>
                <Segmented value={c.window} onPick={(window) => control({ window })} options={[['closed', 'बंद'], ['crack', 'थोड़ी'], ['open', 'पूरी']]} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[0.9375rem]">हीटर</span>
                <Segmented value={c.heater} onPick={(heater) => control({ heater })} options={[['gas-heater', 'गैस'], ['angithi', 'अंगीठी'], ['off', 'बंद']]} />
              </div>
              <label className="flex items-center justify-between gap-3 pt-1 text-[0.9375rem]">
                Exhaust fan fitted
                <input type="checkbox" className="h-5 w-5 accent-[#f5ebdb]" checked={room.hasFan} onChange={(e) => control({ hasFan: e.target.checked })} />
              </label>
            </div>
          )}
          <a href={`/family/${roomId}`} className="link mt-2 justify-self-center text-[0.9375rem] text-cream/80">
            What the family sees
          </a>
        </div>
      </div>
    </main>
  )
}
