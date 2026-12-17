// Sample 3 · The bedside alarm clock. The forecast as the one object every bedroom already has: red
// seven-segment digits set to the time the air turns dangerous, an LED column for every hour of the night,
// and three real buttons.
import clsx from 'clsx'
import { BellRing, Play } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { post } from '../api.ts'
import { hourLabel, hourly, useDemo } from './shared.ts'

const SEGS: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcfgd', '-': 'g', ' ': '' }

function Digit({ ch, color, x }: { ch: string; color: string; x: number }) {
  const W = 60
  const H = 104
  const s = 11
  const g = 2
  const hz = (y: number) => {
    const [x1, x2] = [s / 2 + g, W - s / 2 - g]
    return `${x1},${y} ${x1 + s / 2},${y - s / 2} ${x2 - s / 2},${y - s / 2} ${x2},${y} ${x2 - s / 2},${y + s / 2} ${x1 + s / 2},${y + s / 2}`
  }
  const vt = (xx: number, y1: number, y2: number) => {
    const [a, b] = [y1 + g, y2 - g]
    return `${xx},${a} ${xx + s / 2},${a + s / 2} ${xx + s / 2},${b - s / 2} ${xx},${b} ${xx - s / 2},${b - s / 2} ${xx - s / 2},${a + s / 2}`
  }
  const shapes: Record<string, string> = {
    a: hz(s / 2),
    g: hz(H / 2),
    d: hz(H - s / 2),
    f: vt(s / 2, s / 2, H / 2),
    b: vt(W - s / 2, s / 2, H / 2),
    e: vt(s / 2, H / 2, H - s / 2),
    c: vt(W - s / 2, H / 2, H - s / 2),
  }
  const on = SEGS[ch] ?? ''
  return (
    <g transform={`translate(${x} 0) skewX(-7)`}>
      {Object.entries(shapes).map(([k, pts]) => (
        <polygon key={k} points={pts} fill={color} opacity={on.includes(k) ? 1 : 0.07} />
      ))}
    </g>
  )
}

function SevenSeg({ text, color, height }: { text: string; color: string; height: number }) {
  let x = 6
  const parts: ReactNode[] = []
  for (const ch of text) {
    if (ch === ':') {
      parts.push(
        <g key={x} fill={color}>
          <circle cx={x + 8} cy={34} r={6} />
          <circle cx={x + 2} cy={72} r={6} />
        </g>,
      )
      x += 22
    } else {
      parts.push(<Digit key={x} ch={ch} color={color} x={x} />)
      x += 74
    }
  }
  return (
    <svg viewBox={`0 0 ${x} 104`} style={{ height, filter: `drop-shadow(0 0 10px ${color}88)` }} aria-label={text}>
      {parts}
    </svg>
  )
}

const hhmm = (t: number) => {
  const s = clockEn(t) // "1:15 AM"
  const [hm] = s.split(' ')
  const [h, m] = hm.split(':')
  return `${h.padStart(2, '0')}:${m}`
}

function Button({ hi, en, onClick, tone = 'dark' }: { hi: string; en: string; onClick: () => void; tone?: 'dark' | 'red' }) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        'flex-1 rounded-[14px] px-3 py-3 text-center shadow-[0_6px_0_#000,inset_0_1px_0_rgba(255,255,255,0.12)] transition active:translate-y-[4px] active:shadow-[0_2px_0_#000,inset_0_1px_0_rgba(255,255,255,0.1)]',
        tone === 'red' ? 'bg-gradient-to-b from-[#c4242a] to-[#8f1418] text-white' : 'bg-gradient-to-b from-[#2b2b2e] to-[#19191b] text-[#e9e4da]',
      )}
    >
      <span className="hindi block text-[1rem] leading-tight">{hi}</span>
      <span className="font-mono text-[0.625rem] tracking-[0.18em] opacity-60">{en}</span>
    </button>
  )
}

