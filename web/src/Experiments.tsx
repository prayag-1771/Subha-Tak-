// Team panel (open the family page with ?admin): calibrate a box, run forecast-vs-reality tests,
// learn how fast a room breathes, and check the dust sensor against a reference reading.
import { useState } from 'react'
import { post, type RoomView, type ValidationRun } from './api.ts'
import { Card } from './ui.tsx'

const PIN_KEY = 'subahtak-pin'
const loadPin = () => {
  try {
    return localStorage.getItem(PIN_KEY) ?? ''
  } catch {
    return ''
  }
}

export function Experiments({ room, runs, onChange }: { room: RoomView; runs: ValidationRun[]; onChange: () => void }) {
  const [pin, setPin] = useState(loadPin)
  const [note, setNote] = useState<string>()
  const [ref, setRef] = useState('')
  const [source, setSource] = useState('')
  const lastRun = runs.find((r) => !r.type)
  const id = room.roomId

  const act = async (label: string, path: string, body: unknown = {}) => {
    try {
      localStorage.setItem(PIN_KEY, pin)
    } catch {
      /* private mode: keep the PIN in memory only */
    }
    try {
      const r = await post<Record<string, unknown>>(`/rooms/${id}/${path}`, body, pin)
      setNote(`${label}: done ${JSON.stringify(r).slice(0, 160)}`)
      onChange()
    } catch (e) {
      setNote(`${label}: ${String(e).replace('Error: ', '')}`)
    }
  }
  const btn = 'micro rounded-[4px] border border-line-strong px-3 py-2 text-ink hover:border-accent/60 disabled:opacity-40'

  return (
    <Card title="Experiments · team only" actions={<span className="micro text-faint">admin PIN</span>}>
      <div className="space-y-4 text-sm">
        <input value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Admin PIN" inputMode="numeric" className="w-40 rounded-[4px] border border-line-strong bg-surface-2 px-3 py-2 font-mono text-ink outline-none focus:border-accent" />
        <div className="space-y-2">
          <p className="text-muted">
            <b className="text-ink">Forecast test run.</b> 1. Calibrate in clean air. 2. Start a run, light the incense and close the box. The first forecast is locked, then
            compared with the real crossing.
          </p>
          <div className="flex flex-wrap gap-2">
            <button className={btn} disabled={room.kind === 'sim'} onClick={() => act('Calibrate', 'calibrate')}>
              Calibrate clean air
            </button>
            <button className={btn} onClick={() => act('Start run', 'validation/start')}>
              Start a test run {room.validation?.active ? '(running)' : ''}
            </button>
            <button className={btn} onClick={() => act('Stop run', 'validation/stop')}>
              Stop run
            </button>
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-muted">
            <b className="text-ink">Learn the room.</b> Fit a long, clean build-up (a whole run) once; later forecasts use the learned breathing rate.
          </p>
          <div className="flex flex-wrap gap-2">
            <button className={btn} disabled={!lastRun} onClick={() => lastRun && act('Learn', 'learn', { from: lastRun.startedAt, to: lastRun.actualAt })}>
              Learn from the last run
            </button>
            <button className={btn} onClick={() => act('Forget', 'forget')}>
              Forget learned rate
            </button>
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-muted">
            <b className="text-ink">Sensor check.</b> Put the box next to a reference (the nearest government station, a calibrated monitor) and enter its PM2.5 at
            the same time.
          </p>
          <div className="flex flex-wrap gap-2">
            <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Reference PM2.5" inputMode="decimal" className="w-40 rounded-[4px] border border-line-strong bg-surface-2 px-3 py-2 font-mono text-ink outline-none focus:border-accent" />
            <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="Source (e.g. CPCB station name)" className="min-w-56 flex-1 rounded-[4px] border border-line-strong bg-surface-2 px-3 py-2 font-mono text-ink outline-none focus:border-accent" />
            <button className={btn} onClick={() => act('Sensor check', 'sensor-check', { referencePm25: Number(ref), source })}>
              Save check
            </button>
          </div>
        </div>
        {room.sim && (
          <div className="flex flex-wrap gap-2">
            <button className={btn} onClick={() => act('Start', 'sim', { action: room.sim!.running ? 'pause' : 'start' })}>
              {room.sim.running ? 'Pause' : 'Resume'} the simulated night
            </button>
            {[10, 20, 40].map((speed) => (
              <button key={speed} className={btn} onClick={() => act('Speed', 'sim', { speed })}>
                {speed}×
              </button>
            ))}
          </div>
        )}
        {note && <p className="rounded-[4px] bg-surface-2 p-3 font-mono text-xs break-all text-muted">{note}</p>}
      </div>
    </Card>
  )
}
