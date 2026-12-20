import { useEffect, useState } from 'react'

// The room box's 16×2 LCD, character for character: what the real box on the wall shows right now.
// With `alt`, the top line takes turns with it every 2 seconds, as the firmware does with the DHT11's reading.
export function Lcd({ lines: given, alt }: { lines: [string, string]; alt?: string }) {
  const [flip, setFlip] = useState(false)
  const turns = Boolean(alt)
  // keyed on whether there is a second line, not on its text, so a reading every second does not restart the turn
  useEffect(() => {
    if (!turns) return
    const id = setInterval(() => setFlip((f) => !f), 2000)
    return () => clearInterval(id)
  }, [turns])
  const lines: [string, string] = alt && flip ? [alt, given[1]] : given
  return (
    <div className="rounded-[8px] border-[7px] border-[#0b0a09] bg-[var(--lcd-bg)] px-3 py-2 shadow-[0_0_34px_-6px_rgba(189,240,122,0.4),inset_0_0_18px_rgba(60,110,20,0.5)]">
      {lines.map((line, row) => (
        <div key={row} className="grid grid-cols-16 gap-px">
          {line
            .padEnd(16, ' ')
            .slice(0, 16)
            .split('')
            .map((ch, i) => (
              <span key={i} className="grid aspect-[3/4] place-items-center font-[ui-monospace,Consolas,monospace] text-[clamp(0.8rem,2.4vw,1.1rem)] leading-none font-semibold text-[var(--lcd-on)]">
                {ch}
              </span>
            ))}
        </div>
      ))}
    </div>
  )
}

/** Same lines the firmware and bridge put on the real LCD. */
export function lcdLines(pm25: number | undefined, fan: boolean, kind?: string, danger?: boolean): [string, string] {
  const top = `PM2.5 ${pm25 ?? '--'}${fan ? ' FAN' : ''}`
  const bottom = danger ? 'KHATRA! KHIDKI!' : (({ bedtime: 'KHIDKI KHOLIYE', alarm: 'UTHIYE! KHATRA', 'all-clear': 'HAWA SAAF HAI', safe: 'AAJ RAAT SAFE' } as Record<string, string>)[kind ?? ''] ?? 'Subah Tak')
  return [top, bottom]
}

/** The top line's other turn: the DHT11's temperature and humidity, as the firmware prints them. */
export function lcdClimate(temp: number | undefined, rh: number | undefined, fan: boolean): string | undefined {
  if (temp === undefined || rh === undefined || temp <= -50 || rh < 0) return undefined
  return `${Math.round(temp)}°C ${Math.round(rh)}%${fan ? ' FAN' : ''}`
}
