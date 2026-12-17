// A picker for the three design directions, all running on the same live room.
const SAMPLES = [
  ['/samples/weather', '1 · Night Weather', 'The room’s night as a weather app: a big forecast, an hourly strip with an icon for every hour, detail tiles.', 'linear-gradient(160deg,#151027,#8a3b35)'],
  ['/samples/paper', '2 · The Room Report', 'Tonight set like a printed evening paper: one headline, a printed chart of the night, the Hindi as a pull-quote.', 'linear-gradient(160deg,#f3eee4,#d9cfbd)'],
  ['/samples/clock', '3 · Bedside Alarm Clock', 'Red seven-segment digits set to the time the air turns dangerous, an LED column per hour, real buttons.', 'radial-gradient(circle at 50% 40%,#3a0c0a,#050505)'],
] as const

export function SamplesIndex() {
  return (
    <main className="min-h-dvh bg-[#0b0b0d] px-5 py-12 text-[#ece7de]">
      <div className="mx-auto max-w-5xl">
        <p className="font-mono text-[0.75rem] tracking-[0.2em] text-[#8a8070] uppercase">Subah Tak · design samples</p>
        <h1 className="mt-3 text-[2.25rem] leading-tight font-semibold tracking-tight">Three directions, one live room.</h1>
        <p className="mt-2 max-w-2xl text-[#a39a8c]">Each sample reads the same demo room from AWS right now. Open them side by side and pick one; the chosen direction becomes the real pages.</p>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {SAMPLES.map(([href, title, text, bg]) => (
            <a key={href} href={href} className="group overflow-hidden rounded-2xl border border-[#26241f] bg-[#121110] transition hover:border-[#5a5246]">
              <div className="h-32" style={{ background: bg }} />
              <div className="p-5">
                <h2 className="text-[1.125rem] font-semibold">{title}</h2>
                <p className="mt-2 text-[0.875rem] leading-relaxed text-[#a39a8c]">{text}</p>
                <span className="mt-4 inline-block font-mono text-[0.75rem] tracking-[0.15em] text-[#e0b25a] uppercase group-hover:underline">Open →</span>
              </div>
            </a>
          ))}
        </div>
      </div>
    </main>
  )
}
