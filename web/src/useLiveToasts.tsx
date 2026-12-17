// Live toasts: when the room says something new or the alert chain takes a step, the page says so too.
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import type { Incident, RoomView } from './api.ts'

const SAID: Record<string, [string, 'warning' | 'error' | 'success' | 'info']> = {
  bedtime: ['Bedtime warning spoken in Hindi', 'warning'],
  alarm: ['Alarm sounding in the room · fan switched on', 'error'],
  'all-clear': ['Air clean again · incident closed', 'success'],
  safe: ['Room looks safe for tonight', 'success'],
}
const STEPS: Record<string, string> = {
  family: 'Family alerted on Telegram',
  neighbour: 'Neighbour asked to knock on the door',
  everyone: 'Everyone alerted',
  ack: 'Someone responded',
}

export function useLiveToasts(room?: RoomView, incident?: Incident) {
  const seenMsg = useRef<string | undefined>(undefined)
  const seenSteps = useRef<number | undefined>(undefined)
  const seenIncident = useRef<string | undefined>(undefined)

  useEffect(() => {
    const m = room?.lastMessage
    if (!m) return
    if (seenMsg.current === undefined) {
      seenMsg.current = m.id // the first load is history, not news
      return
    }
    if (seenMsg.current === m.id) return
    seenMsg.current = m.id
    const [title, kind] = SAID[m.kind] ?? [m.kind, 'info']
    toast[kind](title, { description: m.hi, duration: 7000 })
  }, [room?.lastMessage?.id])

  useEffect(() => {
    if (!incident) return
    const n = incident.steps.length
    if (seenIncident.current !== incident.incidentId) {
      const fresh = seenIncident.current !== undefined
      seenIncident.current = incident.incidentId
      seenSteps.current = fresh ? 0 : n
      if (fresh) toast.error('Air crossed the danger line', { description: 'AWS Step Functions started the night alert chain', duration: 7000 })
    }
    const from = seenSteps.current ?? n
    for (const s of incident.steps.slice(from)) if (STEPS[s.step]) toast(STEPS[s.step], { description: s.by ? `by ${s.by}` : 'Step Functions', duration: 6000 })
    seenSteps.current = n
  }, [incident?.incidentId, incident?.steps.length])
}
