// The phone stack's own small HTTP endpoint (a Lambda function URL), for the site's call simulator (/call):
//   GET  /tonight        the scheduler's last run, the last check and the last neighbour call: counts only, no numbers
//   POST /tonight/check  check tonight's lows now (never dials; at most once every five minutes)
//   POST /speak          {answers, at, ach?, sensitive?}: the bedtime call's forecast lines for those keys, spoken by
//                        Polly's Kajal. The words are worked out here with core's callForecast, never taken from the
//                        request, and each sentence is recorded once and kept in S3.
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { APIGatewayProxyEventV2 } from 'aws-lambda'
import { CALL_HOUR, COLD_NIGHT_C, callForecast, readAnswers, type CallAnswers } from '../../core/src/index.ts'
import { checkTonight, dialling, ensureSamples, getItem, log, phoneEnv, SAMPLE_AREAS, SAMPLE_FAMILIES, type Run } from './phone-shared.ts'

const polly = new PollyClient({})
const s3 = new S3Client({})
const HOUR = 3_600_000

const json = (statusCode: number, body: unknown) => ({ statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) })

/** The same short hash the site names its recordings with (web/src/replay.ts clipOf). */
function clip(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

async function recording(text: string): Promise<string | undefined> {
  const Key = `call/${clip(text)}.mp3`
  try {
    const have = await s3
      .send(new HeadObjectCommand({ Bucket: phoneEnv.bucket, Key }))
      .then(() => true)
      .catch(() => false)
    if (!have) {
      const r = await polly.send(new SynthesizeSpeechCommand({ Engine: 'neural', VoiceId: 'Kajal', LanguageCode: 'hi-IN', OutputFormat: 'mp3', Text: text }))
      await s3.send(new PutObjectCommand({ Bucket: phoneEnv.bucket, Key, Body: await r.AudioStream!.transformToByteArray(), ContentType: 'audio/mpeg' }))
    }
    return await getSignedUrl(s3, new GetObjectCommand({ Bucket: phoneEnv.bucket, Key }), { expiresIn: 86_400 })
  } catch (e) {
    log('polly-failed', { error: String(e).slice(0, 160) })
    return undefined
  }
}

export async function handler(event: APIGatewayProxyEventV2) {
  const method = event.requestContext.http.method
  const path = event.rawPath.replace(/\/+$/, '')
  const body = () => JSON.parse((event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : event.body) || '{}')

  if (method === 'GET' && (path === '/tonight' || path === '')) {
    await ensureSamples()
    const [scheduled, check, neighbour, dial] = await Promise.all([getItem<Run>('run', 'latest'), getItem<Run>('run', 'check'), getItem('neighbour-run', 'latest'), dialling()])
    return json(200, {
      scheduled,
      check,
      neighbour,
      threshold: COLD_NIGHT_C,
      callHour: CALL_HOUR,
      dialling: dial.on,
      numberAttached: Boolean(dial.number),
      samples: { areas: SAMPLE_AREAS.length, families: SAMPLE_FAMILIES.length },
    })
  }

  if (method === 'POST' && path === '/tonight/check') {
    const last = await getItem<Run>('run', 'check')
    if (last && Date.now() - last.at < 5 * 60_000) return json(200, { run: last, cached: true })
    // a check from the site never dials, whatever the switches say
    return json(200, { run: await checkTonight('check') })
  }

  if (method === 'POST' && path === '/speak') {
    const b = body() as { answers?: CallAnswers; at?: number; ach?: number; sensitive?: boolean }
    const room = b.answers && typeof b.answers === 'object' ? readAnswers(b.answers) : undefined
    if (!room) return json(400, { error: 'send the keys: {answers: {heater, size, window, sleepers, build}, at}' })
    const now = Date.now()
    const at = typeof b.at === 'number' && Math.abs(b.at - now) < 36 * HOUR ? b.at : now
    const ach = typeof b.ach === 'number' && b.ach >= 0.05 && b.ach <= 10 ? b.ach : undefined
    const f = callForecast(room, { now: at, ach, sensitive: b.sensitive === true })
    const lines = await Promise.all(f.lines.map(async (l) => ({ ...l, url: await recording(l.hi) })))
    return json(200, { risky: f.risky, cause: f.cause, at: f.at, achSource: f.achSource, lines })
  }

  return json(404, { error: 'not found' })
}
