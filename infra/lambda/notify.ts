// One handler for every step the two Step Functions flows take: speaking in the room, messaging
// family and neighbours, switching the fan, checking whether the air has cleared, and closing.
// The flows decide the order and the waiting; this file only carries out each step.
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda'
import { SFNClient, SendTaskSuccessCommand } from '@aws-sdk/client-sfn'
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'
import { UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { SCREEN_LINES, clockHi, messages, type Message } from '../../core/src/index.ts'
import { ddb, desire, env, getRoom, log, patchRoom, publish, type Contact, type Room } from './shared.ts'
import { friendly, speak } from './voice.ts'
import { alert, tg } from './telegram-api.ts'

const sfn = new SFNClient({})
const lambda = new LambdaClient({})
const ssm = new SSMClient({})

/** The phone stack's dialler, if SubahTakPhone is deployed (it writes its name here); looked up once per container. */
let phoneFn: Promise<string | undefined> | undefined
const phoneDialler = () =>
  (phoneFn ??= ssm
    .send(new GetParameterCommand({ Name: '/subahtak/phone/neighbour-fn' }))
    .then((r) => r.Parameter?.Value || undefined)
    .catch(() => undefined))

/** Hands the neighbour step to the phone stack as well: it phones the room's neighbours ("press 1 if you are going"),
 *  or, with no number attached, only logs who it would call. Their key releases the chain with the same token. */
async function phoneNeighbours(room: Room, input: Input): Promise<boolean> {
  const fn = await phoneDialler()
  if (!fn) return false
  try {
    const Payload = Buffer.from(JSON.stringify({ kind: 'neighbour', roomId: room.roomId, incidentId: input.incidentId, person: room.person, taskToken: input.taskToken }))
    await lambda.send(new InvokeCommand({ FunctionName: fn, InvocationType: 'Event', Payload }))
    return true
  } catch (e) {
    log('phone-failed', { roomId: room.roomId, error: String(e).slice(0, 200) })
    return false
  }
}
const MIN = 60_000

type Step = 'bedtime' | 'safe' | 'room-alarm' | 'family' | 'neighbour' | 'everyone' | 'check' | 'close' | 'unresolved'

interface Input {
  step: Step
  roomId: string
  incidentId?: string
  taskToken?: string
  at?: number
  window?: [number, number]
  settle?: number
  cause?: 'air' | 'oxygen'
}

async function addStep(room: Room, incidentId: string | undefined, step: string, detail: Record<string, unknown>) {
  if (!incidentId) return
  await ddb.send(
    new UpdateCommand({
      TableName: env.incidents,
      Key: { roomId: room.roomId, incidentId },
      UpdateExpression: 'SET steps = list_append(if_not_exists(steps, :empty), :s)',
      ExpressionAttributeValues: { ':empty': [], ':s': [{ at: Date.now(), step, ...detail }] },
    }),
  )
}

/** Tell the room's phone (and real hardware) what to say and whether the alarm is sounding. */
async function toRoom(room: Room, kind: string, msg: Message, opts: { alarm: boolean; text?: string; by?: string }) {
  const id = `${kind}-${Date.now()}`
  const text = opts.text ?? msg.hi
  const audioUrl = await speak(text, 'hi', `${room.roomId}/${id}`)
  const lastMessage = { id, kind, hi: text, en: msg.en, audioUrl, at: Date.now(), alarm: opts.alarm, by: opts.by }
  await patchRoom(room.roomId, { lastMessage })
  await publish(`subahtak/${room.roomId}/command`, { type: 'say', ...lastMessage })
  if (SCREEN_LINES[kind]) await desire(room, { screen: SCREEN_LINES[kind] })
  return audioUrl
}

async function setFan(room: Room, on: boolean) {
  if (!room.hasFan) return false
  await publish(`subahtak/${room.roomId}/command`, { type: 'fan', on })
  await desire(room, { fan: on })
  if (room.kind === 'sim') {
    await ddb
      .send(
        new UpdateCommand({
          TableName: env.rooms,
          Key: { roomId: room.roomId },
          UpdateExpression: 'SET sim.controls.fan = :on',
          ConditionExpression: 'attribute_exists(sim)',
          ExpressionAttributeValues: { ':on': on },
        }),
      )
      .catch(() => undefined)
  }
  return true
}

async function waitFor(room: Room, input: Input, step: string) {
  await patchRoom(room.roomId, { waiting: { token: input.taskToken!, step, since: Date.now(), incidentId: input.incidentId ?? '' } })
}

async function tellContacts(room: Room, contacts: Contact[], msg: Message, withButton: boolean) {
  if (!contacts.length) return 0
  const audioUrl = await speak(msg.hi, 'hi', `${room.roomId}/contact-${Date.now()}`)
  const sent = await Promise.all(contacts.map((c) => alert(c.chatId, msg.hi, msg.en, audioUrl, withButton ? room.roomId : undefined)))
  return sent.filter(Boolean).length
}

export async function handler(input: Input): Promise<Record<string, unknown>> {
  const room = await getRoom(input.roomId)
  if (!room) throw new Error(`room ${input.roomId} not found`)
  const contacts = room.contacts ?? []
  const family = contacts.filter((c) => c.role === 'family')
  const neighbours = contacts.filter((c) => c.role === 'neighbour')
  log('step', { roomId: room.roomId, step: input.step, incidentId: input.incidentId })

  switch (input.step) {
    case 'bedtime': {
      const at = input.at ?? Date.now()
      const msg = input.cause === 'oxygen' ? messages.oxygenWarning(at, room.heater) : messages.bedtimeWarning(at, room.heater)
      const words = friendly(msg, [clockHi(at), 'खिड़की'])
      const { text, by } = await words
      await toRoom(room, 'bedtime', msg, { alarm: false, text, by })
      await Promise.all(
        family.map((c) =>
          tg('sendMessage', {
            chat_id: c.chatId,
            text:
              input.cause === 'oxygen'
                ? `🌙 ${room.person}: आज रात बंद कमरे में ${clockHi(at)} से ही ऑक्सीजन ख़तरनाक हद तक कम हो सकती है। हमने उन्हें खिड़की खोलने को कह दिया है।\n\nHeads-up: tonight the oxygen in ${room.person}'s shut room could run dangerously low as early as that time. We have asked them to open the window.`
                : `🌙 ${room.person}: आज रात कमरे की हवा लगभग ${clockHi(at)} तक ख़तरनाक हो सकती है। हमने उन्हें खिड़की खोलने को कह दिया है।\n\nHeads-up: tonight ${room.person}'s room could turn dangerous by about that time. We have asked them to open the window.`,
          }),
        ),
      )
      return { spoke: true, by }
    }
    case 'safe': {
      await toRoom(room, 'safe', messages.safeTonight(), { alarm: false })
      await Promise.all(family.map((c) => tg('sendMessage', { chat_id: c.chatId, text: `✅ ${room.person}: कमरा अब आज रात सुरक्षित दिख रहा है।\n\nThe room now looks safe for tonight.` })))
      return { spoke: true }
    }
    case 'room-alarm': {
      await toRoom(room, 'alarm', messages.alarm(room.heater), { alarm: true })
      const fan = await setFan(room, true)
      await waitFor(room, input, 'room')
      await addStep(room, input.incidentId, 'room-alarm', { fan })
      return { waiting: 'room' }
    }
    case 'family':
    case 'neighbour': {
      const who = input.step === 'family' ? family : neighbours
      const msg = input.step === 'family' ? messages.family(room.person) : messages.neighbour(room.person)
      const sent = await tellContacts(room, who, msg, true)
      const phoned = input.step === 'neighbour' ? await phoneNeighbours(room, input) : false
      await addStep(room, input.incidentId, input.step, phoned ? { sent, phoned } : { sent })
      if (!sent) {
        // nobody to reach at this step: move the chain on straight away
        await sfn.send(new SendTaskSuccessCommand({ taskToken: input.taskToken!, output: JSON.stringify({ ack: false, skipped: true }) }))
        return { skipped: true }
      }
      await waitFor(room, input, input.step)
      return { waiting: input.step, sent }
    }
    case 'everyone': {
      const sent = await tellContacts(room, contacts, messages.family(room.person), true)
      await addStep(room, input.incidentId, 'everyone', { sent })
      return { sent }
    }
    case 'check': {
      const s = room.state
      const since = room.episode?.clearSince
      const clear = !room.episode?.incidentId || (since !== undefined && s !== undefined && s.t - since >= 2 * MIN)
      return { clear, index: s?.index ?? null }
    }
    case 'close':
    case 'unresolved': {
      const resolved = input.step === 'close'
      if (resolved) {
        const msg = messages.allClear(room.person)
        await toRoom(room, 'all-clear', msg, { alarm: false })
        await tellContacts(room, contacts, msg, false)
      }
      await setFan(room, false)
      await patchRoom(room.roomId, { waiting: undefined, closedIncidentId: input.incidentId })
      if (input.incidentId) {
        await ddb.send(
          new UpdateCommand({
            TableName: env.incidents,
            Key: { roomId: room.roomId, incidentId: input.incidentId },
            UpdateExpression: 'SET #s = :s, closedAt = :c',
            ExpressionAttributeNames: { '#s': 'status' },
            ExpressionAttributeValues: { ':s': resolved ? 'closed' : 'unresolved', ':c': Date.now() },
          }),
        )
      }
      return { closed: resolved }
    }
  }
}
