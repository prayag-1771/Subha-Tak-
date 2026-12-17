import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime'
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'
import type { Message } from '../../core/src/index.ts'
import { env, log } from './shared.ts'

const polly = new PollyClient({})
const s3 = new S3Client({})
const bedrock = new BedrockRuntimeClient({})
const ssm = new SSMClient({})

const params = new Map<string, string | undefined>()
export async function param(name: string, decrypt = false): Promise<string | undefined> {
  if (params.has(name)) return params.get(name)
  try {
    const r = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: decrypt }))
    params.set(name, r.Parameter?.Value)
  } catch {
    params.set(name, undefined)
  }
  return params.get(name)
}

/** Speak a sentence with Amazon Polly's neural Kajal voice, keep the MP3 in S3, return a link that works for a day. */
export async function speak(text: string, lang: 'hi' | 'en', key: string): Promise<string | undefined> {
  try {
    const r = await polly.send(
      new SynthesizeSpeechCommand({ Engine: 'neural', VoiceId: 'Kajal', LanguageCode: lang === 'hi' ? 'hi-IN' : 'en-IN', OutputFormat: 'mp3', Text: text }),
    )
    const audio = await r.AudioStream!.transformToByteArray()
    const Key = `audio/${key}-${lang}.mp3`
    await s3.send(new PutObjectCommand({ Bucket: env.bucket, Key, Body: audio, ContentType: 'audio/mpeg' }))
    return await getSignedUrl(s3, new GetObjectCommand({ Bucket: env.bucket, Key }), { expiresIn: 86_400 })
  } catch (e) {
    log('polly-failed', { error: String(e) })
    return undefined
  }
}

/**
 * Let a Bedrock model make the bedtime warning sound like family, not a machine.
 * The template already holds the decision (the time and the instruction); the model may only
 * reword it, and its answer is thrown away unless every required phrase survives intact.
 */
export async function friendly(message: Message, mustKeep: string[]): Promise<{ text: string; by: 'bedrock' | 'template' }> {
  const modelId = await param('/subahtak/bedrock/model')
  if (!modelId) return { text: message.hi, by: 'template' }
  const started = Date.now()
  try {
    const r = await bedrock.send(
      new ConverseCommand({
        modelId,
        system: [
          {
            text: 'You write short, warm safety messages in simple Hindi (Devanagari) for a family in North India. Never change any time, number or instruction. Never add medical advice. Reply with the message only.',
          },
        ],
        messages: [
          {
            role: 'user',
            content: [
              {
                text: `Rewrite this message so it sounds like a caring family member speaking, in at most two short sentences. Keep these exact phrases unchanged: ${mustKeep.map((p) => `"${p}"`).join(', ')}.\n\nMessage: ${message.hi}`,
              },
            ],
          },
        ],
        inferenceConfig: { maxTokens: 220, temperature: 0.4 },
      }),
    )
    const text = r.output?.message?.content?.map((c) => c.text ?? '').join('').trim() ?? ''
    const ok = text.length > 10 && text.length < 450 && mustKeep.every((p) => text.includes(p))
    log('bedrock', { ok: ok ? 1 : 0, latencyMs: Date.now() - started, outputTokens: r.usage?.outputTokens ?? 0 })
    return ok ? { text, by: 'bedrock' } : { text: message.hi, by: 'template' }
  } catch (e) {
    log('bedrock', { ok: 0, latencyMs: Date.now() - started, outputTokens: 0, error: String(e).slice(0, 200) })
    return { text: message.hi, by: 'template' }
  }
}
