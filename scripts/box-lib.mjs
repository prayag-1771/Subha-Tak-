// Shared by the box scripts (provision-box, box-shadow, box-job, virtual-box): where a box's own files live, the
// SubahTakBox stack's outputs, and the thing shadow through the AWS CLI. Import scripts/lib.mjs first for --profile.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { INFRA, ROOT, arg, aws } from './lib.mjs'

/** Each provisioned box's certificate, key, CA and endpoint, one folder per room (ignored by git). */
export const BOXES = path.join(ROOT, '.boxes')
export const boxDir = (room) => path.join(BOXES, room)
export const SECRETS_H = path.join(ROOT, 'firmware', 'subah_tak_wifi', 'secrets.h')

export function roomArg() {
  const room = arg('room')
  if (!/^[a-z0-9-]{1,32}$/.test(room ?? '') || room === 'demo') throw new Error('pass --room <id>: lowercase letters, digits and dashes, up to 32 (not "demo", which is the simulated room)')
  return room
}

/** The SubahTakBox stack's outputs: from the last deploy's file, or straight from CloudFormation. */
export function boxStack() {
  const file = path.join(INFRA, 'cdk-outputs-box.json')
  const fromFile = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).SubahTakBox : undefined
  if (fromFile?.PolicyName) return fromFile
  const s = aws(['cloudformation', 'describe-stacks', '--stack-name', 'SubahTakBox'], { allowFail: true })
  const out = Object.fromEntries((s?.Stacks?.[0]?.Outputs ?? []).map((o) => [o.OutputKey, o.OutputValue]))
  if (!out.PolicyName) throw new Error('the SubahTakBox stack is not deployed: cd infra && node build.mjs && npx cdk deploy SubahTakBox --exclusively --outputs-file cdk-outputs-box.json')
  return out
}

/** A provisioned box: its thing, room, endpoint and the PEM files the ESP8266 and the virtual box use. */
export function readBox(room) {
  const dir = boxDir(room)
  if (!existsSync(path.join(dir, 'box.json'))) throw new Error(`no box for room "${room}" yet: node scripts/provision-box.mjs --profile <aws-profile> --room ${room}`)
  const box = JSON.parse(readFileSync(path.join(dir, 'box.json'), 'utf8'))
  const read = (f) => readFileSync(path.join(dir, f))
  return { ...box, cert: read('certificate.pem'), key: read('private.key'), ca: read('AmazonRootCA1.pem') }
}

/** Run an AWS CLI command that wants a file in or out (shadow payloads, job documents), through a temporary folder. */
export function withTemp(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'subahtak-box-'))
  try {
    return fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The thing's classic shadow as stored, or undefined when it has none. */
export function getShadow(thing) {
  return withTemp((dir) => {
    const out = path.join(dir, 'shadow.json')
    if (!aws(['iot-data', 'get-thing-shadow', '--thing-name', thing, out], { allowFail: true })) return undefined
    return JSON.parse(readFileSync(out, 'utf8'))
  })
}

export function updateShadow(thing, doc) {
  return withTemp((dir) => {
    const payload = path.join(dir, 'payload.json')
    const out = path.join(dir, 'out.json')
    writeFileSync(payload, JSON.stringify(doc))
    aws(['iot-data', 'update-thing-shadow', '--thing-name', thing, '--payload', `fileb://${payload}`, out])
    return JSON.parse(readFileSync(out, 'utf8'))
  })
}
