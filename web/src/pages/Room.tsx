// The phone kept in the room. Large and plain on purpose: the person reading it may be elderly and
// half asleep. Tonight's forecast, what to do about it, the voice, and the alarm.
import clsx from 'clsx'
import { BellRing, Heater, Play, Volume2, Wind } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { get, post, usePoll, type RoomView } from '../api.ts'
import { Room3D } from '../Room3DLazy.tsx'
import NumberFlow from '@number-flow/react'
import { siren } from '../siren.ts'
import { LivePill, Logo } from '../TopBar.tsx'
import { Card, StatusPill, duration } from '../ui.tsx'

function BigAction({ icon, hi, en, onClick, disabled }: { icon: ReactNode; hi: string; en: string; onClick: () => void; disabled: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-4 rounded-card border border-line-strong bg-surface px-4 py-4 text-left transition enabled:hover:border-accent/60 enabled:active:scale-[0.99] disabled:cursor-default"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[6px] border border-accent/40 bg-accent/10 text-accent">{icon}</span>
      <span>
        <span className="hindi block text-[1.25rem] leading-snug text-ink">{hi}</span>
        <span className="block text-[0.8125rem] text-muted">{en}</span>
      </span>
    </button>
  )
}

function Segmented<T extends string>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-[6px] border border-line p-0.5">
      {options.map(([v, label]) => (
        <button key={v} onClick={() => onPick(v)} className={clsx('hindi rounded-[4px] px-3 py-1 text-[0.8125rem]', value === v ? 'bg-accent text-accent-ink' : 'text-muted hover:text-ink')}>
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

  if (!room) return <p className="p-10 text-center text-muted">Connecting to the room…</p>
  const f = room.state?.forecast
  const t = room.state?.t ?? Date.now()
  const status = f?.status ?? 'learning'
  const alarm = Boolean(room.episode?.incidentId) && msg?.kind === 'alarm' && silenced !== msg.id
  const c = room.sim?.controls
  const sim = room.kind === 'sim' && Boolean(c)

  if (alarm) {
    return (
      <main className="hatched min-h-dvh p-2.5">
        <div className="flex min-h-[calc(100dvh-20px)] flex-col items-center justify-center gap-6 rounded-[10px] bg-[#1a0707] px-6 py-10 text-center">
          <span className="grid h-20 w-20 place-items-center rounded-full bg-danger text-white">
            <BellRing size={40} className="pulse-soft" />
          </span>
          <h1 className="hindi text-[3.5rem] leading-none font-bold text-white">जागिए!</h1>
          <p className="hindi max-w-sm text-[1.5rem] leading-snug text-white">कमरे की हवा ख़तरनाक हो गई है। खिड़की और दरवाज़ा खोलिए, हीटर बंद कीजिए, बाहर निकलिए।</p>
          <p className="max-w-sm text-[0.875rem] text-white/70">Wake up. Open the window and door, switch the heater off, get out of the room.</p>
          <button onClick={ack} className="w-full max-w-sm rounded-card bg-white px-6 py-5 text-[#b91c1c] active:scale-[0.98]">
            <span className="hindi block text-[2rem] leading-tight font-bold">मैं जाग गया हूँ</span>
            <span className="micro">I am awake</span>
          </button>
          <p className="micro max-w-sm text-white/60">Exhaust fan on · family and a neighbour are being told until someone responds</p>
        </div>
      </main>
    )
  }

  return (
    <main className="night min-h-dvh bg-bg">
      <div className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4 pb-10">
        <header className="flex items-center justify-between gap-2">
          <Logo />
          <span className="micro tnum rounded-full border border-line px-2.5 py-1 text-ink" title={room.sim ? `simulated night at ${room.sim.speed}×` : 'room clock'}>
            {clockEn(t)}
          </span>
        </header>
        <div className="flex items-center justify-between gap-2">
          <LivePill room={room} />
          {!sound && (
            <button onClick={enableSound} className="micro inline-flex items-center gap-1.5 rounded-[4px] bg-accent px-3 py-1.5 text-accent-ink">
              <Volume2 size={13} /> Turn on voice
            </button>
          )}
        </div>

        <Card title={`${room.name} · tonight`} service="Lambda" bodyClass="p-5">
          {status === 'danger-soon' && f?.at ? (
            <div className="space-y-3">
              <p className="micro text-bad">ख़तरा · danger line at</p>
              <p className="tnum text-[4.5rem] leading-[0.9] font-semibold tracking-[-0.04em]">
                {clockEn(f.at).replace(/ (AM|PM)$/, '')}
                <span className="ml-2 text-2xl font-medium text-muted">{clockEn(f.at).slice(-2)}</span>
              </p>
              <p className="micro text-muted">
                in {duration(f.at - t).en} · likely {f.window ? `${clockEn(f.window[0])}–${clockEn(f.window[1])}` : ''} · estimate
              </p>
              <p className="hindi border-t border-line pt-3 text-[1.5rem] leading-snug text-ink">
                इस कमरे की हवा आज लगभग <span className="text-accent">{clockHi(f.at)}</span> तक ज़हरीली हो सकती है।
              </p>
            </div>
          ) : status === 'danger-now' ? (
            <p className="hindi text-[2rem] leading-snug font-semibold text-bad">हवा ख़तरनाक है। अभी खिड़की खोलिए।</p>
          ) : status === 'safe' || status === 'clear' ? (
            <div className="space-y-2">
              <StatusPill status={status} />
              <p className="hindi text-[2.25rem] leading-tight font-semibold text-ok">सुबह तक सुरक्षित</p>
              <p className="hindi text-[1.125rem] text-ink">आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए। चैन से सोइए।</p>
              <p className="text-[0.8125rem] text-muted">Safe till morning as things stand.</p>
            </div>
          ) : (
            <div className="space-y-2">
              <StatusPill status="learning" />
              <p className="hindi text-[1.75rem] leading-snug text-ink">कमरा कितनी तेज़ी से भर रहा है, यह देख रहे हैं।</p>
              <p className="text-[0.8125rem] text-muted">Learning how fast the room fills and breathes. The forecast arrives in a few minutes.</p>
            </div>
          )}
        </Card>

        {(status === 'danger-soon' || status === 'danger-now') && (
          <div className="space-y-2.5">
            <BigAction icon={<Wind size={22} />} hi="खिड़की थोड़ी खोल दीजिए" en="Open the window a little before you sleep" onClick={() => control({ window: 'crack' })} disabled={!sim} />
            <BigAction icon={<Heater size={22} />} hi="हीटर बंद करके बाहर रख दीजिए" en="Or switch the heater off and keep it outside" onClick={() => control({ heater: 'off' })} disabled={!sim} />
          </div>
        )}

        <Card title="Your room · live" service="IoT Core" source={room.kind === 'sim' ? 'SIM' : 'SENSOR'} bodyClass="p-0">
          <Room3D
            height={300}
            state={{ index: room.state?.index ?? 0, heater: c?.heater ?? room.heater, window: c?.window ?? 'unknown', fan: Boolean(c?.fan ?? room.state?.reading?.fan), hasFan: room.hasFan, sleepers: c?.sleepers, time: room.state?.t }}
          />
          <div className="flex items-baseline justify-between border-t border-line px-4 py-3">
            <span className="micro text-faint">Air now · 100 is the danger line</span>
            <NumberFlow value={Math.round(room.state?.index ?? 0)} className="tnum text-[1.75rem] font-semibold" />
          </div>
        </Card>

        {msg && (
          <Card title="Last voice message" service={['Polly', 'S3']}>
            <div className="flex items-start gap-3">
              <button onClick={() => play(msg.audioUrl)} disabled={!msg.audioUrl} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-accent-ink disabled:opacity-30" aria-label="Play">
                <Play size={16} fill="currentColor" />
              </button>
              <p className="hindi text-[1rem] leading-relaxed text-ink">{msg.hi}</p>
            </div>
          </Card>
        )}

        {sim && c && (
          <Card title="Demo controls · simulated room" bodyClass="space-y-3 p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="micro text-muted">Window</span>
              <Segmented value={c.window} onPick={(window) => control({ window })} options={[['closed', 'बंद'], ['crack', 'थोड़ी'], ['open', 'पूरी']]} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="micro text-muted">Heater</span>
              <Segmented value={c.heater} onPick={(heater) => control({ heater })} options={[['gas-heater', 'गैस'], ['angithi', 'अंगीठी'], ['off', 'बंद']]} />
            </div>
            <label className="flex items-center justify-between gap-3">
              <span className="micro text-muted">Exhaust fan fitted</span>
              <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={room.hasFan} onChange={(e) => control({ hasFan: e.target.checked })} />
            </label>
          </Card>
        )}
        <a href={`/family/${roomId}`} className="micro pt-2 text-center text-muted hover:text-ink">
          Family view →
        </a>
      </div>
    </main>
  )
}
