#!/usr/bin/env node
// Sends a job to a box on Wi-Fi through AWS IoT Jobs, and (with --wait) waits for the box to report how it went.
//
//   node scripts/box-job.mjs --profile <aws-profile> --room <id> --line 80 [--wait]     a baby's or an elder's room
//   node scripts/box-job.mjs --profile <aws-profile> --room <id> --interval 10 [--wait] a reading every 10 s over Wi-Fi
//   node scripts/box-job.mjs --profile <aws-profile> --all --interval 10                every box in subahtak-boxes
//   node scripts/box-job.mjs --profile <aws-profile> --room <id> --list                 this box's recent jobs
//
// The box hears it on $aws/things/<thing>/jobs/notify-next (or asks with start-next when it reconnects), runs it,
// and answers SUCCEEDED or REJECTED on $aws/things/<thing>/jobs/<jobId>/update. A line set by a job also becomes
// the box's desired line in its shadow, so the two agree.
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { REGION, arg, aws, flag, identity, ok, sleep, step, warn } from './lib.mjs'
import { boxStack, roomArg, withTemp } from './box-lib.mjs'
import { boxJob, thingName } from '../core/src/box.ts'

const all = flag('all')
const room = all ? undefined : roomArg()
const thing = room && thingName(room)

if (flag('list')) {
  const jobs = aws(['iot', 'list-job-executions-for-thing', '--thing-name', thing, '--max-results', '10']).executionSummaries ?? []
  step(`Jobs of ${thing}`)
  for (const j of jobs) console.log(`  ${j.jobId.padEnd(44)} ${j.jobExecutionSummary.status}`)
  if (!jobs.length) console.log('  none')
  process.exit(0)
}

const doc = arg('line') ? { operation: 'set-line', line: Number(arg('line')) } : arg('interval') ? { operation: 'set-interval', seconds: Number(arg('interval')) } : undefined
if (!doc || !boxJob(doc)) throw new Error('say what to do: --line 80|100, or --interval <2 to 300 seconds>')

const { account } = identity()
const stack = boxStack()
const target = all ? stack.ThingGroupArn : `arn:aws:iot:${REGION}:${account}:thing/${thing}`
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
const jobId = `subahtak-${all ? 'all' : room}-${doc.operation === 'set-line' ? `line${doc.line}` : `every${doc.seconds}s`}-${stamp}`.slice(0, 64)

withTemp((dir) => {
  const file = path.join(dir, 'job.json')
  writeFileSync(file, JSON.stringify(doc))
  aws([
    'iot',
    'create-job',
    '--job-id',
    jobId,
    '--targets',
    target,
    '--document',
    `file://${file}`,
    '--description',
    doc.operation === 'set-line' ? `Danger line ${doc.line}` : `A reading every ${doc.seconds} s`,
    '--target-selection',
    'SNAPSHOT',
    '--timeout-config',
    'inProgressTimeoutInMinutes=10',
    '--tags',
    'Key=project,Value=subahtak',
  ])
})
ok(`job ${jobId} sent to ${all ? `every box in ${stack.ThingGroupName}` : thing}: ${JSON.stringify(doc)}`)

if (flag('wait') && thing) {
  step('Waiting for the box (it must be online: a virtual box, or an ESP8266 on Wi-Fi)')
  const end = Date.now() + 3 * 60_000
  let last = ''
  while (Date.now() < end) {
    const e = aws(['iot', 'describe-job-execution', '--job-id', jobId, '--thing-name', thing], { allowFail: true })?.execution
    if (e && e.status !== last) {
      last = e.status
      console.log(`  ${e.status}${e.statusDetails?.detailsMap ? ` ${JSON.stringify(e.statusDetails.detailsMap)}` : ''}`)
    }
    if (['SUCCEEDED', 'FAILED', 'REJECTED', 'TIMED_OUT', 'CANCELED', 'REMOVED'].includes(last)) process.exit(last === 'SUCCEEDED' ? 0 : 1)
    await sleep(3000)
  }
  warn('no answer in 3 minutes: the job stays queued and the box runs it when it next connects')
}
