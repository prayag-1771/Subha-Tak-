// Trains the air model on SageMaker and serves it from a serverless endpoint, then tests it on rooms it never saw.
//
//   node scripts/train-air.mjs --profile <aws-profile> [--rows 20000] [--instance ml.m5.large]
//
// The model reads how a room is built (core/src/leak.ts: size, walls and roof, windows and their frames, the
// roshandan, the gap under the door, the floor) and answers how fast the room changes its air with the window
// and door shut. Its training rows are rooms played with the room model and learned the way a box learns them,
// from a night's curve; every real room whose box has learned its rate and whose family described it is added.
// Cost: a few minutes of one ml.m5.large training instance; the serverless endpoint costs nothing while idle.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { REGION, ROOT, WEB, api, arg, aws, flag, getParam, ok, outputs, putParam, sleep, step, warn } from './lib.mjs'

const core = await import(pathToFileURL(path.join(ROOT, 'core', 'src', 'index.ts')).href)
const { learnedRoom, trainingRow, featureRow, shutAirChanges, FEATURES, ACH } = core

const ENDPOINT = 'subahtak-air'
// SageMaker's built-in XGBoost 1.7-1 image, by region
const XGB_ACCOUNT = { 'us-east-1': '683313688378', 'us-east-2': '257758044811', 'us-west-2': '246618743249', 'eu-west-1': '141502667606', 'ap-south-1': '720646828776' }
if (!XGB_ACCOUNT[REGION]) throw new Error(`no XGBoost image listed for ${REGION}; add it to XGB_ACCOUNT`)
const IMAGE = `${XGB_ACCOUNT[REGION]}.dkr.ecr.${REGION}.amazonaws.com/sagemaker-xgboost:1.7-1`
const ROWS = Number(arg('rows', 20000))
const INSTANCES = [arg('instance', 'ml.m5.large'), 'ml.m5.xlarge', 'ml.c5.xlarge', 'ml.m4.xlarge']
const out = outputs()
if (!out.MlBucket || !out.SageMakerRoleArn) throw new Error('deploy the stack first (node scripts/deploy.mjs): it makes the bucket and the SageMaker role')
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
const name = `${ENDPOINT}-${stamp}`
const dir = path.join(tmpdir(), `subahtak-air-${stamp}`)
mkdirSync(dir, { recursive: true })

// ── 1. the rooms ──
step(`Play ${ROWS.toLocaleString()} shut nights in described rooms and learn each one the way a box does`)
const sets = { train: [], validation: [], test: [] }
let unlabelled = 0
const t0 = Date.now()
for (let seed = 1; seed <= ROWS; seed++) {
  const x = learnedRoom(seed)
  if (!x.learned) {
    unlabelled++
    continue
  }
  const k = seed % 20
  sets[k < 14 ? 'train' : k < 17 ? 'validation' : 'test'].push(x)
}
ok(`${ROWS - unlabelled} rooms learned in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${unlabelled} too leaky for their curve to pin the rate down (left out)`)

// real rooms: described by the family and learned by their own box
const unmarshal = (v) => (v.S !== undefined ? v.S : v.N !== undefined ? Number(v.N) : v.BOOL !== undefined ? v.BOOL : v.M ? Object.fromEntries(Object.entries(v.M).map(([k, x]) => [k, unmarshal(x)])) : undefined)
const scan = aws(['dynamodb', 'scan', '--table-name', out.RoomsTable, '--filter-expression', 'attribute_exists(description) AND attribute_exists(knownAirChanges)', '--projection-expression', 'roomId, description, knownAirChanges, kind'], {
  allowFail: true,
})
const real = (scan?.Items ?? []).map((i) => ({ roomId: unmarshal(i.roomId), kind: unmarshal(i.kind), room: unmarshal(i.description), learned: unmarshal(i.knownAirChanges) })).filter((r) => r.kind === 'device' && r.learned > 0)
// a real room counts five times: it is the only kind of row that is not drawn from our own assumptions
for (const r of real) for (let i = 0; i < 5; i++) sets.train.push(r)
ok(real.length ? `${real.length} real rooms added (each counted five times)` : 'no real rooms with a description and a learned rate yet; every row is simulated')

