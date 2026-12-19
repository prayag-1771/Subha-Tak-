// The box on the wall: what it is made of, how it is wired, what its screen says, how it talks to AWS, and what it
// does by itself when the internet is down. Every detail here is from firmware/subah_tak_box and bridge/bridge.mjs.
import { ArrowRight, Cable, Cpu, Fan, Gauge as GaugeIcon, ShieldCheck, Thermometer, Wifi, WifiOff, Wind } from 'lucide-react'
import { Foot, PageHead, Panel, Tag } from '../kit.tsx'
import { Lcd, lcdLines } from '../Lcd.tsx'
import { readRoom, useRoom } from '../live.ts'
import { Header } from '../TopBar.tsx'

const PARTS: [typeof Cpu, string, string, string][] = [
  [Cpu, 'Arduino Mega 2560', 'Reads every sensor every 2 seconds, keeps the room’s clean-air baseline and its own danger line, drives the screen and the fan relay.', 'USB to the bridge'],
  [Wind, 'PMS7003', 'Laser dust sensor: PM1, PM2.5 and PM10. Coal and wood smoke show up here first.', 'TX → D11, RX ← D12'],
  [GaugeIcon, 'MQ-2', 'Combustible gas: LPG and smoke. Read from its analog output, compared with clean air.', 'AO → A0'],
  [GaugeIcon, 'MQ-135', 'Combustion gases and stale air, including the CO₂ people breathe out.', 'AO → A1'],
  [Thermometer, 'DHT11', 'Temperature and humidity. Shown for comfort; not part of the index.', 'D8'],
  [Fan, 'Relay + exhaust fan', 'Active-low relay on the exhaust fan. The cloud switches it, and so does the box itself.', 'D26'],
  [Cable, '16×2 LCD', 'What the room sees on the wall: PM2.5, the fan, and one line in Hinglish.', 'RS, EN, D4–D7 = 2, 3, 4, 5, 6, 7'],
  [ShieldCheck, 'Ozone relays', 'Part of the old kit. Held off in firmware: Subah Tak never runs an ozone generator.', 'D53, D51 held OFF'],
]

const SCREEN: [string, string, string][] = [
  ['Garam ho raha...', 'Warming up', 'The MQ sensors need two minutes to heat, then 30 readings set the clean-air baseline.'],
  ['KHIDKI KHOLIYE', 'Open the window', 'After the bedtime warning.'],
  ['AAJ RAAT SAFE', 'Safe tonight', 'When the forecast settles under the line.'],
  ['UTHIYE! KHATRA', 'Wake up! Danger', 'The cloud’s alarm.'],
  ['KHATRA! KHIDKI!', 'Danger! Window!', 'The box’s own line crossed, with or without the internet.'],
  ['HAWA SAAF HAI', 'The air is clean', 'After the all-clear.'],
]

const SETUP: [string, string][] = [
  ['Flash the box', 'Open firmware/subah_tak_box in the Arduino IDE, move the MQ jumpers from DO to AO, upload to the Mega.'],
  ['Give it a certificate', 'AWS IoT Core issues the box an X.509 certificate; it can only publish its own telemetry and hear its own commands.'],
  ['Run the bridge', 'cd bridge && npm install && node bridge.mjs --port COM5. Each line from the box goes to subahtak/<room>/telemetry over MQTT and TLS.'],
  ['Let it learn clean air', 'Two minutes of warm-up, then 30 readings in fresh air become this box’s baseline. Cheap sensors drift; their own baseline keeps them honest.'],
  ['Let it learn the room', 'On the first nights the cloud fits how fast this room breathes. After that the bedtime forecast narrows from about three hours to about one.'],
  ['Link the family', 'Family and a neighbour open the Telegram bot with the room’s code. That is the whole setup on their side.'],
]

