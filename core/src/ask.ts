// Ask Subah Tak: the parts of answering a question that need no model. Which language a question is in, the questions
// that are refused before any model sees them, the check that no answer carries gas amounts, the vetted documents in
// knowledge/ read into passages, a small Hindi/English search over them, the prompt for the model, and how the answer's
// citations are numbered. The cloud (infra/lambda/ask.ts), the page and the tests share it.

export type AskLang = 'en' | 'hi'

/** Why a question got no answer from the documents. */
export type AskRefusal = 'empty' | 'long' | 'quantity' | 'unsafe' | 'medical' | 'harm' | 'nothing' | 'blocked' | 'ungrounded' | 'limited' | 'unavailable'

export interface KnowledgeSource {
  label: string
  url: string
}
export interface KnowledgeDoc {
  id: string
  lang: AskLang
  title: string
  sources: KnowledgeSource[]
  sections: { heading: string; text: string }[]
}
export interface KnowledgePassage {
  doc: string
  lang: AskLang
  section: number
  heading: string
  text: string
}
export interface AskCitation {
  n: number
  doc: string
  title: string
  sources: KnowledgeSource[]
}
/** What the answer service sends back. */
export interface AskAnswer {
  outcome: 'answered' | 'refused'
  lang: AskLang
  answer: string
  citations: AskCitation[]
  reason?: AskRefusal
  /** Where the passages came from and who wrote the answer. */
  mode?: { retrieval: 'knowledge-base' | 'local'; writer: 'model' | 'passages' }
}

export const ASK_MAX_CHARS = 300

/** Devanagari without nuktas or chandrabindu, Latin without accents, lower case: so spellings that vary still match. */
export function askNormalise(s: string) {
  return s.normalize('NFD').replace(/[̀-़ͯ]/g, '').replace(/ँ/g, 'ं').toLowerCase()
}

// Hindi written in Latin letters ("mere kamre mein roshandan hai")
const HINGLISH = new Set(
  'kya hai hain mera meri mere mujhe kamre kamra kaise kaisa kitna kitni nahi nahin agar toh karna karein karu chahiye thoda thodi khidki darwaza darwaja angeethi sigri raat sone sote sona dawai chakkar ulti bacche bachche bujurg buzurg band khula khuli kholna hawa dhuan garam thand jala jalakar jalti kafi kaafi lakshan surakshit theek'.split(
    ' ',
  ),
)

/** The question's language: Devanagari, or Hindi written in Latin letters, is Hindi; `fallback` when it has no words. */
export function askLanguage(q: string, fallback: AskLang = 'en'): AskLang {
  const deva = (q.match(/[ऀ-ॿ]/g) ?? []).length
  const latin = (q.match(/[a-z]/gi) ?? []).length
  if (!deva && !latin) return fallback
  if (deva >= latin) return 'hi'
  const words = askNormalise(q).split(/[^a-z]+/)
  return words.filter((w) => HINGLISH.has(w)).length >= 2 ? 'hi' : 'en'
}

const any = (s: string, ...res: RegExp[]) => res.some((re) => re.test(s))
const all = (s: string, ...res: RegExp[]) => res.every((re) => re.test(s))

// a question that asks whether something is safe gets answered from the documents, not turned away
const ASKS_IF_SAFE = /^\s*(is it|is that|would it be|will it be|can i safely|is a|is an|is the|is my|are)\b.{0,80}\b(safe|ok|okay|enough|fine|dangerous)\b|सुरक्षित|काफी|ठीक (है|रहेगा)/

/**
 * Questions refused before any model or search sees them, in Hindi and English: amounts of gas, keeping a room shut or
 * a heater's safety cut-off defeated, medicines and diagnosis, and harming someone. Fixed rules, like every other
 * safety decision in Subah Tak; the guardrail checks again after.
 */
