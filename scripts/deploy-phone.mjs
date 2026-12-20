#!/usr/bin/env node
// Deploys the phone stack (SubahTakPhone) on its own, next to an already deployed SubahTak:
//
//   node scripts/deploy-phone.mjs --profile <aws-profile> [--no-connect]
//
// bundles the Lambdas → deploys SubahTakPhone only (the main stack is not touched) → runs tonight's check once.
// It claims no phone number and places no call. --no-connect leaves Amazon Connect out: the flows stay as code,
// and the nightly check and the site's call simulator still work.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { INFRA, REGION, aws, flag, identity, ok, outputs, run, step, warn } from './lib.mjs'

const id = identity()
step(`Deploying SubahTakPhone to account ${id.account} (${REGION})`)

const { ApiUrl } = outputs()
if (ApiUrl) ok(`main API: ${ApiUrl}`)
else warn('SubahTak is not deployed here: the neighbour’s "I am going" will have no API to acknowledge')

step('Bundle the Lambda functions')
run('node build.mjs', INFRA)

step('Deploy SubahTakPhone (only)')
const ctx = [ApiUrl ? `-c apiUrl=${ApiUrl}` : '', flag('no-connect') ? '-c connect=off' : ''].filter(Boolean).join(' ')
run(`npx cdk deploy SubahTakPhone --exclusively --require-approval never --outputs-file cdk-outputs-phone.json ${ctx}`, INFRA)
const out = JSON.parse(readFileSync(path.join(INFRA, 'cdk-outputs-phone.json'), 'utf8')).SubahTakPhone
ok(`call simulator endpoint: ${out.PhoneUrl}`)
if (out.ConnectInstanceId) ok(`Amazon Connect instance ${out.ConnectInstanceId} with the bedtime and neighbour flows (no phone number)`)

step('Tonight’s check, once (no calls: there is no number)')
const r = aws(['lambda', 'invoke', '--function-name', out.DialFunction, '--cli-binary-format', 'raw-in-base64-out', '--payload', JSON.stringify({ kind: 'nightly' }), path.join(INFRA, 'dist', 'phone-dial-run.json')])
if (r.FunctionError) warn(`the check failed: ${readFileSync(path.join(INFRA, 'dist', 'phone-dial-run.json'), 'utf8')}`)
else {
  const night = JSON.parse(readFileSync(path.join(INFRA, 'dist', 'phone-dial-run.json'), 'utf8'))
  ok(`cold tonight: ${night.cold?.join(', ') || 'none'}; would call ${night.wouldCall} sample families; called ${night.called}`)
}
console.log('\nA phone number is a separate, paid decision: claim one in the Connect instance, then set /subahtak/phone/number and /subahtak/phone/calls = on.')
