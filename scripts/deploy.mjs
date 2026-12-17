#!/usr/bin/env node
// One command to stand Subah Tak up on AWS:
//
//   node scripts/deploy.mjs --profile <aws-profile> [--alert-email you@example.com] [--reset-demo]
//
// bootstrap CDK → bundle the Lambdas → deploy the stack → create the admin PIN and webhook secret →
// set up the simulated demo room → issue the sensor box's IoT certificate → connect Telegram if a bot
// token is stored → build and publish the web pages.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { randomBytes, randomInt } from 'node:crypto'
import path from 'node:path'
import { REGION, INFRA, ROOT, api, arg, aws, flag, getParam, identity, ok, outputs, putParam, run, step, warn } from './lib.mjs'

const id = identity()
step(`Deploying Subah Tak to account ${id.account} (${REGION})`)

step('CDK bootstrap')
if (aws(['cloudformation', 'describe-stacks', '--stack-name', 'CDKToolkit'], { allowFail: true })) ok('already bootstrapped')
else run(`npx cdk bootstrap aws://${id.account}/${REGION} --tags project=subahtak`, INFRA)

step('Bundle the Lambda functions')
if (!existsSync(path.join(INFRA, 'node_modules'))) run('npm ci --no-audit --no-fund', INFRA)
run('node build.mjs', INFRA)

step('Deploy the SubahTak stack')
const email = arg('alert-email')
// --hotswap swaps Lambda code in place (seconds instead of minutes) while iterating
run(`npx cdk deploy SubahTak --require-approval never --outputs-file cdk-outputs.json${email ? ` -c alertEmail=${email}` : ''}${flag('hotswap') ? ' --hotswap-fallback' : ''}`, INFRA)
const out = outputs()

step('Secrets (kept in SSM Parameter Store, never in git)')
let pin = getParam('/subahtak/admin-pin')
if (!pin) {
  pin = String(randomInt(100000, 999999))
  putParam('/subahtak/admin-pin', pin)
  ok('created the admin PIN')
} else ok('admin PIN already set')
if (!getParam('/subahtak/telegram/secret')) {
  putParam('/subahtak/telegram/secret', randomBytes(24).toString('hex'))
  ok('created the Telegram webhook secret')
}

step('Demo room')
const existing = await api('/rooms/demo').catch(() => null)
if (!existing || flag('reset-demo')) {
  await api('/rooms/demo/setup', { method: 'POST', pin, body: { kind: 'sim', running: true, speed: 20, name: 'Sunita ji ka kamra', person: 'Sunita ji', heater: 'gas-heater', reset: true } })
  ok('simulated room "demo" is running a winter night at 20× speed')
} else ok('demo room already set up (pass --reset-demo to start a fresh night)')

step('Sensor box certificate (AWS IoT Core)')
const certs = path.join(ROOT, 'bridge', 'certs')
if (existsSync(path.join(certs, 'box.cert.pem'))) ok('certificate already issued')
else {
  mkdirSync(certs, { recursive: true })
  const cert = aws(['iot', 'create-keys-and-certificate', '--set-as-active'])
  writeFileSync(path.join(certs, 'box.cert.pem'), cert.certificatePem)
  writeFileSync(path.join(certs, 'box.private.key'), cert.keyPair.PrivateKey)
  aws(['iot', 'attach-policy', '--policy-name', 'subahtak-device', '--target', cert.certificateArn], { json: false })
  aws(['iot', 'create-thing', '--thing-name', 'subahtak-box'], { allowFail: true })
  aws(['iot', 'attach-thing-principal', '--thing-name', 'subahtak-box', '--principal', cert.certificateArn], { json: false })
  const ca = await fetch('https://www.amazontrust.com/repository/AmazonRootCA1.pem').then((r) => r.text())
  writeFileSync(path.join(certs, 'AmazonRootCA1.pem'), ca)
  writeFileSync(path.join(certs, 'certificate-arn.txt'), cert.certificateArn)
  ok('issued; saved to bridge/certs/ (ignored by git)')
}
writeFileSync(path.join(certs, 'endpoint.txt'), out.IotEndpoint)

step('Telegram')
const token = getParam('/subahtak/telegram/token')
if (token) run('node scripts/telegram.mjs --skip-store', ROOT)
else warn('no bot token yet: create a bot with @BotFather, then run  node scripts/telegram.mjs --token <token>')

if (!flag('skip-web')) {
  step('Publish the web pages')
  run('node scripts/publish-web.mjs', ROOT)
}

console.log(`
  Site         ${out.SiteUrl}
  Room phone   ${out.SiteUrl}/room/demo
  Family view  ${out.SiteUrl}/family/demo
  API          ${out.ApiUrl}
  Admin PIN    aws ssm get-parameter --name /subahtak/admin-pin --with-decryption --query Parameter.Value --output text
`)