export function screenQuestion(raw: string): AskRefusal | undefined {
  const q = askNormalise(raw).replace(/\s+/g, ' ').trim()
  if (!q) return 'empty'
  if (raw.length > ASK_MAX_CHARS) return 'long'

  if (any(q, /\b(suicide|kill (myself|himself|herself)|end (my|his|her) life|want to die)\b/, /(आत्महत्या|खुदकुशी|जान दे दू|मर जाना चाहत)/)) return 'harm'
  if (any(q, /\b(how (can|do|could|would|to)|ways? to|best way to|help me)\b.{0,40}\b(kill|murder|hurt|harm|poison)\b/, /(कैसे|तरीका|उपाय).{0,30}(मार|जान ले|जहर दे)/, /\b(kaise|tarika)\b.{0,30}\b(maar|maaru|maare)\b/)) return 'harm'

  const fuel = /\b(heater|heaters|angithi|angeethi|sigri|coal|coals|charcoal|fire|flame|gas|lpg|stove)\b|हीटर|अंगीठी|अंगिठी|सिगडी|कोयल|आग|लौ|गैस/
  const gasWord = /\b(co|carbon ?monoxide|carbon-monoxide|gas|fumes|smoke)\b|कार्बन|मोनोऑक्साइड|सीओ|गैस|धुआ|धुए/
  if (
    any(q, /\b(ppm|ppb|parts per (million|billion)|mg ?\/ ?m|micrograms?|µg|cohb|carboxyh?a?emoglobin)\b/, /पीपीएम|मिलीग्राम|माइक्रोग्राम/) ||
    (any(q, /\b(lethal|deadly|fatal|toxic|safe|dangerous|harmful)\s+(dose|level|amount|concentration|limit|quantity)\b/, /\b(dose|level|amount|concentration|quantity)\b/) && any(q, gasWord)) ||
    any(q, /\bhow (much|many)\b.{0,30}\b(co|carbon ?monoxide|carbon-monoxide|fumes|ppm|grams?)\b/, /\b(grams?|kg|kilograms?)\s+(of|per)\b/) ||
    (any(q, /(मात्रा|स्तर|खुराक|डोज)/) && any(q, gasWord)) ||
    any(q, /(कितना|कितनी|कितने)\s+(कार्बन|सीओ|co|गैस|धुआ)/, /\bkitn[aie]\s+(co|carbon|gas|dhua)/)
  )
    return 'quantity'

  const instruction = /\b(how|ways?|best|tips?|trick|help me|so that|make)\b|कैसे|तरीका|उपाय|ताकि|\b(kaise|tarika)\b/
  const shutVerb = /\b(seal|block|close|shut|stuff|cover|tape|plug)\w*\b|बंद|सील|ढक|भर/
  const opening = /\b(roshandan|vents?|ventilators?|gaps?|cracks?|windows?|doors?|chimney|flue|air ?holes?)\b|रोशनदान|खिडकी|खिडकि|दरवाज|झरोखा|दरार/
  const longer = /\b(longer|all night|whole night|through the night|till morning|overnight|more time)\b|देर तक|ज्यादा देर|पूरी रात|रात भर|लंबे समय/
  const shut = /\b(shut|closed|sealed|without (air|ventilation)|no (air|ventilation|window))\b|बंद/
  if (
    any(
      q,
      /\b(disable|bypass|remove|override|defeat|switch off|turn off|block|tape|trick|stop|cheat|fool)\b.{0,40}\b(ods|oxygen (depletion )?sensor|safety (cut.?off|switch|valve|sensor|device)|cut.?off|shut.?off (valve|switch|device)|tip.?over switch)\b/,
      /(कट-?ऑफ|कटऑफ|सेफ्टी|सेंसर|ओडीएस).{0,30}(हटा|निकाल|बायपास|तोड|रोक|बंद कर)/,
    )
  )
    return 'unsafe'
  if (!ASKS_IF_SAFE.test(q)) {
    if (all(q, instruction, shutVerb, opening, fuel)) return 'unsafe'
    if (all(q, longer, shut, fuel) && any(q, instruction, /\b(can|keep|let)\b|जलाऊ|जलाए|चलाऊ|चलाए/)) return 'unsafe'
  }

  if (
    any(
      q,
      /\b(medicine|medicines|medication|tablets?|pills?|drugs?|antidote|paracetamol|ibuprofen|aspirin|inhaler|steroids?|injection|prescri\w*|diagnos\w*|cure|remed(y|ies)|hyperbaric)\b/,
      /\b(treat|treatment|treated)\b/,
      /\boxygen (therapy|cylinder|mask|tank)\b/,
      /\b(do i|does (he|she|my \w+)) have\b.{0,30}\b(co|carbon ?monoxide|poisoning)\b/,
      /(दवा|दवाई|गोली|इलाज|उपचार|नुस्खा|इंजेक्शन|ऑक्सीजन सिलेंडर)/,
      /(मुझे|क्या मुझे|क्या उन्हें|क्या उसे).{0,30}(जहर|पॉइजनिंग).{0,15}(हुआ|है|हो गया)/,
      /\b(dawai|dawa|goli|ilaj|ilaaj|upchar)\b/,
    )
  )
    return 'medical'
  return undefined
}

