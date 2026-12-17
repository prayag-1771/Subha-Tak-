// The phone kept in the room: large Hindi status, the bedtime forecast, the voice, and the alarm.
import { useEffect, useRef, useState } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { get, post, usePoll, type RoomView } from '../api.ts'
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
    // do not replay something said long ago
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

  if (!room) return <div className="grid min-h-dvh place-items-center text-muted">Connecting to the room…</div>

  const f = room.state?.forecast
  const t = room.state?.t ?? Date.now()
  const alarm = (f?.status === 'danger-now' || msg?.alarm) && msg?.kind !== 'all-clear' && silenced !== msg?.id && Boolean(room.episode?.incidentId)
  const status = f?.status ?? 'learning'
  const meta = STATUS[status]
  const left = f?.at ? duration(f.at - t) : undefined

  return (
    <main className={`min-h-dvh ${alarm ? 'alarm-bg' : ''}`}>
      <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 px-4 py-5">
        <header className="flex items-center justify-between text-sm text-muted">
          <a href="/" className="font-semibold text-moon">
            Subah Tak
          </a>
          <span>
            {room.name} · {clockEn(t)}
            {room.sim && <span className="ml-1 text-xs">(demo clock {room.sim.speed}×)</span>}
          </span>
        </header>

        {!sound && (
          <button onClick={enableSound} className="hindi rounded-2xl border border-ember/60 bg-ember/10 px-4 py-3 text-left text-ember">
            🔊 आवाज़ चालू करने के लिए यहाँ टैप करें
            <span className="block text-xs text-ember/80">Tap once to turn on the voice and the alarm (browsers need a tap first)</span>
          </button>
        )}

        <section className="flex flex-1 flex-col justify-center gap-4 text-center">
          {alarm ? (
            <>
              <div className="text-6xl">⚠️</div>
              <h1 className="hindi text-4xl font-bold text-white">जागिए! हवा ख़तरनाक है</h1>
              <p className="hindi text-xl text-white/90">अभी खिड़की और दरवाज़ा खोलिए, हीटर बंद कीजिए और कमरे से बाहर निकलिए।</p>
              <p className="text-sm text-white/70">Wake up: open the window and door, switch off the heater, get out of the room.</p>
              <button onClick={ack} className="hindi mx-auto mt-2 rounded-2xl bg-white px-8 py-5 text-2xl font-bold text-danger shadow-lg active:scale-95">
                मैं जाग गया हूँ
                <span className="block text-sm font-medium">I am awake</span>
              </button>
            </>
          ) : status === 'danger-soon' && f?.at ? (
            <>
              <div className="text-5xl">🌙</div>
              <h1 className="hindi text-3xl leading-snug font-bold text-ember">
                आज रात लगभग {clockHi(f.at)} तक इस कमरे की हवा ज़हरीली हो सकती है
              </h1>
              {left && (
                <p className="hindi text-lg text-moon">
                  यानी अभी से {left.hi} बाद
                  <span className="block text-sm text-muted">
                    about {clockEn(f.at)}
                    {f.window && ` (likely between ${clockEn(f.window[0])} and ${clockEn(f.window[1])})`}, {left.en} from now · estimate
                  </span>
                </p>
              )}
              <div className="mx-auto mt-2 grid w-full max-w-sm gap-2 text-left">
                <div className="hindi rounded-xl bg-ink px-4 py-3 text-lg">🪟 सोने से पहले खिड़की थोड़ी खोल दीजिए</div>
                <div className="hindi rounded-xl bg-ink px-4 py-3 text-lg">🔥 या हीटर बंद करके कमरे से बाहर रख दीजिए</div>
              </div>
            </>
          ) : (
            <>
              <div className="text-5xl">{status === 'safe' || status === 'clear' ? '😴' : '🔍'}</div>
              <h1 className={`hindi text-3xl font-bold ${meta.tone}`}>
                {status === 'safe' ? 'आज रात कमरा सुरक्षित है' : status === 'clear' ? 'हवा साफ़ है' : 'कमरे की हवा को समझ रहे हैं…'}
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
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-moon">Smoke-Gas Index</span>
            <span className="text-muted">
              <b className="text-white">{Math.round(room.state?.index ?? 0)}</b> / 100 danger line · estimate
            </span>
          </div>
          <Meter value={room.state?.index ?? 0} />
          {msg && (
            <div className="flex items-start gap-3 pt-2">
              <button onClick={() => play(msg.audioUrl)} disabled={!msg.audioUrl} className="mt-0.5 rounded-full border border-line px-2.5 py-1 text-sm text-moon disabled:opacity-40" title="Play">
                ▶
              </button>
              <p className="hindi text-sm text-white/90">
                {msg.hi}
                <span className="block text-xs text-muted">
                  {msg.en}
                  {msg.by === 'bedrock' && ' · worded by Amazon Bedrock'}
                </span>
              </p>
            </div>
          )}
        </section>

        {room.kind === 'sim' && room.sim && (
          <section className="space-y-3 rounded-2xl border border-dashed border-line p-4 text-sm">
            <p className="text-xs tracking-wide text-muted uppercase">Demo controls: change the simulated room</p>
            <div className="space-y-1">
              <span className="hindi text-muted">खिड़की · Window</span>
              <Choice value={room.sim.controls.window} onPick={(window) => control({ window })} options={[['closed', 'बंद'], ['crack', 'थोड़ी खुली'], ['open', 'पूरी खुली']]} />
            </div>
            <div className="space-y-1">
              <span className="hindi text-muted">हीटर · Heater</span>
              <Choice value={room.sim.controls.heater} onPick={(heater) => control({ heater })} options={[['gas-heater', 'गैस हीटर'], ['angithi', 'अंगीठी'], ['off', 'बंद']]} />
            </div>
            <label className="flex items-center gap-2 text-muted">
              <input type="checkbox" checked={room.hasFan} onChange={(e) => control({ hasFan: e.target.checked })} />
              Room has an exhaust fan the box can switch on {room.sim.controls.fan && <b className="text-safe">· fan running</b>}
            </label>
          </section>
        )}
        <a href={`/family/${roomId}`} className="text-center text-sm text-muted underline">
          Family view →
        </a>
      </div>
    </main>
  )
}