/** The box as it hangs on the wall, each part labelled where it sits. The screen and the fan follow the live room. */
function BoxDrawing({ lines, fan }: { lines: [string, string]; fan: boolean }) {
  const mesh = (cx: number, cy: number) => (
    <g>
      <circle cx={cx} cy={cy} r="25" fill="#2f6fb5" />
      <circle cx={cx} cy={cy} r="19" fill="url(#steel)" stroke="#5d6670" strokeWidth="1.5" />
      {[-12, -6, 0, 6, 12].map((d) => (
        <g key={d} stroke="#4a525b" strokeWidth="1">
          <line x1={cx + d} y1={cy - Math.sqrt(19 ** 2 - d ** 2)} x2={cx + d} y2={cy + Math.sqrt(19 ** 2 - d ** 2)} />
          <line y1={cy + d} x1={cx - Math.sqrt(19 ** 2 - d ** 2)} y2={cy + d} x2={cx + Math.sqrt(19 ** 2 - d ** 2)} />
        </g>
      ))}
      <ellipse cx={cx - 6} cy={cy - 8} rx="7" ry="4" fill="#fff" opacity="0.18" />
    </g>
  )
  const label = (x: number, y: number, a: string, b: string, anchor: 'start' | 'middle' | 'end' = 'middle') => (
    <g fontFamily="JetBrains Mono, monospace" textAnchor={anchor}>
      <text x={x} y={y} fontSize="11.5" fill="var(--text)">
        {a}
      </text>
      <text x={x} y={y + 14} fontSize="10" fill="var(--faint)">
        {b}
      </text>
    </g>
  )
  return (
    <svg viewBox="0 0 540 360" className="w-full" role="img" aria-label="The Subah Tak box: a screen, three air sensors, a temperature sensor and the exhaust fan on a relay">
      <defs>
        <linearGradient id="shell" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#34302b" />
          <stop offset="1" stopColor="#1e1c19" />
        </linearGradient>
        <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c9cdd2" />
          <stop offset="1" stopColor="#7d848c" />
        </linearGradient>
      </defs>
      {/* shadow on the wall, then the case */}
      <rect x="30" y="30" width="330" height="252" rx="18" fill="#000" opacity="0.35" />
      <rect x="20" y="18" width="330" height="252" rx="18" fill="url(#shell)" stroke="var(--border-strong)" />
      <rect x="21" y="19" width="328" height="3" rx="1.5" fill="#fff" opacity="0.08" />
      {/* the 16x2 screen */}
      <rect x="42" y="40" width="286" height="76" rx="8" fill="#0b0a09" />
      <rect x="52" y="49" width="266" height="58" rx="3" fill="var(--lcd-bg)" />
      <g fontFamily="JetBrains Mono, monospace" fontSize="17" fill="var(--lcd-on)" fontWeight="500" letterSpacing="2.2">
        <text x="62" y="73">{lines[0].padEnd(16).slice(0, 16)}</text>
        <text x="62" y="97">{lines[1].padEnd(16).slice(0, 16)}</text>
      </g>
      {/* sensors */}
      {mesh(80, 168)}
      {mesh(150, 168)}
      <rect x="196" y="146" width="30" height="42" rx="4" fill="#3d86d9" />
      {[0, 1, 2, 3, 4].map((k) => (
        <rect key={k} x="201" y={151 + k * 7} width="20" height="3.5" rx="1" fill="#1f4f87" />
      ))}
      <rect x="244" y="140" width="84" height="58" rx="5" fill="url(#steel)" stroke="#5d6670" />
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <rect key={k} x={254 + k * 11} y="150" width="5" height="26" rx="2" fill="#4a525b" />
      ))}
      <rect x="250" y="184" width="72" height="8" rx="2" fill="#5d6670" opacity="0.6" />
      {label(80, 218, 'MQ-2', 'LPG')}
      {label(150, 218, 'MQ-135', 'gases')}
      {label(211, 218, 'DHT11', '°C %')}
      {label(286, 218, 'PMS7003', 'smoke')}
      <text x="185" y="258" textAnchor="middle" fontSize="10" fill="var(--faint)" fontFamily="JetBrains Mono, monospace">
        ARDUINO MEGA INSIDE · 16×2 LCD
      </text>
      {/* wire to the relay and the fan */}
      <path d="M350 110 C 380 110, 385 92, 404 92" fill="none" stroke="#c0392b" strokeWidth="2.5" />
      <path d="M350 118 C 384 118, 388 100, 404 100" fill="none" stroke="#222" strokeWidth="2.5" />
      <rect x="400" y="30" width="124" height="124" rx="14" fill="url(#shell)" stroke="var(--border-strong)" />
      <circle cx="462" cy="92" r="50" fill="#0d0c0b" />
      <g className={fan ? 'animate-spin' : undefined} style={{ transformBox: 'fill-box', transformOrigin: 'center', animationDuration: '0.9s' }}>
        <circle cx="462" cy="92" r="46" fill="none" />
        {[0, 120, 240].map((a) => (
          <path key={a} d="M462 92 C 470 70, 492 62, 500 74 C 492 86, 476 92, 462 92 Z" fill={fan ? 'var(--ok)' : '#4a453e'} transform={`rotate(${a} 462 92)`} />
        ))}
      </g>
      <circle cx="462" cy="92" r="8" fill="#2b2824" stroke="#4a453e" />
      {label(462, 176, fan ? 'Exhaust fan · ON' : 'Exhaust fan · off', 'relay on D26')}
      {/* USB to the bridge */}
      <path d="M185 270 C 185 306, 250 306, 300 318" fill="none" stroke="#3a3631" strokeWidth="5" strokeLinecap="round" />
      <rect x="298" y="308" width="26" height="18" rx="3" fill="#5d6670" />
      {label(334, 314, 'USB → bridge → AWS IoT Core', 'MQTT, TLS, X.509', 'start')}
    </svg>
  )
}

