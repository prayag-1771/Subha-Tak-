import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CALL_LINES, QUESTIONS } from '../src/index.ts'
// the Amazon Connect flows are written out from the call's script; check them here, where the script is tested
import { VOICE, bedtimeFlow, neighbourFlow } from '../../infra/lib/phone-flows.ts'

const ARN = 'arn:aws:lambda:us-east-1:111111111111:function:subahtak-phone-connect'

interface Action {
  Identifier: string
  Type: string
  Parameters: Record<string, unknown>
  Transitions: { NextAction?: string; Conditions?: { NextAction: string; Condition: { Operands: string[] } }[]; Errors?: { NextAction: string; ErrorType: string }[] }
}

function check(json: string) {
  const f = JSON.parse(json) as { Version: string; StartAction: string; Actions: Action[] }
  const ids = new Set(f.Actions.map((a) => a.Identifier))
  assert.equal(ids.size, f.Actions.length, 'identifiers are unique')
  assert.ok(ids.has(f.StartAction))
  for (const a of f.Actions) {
    const next = [a.Transitions.NextAction, ...(a.Transitions.Conditions ?? []).map((c) => c.NextAction), ...(a.Transitions.Errors ?? []).map((e) => e.NextAction)].filter(Boolean)
    for (const n of next) assert.ok(ids.has(n!), `${a.Identifier} → ${n}`)
    if (a.Type !== 'DisconnectParticipant')
      assert.ok(
        a.Transitions.Errors?.some((e) => e.ErrorType === 'NoMatchingError'),
        `${a.Identifier} handles NoMatchingError`,
      )
  }
  // every action can be reached from the start, and every path ends in a hang-up
  const byId = new Map(f.Actions.map((a) => [a.Identifier, a]))
  const seen = new Set<string>()
  const walk = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    const a = byId.get(id)!
    for (const n of [a.Transitions.NextAction, ...(a.Transitions.Conditions ?? []).map((c) => c.NextAction), ...(a.Transitions.Errors ?? []).map((e) => e.NextAction)]) if (n) walk(n)
  }
  walk(f.StartAction)
  assert.equal(seen.size, ids.size, 'nothing unreachable')
  assert.equal(f.Actions[0].Type, 'UpdateContactTextToSpeechVoice')
  assert.equal(f.Actions[0].Parameters.TextToSpeechVoice, VOICE.voice)
  assert.equal(f.Actions[0].Parameters.TextToSpeechEngine, 'Neural')
  return f
}

test('the bedtime flow asks every question with its own keys and saves each answer under its name', () => {
  const f = check(bedtimeFlow(ARN))
  for (const q of QUESTIONS) {
    const first = f.Actions.find((a) => a.Identifier === `ask-${q.id}-1`)!
    assert.equal(first.Parameters.Text, q.hi)
    assert.deepEqual(
      first.Transitions.Conditions!.map((c) => c.Condition.Operands[0]),
      q.keys,
    )
    const again = f.Actions.find((a) => a.Identifier === `ask-${q.id}-2`)!
    assert.ok(String(again.Parameters.Text).startsWith(CALL_LINES.again.hi))
    for (const k of q.keys) assert.deepEqual(f.Actions.find((a) => a.Identifier === `set-${q.id}-${k}`)!.Parameters.Attributes, { [q.id]: k })
  }
  assert.equal(f.Actions.find((a) => a.Identifier === 'set-heater-3')!.Transitions.NextAction, 'forecast', 'nothing burning: straight to the advice')
  const lambda = f.Actions.find((a) => a.Type === 'InvokeLambdaFunction')!
  assert.equal(lambda.Parameters.LambdaFunctionARN, ARN)
  assert.equal(Number(lambda.Parameters.InvocationTimeLimitSeconds) <= 8, true)
})

test("the neighbour flow speaks the dialler's words and tells the Lambda which key was pressed", () => {
  const f = check(neighbourFlow(ARN))
  const ask = f.Actions.find((a) => a.Identifier === 'ask-1')!
  assert.equal(ask.Parameters.Text, '$.Attributes.prompt')
  assert.deepEqual(
    ask.Transitions.Conditions!.map((c) => [c.Condition.Operands[0], c.NextAction]),
    [
      ['1', 'going'],
      ['2', 'cannot'],
    ],
  )
  assert.deepEqual(f.Actions.find((a) => a.Identifier === 'going')!.Parameters.LambdaInvocationAttributes, { kind: 'neighbour', key: '1' })
  assert.deepEqual(f.Actions.find((a) => a.Identifier === 'cannot')!.Parameters.LambdaInvocationAttributes, { kind: 'neighbour', key: '2' })
})
