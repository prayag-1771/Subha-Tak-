// Bundles each Lambda handler (with the shared core engine) into dist/<name>/index.js.
// esbuild does the bundling, so deploys need no Docker.
import { build } from 'esbuild'
import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(fileURLToPath(import.meta.url))
const fns = ['ingest', 'api', 'notify', 'telegram', 'simulator', 'ward', 'phone-connect', 'phone-dial', 'phone-web', 'ask']

// Ask Subah Tak's documents go into its function as text (knowledge/<lang>/*.md)
const knowledge = path.join(root, '..', 'knowledge')
const docs = ['en', 'hi'].flatMap((lang) =>
  readdirSync(path.join(knowledge, lang))
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => readFileSync(path.join(knowledge, lang, f), 'utf8')),
)

rmSync(path.join(root, 'dist'), { recursive: true, force: true })
await Promise.all(
  fns.map((name) =>
    build({
      entryPoints: [path.join(root, 'lambda', `${name}.ts`)],
      outfile: path.join(root, 'dist', name, 'index.js'),
      bundle: true,
      platform: 'node',
      target: 'node22',
      format: 'cjs',
      logLevel: 'warning',
      define: { __KNOWLEDGE__: JSON.stringify(docs) },
    }),
  ),
)
console.log(`bundled ${fns.length} functions → infra/dist`)