for (const [set, rows] of Object.entries(sets)) {
  mkdirSync(path.join(dir, set), { recursive: true })
  writeFileSync(path.join(dir, set, `${set}.csv`), rows.map(trainingRow).join('\n') + '\n')
}
const prefix = `s3://${out.MlBucket}/air/data/${stamp}`
aws(['s3', 'cp', dir, prefix, '--recursive', '--quiet'], { json: false })
ok(`train ${sets.train.length}, validation ${sets.validation.length}, test ${sets.test.length} rows → ${prefix}`)

// ── 2. train ──
const hyper = { objective: 'reg:squarederror', eval_metric: 'rmse', num_round: '500', early_stopping_rounds: '30', max_depth: '5', eta: '0.08', subsample: '0.8', min_child_weight: '3' }

/** A SageMaker training job on the first instance type the account has quota for; undefined if it has none. */
async function trainOnSageMaker() {
  step(`Train XGBoost on SageMaker (${IMAGE.split('/').pop()})`)
  const channel = (set) => ({ ChannelName: set, ContentType: 'text/csv', DataSource: { S3DataSource: { S3DataType: 'S3Prefix', S3Uri: `${prefix}/${set}/`, S3DataDistributionType: 'FullyReplicated' } } })
  let instance
  for (const type of [...new Set(INSTANCES)]) {
    const job = {
      TrainingJobName: name,
      AlgorithmSpecification: { TrainingImage: IMAGE, TrainingInputMode: 'File' },
      RoleArn: out.SageMakerRoleArn,
      InputDataConfig: [channel('train'), channel('validation')],
      OutputDataConfig: { S3OutputPath: `s3://${out.MlBucket}/air/output/` },
      ResourceConfig: { InstanceType: type, InstanceCount: 1, VolumeSizeInGB: 5 },
      StoppingCondition: { MaxRuntimeInSeconds: 1800 },
      HyperParameters: hyper,
      Tags: [{ Key: 'project', Value: 'subahtak' }],
    }
    writeFileSync(path.join(dir, 'job.json'), JSON.stringify(job))
    try {
      aws(['sagemaker', 'create-training-job', '--cli-input-json', `file://${path.join(dir, 'job.json')}`])
      instance = type
      break
    } catch (e) {
      if (!/ResourceLimitExceeded|quota/i.test(e.message)) throw e
      warn(`${type}: this account has no training quota for it`)
    }
  }
  if (!instance) return undefined
  ok(`${name} on ${instance}`)
  let job
  for (let last = ''; ;) {
    job = aws(['sagemaker', 'describe-training-job', '--training-job-name', name])
    const now = `${job.TrainingJobStatus} · ${job.SecondaryStatus}`
    if (now !== last) console.log(`    ${new Date().toLocaleTimeString()}  ${now}`)
    last = now
    if (job.TrainingJobStatus === 'Completed') break
    if (job.TrainingJobStatus === 'Failed' || job.TrainingJobStatus === 'Stopped') throw new Error(`training ${job.TrainingJobStatus}: ${job.FailureReason ?? ''}`)
    await sleep(20_000)
  }
  const rmse = job.FinalMetricDataList?.find((m) => m.MetricName === 'validation:rmse')?.Value
  return { trainedOn: 'sagemaker', instance, job: name, modelData: job.ModelArtifacts.S3ModelArtifacts, rmse, billableSeconds: job.BillableTimeInSeconds }
}

/** The same XGBoost 1.7 on this computer, packed the way the SageMaker container loads it, for an account with no training quota yet. */
function trainHere(why) {
  step(`Train XGBoost 1.7 on this computer (${why}); SageMaker still serves it`)
  const python = arg('python', 'python')
  const r = spawnSync(python, [path.join(ROOT, 'scripts', 'air_train.py'), dir, JSON.stringify(hyper)], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`${python} scripts/air_train.py failed (it needs xgboost 1.7: pip install xgboost==1.7.6, or pass --python <path>):\n${r.stderr}`)
  const res = JSON.parse(r.stdout.trim().split('\n').pop())
  const modelData = `s3://${out.MlBucket}/air/output/${name}/model.tar.gz`
  aws(['s3', 'cp', path.join(dir, 'model.tar.gz'), modelData, '--quiet'], { json: false })
  return { trainedOn: 'local', instance: `this computer, xgboost ${res.xgboost}`, modelData, rmse: res.validationRmse, bestIteration: res.bestIteration }
}

const trained = (!flag('local') && (await trainOnSageMaker())) || trainHere(flag('local') ? 'asked with --local' : 'this account has no SageMaker training quota yet')
ok(`trained: validation RMSE ${trained.rmse?.toFixed(3) ?? '?'} (log of the rate)${trained.billableSeconds ? `, billed ${trained.billableSeconds} s` : ''} → ${trained.modelData}`)

