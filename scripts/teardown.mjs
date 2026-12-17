#!/usr/bin/env node
// Removes Subah Tak from the account: the sensor box certificate, the stack, and the SSM secrets.
//
//   node scripts/teardown.mjs --profile <aws-profile> --yes
import { existsSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { aws, flag, INFRA, ok, ROOT, run, step } from './lib.mjs'

if (!flag('yes')) throw new Error('This deletes everything Subah Tak created. Re-run with --yes to confirm.')

step('Sensor box certificate')
const arnFile = path.join(ROOT, 'bridge', 'certs', 'certificate-arn.txt')
if (existsSync(arnFile)) {
  const arn = readFileSync(arnFile, 'utf8').trim()
  const certId = arn.split('/').pop()
  aws(['iot', 'detach-thing-principal', '--thing-name', 'subahtak-box', '--principal', arn], { json: false, allowFail: true })
  aws(['iot', 'detach-policy', '--policy-name', 'subahtak-device', '--target', arn], { json: false, allowFail: true })
  aws(['iot', 'update-certificate', '--certificate-id', certId, '--new-status', 'INACTIVE'], { json: false, allowFail: true })
  aws(['iot', 'delete-certificate', '--certificate-id', certId], { json: false, allowFail: true })
  aws(['iot', 'delete-thing', '--thing-name', 'subahtak-box'], { json: false, allowFail: true })
  rmSync(path.join(ROOT, 'bridge', 'certs'), { recursive: true, force: true })
  ok('certificate and thing removed')
}

step('Stack')
run('npx cdk destroy SubahTak --force', INFRA)

step('SSM secrets')
for (const name of ['/subahtak/admin-pin', '/subahtak/telegram/secret', '/subahtak/telegram/token', '/subahtak/telegram/username']) {
  aws(['ssm', 'delete-parameter', '--name', name], { json: false, allowFail: true })
}
ok('done')
