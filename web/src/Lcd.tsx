// The room box's 16×2 LCD, character for character: what the real box on the wall shows right now.
export function Lcd({ lines }: { lines: [string, string] }) {
  return (
    <div className="rounded-[6px] border-[5px] border-[#1d3b78] bg-[var(--lcd-bg)] p-2 shadow-[inset_0_0_24px_rgba(0,0,0,0.6)]">
      {lines.map((line, row) => (
        <div key={row} className="grid grid-cols-16 gap-[3px] py-[2px]">
          {line
            .padEnd(16, ' ')
            .slice(0, 16)
            .split('')
            .map((ch, i) => (
              <span key={i} className="grid aspect-[3/4] place-items-center rounded-[2px] bg-[var(--lcd-off)] font-[ui-monospace,Consolas,monospace] text-[clamp(0.7rem,2.4vw,1.05rem)] leading-none text-[var(--lcd-on)] [text-shadow:0_0_6px_rgba(156,255,122,0.55)]">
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
