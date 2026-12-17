// Sample 1 · Night Weather. "A weather forecast for your bedroom", taken literally: the room's night
// laid out the way everyone already reads a weather app.
import clsx from 'clsx'
import { AlertTriangle, Cloud, CloudFog, Fan, MapPin, Moon, Play, Users, Wind } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { hourLabel, hourly, levelOf, LEVEL_TEXT, useDemo, type Level } from './shared.ts'

const ICON: Record<Level, ReactNode> = {
  clear: <Moon size={22} strokeWidth={1.6} />,
  stuffy: <Cloud size={22} strokeWidth={1.6} />,
  heavy: <CloudFog size={22} strokeWidth={1.6} />,
  danger: <AlertTriangle size={22} strokeWidth={1.8} />,
}

const SKY: Record<string, string> = {
  safe: 'linear-gradient(180deg,#0b1d3a 0%,#163663 55%,#2a5590 100%)',
  clear: 'linear-gradient(180deg,#0b1d3a 0%,#163663 55%,#2a5590 100%)',
  learning: 'linear-gradient(180deg,#101c36 0%,#1d3055 100%)',
  'danger-soon': 'linear-gradient(180deg,#151027 0%,#3b1d3d 45%,#8a3b35 100%)',
  'danger-now': 'linear-gradient(180deg,#22070c 0%,#5a1019 55%,#a11d22 100%)',
}

function Tile({ label, icon, value, children }: { label: string; icon: ReactNode; value: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-[22px] bg-white/[0.09] p-4 ring-1 ring-white/10 backdrop-blur-md">
      <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-white/55 uppercase">
        {icon}
        {label}
      </p>
      <p className="mt-2 text-[1.9rem] leading-none font-light text-white">{value}</p>
      <p className="mt-2 text-[0.8125rem] leading-snug text-white/75">{children}</p>
    </div>
  )
}