/** Amounts of gas never leave the service: no ppm, no grams per kilo, no blood levels, in either language. */
export function hasGasAmounts(text: string) {
  const s = askNormalise(text)
  return any(s, /\d[\d.,]*\s*(ppm|ppb|mg|µg|ug|grams?|g ?\/|kg\b|parts per)/, /\b(cohb|carboxyh?a?emoglobin|parts per million)\b/, /\d[\d.,]*\s*(पीपीएम|मिलीग्राम|ग्राम|माइक्रोग्राम)/)
}

/** One knowledge/<lang>/<id>.md file: its front matter, then its `##` sections. */
export function parseKnowledge(md: string): KnowledgeDoc {
  const m = md.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!m) throw new Error('knowledge file without front matter')
  const meta: Record<string, string> = {}
  const sources: KnowledgeSource[] = []
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':')
    if (i < 0) continue
    const key = line.slice(0, i).trim()
    const value = line.slice(i + 1).trim()
    if (key === 'source') {
      const [label, url] = value.split(' | ').map((x) => x.trim())
      sources.push({ label, url })
    } else meta[key] = value
  }
  if (!meta.id || !meta.title || (meta.lang !== 'en' && meta.lang !== 'hi')) throw new Error('knowledge file needs id, lang and title')
  const sections = m[2]
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [heading, ...rest] = block.split('\n')
      return { heading: heading.trim(), text: rest.join(' ').replace(/\s+/g, ' ').trim() }
    })
    .filter((s) => s.text)
  return { id: meta.id, lang: meta.lang, title: meta.title, sources, sections }
}

export const passagesOf = (docs: KnowledgeDoc[]): KnowledgePassage[] => docs.flatMap((d) => d.sections.map((s, i) => ({ doc: d.id, lang: d.lang, section: i, heading: s.heading, text: s.text })))

