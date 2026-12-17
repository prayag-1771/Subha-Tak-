// Sample 2 · The Room Report. Tonight's forecast set like a printed evening paper: one clear headline,
// a printed chart of the night, the Hindi as a pull-quote, and the honest notes as footnotes.
import { clockEn, clockHi } from '../../../core/src/index.ts'
import { hourLabel, hourly, useDemo } from './shared.ts'

const serif = { fontFamily: '"Newsreader", Georgia, serif' }
const hindiSerif = { fontFamily: '"Noto Serif Devanagari", "Newsreader", serif' }
const INK = '#1c1916'
const RED = '#b3321c'

export function PaperSample() {
  const { room, rows } = useDemo()
  if (!room?.state) return <div className="grid min-h-dvh place-items-center bg-[#f3eee4] text-[#6b645a]">Setting tonight's report…</div>
  const f = room.state.forecast
  const t = room.state.t
  const hours = hourly(room, rows)
  const max = Math.max(130, ...hours.map((h) => h.value))
  const date = new Date(t).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' })
  const headline =
    f.status === 'danger-soon' && f.at
      ? `The air in this room turns poisonous around ${clockEn(f.at)}.`
      : f.status === 'danger-now'
        ? 'The air in this room is dangerous now.'
        : f.status === 'safe' || f.status === 'clear'
          ? 'This room stays safe until morning.'
          : 'Tonight’s forecast is being worked out.'

  return (
    <main className="min-h-dvh bg-[#f3eee4] text-[#1c1916]" style={serif}>
      <div className="mx-auto max-w-5xl px-6 py-10">
        <header className="border-y-[3px] border-double py-3 text-center" style={{ borderColor: INK }}>
          <p className="text-[0.75rem] tracking-[0.3em] uppercase">Subah Tak · सुबह तक</p>
          <h1 className="mt-1 text-[2.75rem] leading-none font-semibold tracking-tight sm:text-[3.5rem]" style={{ fontVariant: 'small-caps' }}>
            The Room Tonight
          </h1>
          <p className="mt-2 flex flex-wrap justify-center gap-x-4 text-[0.8125rem] tracking-wide text-[#5d564c]">
            <span>{room.name}</span>
            <span>{date}</span>
            <span>Room clock {clockEn(t)}</span>
            <span>{room.heater === 'angithi' ? 'Coal angithi' : 'LPG gas heater'}</span>
          </p>
        </header>

        <section className="grid gap-10 pt-8 lg:grid-cols-[1.7fr_1fr]">
          <article>
            <h2 className="text-[2.6rem] leading-[1.05] font-semibold tracking-tight text-balance sm:text-[3.4rem]" style={{ color: f.status === 'danger-soon' || f.status === 'danger-now' ? RED : INK }}>
              {headline}
            </h2>
            <p className="mt-4 text-[1.25rem] leading-relaxed text-[#3d3730] italic">
              {f.status === 'danger-soon'
                ? 'Gas from the heater is building up in a closed room. Open the window a little before sleeping, or take the heater out, and the night stays safe.'
                : f.status === 'danger-now'
                  ? 'The alarm is sounding in the room and the family is being told, one person after another, until someone answers.'
                  : 'As things stand, the air settles below the danger line before it can do harm.'}
            </p>

            <figure className="mt-8">
              <div className="relative flex h-56 items-end gap-2 border-b-2" style={{ borderColor: INK }}>
                <div className="absolute right-0 left-0 z-10 border-t-2 border-dashed" style={{ borderColor: RED, bottom: `${(100 / max) * 100}%` }}>
                  <span className="absolute -top-5 right-0 text-[0.6875rem] tracking-widest uppercase" style={{ color: RED }}>
                    danger line
                  </span>
                </div>
                {hours.map((h) => {
                  const pct = (h.value / max) * 100
                  const danger = h.value >= 100
                  return (
                    <div key={h.t} className="relative h-full flex-1">
                      <span className="absolute right-0 left-0 text-center text-[0.75rem] text-[#5d564c] tabular-nums" style={{ bottom: `calc(${pct}% + 4px)` }}>
                        {Math.round(h.value)}
                      </span>
                      <div
                        className="absolute right-0 bottom-0 left-0"
                        style={{
                          height: `${pct}%`,
                          background: h.when === 'future' ? (danger ? `repeating-linear-gradient(-45deg, ${RED} 0 3px, transparent 3px 7px)` : 'transparent') : danger ? RED : INK,
                          border: h.when === 'future' ? `1.5px solid ${danger ? RED : INK}` : 'none',
                          opacity: h.when === 'past' ? 0.85 : 1,
                        }}
                      />
                    </div>
                  )
                })}
              </div>
              <div className="mt-1 flex gap-2">
                {hours.map((h) => (
                  <span key={h.t} className="flex-1 text-center text-[0.6875rem] tracking-wide text-[#5d564c] uppercase">
                    {h.when === 'now' ? 'Now' : hourLabel(h.t)}
                  </span>
                ))}
              </div>
              <figcaption className="mt-3 text-[0.8125rem] leading-snug text-[#5d564c]">
                <b>Fig. 1</b> · The room’s Smoke-Gas Index by the hour. Solid bars were measured by the box; outlined bars are the forecast; red is above the danger line (100).
              </figcaption>
            </figure>
          </article>

          <aside className="space-y-8 border-t-2 pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8" style={{ borderColor: INK }}>
            {f.at && f.status === 'danger-soon' && (
              <blockquote className="border-l-4 pl-4 text-[1.5rem] leading-snug" style={{ ...hindiSerif, borderColor: RED }}>
                “इस कमरे की हवा आज लगभग {clockHi(f.at)} तक ज़हरीली हो सकती है।”
                <footer className="mt-2 text-[0.8125rem] text-[#5d564c] italic" style={serif}>
                  — spoken in the room in Hindi at bedtime
                </footer>
              </blockquote>
            )}
            <div>
              <h3 className="border-b pb-1 text-[0.75rem] tracking-[0.25em] uppercase" style={{ borderColor: INK }}>
                What to do tonight
              </h3>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-[1.0625rem] leading-snug">
                <li>Open the window a little before sleeping.</li>
                <li>Or switch the heater off and keep it outside the room.</li>
                <li>Never sleep with the room completely sealed.</li>
              </ol>
            </div>
            <div>
              <h3 className="border-b pb-1 text-[0.75rem] tracking-[0.25em] uppercase" style={{ borderColor: INK }}>
                The numbers
              </h3>
              <table className="mt-2 w-full text-[0.9375rem] tabular-nums">
                <tbody>
                  {[
                    ['Air now', `${Math.round(room.state.index)} of 100`],
                    ['Heading to', f.settle !== undefined ? `${Math.round(f.settle)}` : '—'],
                    ['Room breathes', f.airChangesPerHour ? `${f.airChangesPerHour.toFixed(2)} per hour` : '—'],
                    ['Fit quality (r²)', f.fit ? f.fit.r2.toFixed(3) : '—'],
                    ['Likely window', f.window ? `${clockEn(f.window[0])}–${clockEn(f.window[1])}` : '—'],
                  ].map(([k, v]) => (
                    <tr key={k} className="border-b border-[#d8cfbf]">
                      <td className="py-1.5 text-[#5d564c]">{k}</td>
                      <td className="py-1.5 text-right">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </aside>
        </section>

        <footer className="mt-12 border-t pt-4 text-[0.8125rem] leading-relaxed text-[#5d564c]" style={{ borderColor: INK }}>
          Forecast fitted on AWS from the room box’s readings; spoken by Amazon Polly; alerts by AWS Step Functions. The Smoke-Gas Index is an estimate from low-cost sensors
          compared with the room’s own clean air. It is not a carbon monoxide reading, and Subah Tak is not a certified CO alarm.
        </footer>
      </div>
    </main>
  )
}
