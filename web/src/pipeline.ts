// What AWS did with the demo room, as this page sees it: every new reading through IoT Core and Lambda, every
// forecast change through EventBridge, every voice through Polly, every alert step through Step Functions.
// Pages show it as a log, and the System page also runs a pulse along the diagram for each flow.
import { useCallback, useEffect, useRef, useState } from 'react'
import { clockEn } from '../../core/src/index.ts'
import type { Incident, RoomView } from './api.ts'

export interface LogLine {
  key: number
  at: number
  service: string
  text: string
  tone: 'muted' | 'warn' | 'bad' | 'ok'
}
export type Flow = 'reading-sim' | 'reading-box' | 'event' | 'voice' | 'alarm' | 'telegram' | 'step'

const STEP_TEXT: Record<string, string> = {
  'room-alarm': 'room alarm, Hindi voice and fan on',
  family: 'family told on Telegram',
  neighbour: 'neighbour asked to knock',
  everyone: 'everyone told',
  ack: 'someone answered; the chain stops escalating',
  close: 'air clean: incident closed',
}

export function usePipeline(room: RoomView | undefined, incidents: Incident[] | undefined, onFlow?: (flow: Flow) => void, keep = 9) {
  const [log, setLog] = useState<LogLine[]>([])
  const [seen, setSeen] = useState(0)
  const counter = useRef(0)
  const flow = useRef(onFlow)
  flow.current = onFlow
  const say = useCallback(
    (service: string, text: string, tone: LogLine['tone'] = 'muted') => setLog((l) => [{ key: ++counter.current, at: Date.now(), service, text, tone }, ...l].slice(0, keep)),
    [keep],
  )
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const prev = useRef<{ updatedAt?: number; status?: string; msg?: string; steps?: number }>({})
  useEffect(() => {
    const s = room?.state
    if (!s) return
    const p = prev.current
    const first = p.updatedAt === undefined
    if (s.updatedAt !== p.updatedAt) {
      if (!first) setSeen((n) => n + 1)
      flow.current?.(room.kind === 'sim' ? 'reading-sim' : 'reading-box')
      say('IoT Core → Lambda', `reading scored: air ${Math.round(s.index)}, ${s.driver} leading`)
    }
    if (!first && s.forecast.status !== p.status) {
      const ev = s.forecast.status === 'danger-soon' ? 'BedtimeWarning' : s.forecast.status === 'danger-now' ? 'AirDangerous' : s.forecast.status === 'safe' || s.forecast.status === 'clear' ? 'ForecastSafe' : null
      say('Lambda · forecast', `now ${s.forecast.status.replace('-', ' ')}${s.forecast.at ? `, crossing about ${clockEn(s.forecast.at)}` : ''}`, s.forecast.status.startsWith('danger') ? 'warn' : 'ok')
      if (ev) {
        flow.current?.('event')
        timers.current.push(window.setTimeout(() => say('EventBridge', `${ev} event on the subahtak bus`, 'warn'), 500))
      }
    }
    if (!first && room.lastMessage && room.lastMessage.id !== p.msg) {
      flow.current?.('voice')
      say('Polly → S3', `spoke "${room.lastMessage.kind}" in Hindi and saved the recording`, 'ok')
    }
    prev.current = { updatedAt: s.updatedAt, status: s.forecast.status, msg: room.lastMessage?.id, steps: p.steps }
  }, [room, say])

  useEffect(() => {
    const inc = incidents?.[0]
    const n = inc ? inc.steps.length + (inc.status === 'closed' ? 1 : 0) : 0
    const p = prev.current
    if (p.steps !== undefined && n > p.steps && inc) {
      const last = inc.status === 'closed' && n === inc.steps.length + 1 ? 'close' : inc.steps[inc.steps.length - 1]?.step
      flow.current?.(last === 'room-alarm' ? 'alarm' : last === 'family' || last === 'neighbour' || last === 'everyone' ? 'telegram' : 'step')
      say('Step Functions', STEP_TEXT[last ?? ''] ?? last ?? 'step', last === 'close' || last === 'ack' ? 'ok' : 'bad')
    }
    prev.current.steps = n
  }, [incidents, say])

  return { log, seen }
}
