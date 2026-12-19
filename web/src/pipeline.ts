// What AWS did with the demo room, as this page sees it: every new reading through IoT Core and Lambda, every
// forecast change through EventBridge, every voice through Polly, every alert step through Step Functions.
// Pages show it as a log, and the System page also runs a pulse along the diagram for each flow.
import { useCallback, useEffect, useRef, useState } from 'react'
import { clockEn } from '../../core/src/index.ts'
import type { Incident, RoomView } from './api.ts'
import { t } from './lang.ts'
import { readRoom } from './live.ts'

export interface LogLine {
  key: number
  at: number
  service: string
  text: string
  tone: 'muted' | 'warn' | 'bad' | 'ok'
}
export type Flow = 'reading-sim' | 'reading-box' | 'event' | 'voice' | 'alarm' | 'telegram' | 'step'

const stepText = (k: string) =>
  ({
    'room-alarm': t('room alarm, Hindi voice and fan on', 'कमरे का अलार्म, हिन्दी आवाज़ और पंखा चालू'),
    family: t('family told on Telegram', 'Telegram पर परिवार को बताया'),
    neighbour: t('neighbour asked to knock', 'पड़ोसी से दरवाज़ा खटखटाने को कहा'),
    everyone: t('everyone told', 'सबको बताया'),
    ack: t('someone answered; the chain stops escalating', 'किसी ने जवाब दिया; कड़ी आगे नहीं बढ़ेगी'),
    close: t('air clean: incident closed', 'हवा साफ़: घटना बंद'),
  })[k]
const DRIVER: Record<string, [string, string]> = { smoke: ['smoke', 'धुआँ'], gas: ['gas', 'गैस'], air: ['stale air', 'बासी हवा'] }
const STATUS: Record<string, [string, string]> = { learning: ['learning', 'सीख रहा है'], clear: ['clear', 'साफ़'], safe: ['safe', 'सुरक्षित'], 'danger-soon': ['danger soon', 'जल्द ख़तरा'], 'danger-now': ['danger now', 'अभी ख़तरा'] }
const two = (m: Record<string, [string, string]>, k: string) => t(...(m[k] ?? [k, k]))

export function usePipeline(room: RoomView | undefined, incidents: Incident[] | undefined, onFlow?: (flow: Flow) => void, keep = 9) {
  const [log, setLog] = useState<LogLine[]>([])
  const [seen, setSeen] = useState(0)
  const counter = useRef(0)
  const flow = useRef(onFlow)
  flow.current = onFlow
  const say = useCallback((service: string, text: string, tone: LogLine['tone'] = 'muted') => setLog((l) => [{ key: ++counter.current, at: Date.now(), service, text, tone }, ...l].slice(0, keep)), [keep])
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
      say('IoT Core → Lambda', t(`reading scored: air ${Math.round(s.index)}, ${two(DRIVER, s.driver)} leading`, `रीडिंग तौली: हवा ${Math.round(s.index)}, सबसे आगे ${two(DRIVER, s.driver)}`))
    }
    // the same verdict the cloud acts on: the air reaching its line or the oxygen its cut-off, whichever comes first
    const n = readRoom(room)
    const status = n?.status ?? s.forecast.status
    if (!first && status !== p.status) {
      const ev = status === 'danger-soon' ? 'BedtimeWarning' : status === 'danger-now' ? 'AirDangerous' : status === 'safe' || status === 'clear' ? 'ForecastSafe' : null
      const at = n?.at ? (n.cause === 'oxygen' ? t(`, oxygen could be at 18% from ${clockEn(n.at)}`, `, ${clockEn(n.at)} से ऑक्सीजन 18% हो सकती है`) : t(`, crossing about ${clockEn(n.at)}`, `, लगभग ${clockEn(n.at)} पर रेखा पार`)) : ''
      say('Lambda · forecast', t(`now ${two(STATUS, status)}${at}`, `अब ${two(STATUS, status)}${at}`), status.startsWith('danger') ? 'warn' : 'ok')
      if (ev) {
        flow.current?.('event')
        timers.current.push(window.setTimeout(() => say('EventBridge', t(`${ev} event on the subahtak bus`, `subahtak बस पर ${ev} इवेंट`), 'warn'), 500))
      }
    }
    if (!first && room.lastMessage && room.lastMessage.id !== p.msg) {
      flow.current?.('voice')
      say('Polly → S3', t(`spoke "${room.lastMessage.kind}" in Hindi and saved the recording`, `"${room.lastMessage.kind}" हिन्दी में बोला और रिकॉर्डिंग रखी`), 'ok')
    }
    prev.current = { updatedAt: s.updatedAt, status, msg: room.lastMessage?.id, steps: p.steps }
  }, [room, say])

  useEffect(() => {
    const inc = incidents?.[0]
    const n = inc ? inc.steps.length + (inc.status === 'closed' ? 1 : 0) : 0
    const p = prev.current
    if (p.steps !== undefined && n > p.steps && inc) {
      const last = inc.status === 'closed' && n === inc.steps.length + 1 ? 'close' : inc.steps[inc.steps.length - 1]?.step
      flow.current?.(last === 'room-alarm' ? 'alarm' : last === 'family' || last === 'neighbour' || last === 'everyone' ? 'telegram' : 'step')
      say('Step Functions', stepText(last ?? '') ?? last ?? t('step', 'क़दम'), last === 'close' || last === 'ack' ? 'ok' : 'bad')
    }
    prev.current.steps = n
  }, [incidents, say])

  return { log, seen }
}
