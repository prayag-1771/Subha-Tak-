#!/usr/bin/env node
// A box's thing shadow: what the cloud wants it to hold, what it reports holding, and what is still on its way.
//
//   node scripts/box-shadow.mjs --profile <aws-profile> --room <id>
//   node scripts/box-shadow.mjs --profile <aws-profile> --room <id> [--fan on|off] [--screen "KHIDKI KHOLIYE"] [--oxygen 40,20] [--line 80|100]
//
// With a value it writes the desired state the way the cloud's Lambdas do beside each command (ingest: the oxygen
// line; notify: the fan and the screen line; api: the danger line), so a box that is offline picks it up when it
// reconnects. Then it waits a few seconds and shows whether the box reported it back.
import { arg, ok, sleep, step, warn } from './lib.mjs'
import { getShadow, roomArg, updateShadow } from './box-lib.mjs'
import { shadowDesired, shadowView, thingName } from '../core/src/box.ts'

const room = roomArg()
const thing = thingName(room)

const want = {}
const fan = arg('fan')
if (fan) want.fan = fan === 'on' || fan === 'true' || fan === '1'
if (arg('screen')) want.screen = arg('screen')
if (arg('oxygen')) {
  const [on, off] = arg('oxygen').split(',').map(Number)
  want.oxygen = { on, off }
}
if (arg('line')) want.line = Number(arg('line'))

const show = (label) => {
  const doc = getShadow(thing)
  if (!doc) return warn(`${thing} has no shadow yet (node scripts/provision-box.mjs --room ${room})`)
  const v = shadowView(thing, doc)
  step(`${label}: ${thing}, version ${v.version}`)
  const ago = (t) => (t ? `${Math.round((Date.now() - t) / 1000)} s ago` : 'never')
  const keys = ['fan', 'screen', 'oxygen', 'line', 'interval', 'link', 'firmware']
  for (const k of keys) {
    if (v.desired[k] === undefined && v.reported[k] === undefined) continue
    const mark = v.pending.includes(k) ? '  ← on its way' : ''
    console.log(`  ${k.padEnd(9)} wants ${JSON.stringify(v.desired[k] ?? '—').padEnd(22)} box has ${JSON.stringify(v.reported[k] ?? '—')}${mark}`)
  }
  console.log(`  desired changed ${ago(v.desiredAt)}, the box last reported ${ago(v.reportedAt)}`)
  return v
}

if (Object.keys(want).length) {
  const doc = shadowDesired(want)
  if (!doc) throw new Error('nothing valid to set: --fan on|off, --screen <16 plain characters>, --oxygen <on>,<off>, --line 80|100')
  updateShadow(thing, doc)
  ok(`desired: ${JSON.stringify(doc.state.desired)}`)
  await sleep(4000)
}
const v = show('Shadow')
if (v && Object.keys(want).length) console.log(v.pending.length ? '\n  Not reported yet: the box is offline, and will catch up when it reconnects.' : '\n  The box applied it and reported it back.')
