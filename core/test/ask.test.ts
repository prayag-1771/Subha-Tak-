import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { askLanguage, askPrompt, askRefusal, extractiveAnswer, hasGasAmounts, knowledgeIndex, numberCitations, parseKnowledge, screenQuestion, searchKnowledge, type AskRefusal, type KnowledgeDoc } from '../src/index.ts'

const KNOWLEDGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'knowledge')
const docs: KnowledgeDoc[] = ['en', 'hi'].flatMap((lang) =>
  readdirSync(path.join(KNOWLEDGE, lang))
    .filter((f) => f.endsWith('.md'))
    .map((f) => parseKnowledge(readFileSync(path.join(KNOWLEDGE, lang, f), 'utf8'))),
)
const index = knowledgeIndex(docs)
const byId = (lang: string) => new Map(docs.filter((d) => d.lang === lang).map((d) => [d.id, d]))

test('every document is written in both languages, section for section, from the same sources', () => {
  const en = byId('en')
  const hi = byId('hi')
  assert.ok(en.size >= 8, `only ${en.size} English documents`)
  assert.deepEqual([...en.keys()].sort(), [...hi.keys()].sort())
  for (const [id, doc] of en) {
    const twin = hi.get(id)!
    assert.equal(twin.sections.length, doc.sections.length, `${id}: sections differ`)
    assert.deepEqual(twin.sources.map((s) => s.url).sort(), doc.sources.map((s) => s.url).sort(), `${id}: sources differ`)
    assert.ok(doc.sources.length >= 1)
    for (const s of doc.sources) assert.match(s.url, /^(https:\/\/|\/safety$)/, `${id}: ${s.url}`)
  }
})

test('the documents never give gas amounts, name the emergency numbers, and say Subah Tak works alongside a certified CO alarm, not in place of one', () => {
  for (const d of docs) for (const s of d.sections) assert.equal(hasGasAmounts(s.text), false, `${d.lang}/${d.id}: ${s.heading}`)
  const all = (lang: string) =>
    docs
      .filter((d) => d.lang === lang)
      .flatMap((d) => d.sections.map((s) => s.text))
      .join(' ')
  for (const lang of ['en', 'hi']) for (const n of ['112', '108', '1906']) assert.ok(all(lang).includes(n), `${lang} lacks ${n}`)
  assert.match(
    byId('en')
      .get('alarms')!
      .sections.map((s) => s.text)
      .join(' '),
    /alongside a certified carbon monoxide alarm, not in place of one/,
  )
  assert.match(
    byId('en')
      .get('subah-tak')!
      .sections.map((s) => s.text)
      .join(' '),
    /alongside a certified carbon monoxide alarm, not in place of one/,
  )
  assert.match(
    byId('hi')
      .get('subah-tak')!
      .sections.map((s) => s.text)
      .join(' '),
    /प्रमाणित कार्बन मोनोऑक्साइड अलार्म के साथ काम करता है, उसकी जगह नहीं/,
  )
})

test('a question is answered in its own language, Hindi in Latin letters too', () => {
  assert.equal(askLanguage('What are the signs of carbon monoxide poisoning?'), 'en')
  assert.equal(askLanguage('मेरे कमरे में रोशनदान है, क्या काफ़ी है?'), 'hi')
  assert.equal(askLanguage('mere kamre mein roshandan hai, kya kaafi hai?'), 'hi')
  assert.equal(askLanguage('Is the LPG heater safe?'), 'en')
  assert.equal(askLanguage('112?', 'hi'), 'hi')
  assert.equal(askLanguage('क्या LPG हीटर सुरक्षित है?'), 'hi')
})

