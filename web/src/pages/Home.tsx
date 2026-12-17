export function Home() {
  return (
    <main className="mx-auto max-w-3xl space-y-10 px-4 py-12">
      <header className="space-y-4">
        <p className="text-sm font-semibold tracking-widest text-ember uppercase">Subah Tak · सुबह तक</p>
        <h1 className="text-4xl leading-tight font-bold text-white sm:text-5xl">A weather forecast for your bedroom tonight.</h1>
        <p className="text-lg text-moon">So your family makes it to morning.</p>
        <p className="text-muted">
          Every winter, families warm closed bedrooms with an LPG gas heater or a coal angithi, often because the power goes out at night. The room slowly fills with gas
          no one can see or smell. Alarms only go off once the air is already poisonous, when people are too drowsy to get up. Subah Tak warns them before they sleep.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <a href="/room/demo" className="rounded-xl bg-ember px-5 py-3 font-semibold text-night">
            Open the room's phone
          </a>
          <a href="/family/demo" className="rounded-xl border border-moon px-5 py-3 font-semibold text-moon">
            Family view
          </a>
        </div>
        <p className="text-xs text-muted">The demo room is simulated and runs a winter night at 20× speed, through the same AWS pipeline as the real sensor box.</p>
      </header>

      <ol className="grid gap-4 sm:grid-cols-3">
        {[
          ['1', 'At bedtime', 'The box learns how fast the room is filling and how fast it breathes, and forecasts when the air crosses the danger line.'],
          ['2', 'Before sleep', 'It says so in Hindi and tells the family what to change: open the window a little, or take the heater out.'],
          ['3', 'If ignored', 'Alarm in the room, exhaust fan on, then family and a neighbour on Telegram until someone responds and the air is clean.'],
        ].map(([n, title, text]) => (
          <li key={n} className="rounded-2xl border border-line bg-panel/80 p-4">
            <div className="text-ember">{n}</div>
            <div className="font-semibold text-white">{title}</div>
            <p className="mt-1 text-sm text-muted">{text}</p>
          </li>
        ))}
      </ol>

      <p className="text-xs text-muted">
        Honest limits: the Smoke-Gas Index estimates how much combustion gas and smoke have built up from low-cost sensors compared with the room's own clean air. It does
        not measure carbon monoxide, and Subah Tak is not a certified CO alarm.
      </p>
    </main>
  )
}
