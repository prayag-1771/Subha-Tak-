// The phone kept in the room: tonight as a ring from bedtime to morning, the forecast in large Hindi,
// what to do about it, the voice, and the alarm.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { get, post, usePoll, type RoomView } from '../api.ts'
import { Bell, Fan, Flame, FlameOff, Play, Speaker, Window, WindowOpen } from '../icons.tsx'
import { NightRing, nightBounds } from '../NightRing.tsx'
import { siren } from '../siren.ts'
import { duration } from '../ui.tsx'

function Action({ icon, hi, en, onClick, disabled }: { icon: ReactNode; hi: string; en: string; onClick?: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="surface flex w-full items-center gap-4 px-4 py-3.5 text-left transition enabled:hover:bg-white/[0.07] enabled:active:scale-[0.99] disabled:cursor-default">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sunrise/15 text-sunrise">{icon}</span>
      <span className="min-w-0">
        <span className="hindi block text-[1.15rem] text-cream">{hi}</span>
        <span className="block text-xs text-muted">{en}</span>
      </span>
    </button>
  )
}

function Pill({ icon, label, on }: { icon: ReactNode; label: string; on?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${on ? 'bg-sunrise/15 text-sun' : 'bg-white/[0.05] text-muted'}`}>
      {icon}
      {label}
    </span>
  )
}

function Segmented<T extends string>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-full bg-white/[0.05] p-1">
      {options.map(([v, label]) => (
        <button key={v} onClick={() => onPick(v)} className={`hindi rounded-full px-3.5 py-1 text-sm transition ${value === v ? 'bg-cream text-night' : 'text-muted hover:text-cream'}`}>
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

  // speak each new message once; sound the siren while an alarm is current and not silenced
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
    if (msg && Date.now() - msg.at > 2 * 60_000) played.current = msg.id // never replay something said long ago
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

  if (!room) return <div className="sky grid min-h-dvh place-items-center text-muted">Connecting to the room…</div>

  const f = room.state?.forecast
  const t = room.state?.t ?? Date.now()
  const index = room.state?.index ?? 0
  const status = f?.status ?? 'learning'
  const alarm = Boolean(room.episode?.incidentId) && msg?.kind === 'alarm' && silenced !== msg.id
  const controls = room.sim?.controls
  const sim = room.kind === 'sim' && Boolean(controls)
  const [start, end] = nightBounds(t, room.sim?.nightStartedAt)
  const left = f?.at ? duration(f.at - t) : undefined
  const heaterOn = (controls?.heater ?? room.heater) !== 'off'
  const fanOn = Boolean(controls?.fan ?? room.state?.reading?.fan)

  if (alarm) {
    return (
      <main className="sky-danger grid min-h-dvh place-items-center px-6 py-10 text-center">
        <div className="flex max-w-md flex-col items-center gap-6">
          <div className="relative grid h-36 w-36 place-items-center">
            <span className="ring-out absolute inset-0 rounded-full border-2 border-danger" />
            <span className="ring-out absolute inset-0 rounded-full border-2 border-danger" style={{ animationDelay: '0.8s' }} />
            <span className="grid h-24 w-24 place-items-center rounded-full bg-danger text-white">
              <Bell width={44} height={44} />
            </span>
          </div>
          <h1 className="hindi text-6xl text-white">जागिए!</h1>
          <p className="hindi text-2xl leading-snug text-white">कमरे की हवा ख़तरनाक हो गई है। खिड़की और दरवाज़ा खोलिए, हीटर बंद कीजिए और बाहर निकलिए।</p>
          <p className="text-sm text-white/70">Wake up. The air has turned dangerous: open the window and door, switch the heater off, get out of the room.</p>
          <button onClick={ack} className="w-full rounded-2xl bg-white px-6 py-5 text-danger shadow-2xl active:scale-[0.98]">
            <span className="hindi block text-3xl">मैं जाग गया हूँ</span>
            <span className="text-sm font-medium">I am awake</span>
          </button>
          <p className="text-xs text-white/60">{fanOn ? 'The exhaust fan has been switched on. ' : ''}Family and a neighbour are being told until someone responds.</p>
        </div>
      </main>
    )
  }

  return (
    <main className="sky min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5 pt-5 pb-10">
        <header className="flex items-center justify-between gap-3">
          <a href="/" className="min-w-0">
            <span className="display text-xl text-cream">Subah Tak</span>
            <span className="block truncate text-xs text-muted">{room.name}</span>
          </a>
          <div className="flex shrink-0 items-center gap-2">
            {!sound && (
              <button onClick={enableSound} className="inline-flex items-center gap-1.5 rounded-full bg-sunrise px-3 py-1.5 text-sm font-medium text-night shadow-lg shadow-sunrise/20">
                <Speaker width={16} height={16} /> <span className="hindi">आवाज़ चालू करें</span>
              </button>
            )}
            <span className="tabular rounded-full bg-white/[0.06] px-3 py-1.5 text-sm text-cream" title={room.sim ? `simulated night at ${room.sim.speed}×` : 'room clock'}>
              {clockEn(t)}
            </span>
          </div>
        </header>

        <NightRing start={start} end={end} now={t} forecast={f} size={300}>
          {status === 'danger-soon' && f?.at ? (
            <>
              <span className="eyebrow" style={{ color: 'var(--color-danger)' }}>
                ख़तरा · Danger at
              </span>
              <span className="display tabular text-[3.4rem] leading-none text-cream">{clockEn(f.at).replace(/ (AM|PM)$/, '')}</span>
              <span className="mt-1 text-xs text-muted">
                {clockEn(f.at).slice(-2)} · in {left?.en}
              </span>
            </>
          ) : status === 'danger-now' ? (
            <>
              <span className="hindi text-4xl text-danger">अभी</span>
              <span className="text-xs text-muted">Danger now</span>
            </>
          ) : status === 'safe' || status === 'clear' ? (
            <>
              <span className="hindi text-[1.7rem] leading-tight text-safe">सुबह तक सुरक्षित</span>
              <span className="mt-1 text-xs text-muted">Safe till morning</span>
            </>
          ) : (
            <>
              <span className="flex gap-1.5 pb-2">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="breathe h-2 w-2 rounded-full bg-moon" style={{ animationDelay: `${i * 0.3}s` }} />
                ))}
              </span>
              <span className="hindi text-xl text-cream">कमरे को समझ रहे हैं</span>
              <span className="mt-1 text-xs text-muted">Learning the room</span>
            </>
          )}
        </NightRing>

        <section className="space-y-2 text-center">
          {status === 'danger-soon' && f?.at ? (
            <>
              <h1 className="hindi text-[1.6rem] leading-snug text-cream">
                इस कमरे की हवा आज लगभग <span className="text-sunrise">{clockHi(f.at)}</span> तक ज़हरीली हो सकती है
              </h1>
              <p className="text-sm text-muted">
                This room's air could turn poisonous by about {clockEn(f.at)}
                {f.window && <> · likely {clockEn(f.window[0])}–{clockEn(f.window[1])}</>} · estimate
              </p>
            </>
          ) : status === 'safe' || status === 'clear' ? (
            <>
              <h1 className="hindi text-[1.6rem] leading-snug text-cream">आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए</h1>
              <p className="text-sm text-muted">As things stand, the air stays below the danger line till morning. Sleep well.</p>
            </>
          ) : status === 'danger-now' ? (
            <h1 className="hindi text-[1.6rem] leading-snug text-danger">हवा ख़तरनाक है। खिड़की खोलिए।</h1>
          ) : (
            <>
              <h1 className="hindi text-[1.6rem] leading-snug text-cream">कमरा कितनी तेज़ी से भर रहा है, यह देख रहे हैं</h1>
              <p className="text-sm text-muted">Watching how fast the room fills and how fast it breathes. The forecast arrives in a few minutes.</p>
            </>
          )}
        </section>

        {(status === 'danger-soon' || status === 'danger-now') && (
          <section className="space-y-2.5">
            <Action icon={<WindowOpen width={22} height={22} />} hi="खिड़की थोड़ी खोल दीजिए" en="Open the window a little before you sleep" onClick={() => control({ window: 'crack' })} disabled={!sim} />
            <Action icon={<FlameOff width={22} height={22} />} hi="हीटर बंद करके बाहर रख दीजिए" en="Or switch the heater off and keep it outside" onClick={() => control({ heater: 'off' })} disabled={!sim} />
          </section>
        )}

        <div className="flex flex-wrap justify-center gap-2">
          <Pill icon={controls?.window && controls.window !== 'closed' ? <WindowOpen width={14} height={14} /> : <Window width={14} height={14} />} label={controls ? (controls.window === 'closed' ? 'Window shut' : controls.window === 'crack' ? 'Window a little open' : 'Window open') : 'Window unknown'} on={Boolean(controls && controls.window !== 'closed')} />
          <Pill icon={<Flame width={14} height={14} />} label={heaterOn ? ((controls?.heater ?? room.heater) === 'angithi' ? 'Angithi burning' : 'Gas heater on') : 'Heater off'} on={heaterOn} />
          {room.hasFan && <Pill icon={<Fan width={14} height={14} className={fanOn ? 'spin' : ''} />} label={fanOn ? 'Fan running' : 'Fan off'} on={fanOn} />}
        </div>

        <section className="surface space-y-4 p-5">
          <div className="pb-3">
            <div className="flex items-baseline justify-between">
              <span>
                <span className="eyebrow">Room air</span>
                <span className="ml-2 text-[11px] text-faint">Smoke-Gas Index · estimate</span>
              </span>
              <span className="tabular text-sm text-muted">
                <span className="display text-2xl text-cream">{Math.round(index)}</span> / 100
              </span>
            </div>
            <div className="relative mt-3 h-1.5 rounded-full bg-white/[0.08]">
              <div
                className={`h-full rounded-full transition-all duration-700 ${index >= 100 ? 'bg-danger' : index >= 60 ? 'bg-sunrise' : 'bg-safe'}`}
                style={{ width: `${Math.min(index, 150) / 1.5}%` }}
              />
              <span className="absolute -top-1 h-3.5 w-0.5 rounded bg-danger" style={{ left: '66.6%' }} />
              <span className="absolute top-3 -translate-x-1/2 text-[10px] whitespace-nowrap text-danger/80" style={{ left: '66.6%' }}>
                danger line
              </span>
            </div>
          </div>
          {msg && (
            <div className="flex items-start gap-3 border-t border-white/[0.06] pt-4">
              <button
                onClick={() => play(msg.audioUrl)}
                disabled={!msg.audioUrl}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-cream text-night disabled:opacity-30"
                aria-label="Play the last voice message"
              >
                <Play width={16} height={16} />
              </button>
              <div className="min-w-0">
                <span className="eyebrow">Last voice message{msg.by === 'bedrock' ? ' · worded by Amazon Bedrock' : ''}</span>
                <p className="hindi mt-1 text-[0.95rem] text-cream/90">{msg.hi}</p>
              </div>
            </div>
          )}
        </section>

        {sim && controls && (
          <details className="surface group p-5">
            <summary className="eyebrow cursor-pointer list-none">Demo controls · change the simulated room</summary>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">Window</span>
                <Segmented value={controls.window} onPick={(window) => control({ window })} options={[['closed', 'बंद'], ['crack', 'थोड़ी'], ['open', 'पूरी']]} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">Heater</span>
                <Segmented value={controls.heater} onPick={(heater) => control({ heater })} options={[['gas-heater', 'गैस'], ['angithi', 'अंगीठी'], ['off', 'बंद']]} />
              </div>
              <label className="flex items-center justify-between gap-3 text-muted">
                Room has an exhaust fan
                <input type="checkbox" className="h-4 w-4 accent-sunrise" checked={room.hasFan} onChange={(e) => control({ hasFan: e.target.checked })} />
              </label>
            </div>
          </details>
        )}

        <a href={`/family/${roomId}`} className="mt-auto text-center text-sm text-muted hover:text-cream">
          Family view →
        </a>
      </div>
    </main>
  )
}