// ── 3. serve ──
step('Serve it from a serverless endpoint')
aws(['sagemaker', 'create-model', '--model-name', name, '--execution-role-arn', out.SageMakerRoleArn, '--primary-container', JSON.stringify({ Image: IMAGE, ModelDataUrl: trained.modelData })])
aws(['sagemaker', 'create-endpoint-config', '--endpoint-config-name', name, '--production-variants', JSON.stringify([{ VariantName: 'main', ModelName: name, ServerlessConfig: { MemorySizeInMB: 2048, MaxConcurrency: 2 } }])])
let existing = aws(['sagemaker', 'describe-endpoint', '--endpoint-name', ENDPOINT], { allowFail: true })
// an earlier run may still be creating or updating it: wait, and start again from scratch if it failed
while (existing && /Creating|Updating|SystemUpdating|RollingBack|Deleting/.test(existing.EndpointStatus)) {
  console.log(`    ${ENDPOINT} is ${existing.EndpointStatus}, waiting`)
  await sleep(20_000)
  existing = aws(['sagemaker', 'describe-endpoint', '--endpoint-name', ENDPOINT], { allowFail: true })
}
if (existing?.EndpointStatus === 'Failed') {
  aws(['sagemaker', 'delete-endpoint', '--endpoint-name', ENDPOINT])
  while (aws(['sagemaker', 'describe-endpoint', '--endpoint-name', ENDPOINT], { allowFail: true })) await sleep(10_000)
  existing = null
}
aws(['sagemaker', existing ? 'update-endpoint' : 'create-endpoint', '--endpoint-name', ENDPOINT, '--endpoint-config-name', name])
ok(`${existing ? 'updating' : 'creating'} ${ENDPOINT} with ${name}`)
for (let last = ''; ;) {
  const e = aws(['sagemaker', 'describe-endpoint', '--endpoint-name', ENDPOINT])
  if (e.EndpointStatus !== last) console.log(`    ${new Date().toLocaleTimeString()}  ${e.EndpointStatus}`)
  last = e.EndpointStatus
  if (e.EndpointStatus === 'InService' && e.EndpointConfigName === name) break
  if (e.EndpointStatus === 'Failed') throw new Error(`endpoint failed: ${e.FailureReason}`)
  await sleep(20_000)
}
// earlier models and configs are no longer served
for (const c of aws(['sagemaker', 'list-endpoint-configs', '--name-contains', ENDPOINT]).EndpointConfigs ?? [])
  if (c.EndpointConfigName !== name) aws(['sagemaker', 'delete-endpoint-config', '--endpoint-config-name', c.EndpointConfigName], { allowFail: true })
for (const m of aws(['sagemaker', 'list-models', '--name-contains', ENDPOINT]).Models ?? []) if (m.ModelName !== name) aws(['sagemaker', 'delete-model', '--model-name', m.ModelName], { allowFail: true })
ok(`${ENDPOINT} in service`)

// ── 4. test on rooms it never saw ──
step(`Test it on the ${sets.test.length} held-back rooms`)
const invoke = (rows) => {
  const body = path.join(dir, 'body.csv')
  const answer = path.join(dir, 'answer.csv')
  writeFileSync(body, rows.map((r) => featureRow(r).join(',')).join('\n'))
  const t = Date.now()
  aws(['sagemaker-runtime', 'invoke-endpoint', '--endpoint-name', ENDPOINT, '--content-type', 'text/csv', '--accept', 'text/csv', '--body', `fileb://${body}`, answer])
  const xs = readFileSync(answer, 'utf8')
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number)
  if (xs.length !== rows.length) throw new Error(`the endpoint answered ${xs.length} values for ${rows.length} rooms`)
  return { ach: xs.map(Math.exp), ms: Date.now() - t }
}
// how long a family's room waits for its answer: through the API, as the site and the bot ask (the CLI's own start-up would swamp it)
const viaApi = async (room) => {
  const t = Date.now()
  await api('/air', { method: 'POST', body: { rooms: [room] } })
  return Date.now() - t
}
const first = await viaApi(sets.test[0].room)
const warm = Math.min(await viaApi(sets.test[1].room), await viaApi(sets.test[2].room))
const pred = []
for (let i = 0; i < sets.test.length; i += 500) pred.push(...invoke(sets.test.slice(i, i + 500).map((x) => x.room)).ach)