export function BoxPage() {
  const { room } = useRoom('demo', 30)
  const n = readRoom(room)
  const r = room?.state?.reading
  return (
    <div className="min-h-dvh">
      <Header room={room} />
      <PageHead
        crumb="The box"
        title="A box on the wall that learns the room"
        hi="दीवार पर एक डिब्बा, जो कमरे को समझता है"
        right={
          <div className="w-full lg:w-[560px]">
            <BoxDrawing lines={lcdLines(r?.pm25, Boolean(n?.fan), room?.lastMessage?.kind, n?.status === 'danger-now' && !room?.episode?.incidentId)} fan={Boolean(n?.fan)} />
          </div>
        }
      >
        The same sensor kit as our earlier project, BreatheIQ, with new firmware. No new hardware: an Arduino Mega, three air sensors, a screen and a relay for the exhaust fan.
      </PageHead>
      <main className="wrap grid gap-4 pb-4">
        <section className="grid gap-4 lg:grid-cols-12">
          <Panel label="The demo room’s screen, right now" right={<Tag tone="ok">Live</Tag>} className="lg:col-span-5">
            <Lcd lines={lcdLines(r?.pm25, Boolean(n?.fan), room?.lastMessage?.kind, n?.status === 'danger-now' && !room?.episode?.incidentId)} />
            <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted">The second line is whatever the cloud last told the room, or the box’s own warning if its danger line is crossed.</p>
            <pre className="mt-4 overflow-x-auto rounded-[12px] bg-surface-2 p-4 font-mono text-[0.8125rem] leading-relaxed text-muted">
              {`{"pm1":31,"pm25":${r?.pm25 ?? 48},"pm10":55,"gas":${r?.gas ?? 236},\n "air":${r?.air ?? 251},"temp":${r?.temp ?? 19.5},"rh":${r?.rh ?? 61},\n "fan":${n?.fan ? 1 : 0},"localDanger":0,"warm":1}`}
            </pre>
            <p className="mt-2 text-[0.8125rem] text-faint">The line format, with an example: the box sends one every 2 seconds on USB serial at 115200 baud. Commands come back on the same line: F1 / F0 switch the fan, L&lt;text&gt; sets the screen’s second line.</p>
          </Panel>
          <Panel label="What the screen says" className="lg:col-span-7">
            <div className="grid gap-3 sm:grid-cols-2">
              {SCREEN.map(([line, en, when]) => (
                <div key={line} className="tile p-3">
                  <Lcd lines={['PM2.5 48', line]} />
                  <p className="mt-2 font-semibold">{en}</p>
                  <p className="text-[0.8125rem] leading-snug text-faint">{when}</p>
                </div>
              ))}
            </div>
          </Panel>
        </section>

        <Panel label="What it is made of" right={<Tag>Firmware pins</Tag>}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PARTS.map(([Icon, name, what, pins]) => (
              <div key={name} className="tile flex flex-col p-4">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-ember/12 text-ember">
                  <Icon size={17} />
                </span>
                <p className="mt-3 font-bold">{name}</p>
                <p className="mt-1 flex-1 text-[0.875rem] leading-snug text-muted">{what}</p>
                <p className="mt-3 font-mono text-[0.8125rem] text-ink">{pins}</p>
              </div>
            ))}
          </div>
        </Panel>

        <section className="grid gap-4 lg:grid-cols-12">
          <Panel label="When the internet is down" right={<Tag tone="ember"><WifiOff size={12} /> Offline</Tag>} className="lg:col-span-6">
            <p className="title text-[clamp(1.5rem,2.2vw,2rem)]">The box keeps its own danger line.</p>
            <p className="mt-3 leading-relaxed text-muted">
              It scores the air the same way the cloud does, against its own clean-air baseline. If the level reaches the line, it switches the exhaust fan on and shows KHATRA! KHIDKI! on its
              screen, whether or not a command can reach it. The fan stays on until the air has been under half the line for two minutes.
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[
                ['100', 'fan on'],
                ['< 50', 'for 2 min'],
                ['off', 'fan off'],
              ].map(([a, b]) => (
                <div key={b} className="tile px-3 py-3">
                  <p className="tnum font-mono text-[1.375rem] font-medium">{a}</p>
                  <p className="text-[0.8125rem] text-faint">{b}</p>
                </div>
              ))}
            </div>
            <a href="/night#offline" className="btn btn-line mt-4">
              Watch a night without Wi-Fi <ArrowRight size={16} />
            </a>
          </Panel>
          <Panel label="How it talks to AWS" right={<Tag><Wifi size={12} /> MQTT · TLS</Tag>} className="lg:col-span-6">
            <ol className="grid gap-3">
              {[
                ['Box → bridge', 'USB serial to a laptop running the bridge, so the box needs no Wi-Fi of its own.'],
                ['Bridge → IoT Core', 'MQTT over TLS on port 8883 with the box’s own certificate, to subahtak/<room>/telemetry.'],
                ['IoT Core → Lambda', 'A topic rule hands each reading to the ingest Lambda, which scores it and re-runs the forecast.'],
                ['Back to the box', 'The alert chain publishes to subahtak/<room>/command: fan on, fan off, and the screen’s second line.'],
              ].map(([k, v], i) => (
                <li key={k} className="flex gap-4">
                  <span className="tnum grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-2 font-mono text-[0.875rem]">{i + 1}</span>
                  <span>
                    <span className="block font-semibold">{k}</span>
                    <span className="text-[0.9375rem] leading-snug text-muted">{v}</span>
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        </section>

        <Panel label="Setting up a room">
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SETUP.map(([k, v], i) => (
              <li key={k} className="tile p-4">
                <p className="tnum font-mono text-[1.25rem] font-medium text-ember">{i + 1}</p>
                <p className="mt-1 font-bold">{k}</p>
                <p className="mt-1 text-[0.875rem] leading-snug text-muted">{v}</p>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel label="Honest limits" right={<Tag tone="danger">Read this</Tag>}>
          <div className="grid gap-6 md:grid-cols-3">
            <p className="leading-relaxed text-muted">
              <b className="text-ink">It does not measure carbon monoxide.</b> The index estimates how much combustion gas and smoke have built up, from low-cost sensors. It is not a certified CO
              alarm. If you can buy one, use both.
            </p>
            <p className="leading-relaxed text-muted">
              <b className="text-ink">The next box adds an electrochemical CO sensor.</b> The forecast, the alert chain and the cloud stay the same; only the index gains a direct CO reading.
            </p>
            <p className="leading-relaxed text-muted">
              <b className="text-ink">We test with incense in a sealed box,</b> never with a heater or an angithi indoors. The fan only helps where a room has one; elsewhere the alarm and the
              people do the work.
            </p>
          </div>
        </Panel>
      </main>
      <Foot />
    </div>
  )
}
