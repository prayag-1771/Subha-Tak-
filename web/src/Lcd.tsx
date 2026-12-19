// The room box's 16×2 LCD, character for character: what the real box on the wall shows right now.
export function Lcd({ lines }: { lines: [string, string] }) {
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
  const bottom = danger
    ? 'KHATRA! KHIDKI!'
    : ({ bedtime: 'KHIDKI KHOLIYE', alarm: 'UTHIYE! KHATRA', 'all-clear': 'HAWA SAAF HAI', safe: 'AAJ RAAT SAFE' } as Record<string, string>)[kind ?? ''] ?? 'Subah Tak'
  return [top, bottom]
}
