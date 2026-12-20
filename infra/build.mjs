// Bundles each Lambda handler (with the shared core engine) into dist/<name>/index.js.
// esbuild does the bundling, so deploys need no Docker.
import { build } from 'esbuild'
import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(fileURLToPath(import.meta.url))
const fns = ['ingest', 'api', 'notify', 'telegram', 'simulator', 'ward', 'phone-connect', 'phone-dial', 'phone-web']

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
    }),
  ),
)
console.log(`bundled ${fns.length} functions → infra/dist`)
