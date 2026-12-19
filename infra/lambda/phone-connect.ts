// The Lambda the two Amazon Connect flows call.
//   bedtime: reads the keys the family pressed (contact attributes heater, size, window, sleepers, build), plays the
//     night with core's callForecast, the same forecast the planner and the box give, and returns the two prompts.
//   neighbour: the neighbour pressed 1 (going) or 2 (cannot). 1 acknowledges the room through the main API, as the
//     Telegram "I am on it" button does; 2 moves the alert chain on now with its task token.
import { SFNClient, SendTaskSuccessCommand } from '@aws-sdk/client-sfn'
import { CALL_LINES, callDescription, callForecast, callParts, neighbourAnswer, readAnswers, type CallAnswers } from '../../core/src/index.ts'
import { describeAir } from './air.ts'
import { log, phoneEnv } from './phone-shared.ts'

const sfn = new SFNClient({})

interface ConnectEvent {
  Details: { ContactData: { Attributes?: Record<string, string>; ContactId?: string }; Parameters?: Record<string, string> }
}

/** SageMaker's rate for the described room, if it answers within the call's patience; the leakage rules otherwise. */
async function modelRate(answers: CallAnswers): Promise<number | undefined> {
  const room = readAnswers(answers)
  const d = room && callDescription(room)
  if (!d) return undefined
  const timeout = new Promise<undefined>((ok) => setTimeout(() => ok(undefined), 2500))
  const asked = describeAir([d])
    .then((r) => r?.[0])
    .catch(() => undefined)
  return Promise.race([asked, timeout])
}

export async function handler(event: ConnectEvent): Promise<Record<string, string>> {
  const p = event.Details.Parameters ?? {}
  const a = event.Details.ContactData.Attributes ?? {}
  if (p.kind === 'neighbour') return neighbour(p.key, a)
  const answers: CallAnswers = { heater: a.heater, size: a.size, window: a.window, sleepers: a.sleepers, build: a.build }
  const room = readAnswers(answers)
  if (!room) {
    log('bedtime-call', { ok: 0, reason: 'answers missing' })
    return { p1: CALL_LINES.unavailable.hi, p2: CALL_LINES.closing.hi, risky: 'unknown' }
  }
  const ach = await modelRate(answers)
  const f = callForecast(room, { now: Date.now(), ach, sensitive: a.sensitive === '1' })
  // the keys and the outcome only: never the number that was called
  log('bedtime-call', { ok: 1, heater: room.heater, size: room.size, window: room.window, sleepers: room.sleepers, build: room.build ?? 'unknown', risky: f.risky ? 1 : 0, cause: f.cause, achSource: f.achSource })
  return { ...callParts(f.lines), risky: f.risky ? 'yes' : 'no' }
}

async function neighbour(key: string | undefined, a: Record<string, string>): Promise<Record<string, string>> {
  const answer = neighbourAnswer(key)
  const by = 'neighbour, by phone'
  try {
    if (answer === 'going') {
      // the same path as the Telegram button: the room's waiting step is released and the incident records who answered
      const viaApi =
        phoneEnv.apiUrl && a.roomId ? await fetch(`${phoneEnv.apiUrl}/rooms/${encodeURIComponent(a.roomId)}/ack`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ by }) }).then((r) => r.ok) : false
      if (!viaApi && a.token) await sfn.send(new SendTaskSuccessCommand({ taskToken: a.token, output: JSON.stringify({ ack: true, by }) }))
    } else if (answer === 'cannot' && a.token) {
      // not acknowledged: the chain's next step (everyone) runs now instead of after the step's three minutes
      await sfn.send(new SendTaskSuccessCommand({ taskToken: a.token, output: JSON.stringify({ ack: false, declined: true, by }) }))
    }
    log('neighbour-answer', { roomId: a.roomId, incidentId: a.incidentId, answer: answer ?? 'none' })
    return { answer: answer ?? 'none', ok: 'yes' }
  } catch (e) {
    // the step may already have timed out and moved on; the neighbour still hears thank you
    log('neighbour-answer', { roomId: a.roomId, answer: answer ?? 'none', error: String(e).slice(0, 160) })
    return { answer: answer ?? 'none', ok: 'no' }
  }
}
