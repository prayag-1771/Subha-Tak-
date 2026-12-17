import { SFNClient, SendTaskSuccessCommand } from '@aws-sdk/client-sfn'
import { UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { ddb, env, getRoom, log, patchRoom } from './shared.ts'

const sfn = new SFNClient({})

/**
 * Someone responded (the "I'm awake" button in the room, or a Telegram button):
 * release the waiting alert chain so it stops escalating and watches the air until it clears.
 */
export async function acknowledge(roomId: string, by: string): Promise<boolean> {
  const room = await getRoom(roomId)
  const w = room?.waiting
  if (!w) return false
  try {
    await sfn.send(new SendTaskSuccessCommand({ taskToken: w.token, output: JSON.stringify({ ack: true, by }) }))
  } catch (e) {
    // the step already timed out and moved on; the response still counts for the record
    log('ack-late', { roomId, error: String(e).slice(0, 120) })
  }
  await patchRoom(roomId, { waiting: undefined })
  if (w.incidentId) {
    await ddb.send(
      new UpdateCommand({
        TableName: env.incidents,
        Key: { roomId, incidentId: w.incidentId },
        UpdateExpression: 'SET ackBy = if_not_exists(ackBy, :b), ackAt = if_not_exists(ackAt, :t), #s = :s, steps = list_append(if_not_exists(steps, :empty), :step)',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':b': by, ':t': Date.now(), ':s': 'acknowledged', ':empty': [], ':step': [{ at: Date.now(), step: 'ack', by, waitingAt: w.step }] },
      }),
    )
  }
  log('ack', { roomId, by, step: w.step })
  return true
}
