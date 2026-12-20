#!/usr/bin/env node
// Gives one room's box its own identity on AWS IoT Core, so it can connect over Wi-Fi with no laptop bridge:
//
//   node scripts/provision-box.mjs --profile <aws-profile> --room <id> [--wifi-ssid <name>] [--new-cert]
//   node scripts/provision-box.mjs --profile <aws-profile> --room <id> --remove      (or --remove-all)
//
// Creates (or reuses) the thing subahtak-<room> with its room attribute, in the subahtak-boxes group; issues an
// X.509 certificate attached to that thing only, with the shared least-privilege policy subahtak-box (SubahTakBox
// stack); and writes the certificate, key, Amazon's root CA and the endpoint to .boxes/<room>/ (for the virtual
// box) and firmware/subah_tak_wifi/secrets.h (for the ESP8266). Both are ignored by git. The Wi-Fi password comes
// from the WIFI_PASSWORD environment variable, so it never sits in shell history. Nothing secret is printed.
//
// The room itself needs no setup: the cloud creates a room for a box the first time a reading arrives.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { api, arg, aws, flag, identity, ok, REGION, step, warn } from './lib.mjs'
import { BOXES, SECRETS_H, boxDir, boxStack, getShadow, roomArg, updateShadow, withTemp } from './box-lib.mjs'
import { secretsHeader, shadowDesired, thingName } from '../core/src/box.ts'

function remove(room) {
  const thing = thingName(room)
  step(`Removing the box of room "${room}" (${thing})`)
  const principals = aws(['iot', 'list-thing-principals', '--thing-name', thing], { allowFail: true })?.principals ?? []
  for (const arn of principals) {
    aws(['iot', 'detach-thing-principal', '--thing-name', thing, '--principal', arn], { json: false, allowFail: true })
    for (const p of aws(['iot', 'list-attached-policies', '--target', arn], { allowFail: true })?.policies ?? []) aws(['iot', 'detach-policy', '--policy-name', p.policyName, '--target', arn], { json: false, allowFail: true })
    const certId = arn.split('/').pop()
    aws(['iot', 'update-certificate', '--certificate-id', certId, '--new-status', 'INACTIVE'], { json: false, allowFail: true })
    aws(['iot', 'delete-certificate', '--certificate-id', certId], { json: false, allowFail: true })
  }
  withTemp((dir) => aws(['iot-data', 'delete-thing-shadow', '--thing-name', thing, path.join(dir, 'out.json')], { allowFail: true }))
  aws(['iot', 'delete-thing', '--thing-name', thing], { json: false, allowFail: true })
  rmSync(boxDir(room), { recursive: true, force: true })
  if (existsSync(SECRETS_H) && readFileSync(SECRETS_H, 'utf8').includes(`#define THING_NAME "${thing}"`)) rmSync(SECRETS_H)
  ok('certificate, shadow, thing and local files removed (the room and its readings stay in the cloud)')
}

if (flag('remove-all')) {
  for (const room of existsSync(BOXES) ? readdirSync(BOXES) : []) remove(room)
  process.exit(0)
}
const room = roomArg()
if (flag('remove')) {
  remove(room)
  process.exit(0)
}

const thing = thingName(room)
const stack = boxStack()
const id = identity()
step(`Box for room "${room}": thing ${thing} in account ${id.account} (${REGION})`)

// ── the thing ──
const attributes = JSON.stringify({ attributes: { room }, merge: true })
withTemp((dir) => {
  const file = path.join(dir, 'attributes.json')
  writeFileSync(file, attributes)
  if (aws(['iot', 'describe-thing', '--thing-name', thing], { allowFail: true })) {
    aws(['iot', 'update-thing', '--thing-name', thing, '--thing-type-name', stack.ThingTypeName, '--attribute-payload', `file://${file}`], { json: false })
    ok('thing already there; its type and room attribute are set')
  } else {
    aws(['iot', 'create-thing', '--thing-name', thing, '--thing-type-name', stack.ThingTypeName, '--attribute-payload', `file://${file}`])
    ok('thing created')
  }
})
aws(['iot', 'add-thing-to-thing-group', '--thing-group-name', stack.ThingGroupName, '--thing-name', thing], { json: false })
ok(`in the group ${stack.ThingGroupName}, so a job can go to every box at once`)

// ── its certificate ──
const dir = boxDir(room)
mkdirSync(dir, { recursive: true })
const saved = existsSync(path.join(dir, 'box.json')) ? JSON.parse(readFileSync(path.join(dir, 'box.json'), 'utf8')) : undefined
const attached = aws(['iot', 'list-thing-principals', '--thing-name', thing])?.principals ?? []
let certificateArn = saved?.certificateArn
const usable =
  certificateArn &&
  !flag('new-cert') &&
  attached.includes(certificateArn) &&
  existsSync(path.join(dir, 'certificate.pem')) &&
  existsSync(path.join(dir, 'private.key')) &&
  aws(['iot', 'describe-certificate', '--certificate-id', certificateArn.split('/').pop()], { allowFail: true })?.certificateDescription?.status === 'ACTIVE'
