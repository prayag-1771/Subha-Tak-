// Ask Subah Tak: answers a question from the vetted documents in knowledge/ only, in Hindi or English.
//   1. core's screen refuses what must never be answered (gas amounts, keeping a room shut, diagnosis) before anything else
//   2. a rate limit per address and per day (DynamoDB), so the page cannot be used to run up a bill
//   3. Amazon Bedrock Guardrails screens the question (denied topics, prompt attacks, phone numbers masked)
//   4. a Hindi/English search over the documents, bundled into this function
//   5. a Bedrock model writes the answer from the passages it found, cited, and the guardrail screens it again; when the
//      account cannot call a model (this one's on-demand quota is 0), or the answer drifts, the passages answer word for
//      word instead. Either way every sentence comes from a document a person checked, and names its sources.
import { BedrockRuntimeClient, ApplyGuardrailCommand, ConverseCommand } from '@aws-sdk/client-bedrock-runtime'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { createHash } from 'node:crypto'
import type { APIGatewayProxyEventV2 } from 'aws-lambda'
import {
  ASK_MAX_CHARS,
  askLanguage,
  askPrompt,
  askRefusal,
  extractiveAnswer,
  hasGasAmounts,
  knowledgeIndex,
  numberCitations,
  parseKnowledge,
  screenQuestion,
  searchKnowledge,
  type AskAnswer,
  type AskLang,
  type AskRefusal,
  type KnowledgeDoc,
} from '../../core/src/index.ts'

// the documents, put in by infra/build.mjs from knowledge/<lang>/*.md
declare const __KNOWLEDGE__: string[]
const DOCS: KnowledgeDoc[] = __KNOWLEDGE__.map(parseKnowledge)
const INDEX = knowledgeIndex(DOCS)
const TITLES = new Map(DOCS.map((d) => [`${d.lang}#${d.id}`, d]))

const bedrock = new BedrockRuntimeClient({})
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const env = {
  table: process.env.LIMITS_TABLE!,
  guardrail: process.env.GUARDRAIL_ID ?? '',
  version: process.env.GUARDRAIL_VERSION ?? 'DRAFT',
  model: process.env.MODEL_ID ?? 'amazon.nova-lite-v1:0',
  perHour: Number(process.env.PER_HOUR ?? 20),
  perDay: Number(process.env.PER_DAY ?? 1500),
}
const HOUR = 3_600_000

const log = (metric: string, fields: Record<string, unknown>) => console.log(JSON.stringify({ metric, ...fields }))
const json = (statusCode: number, body: unknown) => ({ statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) })
const refused = (reason: AskRefusal, lang: AskLang): AskAnswer => ({ outcome: 'refused', lang, reason, answer: askRefusal(reason, lang), citations: [] })

/** One more question from this address this hour, and from everyone today; false past either limit. */
async function allowed(ip: string): Promise<boolean> {
  const now = Date.now()
  const who = createHash('sha256').update(ip).digest('hex').slice(0, 16)
  const bump = async (key: string, ttl: number, max: number) => {
    const r = await ddb.send(
      new UpdateCommand({
        TableName: env.table,
        Key: { key },
        UpdateExpression: 'ADD n :one SET expires = if_not_exists(expires, :ttl)',
        ExpressionAttributeValues: { ':one': 1, ':ttl': Math.floor(ttl / 1000) },
        ReturnValues: 'UPDATED_NEW',
      }),
    )
    return Number(r.Attributes?.n ?? 0) <= max
  }
  try {
    const hour = Math.floor(now / HOUR)
    const day = Math.floor(now / (24 * HOUR))
    const [mine, all] = await Promise.all([bump(`ip#${who}#${hour}`, (hour + 2) * HOUR, env.perHour), bump(`day#${day}`, (day + 2) * 24 * HOUR, env.perDay)])
    return mine && all
  } catch (e) {
    log('limit-failed', { error: String(e).slice(0, 160) })
    return true
  }
}

/** The guardrail's verdict on a text: what to go on with (masked), or blocked; undefined when it could not be asked. */
async function guard(text: string, source: 'INPUT' | 'OUTPUT'): Promise<{ blocked: boolean; topics: string[]; text: string } | undefined> {
  if (!env.guardrail) return undefined
  try {
    const r = await bedrock.send(new ApplyGuardrailCommand({ guardrailIdentifier: env.guardrail, guardrailVersion: env.version, source, content: [{ text: { text } }] }))
    const assessments = r.assessments ?? []
    const topics = assessments.flatMap((a) => a.topicPolicy?.topics?.filter((x) => x.action === 'BLOCKED').map((x) => x.name ?? '') ?? [])
    const filtered = assessments.some((a) => a.contentPolicy?.filters?.some((x) => x.action === 'BLOCKED') || a.wordPolicy?.managedWordLists?.some((x) => x.action === 'BLOCKED'))
    // a masked phone number or email comes back as {PHONE}; the marker itself is not part of the question
    return { blocked: r.action === 'GUARDRAIL_INTERVENED' && (topics.length > 0 || filtered), topics, text: (r.outputs?.[0]?.text ?? text).replace(/\{[A-Z_]+\}/g, ' ') }
  } catch (e) {
    log('guardrail-failed', { source, error: String(e).slice(0, 160) })
    return undefined
  }
}

