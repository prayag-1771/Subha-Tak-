// The dialler. Two callers:
//   EventBridge Scheduler, every night at 9:30 PM India time: {kind: 'nightly'} checks each registered area's
//     overnight low and phones the families there with the bedtime call when the night is very cold.
//   The alert chain's neighbour step (notify, in the main stack): {kind: 'neighbour', roomId, incidentId, person,
//     taskToken} phones the room's neighbours with "press 1 if you are going"; the key comes back through the
//     neighbour flow's Lambda (phone-connect) and moves the chain on with the task token.
// No call is placed unless a phone number is attached AND calls are switched on, and a sample is never dialled.
// Without both, each run logs "would call N families in <area>" and carries on.
import { ConnectClient, StartOutboundVoiceContactCommand } from '@aws-sdk/client-connect'
import { PutCommand } from '@aws-sdk/lib-dynamodb'
import { e164, neighbourCall, type Family } from '../../core/src/index.ts'
import { checkTonight, ddb, dialling, ensureSamples, log, neighboursOf, phoneEnv, type Neighbour } from './phone-shared.ts'

const connect = new ConnectClient({})

type Input = { kind: 'nightly' } | { kind: 'neighbour'; roomId: string; incidentId?: string; person: string; taskToken?: string }

async function call(flowId: string, to: string, from: string, attributes: Record<string, string>): Promise<boolean> {
  try {
    await connect.send(new StartOutboundVoiceContactCommand({ InstanceId: phoneEnv.instanceId, ContactFlowId: flowId, DestinationPhoneNumber: e164(to), SourcePhoneNumber: from, Attributes: attributes }))
    return true
  } catch (e) {
    log('call-failed', { flow: flowId === phoneEnv.bedtimeFlowId ? 'bedtime' : 'neighbour', error: String(e).slice(0, 200) })
    return false
  }
}

export async function handler(input: Input): Promise<Record<string, unknown>> {
  if (input.kind === 'neighbour') return neighbours(input)
  const dial = await dialling()
  const place = dial.on && phoneEnv.instanceId ? (f: Family) => (f.sample ? Promise.resolve(false) : call(phoneEnv.bedtimeFlowId, f.phone, dial.number!, { area: f.areaId, sensitive: f.sensitive ? '1' : '0' })) : undefined
  const run = await checkTonight('scheduled', place)
  return { wouldCall: run.wouldCall, called: run.called, cold: run.areas.filter((a) => a.cold).map((a) => a.id) }
}

async function neighbours(input: Extract<Input, { kind: 'neighbour' }>) {
  await ensureSamples()
  const list = await neighboursOf(input.roomId)
  const dial = await dialling()
  const words = neighbourCall(input.person)
  const attributes = {
    roomId: input.roomId,
    incidentId: input.incidentId ?? '',
    token: input.taskToken ?? '',
    prompt: words.prompt.hi,
    again: words.again.hi,
    going: words.going.hi,
    cannot: words.cannot.hi,
    noAnswer: words.noAnswer.hi,
  }
  let called = 0
  for (const n of list as Neighbour[]) if (dial.on && phoneEnv.instanceId && !n.sample && (await call(phoneEnv.neighbourFlowId, n.phone, dial.number!, attributes))) called++
  const wouldCall = list.length - called
  if (wouldCall) console.log(`would call ${wouldCall} ${wouldCall === 1 ? 'neighbour' : 'neighbours'} of room ${input.roomId}`)
  log('neighbour-calls', { roomId: input.roomId, incidentId: input.incidentId, neighbours: list.length, called, wouldCall })
  await ddb.send(new PutCommand({ TableName: phoneEnv.table, Item: { pk: 'neighbour-run', sk: 'latest', at: Date.now(), roomId: input.roomId, incidentId: input.incidentId, neighbours: list.length, called, wouldCall } }))
  return { called, wouldCall }
}
