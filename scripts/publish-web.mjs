#!/usr/bin/env node
// Builds the web pages, writes their config (API address, bot name), and publishes them to
// AWS Amplify Hosting as a manual deployment (no Git connection needed).
//
//   node scripts/publish-web.mjs [--profile <name>]
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { crc32 } from 'node:zlib'
import path from 'node:path'
import { aws, getParam, ok, outputs, run, sleep, step, WEB } from './lib.mjs'

const out = outputs()
if (!out.AmplifyAppId) throw new Error('The SubahTak stack is not deployed yet: run node scripts/deploy.mjs first.')

step('Write web config and build')
const config = { apiUrl: out.ApiUrl, botUsername: getParam('/subahtak/telegram/username', false) ?? undefined }
writeFileSync(path.join(WEB, 'public', 'config.json'), JSON.stringify(config, null, 2))
ok(`config: ${JSON.stringify(config)}`)
run('npm run build', WEB)

/** A zip with stored (uncompressed) entries: small code, and Amplify unpacks it the same. */
function zip(dir) {
  const files = []
  const walk = (d) => readdirSync(d).forEach((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : files.push(path.join(d, n))))
  walk(dir)
  const local = []
  const central = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(path.relative(dir, file).split(path.sep).join('/'), 'utf8')
    const data = readFileSync(file)
    const sum = crc32(data)
    const header = (sig, extra) => {
      const b = Buffer.alloc(extra ? 46 : 30)
      let p = 0
      const u32 = (v) => ((p = b.writeUInt32LE(v >>> 0, p)), undefined)
      const u16 = (v) => ((p = b.writeUInt16LE(v, p)), undefined)
      u32(sig)
      if (extra) u16(20) // made by
      u16(20) // version needed
      u16(0x0800) // utf-8 names
      u16(0) // stored
      u32(0x00210000) // fixed date: reproducible archives
      u32(sum)
      u32(data.length)
      u32(data.length)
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
const dep = aws(['amplify', 'create-deployment', ...app])
const put = await fetch(dep.zipUploadUrl, { method: 'PUT', headers: { 'content-type': 'application/zip' }, body })
if (!put.ok) throw new Error(`upload failed: ${put.status}`)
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