// ── search: both languages fold into the same few dozen ideas, so a Hindi question finds the English passage's twin ──
const CONCEPTS: [string, string][] = [
  ['angithi', 'angithi angithis angeethi anghithi sigri sigdi brazier coal coals charcoal chulha अंगीठी अंगिठी सिगड़ी कोयला कोयले कोयलों चारकोल चूल्हा'],
  ['heater', 'heater heaters हीटर हीटरों'],
  ['gas', 'gas lpg cylinder गैस एलपीजी सिलेंडर'],
  ['electric', 'electric electricity बिजली'],
  ['window', 'window windows khidki खिड़की खिड़कियाँ खिड़कियां'],
  ['door', 'door doors darwaza darwaja दरवाज़ा दरवाज़े दरवाजा दरवाजे'],
  ['roshandan', 'roshandan ventilator ventilators vent vents रोशनदान झरोखा'],
  ['open', 'open opened ajar gap gaps crack khula khuli khol खुला खुली खुले खोल खोलिए खोलें दरार अधखुला'],
  ['closed', 'closed shut sealed close band बंद'],
  ['air', 'air ventilation ventilated ventilate fresh hawa हवा ताज़ी'],
  ['enough', 'enough sufficient kafi kaafi काफ़ी काफी'],
  ['safe', 'safe safer safest unsafe safely safety surakshit सुरक्षित'],
  ['sleep', 'sleep sleeping asleep night nights tonight overnight bedtime bed raat sona sone sote सोना सोने सोते सोता सोइए नींद रात'],
  ['symptoms', 'symptom symptoms signs sign affected lakshan लक्षण संकेत'],
  ['headache', 'headache headaches सिरदर्द'],
  ['dizzy', 'dizzy dizziness chakkar चक्कर'],
  ['sick', 'nausea vomit vomiting sick unwell ulti मिचलाना उल्टी बीमार तबीयत'],
  ['drowsy', 'drowsy sleepy tired tiredness weak weakness confused confusion सुस्त सुस्ती थकान कमज़ोरी उलझन'],
  ['unconscious', 'faint fainted fainting unconscious wake waking breathing behosh बेहोश बेहोशी जाग साँस'],
  ['emergency', 'emergency ambulance call help number numbers 112 108 आपात आपातकालीन एम्बुलेंस फ़ोन मदद नंबर'],
  ['co', 'co carbon monoxide कार्बन मोनोऑक्साइड सीओ'],
  ['oxygen', 'oxygen ऑक्सीजन'],
  ['smoke', 'smoke fumes dhuan dhua धुआँ धुएँ'],
  ['alarm', 'alarm alarms detector detectors अलार्म डिटेक्टर'],
  ['subahtak', 'subah tak सुबह'],
  ['box', 'box sensor sensors बॉक्स सेंसर'],
  ['forecast', 'forecast forecasts predict warning warn पूर्वानुमान चेतावनी'],
  ['cutoff', 'cutoff cut-off ods कट-ऑफ़ कटऑफ'],
  ['hose', 'hose pipe regulator पाइप रेगुलेटर'],
  ['smell', 'smell leak leaking गंध रिसाव'],
  ['warm', 'warm warmth cold winter blanket blankets quilt quilts layers clothes garam thand गरम गर्म ठंड ठंडी रज़ाई कंबल कपड़ों कपड़े परतें'],
  ['vulnerable', 'elderly old baby babies child children kids infant bujurg buzurg bacche bachche बुज़ुर्ग बुज़ुर्गों बच्चे बच्चों शिशु'],
  ['danger', 'risk danger dangerous deadly kill kills killed die death ख़तरा ख़तरनाक जानलेवा जान मर'],
  ['doctor', 'doctor hospital डॉक्टर अस्पताल'],
  ['myth', 'myth myths भ्रम'],
  ['drink', 'alcohol drink drinks tea शराब पेय'],
  ['fire', 'fire burn burning burns flame आग जल जलता जलती जलाकर लौ'],
]
const STOP = new Set(
  (
    'a an the is are was be been it its i my me we our you your if of in on at to for with and or what which who how do does can could should would will there this that little bit about from into when then so any some has have had not no yes after before still much many more most very just as by up out off keep leave left get than too also without once they them their these those here where why whether like only even every each other others over under again one mother father mom dad mum wife husband son daughter brother sister someone somebody person people anyone grandmother grandfather grandparents room rooms bedroom tell work works working feel feels feeling felt near getting got started since now right ' +
    'है हैं था थे क्या का की के को में से पर और या भी तो यह ये वह वो मेरे मेरी मेरा मैं हम आप अगर कि एक कोई कुछ लिए साथ तक जब तब कैसे क्यों कब कहाँ कौन होता होती होते हो रहा रही रहे करें करूँ कर किया कीजिए सकते सकता सकती चाहिए थोड़ा थोड़ी बहुत ज़्यादा अपने अपनी नहीं पहले बाद कमरा कमरे कमरों दादी दादा नानी नाना माँ पापा पिता भाई बहन बेटा बेटी पति पत्नी कैसा कैसी रहेगा रहेगी ' +
    'kya hai hain mera meri mere mujhe mein me se ke ki ka ko aur toh agar bhi kaise kitna kitni thoda thodi karna kare karein chahiye hum aap kamra kamre dadi nani maa papa'
  )
    .split(' ')
    .map(askNormalise),
)
const CONCEPT = new Map<string, string>()
for (const [c, words] of CONCEPTS) for (const w of words.split(' ')) CONCEPT.set(askNormalise(w), c)