// a model this account cannot call is not asked again for ten minutes
let modelDownUntil = 0
async function write(question: string, passages: { text: string; title: string }[], lang: AskLang): Promise<string | undefined> {
  if (Date.now() < modelDownUntil) return undefined
  const { system, user } = askPrompt(question, passages, lang)
  try {
    const t0 = Date.now()
    const r = await bedrock.send(new ConverseCommand({ modelId: env.model, system: [{ text: system }], messages: [{ role: 'user', content: [{ text: user }] }], inferenceConfig: { maxTokens: 400, temperature: 0.1 } }), {
      abortSignal: AbortSignal.timeout(8000),
    })
    const text = r.output?.message?.content
      ?.map((c) => c.text ?? '')
      .join('')
      .trim()
    log('model', { ok: Boolean(text), ms: Date.now() - t0 })
    return text || undefined
  } catch (e) {
    modelDownUntil = Date.now() + 10 * 60_000
    log('model-failed', { error: String(e).slice(0, 160) })
    return undefined
  }
}

export async function answer(raw: string, hint: AskLang | undefined, ip: string): Promise<AskAnswer> {
  const lang = askLanguage(raw, hint ?? 'en')
  const screened = screenQuestion(raw)
  if (screened) return refused(screened, lang)
  if (!(await allowed(ip))) return refused('limited', lang)

  const checked = await guard(raw, 'INPUT')
  // a denied topic gets the same helpful refusal as core's own screen: the safe way, or why there is no safe amount
  if (checked?.blocked) return refused(checked.topics.includes('Gas amounts') ? 'quantity' : checked.topics.includes('Defeating safety') ? 'unsafe' : 'blocked', lang)
  const question = checked?.text ?? raw

  // a myth's section is headed by the myth itself; without it the answer would begin halfway through a thought
  const hits = searchKnowledge(INDEX, question, lang).map((h) => (/^["“]/.test(h.passage.heading) ? { ...h, passage: { ...h.passage, text: `${h.passage.lang === 'hi' ? 'ग़लतफ़हमी' : 'Myth'}: ${h.passage.heading} ${h.passage.text}` } } : h))
  if (!hits.length) return refused('nothing', lang)
  const passageDocs = hits.map((h) => h.passage.doc)
  const passages = hits.map((h) => ({ text: h.passage.text, title: TITLES.get(`${h.passage.lang}#${h.passage.doc}`)?.title ?? h.passage.doc }))

  let text = await write(question, passages, lang)
  let writer: 'model' | 'passages' = 'model'
  if (text && (text === 'NO_ANSWER' || hasGasAmounts(text) || !/\[\d/.test(text))) text = undefined
  if (text) {
    const out = await guard(text, 'OUTPUT')
    if (out?.blocked) text = undefined
  }
  if (!text) {
    text = extractiveAnswer(hits)
    writer = 'passages'
  }
  const cited = numberCitations(text, passageDocs)
  const citations = cited.docs.map((doc, i) => {
    const d = TITLES.get(`${lang}#${doc}`) ?? DOCS.find((x) => x.id === doc)!
    return { n: i + 1, doc, title: d.title, sources: d.sources }
  })
  return { outcome: 'answered', lang, answer: cited.answer, citations, mode: { retrieval: 'local', writer } }
}

export async function handler(event: APIGatewayProxyEventV2) {
  const method = event.requestContext.http.method
  if (method === 'GET') return json(200, { documents: DOCS.length, passages: INDEX.passages.length, guardrail: Boolean(env.guardrail), maxChars: ASK_MAX_CHARS })
  if (method !== 'POST') return json(405, { error: 'POST {q, lang?}' })
  let body: { q?: unknown; lang?: unknown }
  try {
    body = JSON.parse((event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : event.body) || '{}')
  } catch {
    return json(400, { error: 'send JSON: {q, lang?}' })
  }
  const q = typeof body.q === 'string' ? body.q : ''
  const hint = body.lang === 'hi' || body.lang === 'en' ? body.lang : undefined
  const t0 = Date.now()
  try {
    const a = await answer(q.slice(0, ASK_MAX_CHARS * 4), hint, event.requestContext.http.sourceIp ?? 'unknown')
    log('ask', { outcome: a.outcome, reason: a.reason, lang: a.lang, writer: a.mode?.writer, citations: a.citations.length, ms: Date.now() - t0 })
    return json(200, a)
  } catch (e) {
    log('ask-failed', { error: String(e).slice(0, 200) })
    return json(200, refused('unavailable', hint ?? 'en'))
  }
}
