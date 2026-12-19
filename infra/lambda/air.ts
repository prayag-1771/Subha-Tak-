// The air model: a SageMaker serverless endpoint (XGBoost, trained by scripts/train-air.mjs) that reads how a room
// is built and answers how fast it changes its air with the window and door shut. The oxygen estimate uses it
// on a room's first night, before its own curve has said enough.
import { InvokeEndpointCommand, SageMakerRuntimeClient } from '@aws-sdk/client-sagemaker-runtime'
import { featureRow, type RoomDescription } from '../../core/src/index.ts'

const sm = new SageMakerRuntimeClient({ maxAttempts: 2 })
const endpoint = process.env.AIR_ENDPOINT ?? 'subahtak-air'

/** The model's air changes an hour for each room, in order; undefined when no model is deployed. */
export async function describeAir(rooms: RoomDescription[]): Promise<number[] | undefined> {
  if (!rooms.length) return []
  try {
    const r = await sm.send(new InvokeEndpointCommand({ EndpointName: endpoint, ContentType: 'text/csv', Accept: 'text/csv', Body: rooms.map((d) => featureRow(d).join(',')).join('\n') }))
    const xs = new TextDecoder()
      .decode(r.Body)
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map(Number)
    if (xs.length !== rooms.length || xs.some((x) => !Number.isFinite(x))) throw new Error(`the air model answered ${xs.length} values for ${rooms.length} rooms`)
    // trained on the log of the rate, so a room is never told it changes its air a negative number of times
    return xs.map((x) => Math.round(Math.exp(x) * 1000) / 1000)
  } catch (e) {
    const err = e as Error
    if (/not found|Could not find endpoint/i.test(err.message)) return undefined
    throw e
  }
}

export const AIR_MODEL = `sagemaker:${endpoint}`