export function WeatherSample() {
  const { room, rows } = useDemo()
  const audio = useRef<HTMLAudioElement | null>(null)
  if (!room?.state) return <div className="grid min-h-dvh place-items-center bg-[#0b1d3a] text-white/70">Loading tonight…</div>
  const f = room.state.forecast
  const t = room.state.t
  const hours = hourly(room, rows)
  const peak = Math.max(...hours.map((h) => h.value))
  const fan = Boolean(room.sim?.controls.fan ?? room.state.reading.fan)
  const window = room.sim?.controls.window ?? 'closed'
  const summary =
    f.status === 'danger-soon' && f.at
      ? `Smoke and gas build up all evening and cross the danger line around ${clockEn(f.at)}. A window a little open keeps the night safe.`
      : f.status === 'danger-now'
        ? 'The air is above the danger line now. The alarm is sounding and the family is being told.'
        : f.status === 'safe' || f.status === 'clear'
          ? 'The air stays below the danger line through the night. Sleep well.'
          : 'Watching how fast the room fills. The forecast arrives in a few minutes.'

  return (
    <main className="min-h-dvh text-white transition-[background] duration-1000" style={{ background: SKY[f.status] }}>
      <div className="mx-auto max-w-3xl px-5 pt-10 pb-16">
        <header className="text-center">
          <p className="flex items-center justify-center gap-1.5 text-[0.9375rem] text-white/85">
            <MapPin size={15} /> {room.person}'s room
          </p>
          <p className="mt-0.5 text-[0.8125rem] text-white/55">
            {room.heater === 'angithi' ? 'Coal angithi' : 'LPG heater'} · window {window === 'closed' ? 'shut' : 'open'} · {clockEn(t)}
          </p>
          {f.status === 'danger-soon' && f.at ? (
            <>
              <p className="mt-4 text-[6.5rem] leading-none font-extralight tracking-[-0.05em] sm:text-[8rem]">
                {clockEn(f.at).replace(/ (AM|PM)$/, '')}
                <span className="ml-1 align-top text-[2rem] font-light text-white/70">{clockEn(f.at).slice(-2)}</span>
              </p>
              <p className="text-xl text-white/90">Air turns poisonous</p>
              <p className="hindi mt-1 text-[1.0625rem] text-white/75">हवा लगभग {clockHi(f.at)} तक ज़हरीली</p>
            </>
          ) : (
            <>
              <p className="mt-4 text-[6rem] leading-none font-extralight tracking-[-0.05em] sm:text-[7.5rem]">{f.status === 'danger-now' ? 'Now' : f.status === 'learning' ? '…' : 'Safe'}</p>
              <p className="text-xl text-white/90">{f.status === 'danger-now' ? 'Air is dangerous' : f.status === 'learning' ? 'Learning the room' : 'till morning'}</p>
              <p className="hindi mt-1 text-[1.0625rem] text-white/75">{f.status === 'danger-now' ? 'जागिए, खिड़की खोलिए' : f.status === 'learning' ? 'कमरे को समझ रहे हैं' : 'सुबह तक सुरक्षित'}</p>
            </>
          )}
          <p className="mt-2 text-[0.9375rem] text-white/80">
            Now {Math.round(room.state.index)} · Peak {Math.round(peak)} · Line 100
          </p>
        </header>

        <section className="mt-8 rounded-[22px] bg-white/[0.09] ring-1 ring-white/10 backdrop-blur-md">
          <p className="border-b border-white/10 px-4 py-3 text-[0.875rem] leading-snug text-white/85">{summary}</p>
          <div className="flex gap-1 overflow-x-auto px-2 py-3">
            {hours.map((h) => (
              <div key={h.t} className={clsx('flex min-w-[64px] flex-1 flex-col items-center gap-2 rounded-2xl py-2', h.when === 'now' && 'bg-white/10')}>
                <span className="text-[0.8125rem] font-medium text-white/80">{h.when === 'now' ? 'Now' : hourLabel(h.t)}</span>
                <span className={clsx(h.level === 'danger' ? 'text-[#ff8a7a]' : h.level === 'heavy' ? 'text-[#ffc56b]' : h.level === 'stuffy' ? 'text-white/80' : 'text-[#bcd2ff]')}>{ICON[h.level]}</span>
                <span className={clsx('text-[1.0625rem]', h.when === 'past' ? 'text-white/55' : 'text-white')}>{Math.round(h.value)}</span>
              </div>
            ))}
          </div>
          <p className="border-t border-white/10 px-4 py-2 text-[11px] text-white/50">Past hours measured by the room box · future hours forecast on AWS Lambda · 100 is the danger line</p>
        </section>

        <section className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Tile label="Room breathes" icon={<Wind size={13} />} value={f.airChangesPerHour ? `${f.airChangesPerHour.toFixed(2)}/h` : '—'}>
            {f.airChangesPerHour && f.airChangesPerHour < 0.6 ? `Nearly sealed. Fresh air takes about ${Math.round(1 / f.airChangesPerHour)} h to swap in.` : 'Fresh air is getting in.'}
          </Tile>
          <Tile label="Heading to" icon={<CloudFog size={13} />} value={f.settle !== undefined ? Math.round(f.settle) : '—'}>
            {f.settle !== undefined && f.settle >= 100 ? 'Above the line if nothing changes in the room.' : 'Settles below the danger line.'}
          </Tile>
          <Tile label="Fresh air needed" icon={<Wind size={13} />} value={f.freshAirNeeded ? `${f.freshAirNeeded.toFixed(1)}×` : 'Enough'}>
            {f.freshAirNeeded ? 'A window a little open is about that much.' : 'The room breathes enough tonight.'}
          </Tile>
          <Tile label="Exhaust fan" icon={<Fan size={13} className={fan ? 'spin' : ''} />} value={fan ? 'On' : 'Off'}>
            {fan ? 'Switched on by the alert chain.' : 'Switches on by itself at the line.'}
          </Tile>
          <Tile label="Who gets told" icon={<Users size={13} />} value={room.contacts.length || '—'}>
            The room first, then family, then a neighbour, on Telegram.
          </Tile>
          <div className="col-span-2 rounded-[22px] bg-white/[0.09] p-4 ring-1 ring-white/10 backdrop-blur-md sm:col-span-1">
            <p className="text-[11px] font-medium tracking-wide text-white/55 uppercase">Last voice message</p>
            <div className="mt-2 flex items-start gap-3">
              <button
                onClick={() => {
                  if (!room.lastMessage?.audioUrl) return
                  audio.current?.pause()
                  audio.current = new Audio(room.lastMessage.audioUrl)
                  void audio.current.play()
                }}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-[#1d2b4f]"
                aria-label="Play"
              >
                <Play size={15} fill="currentColor" />
              </button>
              <p className="hindi line-clamp-3 text-[0.875rem] text-white/85">{room.lastMessage?.hi ?? 'अभी कुछ नहीं कहा गया।'}</p>
            </div>
          </div>
        </section>
        <p className="mt-6 text-center text-[11px] text-white/45">
          Level now: {LEVEL_TEXT[levelOf(room.state.index)].en} · Smoke-Gas Index is an estimate from low-cost sensors, not a CO reading
        </p>
      </div>
    </main>
  )
}