if (usable) ok('certificate already issued and active; reusing it')
else {
  const cert = aws(['iot', 'create-keys-and-certificate', '--set-as-active'])
  writeFileSync(path.join(dir, 'certificate.pem'), cert.certificatePem)
  writeFileSync(path.join(dir, 'private.key'), cert.keyPair.PrivateKey, { mode: 0o600 })
  aws(['iot', 'attach-policy', '--policy-name', stack.PolicyName, '--target', cert.certificateArn], { json: false })
  // exclusive: this certificate can never be attached to a second thing
  const exclusive = aws(['iot', 'attach-thing-principal', '--thing-name', thing, '--principal', cert.certificateArn, '--thing-principal-type', 'EXCLUSIVE_THING'], { json: false, allowFail: true }) !== null
  if (!exclusive) aws(['iot', 'attach-thing-principal', '--thing-name', thing, '--principal', cert.certificateArn], { json: false })
  // an older certificate of this box stops working
  for (const old of attached.filter((a) => a !== cert.certificateArn)) {
    aws(['iot', 'detach-thing-principal', '--thing-name', thing, '--principal', old], { json: false, allowFail: true })
    aws(['iot', 'detach-policy', '--policy-name', stack.PolicyName, '--target', old], { json: false, allowFail: true })
    aws(['iot', 'update-certificate', '--certificate-id', old.split('/').pop(), '--new-status', 'INACTIVE'], { json: false, allowFail: true })
    aws(['iot', 'delete-certificate', '--certificate-id', old.split('/').pop()], { json: false, allowFail: true })
  }
  certificateArn = cert.certificateArn
  ok(`certificate issued, attached to ${thing}${exclusive ? ' only' : ''}, with the policy ${stack.PolicyName}`)
}

// ── what the ESP8266 and the virtual box need ──
const endpoint = aws(['iot', 'describe-endpoint', '--endpoint-type', 'iot:Data-ATS']).endpointAddress
const caFile = path.join(dir, 'AmazonRootCA1.pem')
if (!existsSync(caFile)) writeFileSync(caFile, await fetch('https://www.amazontrust.com/repository/AmazonRootCA1.pem').then((r) => (r.ok ? r.text() : Promise.reject(new Error(`root CA: ${r.status}`)))))
writeFileSync(path.join(dir, 'box.json'), JSON.stringify({ room, thing, endpoint, certificateArn, policy: stack.PolicyName, provisionedAt: new Date().toISOString() }, null, 2))
ok(`saved to .boxes/${room}/ (ignored by git)`)

const ssid = arg('wifi-ssid', process.env.WIFI_SSID)
writeFileSync(
  SECRETS_H,
  secretsHeader({
    thing,
    room,
    endpoint,
    ca: readFileSync(caFile, 'utf8'),
    cert: readFileSync(path.join(dir, 'certificate.pem'), 'utf8'),
    key: readFileSync(path.join(dir, 'private.key'), 'utf8'),
    ssid,
    password: process.env.WIFI_PASSWORD,
  }),
  { mode: 0o600 },
)
ok(`wrote firmware/subah_tak_wifi/secrets.h (ignored by git)${ssid ? '' : '; set the Wi-Fi with --wifi-ssid and WIFI_PASSWORD, or edit the two lines'}`)

// ── the danger line the box should hold, from the room as the cloud knows it ──
const known = await api(`/rooms/${room}`).catch(() => undefined)
const shadow = getShadow(thing)
if (shadow?.state?.desired?.line === undefined) {
  updateShadow(thing, shadowDesired({ line: known?.sensitive ? 80 : 100 }))
  ok(`shadow started with the danger line ${known?.sensitive ? 80 : 100}${known ? '' : ' (the room does not exist yet; the first reading creates it)'}`)
} else ok(`shadow already there (danger line ${shadow.state.desired.line})`)
if (!known) warn(`room "${room}" is new: the cloud makes it a device room when the box's first reading arrives`)

console.log(`
  Try it with no hardware   node scripts/virtual-box.mjs --profile <aws-profile> --room ${room}
  Or flash the ESP8266      open firmware/subah_tak_wifi in the Arduino IDE (board NodeMCU 1.0, libraries
                            PubSubClient and ArduinoJson 7) and upload; the Mega needs firmware/subah_tak_box
  Its shadow                node scripts/box-shadow.mjs --profile <aws-profile> --room ${room}
  Send it a job             node scripts/box-job.mjs --profile <aws-profile> --room ${room} --line 80
`)