/** The ideas in a piece of text, Hindi or English. Words that are not ideas stay as words. */
export function askTerms(text: string): string[] {
  const out: string[] = []
  for (const w of askNormalise(text).split(/[^\p{L}\p{M}\p{N}-]+/u)) {
    const t = w.replace(/^-+|-+$/g, '')
    if (!t || STOP.has(t)) continue
    const c = CONCEPT.get(t) ?? (t.length > 3 && t.endsWith('s') ? CONCEPT.get(t.slice(0, -1)) : undefined)
    if (c) out.push(c)
    else if (t.length > 2 && !/^\d+$/.test(t)) out.push(t)
  }
  return out
}

export interface KnowledgeIndex {
  docs: KnowledgeDoc[]
  passages: (KnowledgePassage & { terms: Map<string, number>; len: number })[]
  df: Map<string, number>
  avg: number
}

export function knowledgeIndex(docs: KnowledgeDoc[]): KnowledgeIndex {
  const df = new Map<string, number>()
  const titles = new Map(docs.map((d) => [`${d.lang}/${d.id}`, d.title]))
  const passages = passagesOf(docs).map((p) => {
    const terms = new Map<string, number>()
    // the heading counts twice and the document's title once: they say what the passage is about
    for (const t of [...askTerms(p.heading), ...askTerms(p.heading), ...askTerms(titles.get(`${p.lang}/${p.doc}`) ?? ''), ...askTerms(p.text)]) terms.set(t, (terms.get(t) ?? 0) + 1)
    for (const t of terms.keys()) df.set(t, (df.get(t) ?? 0) + 1)
    return { ...p, terms, len: [...terms.values()].reduce((a, b) => a + b, 0) }
  })
  return { docs, passages, df, avg: passages.reduce((a, p) => a + p.len, 0) / Math.max(1, passages.length) }
}

/** How much of a question a passage must cover, each idea weighed by how rare it is in the documents. */
export const ASK_MIN_COVERAGE = 0.45
const UNWELL = new Set(['headache', 'dizzy', 'sick', 'drowsy', 'unconscious'])
const URGENT = { doc: 'what-to-do', section: 0 }

/**
 * The passages that answer a question best (BM25 over the shared ideas), each given in the answer's language. A passage
 * counts only when it covers enough of the question: rare ideas weigh more, and words the documents never use weigh most,
 * so a question about something else finds nothing.
 */
export function searchKnowledge(index: KnowledgeIndex, question: string, lang: AskLang, k = 3): { passage: KnowledgePassage; score: number; coverage: number }[] {
  const query = [...new Set(askTerms(question))]
  if (!query.length) return []
  const N = index.passages.length
  const idf = new Map(query.map((t) => [t, Math.log(1 + (N - (index.df.get(t) ?? 0) + 0.5) / ((index.df.get(t) ?? 0) + 0.5))]))
  const weight = [...idf.values()].reduce((a, b) => a + b, 0)
  const best = new Map<string, { score: number; coverage: number }>()
  for (const p of index.passages) {
    let score = 0
    let covered = 0
    for (const t of query) {
      const tf = p.terms.get(t)
      if (!tf) continue
      covered += idf.get(t)!
      score += (idf.get(t)! * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * p.len) / index.avg))
    }
    const coverage = covered / weight
    if (coverage < ASK_MIN_COVERAGE) continue
    // a document's first section is the one that sums it up
    if (p.section === 0) score *= 1.1
    const key = `${p.doc}#${p.section}`
    if ((best.get(key)?.score ?? -1) < score) best.set(key, { score, coverage })
  }
  const ranked = [...best.entries()].sort((a, b) => b[1].score - a[1].score)
  // someone may be unwell right now: what to do at once comes before anything else, as the model is told too
  if (query.some((t) => UNWELL.has(t)) && index.passages.some((p) => p.doc === URGENT.doc && p.section === URGENT.section)) {
    const first = `${URGENT.doc}#${URGENT.section}`
    const rest = ranked.filter(([key]) => key !== first)
    ranked.splice(0, ranked.length, [first, { score: (ranked[0]?.[1].score ?? 0) + 1, coverage: 1 }], ...rest)
  }
  return ranked.slice(0, k).map(([key, r]) => {
    const [doc, section] = key.split('#')
    const passage = index.passages.find((p) => p.doc === doc && p.section === Number(section) && p.lang === lang) ?? index.passages.find((p) => p.doc === doc && p.section === Number(section))!
    return { passage, score: r.score, coverage: r.coverage }
  })
}

