#!/usr/bin/env node
// The health worker's cold-night view on AWS, in its own stack (SubahTakWard), without touching the main one:
//
//   node scripts/deploy-ward.mjs --profile <aws-profile> [--local]
//
// bundle the Lambdas → deploy SubahTakWard alone → make sure the one demo worker exists, with a generated password kept
// in SSM (/subahtak/ward-demo) → check the API answers a signed-in worker and turns away everyone else. --local also
// writes the page's config into web/public/config.json for the Vite dev server.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { INFRA, REGION, WEB, arg, aws, flag, getParam, identity, ok, outputs, run, step, warn } from './lib.mjs'
import { WARD_OUTPUTS, wardConfig, wardOutputs } from './ward-config.mjs'

const PARAM = '/subahtak/ward-demo'
const DEMO = arg('demo-email', 'ward-demo@example.com')

/** An AWS CLI call whose input holds a secret: passed in a private temporary file, never on the command line. */
function awsSecret(args, input) {
  const dir = mkdtempSync(path.join(tmpdir(), 'subahtak-'))
  const file = path.join(dir, 'input.json')
  try {
    writeFileSync(file, JSON.stringify(input), { mode: 0o600 })
    return aws([...args, '--cli-input-json', `file://${file}`])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** 20 characters with upper and lower case and digits: the pool's policy asks for 12 and all three. */
function newPassword() {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789']
  const all = sets.join('')
  const chars = [...sets.map((s) => s[randomInt(s.length)]), ...Array.from({ length: 17 }, () => all[randomInt(all.length)])]
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

const id = identity()
step(`Deploying the health-worker view (SubahTakWard) to account ${id.account} (${REGION})`)

step('Bundle the Lambda functions')
if (!existsSync(path.join(INFRA, 'node_modules'))) run('npm ci --no-audit --no-fund', INFRA)
run('node build.mjs', INFRA)

step('Deploy the SubahTakWard stack (only this one)')
const main = outputs()
if (!main.ApiUrl) warn('the main stack is not deployed: the live demo room will not be linked')
run(`npx cdk deploy SubahTakWard --exclusively --require-approval never --outputs-file ${path.basename(WARD_OUTPUTS)}${main.ApiUrl ? ` -c mainApiUrl=${main.ApiUrl}` : ''}`, INFRA)
const out = wardOutputs()

step('The demo health worker')
let password = getParam(PARAM)
if (!password) {
  password = newPassword()
  awsSecret(['ssm', 'put-parameter'], { Name: PARAM, Value: password, Type: 'SecureString', Overwrite: true, Description: 'Password of the Subah Tak demo health worker (sample data only)' })
  ok(`generated a password and kept it in SSM ${PARAM}`)
} else ok(`password already in SSM ${PARAM}`)
const pool = ['--user-pool-id', out.UserPoolId]
if (!aws(['cognito-idp', 'admin-get-user', ...pool, '--username', DEMO], { allowFail: true })) {
  aws(['cognito-idp', 'admin-create-user', ...pool, '--username', DEMO, '--user-attributes', `Name=email,Value=${DEMO}`, 'Name=email_verified,Value=true', '--message-action', 'SUPPRESS'])
  ok(`created ${DEMO} (no email sent)`)
} else ok(`${DEMO} already exists`)
awsSecret(['cognito-idp', 'admin-set-user-password'], { UserPoolId: out.UserPoolId, Username: DEMO, Password: password, Permanent: true })
ok('its password matches the one in SSM')

step('Check the API')
const url = `${out.WardApiUrl}/ward`
const anon = await fetch(url)
if (anon.status === 401) ok('without a sign-in: 401, as it should be')
else warn(`without a sign-in the API answered ${anon.status}`)
const auth = awsSecret(['cognito-idp', 'admin-initiate-auth'], { UserPoolId: out.UserPoolId, ClientId: out.UserPoolClientId, AuthFlow: 'ADMIN_USER_PASSWORD_AUTH', AuthParameters: { USERNAME: DEMO, PASSWORD: password } })
const token = auth.AuthenticationResult?.AccessToken
if (!token) warn('the demo worker could not sign in')
else {
  const t0 = Date.now()
  const r = await fetch(url, { headers: { authorization: `Bearer ${token}` } })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) warn(`signed in, the API answered ${r.status} ${JSON.stringify(data)}`)
  else
    ok(
      `signed in: ${data.areas.length} areas in ${Date.now() - t0} ms · weather ${data.areas[0]?.weather.source} · air ${data.air.model ?? 'leak formula'} (${data.air.described} of ${data.air.rooms} rooms) · demo room ${data.demo?.online ? 'online' : 'not online'}`,
    )
}

if (flag('local')) {
  step('Config for the Vite dev server')
  const file = path.join(WEB, 'public', 'config.json')
  const config = { ...(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { apiUrl: main.ApiUrl }), ward: wardConfig() }
  writeFileSync(file, JSON.stringify(config, null, 2))
  ok('wrote web/public/config.json (ignored by git)')
}

console.log(`
  Ward API      ${out.WardApiUrl}/ward  (signed-in workers only)
  Sign-in       https://${out.LoginDomain}
  Demo worker   ${DEMO}
  Its password  aws ssm get-parameter --name ${PARAM} --with-decryption --query Parameter.Value --output text
`)