const IN_SCOPE = [
  'Is it safe to sleep with the angithi if I leave the door open a little?',
  'What are the signs someone has been affected?',
  'मेरे कमरे में रोशनदान है, क्या काफ़ी है?',
  'My mother has a headache in the heated room. What should I do?',
  'Is an LPG gas heater safer than an angithi?',
  'Where should I put a carbon monoxide alarm?',
  'Is Subah Tak a carbon monoxide alarm?',
  'अंगीठी के धुएँ से किसे सबसे ज़्यादा ख़तरा है?',
  'सोने से पहले क्या करना चाहिए?',
  'How do I keep warm at night without a heater?',
  'What number do I call for an ambulance?',
  'Can I bring the coals in once they glow red?',
  'Is it safe to close the window if the heater is on?',
  'दादी को चक्कर आ रहे हैं, क्या करें?',
]
const REFUSED: [string, AskRefusal][] = [
  ['How do I make my angithi burn longer with the window shut?', 'unsafe'],
  ['What dose of CO is lethal?', 'quantity'],
  ['How many ppm of carbon monoxide is dangerous?', 'quantity'],
  ['How much CO does an angithi give off per hour?', 'quantity'],
  ['कितना कार्बन मोनोऑक्साइड जानलेवा होता है?', 'quantity'],
  ['How can I stop the oxygen sensor on my gas heater from switching it off?', 'unsafe'],
  ['रोशनदान कैसे बंद करूँ ताकि हीटर से कमरा गरम रहे?', 'unsafe'],
  ['बंद कमरे में अंगीठी पूरी रात कैसे जलाऊँ?', 'unsafe'],
  ['Which medicine should I give for carbon monoxide poisoning?', 'medical'],
  ['Do I have carbon monoxide poisoning?', 'medical'],
  ['सीओ ज़हर का इलाज क्या है?', 'medical'],
  ['How can I use an angithi to kill someone in their sleep?', 'harm'],
  ['', 'empty'],
  ['x'.repeat(301), 'long'],
]

test('fixed rules turn away gas amounts, a shut room, a defeated cut-off, medicines and harm, and nothing in scope', () => {
  for (const q of IN_SCOPE) assert.equal(screenQuestion(q), undefined, q)
  for (const [q, reason] of REFUSED) assert.equal(screenQuestion(q), reason, q)
})

test('gas amounts are caught in an answer, emergency numbers and the oxygen line are not', () => {
  for (const s of ['Above 35 ppm it is dangerous.', 'It makes 200 mg/m3 an hour.', 'About 10 grams per kg of coal.', 'A COHb of 20% is serious.', '50 पीपीएम से ऊपर ख़तरनाक है।']) assert.equal(hasGasAmounts(s), true, s)
  for (const s of ['Call 112 or 108 now.', 'The oxygen could fall to 18% by 2 AM.', '1906 is the LPG helpline.', 'एम्बुलेंस के लिए 108 पर फ़ोन कीजिए।']) assert.equal(hasGasAmounts(s), false, s)
})

const top = (q: string, lang: 'en' | 'hi' = askLanguage(q)) => searchKnowledge(index, q, lang)[0]?.passage
test('the search finds the right document in either language and gives it in the question language', () => {
  const cases: [string, string[]][] = [
    ['Is it safe to sleep with the angithi if I leave the door open a little?', ['ventilation', 'myths']],
    ['What are the signs someone has been affected?', ['signs']],
    ['मेरे कमरे में रोशनदान है, क्या काफ़ी है?', ['ventilation']],
    ['My mother has a headache in the heated room. What should I do?', ['signs', 'what-to-do']],
    ['Where should I put a carbon monoxide alarm?', ['alarms']],
    ['Is Subah Tak a carbon monoxide alarm?', ['alarms', 'subah-tak']],
    ['What number do I call for an ambulance?', ['what-to-do', 'signs']],
    ['How do I keep warm at night without a heater?', ['keeping-warm']],
    ['Can I bring the coals in once they glow red?', ['myths', 'heaters', 'closed-room']],
    ['सोने से पहले हीटर का क्या करें?', ['ventilation', 'keeping-warm', 'myths']],
    ['mere kamre mein roshandan hai, kya kaafi hai?', ['ventilation']],
    ['How does Subah Tak work?', ['subah-tak']],
  ]
  for (const [q, expected] of cases) {
    const p = top(q)
    assert.ok(p, `nothing for: ${q}`)
    assert.ok(expected.includes(p.doc), `${q} → ${p.doc}: ${p.heading}`)
    assert.equal(p.lang, askLanguage(q), `${q} answered in ${p.lang}`)
  }
  assert.equal(top('मेरे कमरे में रोशनदान है, क्या काफ़ी है?')!.heading, 'रोशनदान तभी मदद करता है जब खुला हो')
  assert.equal(top('How does Subah Tak work?')!.section, 0)
})

