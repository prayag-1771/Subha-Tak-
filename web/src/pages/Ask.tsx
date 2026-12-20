// Ask Subah Tak: questions about heaters, angithis, fresh air and what to do, answered from the vetted Hindi and
// English documents in knowledge/ only, with their sources. The cloud screens each question with a Bedrock
// guardrail (infra/lambda/ask.ts); when it cannot be reached, the page answers with the same search over the same
// documents, bundled in, and says so.
import { BookOpen, Send, ShieldCheck, Volume2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { ASK_MAX_CHARS, askLanguage, askRefusal, extractiveAnswer, knowledgeIndex, numberCitations, parseKnowledge, screenQuestion, searchKnowledge, type AskAnswer, type KnowledgeDoc } from '../../../core/src/index.ts'
import { config } from '../api.ts'
import { Foot, PageHead, Panel, Tag } from '../kit.tsx'
import { isHi, t } from '../lang.ts'
import { say } from '../speech.ts'
import { Header } from '../TopBar.tsx'

// the same documents the cloud answers from, in the page for when it cannot be reached
const FILES = import.meta.glob('../../../knowledge/*/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const DOCS: KnowledgeDoc[] = Object.values(FILES).map(parseKnowledge)

const SUGGEST: [string, string][] = [
  ['Can I sleep with the angithi in a closed room?', 'क्या बंद कमरे में अंगीठी जलाकर सो सकते हैं?'],
  ['What should I do if someone feels dizzy near the heater?', 'हीटर के पास किसी को चक्कर आए तो क्या करें?'],
  ['Is a gas heater safer than an angithi?', 'क्या गैस हीटर अंगीठी से ज़्यादा सुरक्षित है?'],
  ['How do I keep warm without a heater at night?', 'रात में बिना हीटर के गरम कैसे रहें?'],
  ['Is Subah Tak a CO alarm?', 'क्या सुबह तक CO अलार्म है?'],
  ['How many ppm of CO is safe?', 'कितना पीपीएम CO सुरक्षित है?'],
]

type Answered = AskAnswer & { where: 'cloud' | 'page'; q: string }

/** The same steps as the cloud, minus the guardrail and the model: for when the cloud cannot be reached. */
function answerHere(q: string, index: ReturnType<typeof knowledgeIndex>): Answered {
  const lang = askLanguage(q, isHi() ? 'hi' : 'en')
  const refused = screenQuestion(q)
  if (refused) return { outcome: 'refused', lang, reason: refused, answer: askRefusal(refused, lang), citations: [], where: 'page', q }
  const hits = searchKnowledge(index, q, lang).map((h) => (/^["“]/.test(h.passage.heading) ? { ...h, passage: { ...h.passage, text: `${h.passage.lang === 'hi' ? 'ग़लतफ़हमी' : 'Myth'}: ${h.passage.heading} ${h.passage.text}` } } : h))
  if (!hits.length) return { outcome: 'refused', lang, reason: 'nothing', answer: askRefusal('nothing', lang), citations: [], where: 'page', q }
  const cited = numberCitations(
    extractiveAnswer(hits),
    hits.map((h) => h.passage.doc),
  )
  const citations = cited.docs.map((doc, i) => {
    const d = DOCS.find((x) => x.id === doc && x.lang === lang) ?? DOCS.find((x) => x.id === doc)!
    return { n: i + 1, doc, title: d.title, sources: d.sources }
  })
  return { outcome: 'answered', lang, answer: cited.answer, citations, mode: { retrieval: 'local', writer: 'passages' }, where: 'page', q }
}

async function askCloud(q: string): Promise<Answered | undefined> {
  const { askUrl } = await config()
  if (!askUrl) return undefined
  try {
    const r = await fetch(askUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, lang: isHi() ? 'hi' : 'en' }), signal: AbortSignal.timeout(15_000) })
    if (!r.ok) return undefined
    const a = (await r.json()) as AskAnswer
    return a.reason === 'unavailable' ? undefined : { ...a, where: 'cloud', q }
  } catch {
    return undefined
  }
}

/** An answer's text with its [n] markers drawn as small numbered tags. */
function Cited({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\[\d+\])/).map((part, i) => {
        const m = part.match(/^\[(\d+)\]$/)
        return m ? (
          <sup key={i} className="tnum mx-0.5 rounded bg-ember/15 px-1 font-mono text-[0.75rem] text-ember">
            {m[1]}
          </sup>
        ) : (
          <span key={i}>{part}</span>
        )
      })}
    </>
  )
}

