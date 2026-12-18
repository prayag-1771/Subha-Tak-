// opens a page of the render server in Edge, prints its console, waits for window.__done, and saves every file it posts
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { writeFileSync, mkdirSync } from 'node:fs'
const [path, maxSec = '600'] = process.argv.slice(2)
const S = import.meta.dirname
mkdirSync(`${S}/out`, { recursive: true })
const srv = createServer((q, r) => {
  r.setHeader('access-control-allow-origin', '*'); r.setHeader('access-control-allow-headers', '*')
  if (q.method !== 'POST') return r.end()
  const b = []; q.on('data', (d) => b.push(d)); q.on('end', () => { writeFileSync(`${S}/out/${decodeURIComponent(q.url.slice(1)).replace(/[^\w.-]/g, '_')}`, Buffer.concat(b)); r.end('ok') })
}).listen(5198)
const port = 9800 + Math.floor(Math.random() * 100)
const p = spawn(process.env.BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-webgpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit', `--user-data-dir=${S}/edge-profile`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let t
for (let i = 0; i < 60 && !t; i++) { await sleep(300); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page') } catch {} }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r))
let id = 0; const wait4 = new Map()
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait4.get(d.id)?.(d); else if (d.method === 'Runtime.exceptionThrown') console.log('EXC', d.params.exceptionDetails.exception?.description?.slice(0, 900) ?? d.params.exceptionDetails.text); else if (d.method === 'Runtime.consoleAPICalled') console.log(d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 1200)) }
const send = (method, params = {}) => new Promise((r) => { wait4.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
await send('Runtime.enable'); await send('Page.enable')
await send('Page.navigate', { url: `http://localhost:5199/${path}` })
const t0 = Date.now()
while (Date.now() - t0 < +maxSec * 1000) { await sleep(500); const r = await send('Runtime.evaluate', { expression: 'window.__done||""', returnByValue: true }); if (r.result?.result?.value) { console.log('DONE', r.result.result.value, ((Date.now() - t0) / 1000).toFixed(1) + 's'); break } }
await Promise.race([send('Browser.close'), sleep(1500)]); p.kill(); process.exit(0)