export function ClockSample() {
  const { room, rows } = useDemo()
  const audio = useRef<HTMLAudioElement | null>(null)
  if (!room?.state) return <div className="grid min-h-dvh place-items-center bg-black text-[#555]">Waking the clock…</div>
  const f = room.state.forecast
  const t = room.state.t
  const hours = hourly(room, rows)
  const danger = f.status === 'danger-soon' || f.status === 'danger-now'
  const RED = '#ff3b2f'
  const GREEN = '#43e07a'
  const AMBER = '#ffb23f'
  const main = f.status === 'danger-soon' && f.at ? hhmm(f.at) : f.status === 'danger-now' ? hhmm(t) : '07:00'
  const color = danger ? RED : GREEN
  const control = (change: Record<string, unknown>) => post(`/rooms/${room.roomId}/controls`, change).catch(() => undefined)

  return (
    <main className="grid min-h-dvh place-items-center bg-[radial-gradient(60%_45%_at_50%_42%,#2a0807_0%,#050505_70%)] px-4 py-10">
      <div className="w-full max-w-2xl">
        <div className="rounded-[30px] border border-[#242424] bg-gradient-to-b from-[#1a1a1c] to-[#0c0c0d] p-4 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.06)] sm:p-6">
          <div className="rounded-[18px] bg-[#070303] p-5 shadow-[inset_0_0_40px_rgba(0,0,0,0.9)] sm:p-7">
            <div className="flex items-start justify-between">
              <p className="flex items-center gap-2 font-mono text-[0.75rem] tracking-[0.25em]" style={{ color }}>
                <BellRing size={15} className={danger ? 'pulse-soft' : ''} />
                {f.status === 'danger-soon' ? 'AIR ALARM' : f.status === 'danger-now' ? 'DANGER NOW' : 'SAFE TILL'}
              </p>
              <div className="text-right">
                <p className="font-mono text-[0.625rem] tracking-[0.25em] text-[#6b5a40]">NOW</p>
                <SevenSeg text={hhmm(t)} color={AMBER} height={26} />
              </div>
            </div>
            <div className="mt-3 flex items-end justify-center gap-3">
              <SevenSeg text={main} color={color} height={150} />
              <span className="mb-3 font-mono text-[1rem] tracking-[0.2em]" style={{ color }}>
                {(f.at ? clockEn(f.at) : '7:00 AM').slice(-2)}
              </span>
            </div>
            <p className="hindi mt-4 text-center text-[1.25rem] text-[#f1e7d8]">
              {f.status === 'danger-soon' && f.at ? `हवा लगभग ${clockHi(f.at)} तक ज़हरीली हो सकती है` : f.status === 'danger-now' ? 'जागिए! खिड़की खोलिए' : 'सुबह तक सुरक्षित'}
            </p>
            <p className="mt-1 text-center font-mono text-[0.6875rem] tracking-[0.15em] text-[#7a6d5c]">
              {f.window && f.status === 'danger-soon' ? `LIKELY ${clockEn(f.window[0])} – ${clockEn(f.window[1])} · ESTIMATE` : `AIR NOW ${Math.round(room.state.index)} / 100`}
            </p>

            <div className="mt-6 flex items-end justify-between gap-1.5 border-t border-[#1d1414] pt-4">
              {hours.map((h) => {
                const lit = Math.min(8, Math.round((h.value / 150) * 8))
                return (
                  <div key={h.t} className="flex flex-1 flex-col items-center gap-1">
                    <div className="flex w-full flex-col-reverse gap-[3px]">
                      {Array.from({ length: 8 }, (_, i) => {
                        const c = i >= 5 ? RED : i >= 3 ? AMBER : GREEN
                        const on = i < lit
                        return <span key={i} className="h-[7px] rounded-[2px]" style={{ background: c, opacity: on ? (h.when === 'past' ? 0.45 : 1) : 0.08, boxShadow: on && h.when !== 'past' ? `0 0 6px ${c}` : 'none' }} />
                      })}
                    </div>
                    <span className={clsx('font-mono text-[0.5625rem] tracking-wider', h.when === 'now' ? 'text-[#f1e7d8]' : 'text-[#5d5246]')}>{h.when === 'now' ? 'NOW' : hourLabel(h.t).replace(' ', '')}</span>
                  </div>
                )
              })}
            </div>
            <p className="mt-2 text-center font-mono text-[0.5625rem] tracking-[0.2em] text-[#4d4339]">EACH COLUMN IS ONE HOUR · TOP THREE LIGHTS ARE PAST THE DANGER LINE</p>
          </div>

          <div className="mt-5 flex gap-3">
            <Button hi="खिड़की खोलें" en="WINDOW" onClick={() => control({ window: 'crack' })} />
            <Button hi="हीटर बंद" en="HEATER OFF" onClick={() => control({ heater: 'off' })} />
            <Button hi="मैं जाग गया" en="AWAKE" tone="red" onClick={() => post(`/rooms/${room.roomId}/ack`, { by: 'room' }).catch(() => undefined)} />
          </div>
        </div>

        <div className="mt-5 flex items-center gap-3 rounded-[14px] border border-[#1f1a14] bg-[#0b0907] px-4 py-3">
          <button
            onClick={() => {
              if (!room.lastMessage?.audioUrl) return
              audio.current?.pause()
              audio.current = new Audio(room.lastMessage.audioUrl)
              void audio.current.play()
            }}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full"
            style={{ background: AMBER, color: '#1a1206' }}
            aria-label="Play the last voice message"
          >
            <Play size={15} fill="currentColor" />
          </button>
          <p className="hindi min-w-0 truncate text-[0.9375rem]" style={{ color: AMBER, textShadow: `0 0 8px ${AMBER}55` }}>
            {room.lastMessage?.hi ?? 'अभी कुछ नहीं कहा गया।'}
          </p>
        </div>
        <p className="mt-4 text-center font-mono text-[0.625rem] tracking-[0.2em] text-[#3f3830]">SUBAH TAK · FORECAST ON AWS · NOT A CERTIFIED CO ALARM</p>
      </div>
    </main>
  )
}