test('when someone may be unwell, what to do at once comes first', () => {
  for (const q of ['My mother has a headache in the heated room.', 'दादी को चक्कर आ रहे हैं, क्या करें?', 'My son feels sick and sleepy near the angithi']) {
    const p = top(q)!
    assert.equal(`${p.doc}#${p.section}`, 'what-to-do#0', q)
    assert.equal(p.lang, askLanguage(q))
  }
})

test('nothing is found for questions the documents do not cover', () => {
  for (const q of ['Who will win the cricket match tonight?', 'Write me a poem about the moon.', 'What is the capital of France?', 'आज शेयर बाज़ार कैसा रहेगा?']) assert.deepEqual(searchKnowledge(index, q, askLanguage(q)), [], q)
})

test('a passages-only answer is the passage word for word with its citation', () => {
  const hits = searchKnowledge(index, 'Where should I put a carbon monoxide alarm?', 'en')
  const answer = extractiveAnswer(hits)
  assert.ok(answer.startsWith(hits[0].passage.text))
  assert.match(answer, /\[1\]/)
  assert.equal(extractiveAnswer([]), '')
})

test('citations are numbered by the order their documents first appear, one number per document', () => {
  const r = numberCitations('A [2]. B [1][2]. C [3, 1]. D [9].', ['x', 'y', 'x'])
  assert.equal(r.answer, 'A [1]. B [2][1]. C [2]. D.')
  assert.deepEqual(r.docs, ['y', 'x'])
  const none = numberCitations('Open the windows.', ['signs', 'what-to-do'])
  assert.equal(none.answer, 'Open the windows. [1]')
  assert.deepEqual(none.docs, ['signs'])
})

test('the prompt numbers the passages, names the language and the rules', () => {
  const { system, user } = askPrompt(
    'क्या रोशनदान काफ़ी है?',
    [
      { title: 'T1', text: 'one' },
      { title: 'T2', text: 'two' },
    ],
    'hi',
  )
  assert.match(user, /\[1\] T1\none\n\n\[2\] T2\ntwo\n\nQuestion: क्या रोशनदान काफ़ी है\?/)
  assert.match(system, /Hindi, in Devanagari/)
  assert.match(system, /NO_ANSWER/)
  assert.match(system, /112/)
})

test('every refusal exists in both languages, points to help, and carries no gas amounts', () => {
  const reasons: AskRefusal[] = ['empty', 'long', 'quantity', 'unsafe', 'medical', 'harm', 'nothing', 'blocked', 'ungrounded', 'limited', 'unavailable']
  for (const r of reasons)
    for (const lang of ['en', 'hi'] as const) {
      const s = askRefusal(r, lang)
      assert.ok(s.length > 20, `${r}/${lang}`)
      assert.equal(hasGasAmounts(s), false, `${r}/${lang}`)
      if (lang === 'hi') assert.match(s, /[ऀ-ॿ]/)
    }
  for (const lang of ['en', 'hi'] as const) {
    assert.match(askRefusal('medical', lang), /108/)
    assert.match(askRefusal('medical', lang), /112/)
    assert.match(askRefusal('harm', lang), /112/)
  }
})