const off = (a, b) => Math.abs(Math.log(a / b))
const summary = (guess) => {
  const e = sets.test.map((x, i) => off(guess(x, i), x.truth)).sort((a, b) => a - b)
  return { medianPct: Math.round((Math.exp(e[e.length >> 1]) - 1) * 100), within30Pct: Math.round((100 * e.filter((x) => x <= Math.log(1.3)).length) / e.length), p90Pct: Math.round((Math.exp(e[Math.floor(e.length * 0.9)]) - 1) * 100) }
}
const model = summary((_, i) => pred[i])
const formula = summary((x) => shutAirChanges(x.room))
const assumed = summary(() => ACH.sealed)
const line = (label, m) => ok(`${label.padEnd(44)} median ${String(m.medianPct).padStart(3)}% off, within ±30% for ${m.within30Pct}%, 9 in 10 within ${m.p90Pct}%`)
line('SageMaker, from the description', model)
line('the leakage rules themselves, a typical night', formula)
line('assuming every room is shut tight (0.25 /h)', assumed)
ok(`one room through the API: ${warm} ms warm, ${first} ms for the first call`)

// a few rooms people will recognise
const examples = [
  ['A new flat: brick, one tight window, nothing under the door', { size: 1.2, build: 'pucca', windows: 1, frame: 'tight', vent: 'none', doorGap: false, floor: 'upper' }],
  ['A town bedroom: brick, aluminium window, roshandan stuffed', { size: 1, build: 'pucca', windows: 1, frame: 'aluminium', vent: 'shut', doorGap: false, floor: 'ground' }],
  ['An old house: wooden windows, gap under the door', { size: 1.44, build: 'pucca', windows: 2, frame: 'wood', vent: 'shut', doorGap: true, floor: 'ground' }],
  ['A hill home: tin roof, wooden window', { size: 1, build: 'tin-roof', windows: 1, frame: 'wood', vent: 'none', doorGap: true, floor: 'ground' }],
  ['A village room: mud walls, roshandan open', { size: 1.2, build: 'kutcha', windows: 1, frame: 'wood', vent: 'open', doorGap: true, floor: 'ground' }],
]
const exAch = invoke(examples.map(([, d]) => d)).ach
for (const [i, [label]] of examples.entries()) ok(`${label}: ${exAch[i].toFixed(2)} air changes an hour shut`)

// ── 5. record it ──
step('Record the model where the site and the API can read it')
const card = {
  endpoint: ENDPOINT,
  model: name,
  trainedAt: Date.now(),
  region: REGION,
  algorithm: 'XGBoost 1.7 (SageMaker built-in container), regression on the log of the rate',
  trainedOn: trained.trainedOn,
  instance: trained.instance,
  billableSeconds: trained.billableSeconds,
  serverless: { memoryMb: 2048, maxConcurrency: 2 },
  features: FEATURES,
  hyperparameters: hyper,
  validationRmse: trained.rmse,
  rows: { simulated: ROWS, learned: ROWS - unlabelled, train: sets.train.length, validation: sets.validation.length, test: sets.test.length, real: real.length },
  test: { model, formula, assumed },
  latencyMs: { warm, first },
  examples: examples.map(([label, room], i) => ({ label, room, ach: Math.round(exAch[i] * 100) / 100 })),
}
writeFileSync(path.join(WEB, 'public', 'air-model.json'), JSON.stringify(card, null, 2) + '\n')
putParam('/subahtak/air-model', JSON.stringify({ endpoint: ENDPOINT, model: name, trainedAt: card.trainedAt, test: card.test }), false)
ok('web/public/air-model.json and /subahtak/air-model')

// the demo room gets a description, through the API like any family's room
const pin = getParam('/subahtak/admin-pin')
if (pin) {
  const demo = { size: 1, build: 'pucca', windows: 1, frame: 'aluminium', vent: 'none', doorGap: false, floor: 'ground' }
  const r = await api('/rooms/demo/describe', { method: 'POST', body: { description: demo }, pin }).catch((e) => warn(e.message))
  if (r) ok(`demo room described: ${r.described} air changes an hour shut (the room model's own: ${shutAirChanges(demo).toFixed(2)}), ${r.ms} ms through the API`)
}
rmSync(dir, { recursive: true, force: true })
console.log('\n  Publish the site to show the new numbers: node scripts/publish-web.mjs --profile <aws-profile>\n')
