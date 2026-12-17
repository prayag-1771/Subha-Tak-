// The phone kept in the room: the live room, large Hindi status, the bedtime forecast, the voice and the alarm.
import { useEffect, useRef, useState } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { get, post, usePoll, type RoomView } from '../api.ts'
import { RoomScene } from '../RoomScene.tsx'
import { siren } from '../siren.ts'
import { Meter, STATUS, duration } from '../ui.tsx'

function Choice<T extends string>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onPick(v)}
          className={`hindi rounded-full border px-3 py-1 text-sm transition ${value === v ? 'border-moon bg-moon text-night' : 'border-line text-moon hover:border-moon/60'}`}
        >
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

  if (!room) return <div className="night-sky grid min-h-dvh place-items-center text-muted">Connecting to the room…</div>

  const f = room.state?.forecast
  const t = room.state?.t ?? Date.now()
  const index = room.state?.index ?? 0
  const alarm = Boolean(room.episode?.incidentId) && msg?.kind === 'alarm' && silenced !== msg.id
  const status = f?.status ?? 'learning'
  const meta = STATUS[status]
  const left = f?.at ? duration(f.at - t) : undefined
  const controls = room.sim?.controls
  const sim = room.kind === 'sim' && controls

  return (
    <main className={`min-h-dvh ${alarm ? 'alarm-bg' : 'night-sky'}`}>
      <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 px-4 py-4">
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted">
          <a href="/" className="font-semibold text-moon">
            Subah Tak <span className="hindi font-normal text-muted">· सुबह तक</span>
          </a>
          <span className="min-w-0 truncate">
            {room.name} · <b className="text-white">{clockEn(t)}</b>
            {room.sim && <span className="ml-1 text-xs">(demo, {room.sim.speed}×)</span>}
          </span>
        </header>

        {!sound && (
          <button onClick={enableSound} className="hindi w-full rounded-2xl border border-ember/60 bg-ember/10 px-4 py-3 text-left text-ember">
            🔊 आवाज़ चालू करने के लिए यहाँ टैप करें
            <span className="block text-xs text-ember/80">Tap once to turn on the voice and the alarm</span>
          </button>
        )}

        <RoomScene
          index={index}
          heater={controls?.heater ?? room.heater}
          window={controls?.window ?? 'unknown'}
          fan={Boolean(controls?.fan ?? room.state?.reading?.fan)}
          hasFan={room.hasFan}
          sleepers={controls?.sleepers}
          className="rounded-2xl shadow-2xl shadow-black/40"
        />

        <section className="flex flex-1 flex-col justify-center gap-3 text-center">
          {alarm ? (
            <>
              <h1 className="hindi text-4xl font-bold text-white">जागिए! हवा ख़तरनाक है</h1>
              <p className="hindi text-xl text-white/90">अभी खिड़की और दरवाज़ा खोलिए, हीटर बंद कीजिए और कमरे से बाहर निकलिए।</p>
              <p className="text-sm text-white/70">Wake up: open the window and door, switch off the heater, get out of the room.</p>
              <button onClick={ack} className="hindi mx-auto mt-1 rounded-2xl bg-white px-8 py-4 text-2xl font-bold text-danger shadow-lg active:scale-95">
                मैं जाग गया हूँ
                <span className="block text-sm font-medium">I am awake</span>
              </button>
            </>
          ) : status === 'danger-soon' && f?.at ? (
            <>
              <h1 className="hindi text-[1.7rem] leading-snug font-bold text-ember">इस कमरे की हवा आज लगभग {clockHi(f.at)} तक ज़हरीली हो सकती है</h1>
              {left && (
                <p className="hindi text-lg text-moon">
                  यानी अभी से {left.hi} बाद
                  <span className="block text-xs text-muted">
                    about {clockEn(f.at)}
                    {f.window && ` · likely ${clockEn(f.window[0])}–${clockEn(f.window[1])}`} · estimate
                  </span>
                </p>
              )}
              <div className="mx-auto mt-1 grid w-full gap-2 text-left">
                <button
                  disabled={!sim}
                  onClick={() => control({ window: 'crack' })}
                  className="hindi rounded-xl bg-ink px-4 py-3 text-lg text-white ring-1 ring-line enabled:hover:ring-moon disabled:cursor-default"
                >
                  🪟 सोने से पहले खिड़की थोड़ी खोल दीजिए
                </button>
                <button
                  disabled={!sim}
                  onClick={() => control({ heater: 'off' })}
                  className="hindi rounded-xl bg-ink px-4 py-3 text-lg text-white ring-1 ring-line enabled:hover:ring-moon disabled:cursor-default"
                >
                  🔥 या हीटर बंद करके कमरे से बाहर रख दीजिए
                </button>
              </div>
            </>
          ) : (
            <>
              <h1 className={`hindi text-3xl font-bold ${meta.tone}`}>
                {status === 'safe' ? 'आज रात कमरा सुरक्षित है 🌙' : status === 'clear' ? 'हवा साफ़ है' : 'कमरे की हवा को समझ रहे हैं…'}
              </h1>
              <p className="text-sm text-muted">
                {status === 'safe'
                  ? 'Safe tonight as things stand. Sleep well.'
                  : status === 'clear'
                    ? 'Nothing is building up.'
                    : 'Watching how fast the room fills and how fast it breathes. The forecast comes in a few minutes.'}
              </p>
            </>
          )}
        </section>

        <section className="space-y-2 rounded-2xl border border-line bg-panel/80 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="text-moon">Smoke-Gas Index</span>
            <span className="text-muted">
              <b className="text-white">{Math.round(index)}</b> / 100 danger line · estimate
            </span>
          </div>
          <Meter value={index} />
          {msg && (
            <div className="flex items-start gap-3 pt-2">
              <button onClick={() => play(msg.audioUrl)} disabled={!msg.audioUrl} className="mt-0.5 shrink-0 rounded-full border border-line px-2.5 py-1 text-sm text-moon disabled:opacity-40" title="Play">
                ▶
              </button>
              <p className="hindi min-w-0 text-sm text-white/90">
                <span className="block text-[11px] tracking-wide text-muted uppercase">Last voice message</span>
                {msg.hi}
                <span className="block text-xs text-muted">
                  {msg.en}
                  {msg.by === 'bedrock' && ' · worded by Amazon Bedrock'}
                </span>
              </p>
            </div>
          )}
        </section>

        {sim && (
          <details className="rounded-2xl border border-dashed border-line p-4 text-sm">
            <summary className="cursor-pointer text-xs tracking-wide text-muted uppercase">Demo controls: change the simulated room</summary>
            <div className="mt-3 space-y-3">
              <div className="space-y-1">
                <span className="hindi text-muted">खिड़की · Window</span>
                <Choice value={controls.window} onPick={(window) => control({ window })} options={[['closed', 'बंद'], ['crack', 'थोड़ी खुली'], ['open', 'पूरी खुली']]} />
              </div>
              <div className="space-y-1">
                <span className="hindi text-muted">हीटर · Heater</span>
                <Choice value={controls.heater} onPick={(heater) => control({ heater })} options={[['gas-heater', 'गैस हीटर'], ['angithi', 'अंगीठी'], ['off', 'बंद']]} />
              </div>
              <label className="flex items-center gap-2 text-muted">
                <input type="checkbox" checked={room.hasFan} onChange={(e) => control({ hasFan: e.target.checked })} />
                Room has an exhaust fan the box can switch on
              </label>
            </div>
          </details>
        )}
        <a href={`/family/${roomId}`} className="pb-2 text-center text-sm text-muted underline">
          Family view →
        </a>
      </div>
    </main>
  )
}
