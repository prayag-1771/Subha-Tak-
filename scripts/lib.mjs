// Helpers for the deploy scripts. Pass --profile <name> (or set AWS_PROFILE); the region is us-east-1
// unless --region says otherwise.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const INFRA = path.join(ROOT, 'infra')
export const WEB = path.join(ROOT, 'web')
export const OUTPUTS = path.join(INFRA, 'cdk-outputs.json')

export const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : fallback
}
export const flag = (name) => process.argv.includes(`--${name}`)

process.env.AWS_REGION = arg('region', process.env.AWS_REGION ?? 'us-east-1')
process.env.AWS_DEFAULT_REGION = process.env.AWS_REGION
process.env.AWS_PAGER = ''
export const REGION = process.env.AWS_REGION

export const step = (msg) => console.log(`\n\x1b[36m▸ ${msg}\x1b[0m`)
export const ok = (msg) => console.log(`  \x1b[32m✓\x1b[0m ${msg}`)
export const warn = (msg) => console.log(`  \x1b[33m!\x1b[0m ${msg}`)
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** AWS CLI with an argument list (no shell). Parsed JSON back, or null when allowFail and it failed. */
export function aws(args, { json = true, allowFail = false } = {}) {
  const r = spawnSync('aws', [...args, ...(json ? ['--output', 'json'] : [])], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.status !== 0) {
    if (allowFail) return null
    throw new Error(`aws ${args.slice(0, 2).join(' ')}: ${(r.stderr || r.stdout || '').trim().split('\n').pop()}`)
  }
  if (!json) return r.stdout.trim()
  return r.stdout.trim() ? JSON.parse(r.stdout) : {}
}

/**
 * Console sign-ins (`aws login`) are read by the CLI; CDK and npm children get plain temporary keys,
 * so every tool works whatever kind of profile was used.
 */
const profile = arg('profile', process.env.AWS_PROFILE)
if (profile) {
  process.env.AWS_PROFILE = profile
  const creds = aws(['configure', 'export-credentials', '--profile', profile, '--format', 'process'], { allowFail: true })
  if (creds?.AccessKeyId) {
    process.env.AWS_ACCESS_KEY_ID = creds.AccessKeyId
    process.env.AWS_SECRET_ACCESS_KEY = creds.SecretAccessKey
    if (creds.SessionToken) process.env.AWS_SESSION_TOKEN = creds.SessionToken
    delete process.env.AWS_PROFILE
  }
}

export function run(cmd, cwd = ROOT, { allowFail = false } = {}) {
  console.log(`  $ ${cmd}`)
  const r = spawnSync(cmd, { cwd, stdio: 'inherit', shell: true })
  if (r.status !== 0 && !allowFail) throw new Error(`failed (${r.status}): ${cmd}`)
  return r.status === 0
}

export function identity() {
  const id = aws(['sts', 'get-caller-identity'])
  return { account: id.Account, arn: id.Arn }
}

/** Stack outputs from the last deploy, or straight from CloudFormation. */
export function outputs() {
  const file = existsSync(OUTPUTS) ? JSON.parse(readFileSync(OUTPUTS, 'utf8')).SubahTak : undefined
  if (file) return file
  const s = aws(['cloudformation', 'describe-stacks', '--stack-name', 'SubahTak'], { allowFail: true })
  return Object.fromEntries((s?.Stacks?.[0]?.Outputs ?? []).map((o) => [o.OutputKey, o.OutputValue]))
}

export function getParam(name, decrypt = true) {
  const r = aws(['ssm', 'get-parameter', '--name', name, ...(decrypt ? ['--with-decryption'] : [])], { allowFail: true })
  return r?.Parameter?.Value
}

export function putParam(name, value, secure = true) {
  aws(['ssm', 'put-parameter', '--name', name, '--value', value, '--type', secure ? 'SecureString' : 'String', '--overwrite'])
}

export async function api(path, { method = 'GET', body, pin } = {}) {
  const { ApiUrl } = outputs()
  const r = await fetch(`${ApiUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(pin ? { 'x-admin-pin': pin } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(data)}`)
  return data
}
