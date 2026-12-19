// The phone kept in the room. Large and plain on purpose: the person reading it may be elderly and
// half asleep. Tonight's forecast, what to do about it, the voice, and the alarm. Once the voice is on, the
// screen stays awake and after a while goes to a dim night screen; it lights up again for a warning.
import clsx from 'clsx'
import { BatteryCharging, BatteryWarning, BellRing, Check, Download, Heater, MoonStar, Play, Siren, Smartphone, Volume2, Wind, WifiOff } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { O2_CUTOFF, clockEn, clockHi } from '../../../core/src/index.ts'
import { get, post, usePoll, type RoomView } from '../api.ts'
import { readRoom, type Now } from '../live.ts'
import { Gauge } from '../Gauge.tsx'
import { useBattery, useIdle, useInstall, useWakeLock } from '../phone.ts'
import { siren } from '../siren.ts'
import { LivePill, Logo } from '../TopBar.tsx'
import { isHi, t as tr } from '../lang.ts'

function duration(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(m / 60)
  return h ? tr(`${h} h ${m % 60} min`, `${h} घंटे ${m % 60} मिनट`) : tr(`${m} min`, `${m} मिनट`)
}

function BigAction({ icon, hi, en, onClick, disabled }: { icon: ReactNode; hi: string; en: string; onClick: () => void; disabled: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="panel flex w-full items-center gap-4 px-4 py-4 text-left transition enabled:hover:border-line-strong enabled:active:scale-[0.99] disabled:cursor-default">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[12px] bg-ink text-bg">{icon}</span>
      <span>
        <span className="hindi block text-[1.3125rem] leading-snug font-semibold">{hi}</span>
        {!isHi() && <span className="block text-[0.9375rem] text-muted">{en}</span>}
      </span>
    </button>
  )
}

function Segmented<T extends string>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="inline-flex gap-0.5 rounded-[10px] bg-surface-2 p-1">
      {options.map(([v, label]) => (
        <button key={v} type="button" onClick={() => onPick(v)} aria-pressed={value === v} className={clsx('hindi min-h-9 rounded-[7px] px-3.5 text-[0.9375rem]', value === v ? 'bg-ink text-bg' : 'text-muted hover:bg-surface-3')}>
          {label}
        </button>
      ))}
    </div>
  )
}

function Row({ icon, title, sub, ok, children }: { icon: ReactNode; title: string; sub: ReactNode; ok?: boolean; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className={clsx('grid h-9 w-9 shrink-0 place-items-center rounded-full', ok ? 'bg-good/15 text-good' : 'bg-surface-3 text-muted')}>{ok ? <Check size={17} /> : icon}</span>
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block text-[0.9375rem] font-semibold">{title}</span>
        <span className="block text-[0.8125rem] text-faint">{sub}</span>
      </span>
      {children}
    </div>
  )
}

/** Black, with dim type that drifts a few pixels each minute so an OLED screen does not burn in. */
function NightScreen({ room, n, onWake, charging }: { room: RoomView; n?: Now; onWake: () => void; charging?: boolean }) {
  const t = room.state?.t ?? Date.now()
  const status = n?.status ?? 'learning'
  const m = Math.floor(Date.now() / 60_000)
  const dx = ((m % 7) - 3) * 6
  const dy = ((Math.floor(m / 7) % 5) - 2) * 8
  const [line, color] =
    status === 'danger-soon' && n?.at
      ? [n.cause === 'oxygen' ? `${clockHi(n.at)} से ही ऑक्सीजन कम हो सकती है। खिड़की खोलिए।` : `लगभग ${clockHi(n.at)} तक हवा ख़तरनाक हो सकती है। खिड़की खोलिए।`, '#a85a2a']
      : status === 'safe' || status === 'clear'
        ? ['सुबह तक सुरक्षित', '#4f7d5e']
        : ['कमरे को समझ रहे हैं', '#6b6157']
  return (
    <button type="button" onClick={onWake} className="fixed inset-0 z-50 flex cursor-default flex-col items-center justify-center bg-black text-center select-none" aria-label={tr('Tap to wake the screen', 'छूकर स्क्रीन जगाइए')}>
      <span style={{ transform: `translate(${dx}px, ${dy}px)` }} className="block transition-transform duration-[2000ms]">
        <span className="tnum block text-[clamp(4.5rem,24vw,8rem)] leading-none font-normal tracking-tight" style={{ color: '#5c4f42' }}>
          {clockEn(t).replace(/ (AM|PM)$/, '')}
        </span>
        <span className="hindi mx-auto mt-5 block max-w-[18ch] text-[1.5rem] leading-snug font-medium text-balance" style={{ color }}>
          {line}
        </span>
        <span className="tnum mt-3 block text-[0.9375rem]" style={{ color: '#4a4038' }}>
          हवा {Math.round(room.state?.index ?? 0)} · ख़तरे की रेखा {room.sensitive ? 80 : 100}
          {n?.o2 && ` · ऑक्सीजन लगभग ${n.o2.now.toFixed(1)}%`}
        </span>
        {charging === false && (
          <span className="hindi mt-3 block text-[0.9375rem]" style={{ color: '#8a3a2e' }}>
            फ़ोन चार्जर में लगाइए
          </span>
        )}
      </span>
      <span className="hindi absolute bottom-[max(2rem,env(safe-area-inset-bottom))] text-[0.875rem]" style={{ color: '#3a332c' }}>
        {tr('छूकर स्क्रीन जगाइए · tap to wake', 'छूकर स्क्रीन जगाइए')}
      </span>
    </button>
  )
}

