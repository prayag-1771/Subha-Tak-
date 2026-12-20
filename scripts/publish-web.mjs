#!/usr/bin/env node
// Builds the web pages, writes their config (API address, bot name), and publishes them to
// AWS Amplify Hosting as a manual deployment (no Git connection needed).
//
//   node scripts/publish-web.mjs [--profile <name>]
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { crc32, deflateRawSync } from 'node:zlib'
import path from 'node:path'
import { aws, getParam, INFRA, ok, outputs, run, sleep, step, WEB } from './lib.mjs'
import { wardConfig } from './ward-config.mjs'

const out = outputs()
if (!out.AmplifyAppId) throw new Error('The SubahTak stack is not deployed yet: run node scripts/deploy.mjs first.')

step('Write web config and build')
/** The phone stack's call-simulator endpoint, from its last deploy or straight from CloudFormation; undefined when it is not deployed. */
function phoneUrl() {
  const file = path.join(INFRA, 'cdk-outputs-phone.json')
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')).SubahTakPhone?.PhoneUrl
  const s = aws(['cloudformation', 'describe-stacks', '--stack-name', 'SubahTakPhone'], { allowFail: true })
  return s?.Stacks?.[0]?.Outputs?.find((o) => o.OutputKey === 'PhoneUrl')?.OutputValue
}
const config = { apiUrl: out.ApiUrl, botUsername: getParam('/subahtak/telegram/username', false) ?? undefined, phoneUrl: phoneUrl(), askUrl: getParam('/subahtak/ask/url', false) ?? undefined, ward: wardConfig() }
writeFileSync(path.join(WEB, 'public', 'config.json'), JSON.stringify(config, null, 2))
// the map key only fetches tiles and only for the site's own address, but keep it out of the log all the same
ok(`config: ${JSON.stringify({ ...config, ward: config.ward && { ...config.ward, mapKey: config.ward.mapKey ? '(set)' : undefined } })}`)
run('npm run build', WEB)

/** A small zip writer (deflate), so publishing needs no zip tool on any OS. */
function zip(dir) {
  const files = []
  const walk = (d) => readdirSync(d).forEach((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : files.push(path.join(d, n))))
  walk(dir)
  const local = []
  const central = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(path.relative(dir, file).split(path.sep).join('/'), 'utf8')
    const raw = readFileSync(file)
    const sum = crc32(raw)
    const data = deflateRawSync(raw, { level: 9 })
    const header = (sig, extra) => {
      const b = Buffer.alloc(extra ? 46 : 30)
      let p = 0
      const u32 = (v) => ((p = b.writeUInt32LE(v >>> 0, p)), undefined)
      const u16 = (v) => ((p = b.writeUInt16LE(v, p)), undefined)
      u32(sig)
      if (extra) u16(20) // made by
      u16(20) // version needed
      u16(0x0800) // utf-8 names
      u16(8) // deflate
      u32(0x00210000) // fixed date: reproducible archives
      u32(sum)
      u32(data.length)
      u32(raw.length)
      u16(name.length)
      u16(0)
      if (extra) {
        u16(0) // comment
        u16(0) // disk
        u16(0) // internal attrs
        u32(0) // external attrs
        u32(offset)
      }
      return b
    }
    const lh = header(0x04034b50, false)
    local.push(lh, name, data)
    central.push(header(0x02014b50, true), name)
    offset += lh.length + name.length + data.length
  }
  const cd = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  return { body: Buffer.concat([...local, cd, end]), count: files.length }
}

step('Publish to Amplify Hosting')
const { body, count } = zip(path.join(WEB, 'dist'))
ok(`${count} files, ${(body.length / 1024).toFixed(0)} kB`)
const app = ['--app-id', out.AmplifyAppId, '--branch-name', out.AmplifyBranch]
let dep
for (let attempt = 1; ; attempt++) {
  dep = aws(['amplify', 'create-deployment', ...app])
  const put = await fetch(dep.zipUploadUrl, { method: 'PUT', headers: { 'content-type': 'application/zip' }, body }).catch((e) => ({ ok: false, status: String(e.cause ?? e) }))
  if (put.ok) break
  // a failed upload leaves the deployment open: cancel it before trying again
  aws(['amplify', 'stop-job', ...app, '--job-id', dep.jobId], { allowFail: true })
  if (attempt === 3) throw new Error(`upload failed: ${put.status}`)
  console.log(`  upload failed (${put.status}), retrying`)
  await sleep(3000 * attempt)
}
aws(['amplify', 'start-deployment', ...app, '--job-id', dep.jobId])
for (let i = 0; i < 90; i++) {
  const status = aws(['amplify', 'get-job', ...app, '--job-id', dep.jobId]).job.summary.status
  if (status === 'SUCCEED') {
    ok(`live at ${out.SiteUrl}`)
    process.exit(0)
  }
  if (['FAILED', 'CANCELLED'].includes(status)) throw new Error(`Amplify deployment ${status}`)
  await sleep(4000)
}
throw new Error('timed out waiting for Amplify')