export function AskPage() {
  const index = useMemo(() => knowledgeIndex(DOCS), [])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [a, setA] = useState<Answered>()
  const box = useRef<HTMLTextAreaElement>(null)

  const ask = async (text: string) => {
    const question = text.trim()
    if (!question || busy) return
    setQ(question)
    setBusy(true)
    const got = (await askCloud(question)) ?? answerHere(question, index)
    setA(got)
    setBusy(false)
  }

  const tone = a ? (a.outcome === 'answered' ? 'good' : a.reason === 'quantity' || a.reason === 'unsafe' || a.reason === 'blocked' ? 'danger' : 'muted') : 'muted'

  return (
    <div className="min-h-dvh">
      <Header />
      <PageHead crumb={t('Ask Subah Tak', 'सुबह तक से पूछिए')} title={t('Ask about heaters, angithis and fresh air', 'हीटर, अंगीठी और हवा के बारे में पूछिए')} hi="हीटर, अंगीठी और हवा के बारे में पूछिए">
        {t(
          'In Hindi or English. Every answer comes from a short set of documents we checked against public health sources, and names them. It will not give gas amounts, diagnose anyone, or help keep a heated room shut.',
          'हिंदी या अंग्रेज़ी में। हर जवाब उन कुछ दस्तावेज़ों से आता है जिन्हें हमने सरकारी और स्वास्थ्य स्रोतों से मिलाकर जाँचा है, और उनके नाम बताता है। यह गैस की मात्रा नहीं बताता, किसी की बीमारी नहीं पहचानता, और गरम कमरे को बंद रखने में मदद नहीं करता।',
        )}
      </PageHead>
      <main className="wrap grid gap-4 pb-4">
        <section className="grid gap-4 lg:grid-cols-12">
          <Panel label={t('Your question', 'आपका सवाल')} right={<Tag>{t(`${DOCS.length / 2} documents · Hindi and English`, `${DOCS.length / 2} दस्तावेज़ · हिंदी और अंग्रेज़ी`)}</Tag>} className="lg:col-span-7">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void ask(q)
              }}
            >
              <textarea
                id="ask-q"
                ref={box}
                value={q}
                maxLength={ASK_MAX_CHARS}
                rows={2}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void ask(q)
                  }
                }}
                placeholder={t('For example: can I sleep with the gas heater on if the window is open a little?', 'जैसे: खिड़की थोड़ी खुली हो तो क्या गैस हीटर चलाकर सो सकते हैं?')}
                aria-label={t('Your question', 'आपका सवाल')}
                className="w-full resize-none rounded-xl border border-line-strong bg-surface-2 px-4 py-3 text-[1.0625rem] leading-snug text-ink outline-none placeholder:text-faint focus:border-ember"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <span className="tnum font-mono text-[0.8125rem] text-faint">
                  {q.length}/{ASK_MAX_CHARS}
                </span>
                <button type="submit" disabled={busy || !q.trim()} className="btn btn-main">
                  <Send size={16} /> {busy ? t('Looking…', 'ढूँढ रहे हैं…') : t('Ask', 'पूछिए')}
                </button>
              </div>
            </form>
            <div className="mt-4 flex flex-wrap gap-2">
              {SUGGEST.map(([en, hi]) => {
                const text = isHi() ? hi : en
                return (
                  <button key={en} type="button" onClick={() => void ask(text)} className="rounded-full border border-line-strong px-3 py-1.5 text-left text-[0.875rem] text-muted hover:border-ink hover:text-ink">
                    {text}
                  </button>
                )
              })}
            </div>

            <div className="mt-5 min-h-[180px] rounded-2xl bg-surface-2 p-5" aria-live="polite">
              {!a ? (
                <p className="text-faint">{busy ? t('Looking through the documents…', 'दस्तावेज़ों में ढूँढ रहे हैं…') : t('The answer appears here, with the documents it came from.', 'जवाब यहाँ आएगा, उन दस्तावेज़ों के साथ जिनसे वह लिया गया।')}</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[0.875rem] text-faint">“{a.q}”</p>
                    <Tag tone={tone}>{a.outcome === 'answered' ? t('From the documents', 'दस्तावेज़ों से') : t('Not answered', 'जवाब नहीं')}</Tag>
                  </div>
                  <div className={a.lang === 'hi' ? 'hindi mt-3 grid gap-3 text-[1.125rem] leading-relaxed text-ink' : 'mt-3 grid gap-3 text-[1.0625rem] leading-relaxed text-ink'}>
                    {a.answer.split(/\n\n+/).map((p, i) => (
                      <p key={i}>
                        <Cited text={p} />
                      </p>
                    ))}
                  </div>
                  {a.citations.length > 0 && (
                    <ol className="mt-4 grid gap-2 border-t border-line pt-3">
                      {a.citations.map((c) => (
                        <li key={c.n} className="flex gap-2.5 text-[0.875rem]">
                          <span className="tnum mt-0.5 h-fit rounded bg-ember/15 px-1.5 font-mono text-[0.75rem] text-ember">{c.n}</span>
                          <span className="min-w-0">
                            <span className="text-ink">{c.title}</span>
                            <span className="block text-faint">
                              {c.sources.map((s, i) => (
                                <span key={s.url}>
                                  {i > 0 && ' · '}
                                  <a href={s.url} target={s.url.startsWith('/') ? undefined : '_blank'} rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-ink">
                                    {s.label}
                                  </a>
                                </span>
                              ))}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[0.8125rem] text-faint">
                    <span>
                      {a.where === 'cloud'
                        ? a.mode?.writer === 'model'
                          ? t('Written by a Bedrock model from the passages, screened by a Bedrock guardrail', 'Bedrock मॉडल ने अंशों से लिखा, Bedrock guardrail ने जाँचा')
                          : t('The documents’ own words, screened by a Bedrock guardrail', 'दस्तावेज़ों के अपने शब्द, Bedrock guardrail से जाँचे हुए')
                        : t('Answered in this page from the same documents (the cloud could not be reached, so no guardrail)', 'इसी पन्ने में उन्हीं दस्तावेज़ों से जवाब (क्लाउड तक नहीं पहुँचे, इसलिए guardrail नहीं)')}
                    </span>
                    {a.lang === 'hi' && (
                      <button type="button" onClick={() => void say(a.answer.replace(/\[\d+\]/g, ''))} className="flex items-center gap-1.5 rounded-full px-2 py-1 hover:text-ink">
                        <Volume2 size={14} /> {t('Read aloud', 'सुनिए')}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </Panel>

          <div className="grid content-start gap-4 lg:col-span-5">
            <Panel label={t('How it answers', 'यह जवाब कैसे देता है')} right={<Tag>Bedrock Guardrails</Tag>}>
              <ol className="grid gap-3">
                {[
                  [
                    t('Refused first', 'पहले मना'),
                    t(
                      'Questions about gas amounts, keeping a heated room shut, or diagnosis get a fixed, safe reply before anything else runs.',
                      'गैस की मात्रा, गरम कमरा बंद रखने, या बीमारी पहचानने के सवालों पर कुछ और चलने से पहले ही एक तय, सुरक्षित जवाब।',
                    ),
                  ],
                  [
                    t('Screened by a guardrail', 'guardrail की जाँच'),
                    t(
                      'Amazon Bedrock Guardrails, Standard tier, reads Hindi and English: denied topics, prompt attacks, abuse; phone numbers masked.',
                      'Amazon Bedrock Guardrails, Standard tier, हिंदी और अंग्रेज़ी पढ़ता है: मना विषय, prompt attack, गाली; फ़ोन नंबर छिपाए जाते हैं।',
                    ),
                  ],
                  [
                    t('Found in the documents', 'दस्तावेज़ों में खोज'),
                    t('A Hindi/English search over the passages; if nothing matches well enough, it says so instead of guessing.', 'अंशों में हिंदी/अंग्रेज़ी खोज; अगर कुछ ठीक से न मिले, तो अंदाज़ा लगाने के बजाय यही कहता है।'),
                  ],
                  [t('Answered with sources', 'स्रोत के साथ जवाब'), t('The passages’ own words, numbered to the documents they came from.', 'अंशों के अपने शब्द, जिन दस्तावेज़ों से आए उनके नंबर के साथ।')],
                ].map(([k, v], i) => (
                  <li key={k} className="flex gap-4">
                    <span className="tnum grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-2 font-mono text-[0.875rem]">{i + 1}</span>
                    <span>
                      <span className="block font-semibold">{k}</span>
                      <span className="text-[0.9375rem] leading-snug text-muted">{v}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Panel>
            <Panel label={t('Why no AI-written answers', 'AI के लिखे जवाब क्यों नहीं')} right={<Tag tone="danger">{t('Read this', 'इसे पढ़िए')}</Tag>}>
              <p className="flex gap-3 leading-relaxed text-muted">
                <ShieldCheck size={18} className="mt-1 shrink-0 text-ok" />
                {t(
                  'The service first asks a Bedrock model to write a short answer from the passages and checks it again. Our free-plan account cannot call Bedrock’s models yet (its quota is zero), so today every answer is the documents’ own words. For safety advice that is no loss: nothing is said that a person did not check.',
                  'सेवा पहले Bedrock मॉडल से अंशों के आधार पर छोटा जवाब लिखवाती है और उसे फिर जाँचती है। हमारा फ़्री-प्लान खाता अभी Bedrock के मॉडल नहीं चला सकता (उसका कोटा शून्य है), इसलिए आज हर जवाब दस्तावेज़ों के अपने शब्दों में है। सुरक्षा की सलाह में इससे कुछ नहीं खोता: ऐसा कुछ नहीं कहा जाता जिसे किसी इंसान ने न जाँचा हो।',
                )}
              </p>
              <p className="mt-3 flex gap-3 text-[0.9375rem] leading-relaxed text-faint">
                <BookOpen size={18} className="mt-0.5 shrink-0" />
                {t(
                  'Sources include NDMA, the WHO, the US CDC and EPA and the NHS. In an emergency do not ask here: open the windows, get everyone out and call 112.',
                  'स्रोतों में NDMA, WHO, अमेरिका के CDC और EPA, और NHS हैं। आपात स्थिति में यहाँ मत पूछिए: खिड़कियाँ खोलिए, सबको बाहर ले जाइए और 112 पर फ़ोन कीजिए।',
                )}
              </p>
            </Panel>
          </div>
        </section>
      </main>
      <Foot />
    </div>
  )
}