export function RoomPage({ roomId }: { roomId: string }) {
  const { data: room, error, refresh } = usePoll(() => get<RoomView>(`/rooms/${roomId}`), 2000, roomId)
  useEffect(() => {
    try {
      localStorage.setItem('subahtak-room', roomId)
    } catch {
      /* private mode */
    }
  }, [roomId])
  const [sound, setSound] = useState(false)
  const [silenced, setSilenced] = useState<string>()
  const [testing, setTesting] = useState(false)
  const played = useRef<string | undefined>(undefined)
  const audio = useRef<HTMLAudioElement | undefined>(undefined)
  const msg = room?.lastMessage
  const wake = useWakeLock(sound)
  const battery = useBattery()
  const app = useInstall()
  const n = readRoom(room)
  const status_ = n?.status
  const alarming = Boolean(room?.episode?.incidentId) && msg?.kind === 'alarm' && silenced !== msg.id
  const night = useIdle(90_000, sound && !alarming && status_ !== 'danger-now')

  const play = (url?: string) => {
    if (!url) return
    audio.current?.pause()
    audio.current = new Audio(url)
    void audio.current.play().catch(() => undefined)
  }
  useEffect(() => {
    if (!sound || !msg || played.current === msg.id) return
    played.current = msg.id
    night.wake()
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
  const test = () => {
    siren.unlock()
    siren.start()
    setTesting(true)
    setTimeout(() => {
      siren.stop()
      setTesting(false)
    }, 2500)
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
      <main className="grid min-h-dvh place-items-center px-6 text-center">
        {error && !navigator.onLine ? (
          <div className="max-w-[420px]">
            <WifiOff size={40} className="mx-auto text-muted" />
            <p className="hindi mt-4 text-[2rem] leading-tight font-bold">इंटरनेट नहीं है</p>
            <p className="mt-3 text-[1.0625rem] leading-relaxed text-muted">
              {tr(
                'This phone is offline. The box in the room still protects it on its own: it switches the fan on and shows the warning on its screen without the internet.',
                'यह फ़ोन ऑफ़लाइन है। कमरे का बॉक्स फिर भी अपने आप हिफ़ाज़त करता है: बिना इंटरनेट के वह पंखा चला देता है और अपनी स्क्रीन पर चेतावनी दिखाता है।',
              )}
            </p>
          </div>
        ) : (
          <p className="hindi text-[2rem] font-bold text-muted">कमरे से जुड़ रहे हैं…</p>
        )}
      </main>
    )
  const f = room.state?.forecast
  const t = room.state?.t ?? Date.now()
  const status = n?.status ?? 'learning'
  const oxy = n?.cause === 'oxygen'
  const o2 = n?.o2
  const alarm = alarming
  const line = room.sensitive ? 80 : 100
  const c = room.sim?.controls
  const sim = room.kind === 'sim' && Boolean(c)
  const index = room.state?.index ?? 0

  if (alarm) {
    return (
      <main className="alarm-flash flex min-h-dvh flex-col justify-between px-5 pt-8 pb-8 text-white">
        <div className="mx-auto w-full max-w-[520px] text-center">
          <BellRing size={52} className="pulse-soft mx-auto" />
          <h1 className="hindi mt-4 text-[clamp(5rem,24vw,8rem)] leading-[1.15] font-bold">जागिए!</h1>
          <p className="hindi mt-2 text-[1.625rem] leading-snug font-medium text-balance">{oxy ? 'कमरे में ऑक्सीजन कम हो सकती है।' : 'कमरे की हवा ख़तरनाक हो गई है।'} खिड़की और दरवाज़ा खोलिए, हीटर बंद कीजिए, बाहर निकलिए।</p>
          {!isHi() && (
            <p className="mt-4 text-[1.0625rem] text-white/85">Wake up. {oxy ? 'The oxygen in the room may be low.' : 'The air in the room has turned dangerous.'} Open the window and door, switch the heater off, get out of the room.</p>
          )}
        </div>
        <div className="mx-auto mt-10 w-full max-w-[520px]">
          <button type="button" onClick={ack} className="w-full rounded-[16px] bg-white px-6 py-6 text-[#8f1310] active:scale-[0.98]">
            <span className="hindi block text-[2.125rem] leading-tight font-bold">मैं जाग गया हूँ</span>
            {!isHi() && <span className="text-[1rem]">I am awake</span>}
          </button>
          <p className="mt-4 text-center text-[0.9375rem] text-white/85">
            {tr('The exhaust fan is on. The family and a neighbour are being told until someone responds.', 'एग्ज़ॉस्ट पंखा चालू है। जब तक कोई जवाब न दे, परिवार और एक पड़ोसी को बताया जा रहा है।')}
          </p>
        </div>
      </main>
    )
  }

  const glow = status === 'danger-soon' || status === 'danger-now' ? 'rgba(255,75,58,0.16)' : status === 'safe' || status === 'clear' ? 'rgba(124,201,220,0.12)' : 'rgba(255,138,61,0.1)'
  return (
    <main
      className="min-h-dvh"
      style={{
        background: `radial-gradient(120% 60% at 50% 0%, ${glow}, transparent 70%), var(--bg)`,
      }}
    >
      <div className="mx-auto flex min-h-dvh w-full max-w-[520px] flex-col px-5 pt-4 pb-10">
        <header className="flex items-center justify-between gap-3">
          <Logo />
          <LivePill room={room} />
        </header>

        <div className="mt-8">
          <p className="tnum mono text-ember" title={room.sim ? tr(`simulated night at ${room.sim.speed}×`, `${room.sim.speed}× पर चलती नकली रात`) : tr('room clock', 'कमरे की घड़ी')}>
            {room.name} · {clockEn(t)}
          </p>
          {status === 'danger-soon' && n?.at ? (
            <>
              <p className="tnum mt-2 text-[clamp(4.75rem,22vw,7rem)] leading-none font-extrabold tracking-tight">
                {clockEn(n.at).replace(/ (AM|PM)$/, '')}
                <span className="ml-2 text-[0.36em]">{clockEn(n.at).slice(-2)}</span>
              </p>
              <p className="hindi mt-3 text-[1.75rem] leading-snug font-semibold text-balance">{oxy ? `इस बंद कमरे में ${clockHi(n.at)} से ही ऑक्सीजन ख़तरनाक हद तक कम हो सकती है।` : `इस कमरे की हवा लगभग ${clockHi(n.at)} तक ज़हरीली हो सकती है।`}</p>
              <p className="tnum mt-2 text-[1rem] text-muted">
                {tr(`In ${duration(n.at - t)}`, `${duration(n.at - t)} में`)}
                {n.window && n.window[1] === undefined
                  ? tr(`, likely after ${clockEn(n.window[0])}`, `, शायद ${clockEn(n.window[0])} के बाद`)
                  : n.window && clockEn(n.window[0]) !== clockEn(n.window[1]!)
                    ? tr(`, likely ${clockEn(n.window[0])} to ${clockEn(n.window[1]!)}`, `, शायद ${clockEn(n.window[0])} से ${clockEn(n.window[1]!)} के बीच`)
                    : ''}
                {tr('. An estimate.', '। यह एक अनुमान है।')}
              </p>
            </>
          ) : status === 'danger-now' ? (
            <p className="hindi mt-2 text-[3.25rem] leading-[1.2] font-bold text-bad">{oxy ? 'ऑक्सीजन कम हो सकती है। अभी खिड़की खोलिए।' : 'हवा ख़तरनाक है। अभी खिड़की खोलिए।'}</p>
          ) : status === 'safe' || status === 'clear' ? (
            <>
              <p className="hindi mt-2 text-[clamp(3rem,14vw,4.25rem)] leading-[1.15] font-bold text-good">सुबह तक सुरक्षित</p>
              <p className="hindi mt-2 text-[1.375rem] leading-snug">आज रात यह कमरा सुबह तक सुरक्षित रहना चाहिए। चैन से सोइए।</p>
              {!isHi() && <p className="mt-2 text-[1rem] text-muted">Safe till morning, as things stand.</p>}
            </>
          ) : (
            <>
              <p className="hindi mt-2 text-[2.5rem] leading-[1.25] font-bold">कमरे को समझ रहे हैं।</p>
              <p className="mt-2 text-[1rem] text-muted">{tr('Learning how fast the room fills and breathes. The forecast arrives in a few minutes.', 'कमरा कितनी तेज़ी से भरता और साँस लेता है, यह सीख रहे हैं। अनुमान कुछ मिनटों में आएगा।')}</p>
            </>
          )}
        </div>

        <div className="mt-8 grid gap-3">
          {!sound && (
            <button type="button" onClick={enableSound} className="btn btn-main min-h-14 w-full text-[1.125rem]">
              <Volume2 size={20} /> <span className="hindi">आवाज़ चालू कीजिए</span> {!isHi() && <span className="font-normal opacity-70">Turn on the voice</span>}
            </button>
          )}
          {(status === 'danger-soon' || status === 'danger-now') && (
            <>
              <BigAction icon={<Wind size={22} />} hi="खिड़की थोड़ी खोल दीजिए" en="Open the window a little before you sleep" onClick={() => control({ window: 'crack' })} disabled={!sim} />
              <BigAction icon={<Heater size={22} />} hi="हीटर बंद करके बाहर रख दीजिए" en="Or switch the heater off and keep it outside" onClick={() => control({ heater: 'off' })} disabled={!sim} />
            </>
          )}
          <div className="panel flex items-center justify-between gap-4 px-5 py-3">
            <span className="text-[0.9375rem] leading-snug">
              <span className="hindi">हवा अभी</span> {!isHi() && <span className="text-muted">· air now</span>}
              <span className="block text-[0.8125rem] text-faint">
                {tr(`${line} is the danger line`, `ख़तरे की रेखा ${line}`)}
                {room.sensitive ? tr(': a baby or an elderly person sleeps here', ': यहाँ बच्चा या बुज़ुर्ग सोता है') : ''}
              </span>
            </span>
            <Gauge value={index} settle={f?.settle} line={line} bare className="w-[140px] shrink-0" />
          </div>
          {o2 && (
            <div className="panel flex items-center justify-between gap-4 px-5 py-3">
              <span className="text-[0.9375rem] leading-snug">
                <span className="hindi">ऑक्सीजन, अनुमान</span> {!isHi() && <span className="text-muted">· oxygen, estimated</span>}
                <span className="block text-[0.8125rem] text-faint">
                  {tr(`Danger at ${O2_CUTOFF}%. Outside air is 20.9%. No sensor measures it: worked out from the air and the heater.`, `${O2_CUTOFF}% पर ख़तरा। बाहर की हवा में 20.9%। कोई सेंसर इसे नहीं नापता: हवा और हीटर से निकाला गया।`)}
                </span>
              </span>
              <span className={clsx('tnum shrink-0 text-right text-[2.25rem] leading-none font-bold', o2.floor <= O2_CUTOFF ? 'text-bad' : o2.atHigh ? 'text-ember' : '')}>
                {o2.now.toFixed(1)}
                <span className="text-[0.5em]">%</span>
              </span>
            </div>
          )}
          {msg && (
            <div className="panel flex items-start gap-4 px-4 py-4">
              <button
                type="button"
                onClick={() => play(msg.audioUrl)}
                disabled={!msg.audioUrl}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-bg disabled:opacity-30"
                aria-label={tr('Play the last message', 'आख़िरी संदेश चलाइए')}
              >
                <Play size={17} fill="currentColor" className="translate-x-px" />
              </button>
              <p className="hindi text-[1.0625rem] leading-relaxed">{msg.hi}</p>
            </div>
          )}
          {sim && c && (
            <div className="panel grid gap-2.5 px-5 py-4">
              <p className="mono text-faint">{tr('Change the demo room', 'डेमो कमरा बदलिए')}</p>
              <div className="flex items-center justify-between gap-3">
                <span className="hindi text-[0.9375rem]">खिड़की</span>
                <Segmented
                  value={c.window}
                  onPick={(window) => control({ window })}
                  options={[
                    ['closed', 'बंद'],
                    ['crack', 'थोड़ी'],
                    ['open', 'पूरी'],
                  ]}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="hindi text-[0.9375rem]">हीटर</span>
                <Segmented
                  value={c.heater}
                  onPick={(heater) => control({ heater })}
                  options={[
                    ['gas-heater', 'गैस'],
                    ['angithi', 'अंगीठी'],
                    ['off', 'बंद'],
                  ]}
                />
              </div>
              <label className="flex items-center justify-between gap-3 pt-1 text-[0.9375rem]">
                {tr('Exhaust fan fitted', 'एग्ज़ॉस्ट पंखा लगा है')}
                <input type="checkbox" className="h-5 w-5 accent-[#ff8a3d]" checked={room.hasFan} onChange={(e) => control({ hasFan: e.target.checked })} />
              </label>
            </div>
          )}
          <div className="panel px-5 pt-3 pb-2">
            <p className="mono pb-1 text-faint">{tr('Leave this phone by the bed', 'यह फ़ोन बिस्तर के पास रखिए')}</p>
            <div className="divide-y divide-line">
              <Row
                icon={<Volume2 size={17} />}
                title={tr('The voice', 'आवाज़')}
                ok={sound}
                sub={sound ? tr('On. It speaks the warning in Hindi.', 'चालू। यह चेतावनी हिन्दी में बोलेगा।') : tr('Turn it on above, once, before sleeping.', 'सोने से पहले ऊपर से एक बार चालू कीजिए।')}
              />
              <Row
                icon={<Smartphone size={17} />}
                title={tr('The screen stays on', 'स्क्रीन चालू रहती है')}
                ok={wake.held}
                sub={
                  wake.held
                    ? tr('Yes, and it dims itself after a minute and a half.', 'हाँ, और डेढ़ मिनट बाद अपने आप धीमी हो जाती है।')
                    : !wake.supported
                      ? tr("This browser cannot keep it on: set the phone's screen timeout to the longest.", 'यह ब्राउज़र इसे चालू नहीं रख सकता: फ़ोन का स्क्रीन टाइमआउट सबसे लंबा कर दीजिए।')
                      : sound
                        ? tr('Waiting for the browser…', 'ब्राउज़र का इंतज़ार…')
                        : tr('Turns on with the voice.', 'आवाज़ के साथ चालू होगी।')
                }
              />
              <Row
                icon={battery && !battery.charging ? <BatteryWarning size={17} /> : <BatteryCharging size={17} />}
                title={tr('On the charger', 'चार्जर पर')}
                ok={battery?.charging}
                sub={
                  !battery
                    ? tr('Keep it plugged in all night.', 'रात भर चार्जर में लगा रहने दीजिए।')
                    : battery.charging
                      ? tr(`Charging · ${Math.round(battery.level * 100)}%`, `चार्ज हो रहा है · ${Math.round(battery.level * 100)}%`)
                      : tr(`Not charging · ${Math.round(battery.level * 100)}%. Plug it in: a dead phone cannot wake anyone.`, `चार्ज नहीं हो रहा · ${Math.round(battery.level * 100)}%। चार्जर लगाइए: बंद फ़ोन किसी को नहीं जगा सकता।`)
                }
              />
              <Row
                icon={<Download size={17} />}
                title={tr('On the home screen', 'होम स्क्रीन पर')}
                ok={app.installed}
                sub={
                  app.installed
                    ? tr('Opened as an app.', 'ऐप की तरह खुला है।')
                    : app.ios
                      ? tr('In Safari: Share, then Add to Home Screen.', 'Safari में: Share, फिर Add to Home Screen.')
                      : app.canPrompt
                        ? tr('One tap, then it opens like an app.', 'एक टैप, फिर यह ऐप की तरह खुलेगा।')
                        : tr('From the browser menu: Install app, or Add to Home screen.', 'ब्राउज़र के मेन्यू से: Install app या Add to Home screen.')
                }
              >
                {app.canPrompt && !app.installed && (
                  <button type="button" onClick={() => void app.install()} className="btn btn-line h-9 shrink-0 px-3 text-[0.875rem]">
                    {tr('Install', 'इंस्टॉल')}
                  </button>
                )}
              </Row>
            </div>
          </div>
          {sound && (
            <button type="button" onClick={night.sleep} className="btn btn-line w-full">
              <MoonStar size={16} /> <span className="hindi">स्क्रीन धीमी कीजिए</span> {!isHi() && <span className="font-normal opacity-70">Night screen</span>}
            </button>
          )}
          <button type="button" onClick={test} disabled={testing} className="btn btn-line w-full">
            <Siren size={16} /> {testing ? tr('Sounding…', 'बज रहा है…') : tr('Test the alarm sound', 'अलार्म की आवाज़ जाँचिए')}
          </button>
          <a href={`/family/${roomId}`} className="link mt-2 justify-self-center text-[0.9375rem] text-muted">
            {tr('What the family sees', 'परिवार को क्या दिखता है')}
          </a>
        </div>
      </div>
      {night.idle && <NightScreen room={room} n={n} onWake={night.wake} charging={battery?.charging} />}
    </main>
  )
}