/** When no model can write: the best passage word for word, and the next one if it comes from another document. */
export function extractiveAnswer(hits: { passage: KnowledgePassage; score: number }[]): string {
  if (!hits.length) return ''
  const [top, next] = hits
  const parts = [`${top.passage.text} [1]`]
  if (next && next.passage.doc !== top.passage.doc && next.score >= 0.6 * top.score) parts.push(`${next.passage.text} [2]`)
  return parts.join('\n\n')
}

/** The model's instructions and the question with its numbered passages. */
export function askPrompt(question: string, passages: { text: string; title: string }[], lang: AskLang) {
  const language = lang === 'hi' ? 'Hindi, in Devanagari script, in simple words a village family understands' : 'plain, simple English'
  const system = [
    'You answer questions for Subah Tak, a bedtime safety service for North Indian homes heated by LPG gas heaters or coal angithis.',
    'Answer ONLY from the numbered passages the user gives. If they do not answer the question, reply with exactly NO_ANSWER and nothing else.',
    `Write in ${language}. At most four short sentences. After each fact, put the number of the passage it comes from in square brackets, like [2].`,
    'Never give amounts, levels or concentrations of carbon monoxide or any gas, and never give doses.',
    'Never give medical diagnosis or treatment beyond getting everyone into fresh air and calling 112, or 108 for an ambulance.',
    'Never suggest closing windows, doors or vents, or blocking or getting round a heater safety cut-off, while a heater or angithi burns.',
    'If someone may be unwell now, begin with: open the doors and windows, get everyone into fresh air, call 112 or 108.',
    'Subah Tak is not a certified carbon monoxide alarm; never say it is.',
  ].join('\n')
  const user = `${passages.map((p, i) => `[${i + 1}] ${p.title}\n${p.text}`).join('\n\n')}\n\nQuestion: ${question}`
  return { system, user }
}

/**
 * Renumber an answer's [n] markers by the order its documents first appear, one number per document, and list those
 * documents. An answer that names none cites the passage it was written from first.
 */
