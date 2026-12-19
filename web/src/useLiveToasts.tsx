// Live toasts: when the room says something new or the alert chain takes a step, the page says so too.
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import type { Incident, RoomView } from './api.ts'
import { t } from './lang.ts'

const said = (): Record<string, [string, 'warning' | 'error' | 'success' | 'info']> => ({
  bedtime: [t('Bedtime warning spoken in Hindi', 'सोने से पहले की चेतावनी हिन्दी में बोली गई'), 'warning'],
  alarm: [t('Alarm sounding in the room · fan switched on', 'कमरे में अलार्म बज रहा है · पंखा चालू'), 'error'],
  'all-clear': [t('Air clean again · incident closed', 'हवा फिर साफ़ · अलर्ट बंद'), 'success'],
  safe: [t('Room looks safe for tonight', 'आज रात कमरा सुरक्षित लगता है'), 'success'],
})
const steps = (): Record<string, string> => ({
  family: t('Family alerted on Telegram', 'परिवार को टेलीग्राम पर बताया गया'),
  neighbour: t('Neighbour asked to knock on the door', 'पड़ोसी से दरवाज़ा खटखटाने को कहा'),
  everyone: t('Everyone alerted', 'सबको बताया गया'),
  ack: t('Someone responded', 'किसी ने जवाब दिया'),
})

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
    const [title, kind] = said()[m.kind] ?? [m.kind, 'info']
    toast[kind](title, { description: m.hi, duration: 7000 })
  }, [room?.lastMessage?.id])

  useEffect(() => {
    if (!incident) return
    const n = incident.steps.length
    if (seenIncident.current !== incident.incidentId) {
      const fresh = seenIncident.current !== undefined
      seenIncident.current = incident.incidentId
      seenSteps.current = fresh ? 0 : n
      if (fresh) toast.error(t('Air crossed the danger line', 'हवा ने ख़तरे की रेखा पार की'), { description: t('AWS Step Functions started the night alert chain', 'AWS Step Functions ने रात की अलर्ट कड़ी शुरू की'), duration: 7000 })
    }
    const from = seenSteps.current ?? n
    const names = steps()
    for (const s of incident.steps.slice(from)) if (names[s.step]) toast(names[s.step], { description: s.by ? t(`by ${s.by}`, `${s.by} की ओर से`) : 'Step Functions', duration: 6000 })
    seenSteps.current = n
  }, [incident?.incidentId, incident?.steps.length])
}
