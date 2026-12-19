// The two Amazon Connect contact flows, written out from the call's own script in core/src/call.ts, so the phone
// asks the same questions the browser simulator asks and the Lambda answers with the same forecast.
//
//   bedtime: Kajal's Hindi voice → greeting → each question on the keypad (asked twice at most) → the forecast
//            from the Lambda → hang up
//   neighbour: the alert chain's words for this room → 1 going / 2 cannot → the Lambda tells the chain → hang up
import { CALL_LINES, QUESTIONS, type Question } from '../../core/src/index.ts'

/** Amazon Polly's neural Kajal speaks Hindi and Indian English; Connect sends every prompt to Polly in this voice. */
export const VOICE = { voice: 'Kajal', engine: 'Neural', language: 'hi-IN' } as const
/** Seconds to wait for the first key. */
export const KEY_WAIT = 8

interface Action {
  Identifier: string
  Type: string
  Parameters: Record<string, unknown>
  Transitions: { NextAction?: string; Conditions?: { NextAction: string; Condition: { Operator: 'Equals'; Operands: string[] } }[]; Errors?: { NextAction: string; ErrorType: string }[] }
}

const onError = (next: string) => [{ NextAction: next, ErrorType: 'NoMatchingError' }]
const say = (id: string, text: string, next: string): Action => ({ Identifier: id, Type: 'MessageParticipant', Parameters: { Text: text }, Transitions: { NextAction: next, Errors: onError(next) } })
const hangUp = (id: string): Action => ({ Identifier: id, Type: 'DisconnectParticipant', Parameters: {}, Transitions: {} })

/** Kajal, neural, Hindi: the first two actions of every flow. */
function voice(next: string): Action[] {
  return [
    {
      Identifier: 'voice',
      Type: 'UpdateContactTextToSpeechVoice',
      Parameters: { TextToSpeechVoice: VOICE.voice, TextToSpeechEngine: VOICE.engine, TextToSpeechStyle: 'None' },
      Transitions: { NextAction: 'language', Errors: onError('language') },
    },
    { Identifier: 'language', Type: 'UpdateContactData', Parameters: { LanguageCode: VOICE.language, TargetContact: 'Current' }, Transitions: { NextAction: next, Errors: onError(next) } },
  ]
}

/** A keypad question: the keys it takes go to `onKey(key)`; no key or a wrong one asks once more, then `giveUp`. */
function ask(id: string, text: string, again: string, keys: string[], onKey: (key: string) => string, giveUp: string): Action[] {
  const input = (aid: string, words: string, miss: string): Action => ({
    Identifier: aid,
    Type: 'GetParticipantInput',
    Parameters: { StoreInput: 'False', InputTimeLimitSeconds: String(KEY_WAIT), Text: words },
    Transitions: {
      NextAction: miss,
      Conditions: keys.map((k) => ({ NextAction: onKey(k), Condition: { Operator: 'Equals', Operands: [k] } })),
      Errors: ['InputTimeLimitExceeded', 'NoMatchingCondition', 'NoMatchingError'].map((ErrorType) => ({ NextAction: miss, ErrorType })),
    },
  })
  return [input(`${id}-1`, text, `${id}-2`), input(`${id}-2`, again, giveUp)]
}

const lambda = (id: string, arn: string, params: Record<string, string>, next: string, failed: string): Action => ({
  Identifier: id,
  Type: 'InvokeLambdaFunction',
  Parameters: { LambdaFunctionARN: arn, InvocationTimeLimitSeconds: '8', InvocationType: 'SYNCHRONOUS', LambdaInvocationAttributes: params, ResponseValidation: { ResponseType: 'STRING_MAP' } },
  Transitions: { NextAction: next, Errors: onError(failed) },
})

const flow = (actions: Action[]) => JSON.stringify({ Version: '2019-10-30', StartAction: actions[0].Identifier, Actions: actions })

/**
 * The bedtime call. Each answer is kept as a contact attribute named after its question (heater, size, window,
 * sleepers, build); the Lambda reads them, plays the night with core's callForecast and returns the words in two
 * parts, $.External.p1 (the forecast) and $.External.p2 (what to do, and that it is not a certified alarm).
 */
export function bedtimeFlow(lambdaArn: string): string {
  const actions: Action[] = [...voice('greeting'), say('greeting', CALL_LINES.greeting.hi, `ask-${QUESTIONS[0].id}-1`)]
  const after = (q: Question, key: string) => {
    if (q.id === 'heater' && key === '3') return 'forecast'
    const i = QUESTIONS.indexOf(q)
    return i + 1 < QUESTIONS.length ? `ask-${QUESTIONS[i + 1].id}-1` : 'forecast'
  }
  for (const q of QUESTIONS) {
    actions.push(...ask(`ask-${q.id}`, q.hi, `${CALL_LINES.again.hi} ${q.hi}`, q.keys, (k) => `set-${q.id}-${k}`, 'no-answer'))
    for (const k of q.keys)
      actions.push({ Identifier: `set-${q.id}-${k}`, Type: 'UpdateContactAttributes', Parameters: { Attributes: { [q.id]: k }, TargetContact: 'Current' }, Transitions: { NextAction: after(q, k), Errors: onError(after(q, k)) } })
  }
  actions.push(
    lambda('forecast', lambdaArn, { kind: 'bedtime' }, 'say-forecast', 'unavailable'),
    say('say-forecast', '$.External.p1', 'say-advice'),
    say('say-advice', '$.External.p2', 'bye'),
    say('no-answer', CALL_LINES.noAnswer.hi, 'bye'),
    say('unavailable', `${CALL_LINES.unavailable.hi} ${CALL_LINES.closing.hi}`, 'bye'),
    hangUp('bye'),
  )
  return flow(actions)
}

/**
 * The neighbour's call, placed by the alert chain's neighbour step. The dialler sets the words as contact
 * attributes (prompt, again, going, cannot, noAnswer: core's neighbourCall for this room's person) and the room,
 * incident and Step Functions task token; the Lambda reports the key so the chain stops or moves on.
 */
export function neighbourFlow(lambdaArn: string): string {
  return flow([
    ...voice('ask-1'),
    ...ask('ask', '$.Attributes.prompt', '$.Attributes.again', ['1', '2'], (k) => (k === '1' ? 'going' : 'cannot'), 'no-answer'),
    lambda('going', lambdaArn, { kind: 'neighbour', key: '1' }, 'say-going', 'say-going'),
    lambda('cannot', lambdaArn, { kind: 'neighbour', key: '2' }, 'say-cannot', 'say-cannot'),
    say('say-going', '$.Attributes.going', 'bye'),
    say('say-cannot', '$.Attributes.cannot', 'bye'),
    say('no-answer', '$.Attributes.noAnswer', 'bye'),
    hangUp('bye'),
  ])
}