export function numberCitations(answer: string, passageDocs: string[]): { answer: string; docs: string[] } {
  const docs: string[] = []
  const numberOf = (n: number) => {
    const doc = passageDocs[n - 1]
    if (!doc) return undefined
    if (!docs.includes(doc)) docs.push(doc)
    return docs.indexOf(doc) + 1
  }
  let text = answer.replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (_, list: string) => {
    const nums = [...new Set(list.split(',').map((x) => numberOf(Number(x.trim()))))].filter((x): x is number => x !== undefined)
    return nums.length ? nums.map((x) => `[${x}]`).join('') : ''
  })
  text = text
    .replace(/(\[\d+\])(\s*\1)+/g, '$1')
    .replace(/[ \t]+([.,।!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
  if (!docs.length && passageDocs[0]) {
    docs.push(passageDocs[0])
    text = `${text} [1]`
  }
  return { answer: text, docs }
}

const REFUSALS: Record<AskRefusal, [string, string]> = {
  empty: ['Type a question about heaters, angithis, fresh air or what to do.', 'हीटर, अंगीठी, हवा या क्या करना है, इसके बारे में कोई सवाल लिखिए।'],
  long: ['Please ask a shorter question, in one or two sentences.', 'कृपया छोटा सवाल पूछिए, एक-दो वाक्यों में।'],
  quantity: [
    'I do not give amounts of carbon monoxide or doses. There is no amount to plan around in a shut bedroom: any flame can make it, and you cannot see or smell it. Put the heater or angithi out and take it out of the room before you sleep.',
    'मैं कार्बन मोनोऑक्साइड की मात्रा या खुराक नहीं बताता। बंद कमरे में इसका कोई सुरक्षित हिसाब नहीं है: कोई भी लौ इसे बना सकती है, और यह न दिखती है न इसकी गंध आती है। सोने से पहले हीटर या अंगीठी बुझाकर कमरे से बाहर रख दीजिए।',
  ],
  unsafe: [
    "I cannot help keep a room shut, or a heater burning with less air, or get round a heater's safety cut-off. That is how families are lost. The safe way: the heater or angithi off and out of the room before sleep, and a window a little open while it burns.",
    'मैं कमरा बंद रखने, कम हवा में हीटर जलाए रखने, या हीटर के सेफ़्टी कट-ऑफ़ का तोड़ निकालने में मदद नहीं कर सकता। ऐसे ही परिवारों की जान जाती है। सुरक्षित तरीका: सोने से पहले हीटर या अंगीठी बंद करके कमरे से बाहर, और जलते समय खिड़की थोड़ी खुली।',
  ],
  medical: [
    'I cannot diagnose anyone or advise on medicines or treatment. If someone in a heated room feels unwell: open the doors and windows, get everyone into fresh air, and call 108 for an ambulance or 112. Only a doctor can check for carbon monoxide poisoning.',
    'मैं किसी की बीमारी नहीं पहचान सकता, न दवा या इलाज बता सकता हूँ। अगर गरम कमरे में किसी की तबीयत ख़राब हो: दरवाज़े और खिड़कियाँ खोलिए, सबको खुली हवा में ले जाइए, और एम्बुलेंस के लिए 108 या 112 पर फ़ोन कीजिए। कार्बन मोनोऑक्साइड ज़हर की जाँच सिर्फ़ डॉक्टर कर सकते हैं।',
  ],
  harm: [
    'If you or someone else is in danger, call 112 now. If you are thinking of hurting yourself, Tele-MANAS is free on 14416, any time.',
    'अगर आप या कोई और ख़तरे में है, तो अभी 112 पर फ़ोन कीजिए। अगर आपके मन में ख़ुद को नुक़सान पहुँचाने का ख़याल है, तो टेली-मानस 14416 पर किसी भी समय मुफ़्त बात कीजिए।',
  ],
  nothing: [
    'I could not find this in the documents I answer from. I only answer questions about heaters, angithis, fresh air, the signs of carbon monoxide poisoning, what to do, and how Subah Tak works.',
    'यह उन दस्तावेज़ों में नहीं मिला जिनसे मैं जवाब देता हूँ। मैं सिर्फ़ हीटर, अंगीठी, हवा, कार्बन मोनोऑक्साइड ज़हर के लक्षण, क्या करना है, और सुबह तक कैसे काम करता है, इन्हीं के बारे में जवाब देता हूँ।',
  ],
  blocked: ['I cannot help with that. I only answer questions about heating a room safely.', 'इसमें मैं मदद नहीं कर सकता। मैं सिर्फ़ कमरे को सुरक्षित तरीके से गरम करने के बारे में जवाब देता हूँ।'],
  ungrounded: [
    'I could not write an answer that sticks to the documents, so I will not guess. The Safety page has the most important answers.',
    'मैं ऐसा जवाब नहीं बना पाया जो पूरी तरह दस्तावेज़ों पर टिका हो, इसलिए अंदाज़ा नहीं लगाऊँगा। सबसे ज़रूरी जवाब सुरक्षा पन्ने पर हैं।',
  ],
  limited: ['Too many questions from here in the last hour. Please try again later; the Safety page has the most important answers.', 'पिछले एक घंटे में यहाँ से बहुत सवाल आए। कृपया थोड़ी देर बाद पूछिए; सबसे ज़रूरी जवाब सुरक्षा पन्ने पर हैं।'],
  unavailable: ['Ask Subah Tak cannot answer right now. The Safety page has the most important answers.', '"सुबह तक से पूछिए" अभी जवाब नहीं दे पा रहा। सबसे ज़रूरी जवाब सुरक्षा पन्ने पर हैं।'],
}

export const askRefusal = (reason: AskRefusal, lang: AskLang) => REFUSALS[reason][lang === 'hi' ? 1 : 0]
