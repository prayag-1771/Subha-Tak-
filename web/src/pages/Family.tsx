// The family's view of one room (a real box, or the demo): the same live instrument as the home page, then the two
// tests of the box itself, and, with ?admin, the team's experiment controls.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { get, usePoll, type SensorCheck, type ValidationRun } from '../api.ts'
import { Dashboard } from '../Dashboard.tsx'
import { Experiments } from '../Experiments.tsx'
import { Foot, Panel, Tag } from '../kit.tsx'
import { useRoom } from '../live.ts'
import { Header } from '../TopBar.tsx'

function Row({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-line py-2 first:border-t-0">
      <span className="text-[0.875rem] text-muted">{k}</span>
      <span className="tnum shrink-0 text-right text-[0.875rem]">{v}</span>
    </div>
  )
}

/** Two tests of the box itself: forecast time against real time, and our dust sensor against a reference monitor. */
export function BenchPanel({ runs, checks }: { runs: ValidationRun[]; checks: SensorCheck[] }) {
  const done = runs.filter((r) => r.errorMin !== null)
  const mid = (v: number[]) => v.map(Math.abs).sort((a, b) => a - b)[v.length >> 1]
  const hm = (ms?: number) => (ms ? new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }) : '—')
  const big = 'tnum text-[2.25rem] leading-none font-extrabold'
  return (
    <section id="validation" className="grid scroll-mt-20 gap-4 lg:grid-cols-2">
      <Panel label="Forecast against reality" right={<Tag>DynamoDB · Validation</Tag>}>
        <p className="max-w-[60ch] text-[0.9375rem] leading-relaxed text-muted">Each run burns incense in a sealed box, locks the first bedtime forecast, then records when the air really crosses the line.</p>
        {!runs.length ? (
          <p className="mt-5 text-[0.9375rem] text-ember">No runs recorded yet.</p>
        ) : (
          <>
            <div className="mt-5 flex gap-10">
              <div>
                <p className={big}>{done.length ? `${mid(done.map((r) => r.errorMin!))} min` : '—'}</p>
                <p className="mt-1.5 text-[0.8125rem] text-faint">median error</p>
              </div>
              <div>
                <p className={big}>
                  {done.filter((r) => r.insideWindow).length} of {done.length}
                </p>
                <p className="mt-1.5 text-[0.8125rem] text-faint">inside the forecast window</p>
              </div>
            </div>
            <table className="tnum mt-5 w-full text-[0.9375rem]">
              <thead className="text-faint">
                <tr>
                  <th className="py-1 text-left font-normal">Forecast</th>
                  <th className="py-1 text-left font-normal">Actual</th>
                  <th className="py-1 text-right font-normal">Error</th>
                </tr>
              </thead>
              <tbody>
                {runs.slice(0, 6).map((r) => (
                  <tr key={r.runId} className="border-t border-line">
                    <td className="py-1.5">{hm(r.forecastAt)}</td>
                    <td className="py-1.5">{hm(r.actualAt)}</td>
                    <td className={clsx('py-1.5 text-right', r.insideWindow ? 'text-good' : 'text-warn')}>{r.errorMin === null ? '—' : `${r.errorMin > 0 ? '+' : ''}${r.errorMin} min`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Panel>
      <Panel label="Our dust sensor against a monitor" right={<Tag>PMS7003</Tag>}>
        <p className="max-w-[60ch] text-[0.9375rem] leading-relaxed text-muted">The box sits next to a reference, the nearest government station or a calibrated meter, and both PM2.5 readings are saved together.</p>
        {!checks.length ? (
          <p className="mt-5 text-[0.9375rem] text-ember">No checks recorded yet.</p>
        ) : (
          <>
            <p className={clsx(big, 'mt-5')}>{mid(checks.map((c) => c.differencePct))}%</p>
            <p className="mt-1.5 mb-4 text-[0.8125rem] text-faint">median difference, {checks.length} checks</p>
            {checks.slice(0, 5).map((c) => (
              <Row key={c.runId} k={c.source} v={<span className={Math.abs(c.differencePct) <= 20 ? 'text-good' : 'text-warn'}>{`${c.oursPm25} vs ${c.referencePm25} (${c.differencePct > 0 ? '+' : ''}${c.differencePct}%)`}</span>} />
            ))}
          </>
        )}
      </Panel>
    </section>
  )
}

export function FamilyPage({ roomId }: { roomId: string }) {
  const live = useRoom(roomId, 300)
  const { data: results, refresh } = usePoll(() => get<(ValidationRun | SensorCheck)[]>(`/rooms/${roomId}/validation`), 20_000, roomId)
  const admin = new URLSearchParams(window.location.search).has('admin')
  const runs = (results ?? []).filter((r): r is ValidationRun => r.type !== 'sensor')
  const checks = (results ?? []).filter((r): r is SensorCheck => r.type === 'sensor')

  return (
    <div className="min-h-dvh">
      <Header room={live.room} />
      <main className="wrap">
        {live.error && !live.room ? (
          <p className="py-24 text-center text-[1.25rem] text-muted">This room could not be found. Check the link, or open the demo room.</p>
        ) : (
          <Dashboard live={live} />
        )}
        <div className="grid gap-4 pb-4">
          <BenchPanel runs={runs} checks={checks} />
          {admin && live.room && <Experiments room={live.room} runs={runs} onChange={refresh} />}
        </div>
      </main>
      <Foot />
    </div>
  )
}
