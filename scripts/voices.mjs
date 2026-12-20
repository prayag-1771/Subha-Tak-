#!/usr/bin/env node
// Records every Hindi sentence the replayed nights say (web/src/replay.ts), and the phone calls' fixed lines, with Amazon Polly's neural voice
// Kajal, into web/public/voice/<clip>.mp3, and lists them in web/public/voice/index.json. The site then plays
// these recordings instead of the browser's own voice. Sentences already recorded are skipped.
//
//   node scripts/voices.mjs [--profile <name>]
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { aws, ok, step, warn, WEB } from './lib.mjs'

// Node runs the TypeScript directly; the replay is the same code the page uses, so the sentences match exactly
const replay = await import(pathToFileURL(path.join(WEB, 'src', 'replay.ts')).href)
const { setLang } = await import(pathToFileURL(path.join(WEB, 'src', 'lang.ts')).href)
const { scenarios, runNight, clipOf } = replay

// the site can be read in English or Hindi, and the names in the sentences follow it (Sunita ji / सुनीता जी)
step('Collect the sentences')
const lines = new Map()
for (const lang of ['en', 'hi']) {
  setLang(lang)
  for (const s of scenarios()) {
    const run = runNight(s.setup)
    for (const b of run.beats) if (b.say?.hi) lines.set(clipOf(b.say.hi), b.say.hi)
  }
}
ok(`${lines.size} sentences across ${scenarios().length} nights, in both languages`)

// the bedtime call's fixed lines and the neighbour's call, as the site's call simulator (/call) plays them
const core = await import(pathToFileURL(path.join(WEB, '..', 'core', 'src', 'index.ts')).href)
const callLines = [...Object.values(core.CALL_LINES), ...core.QUESTIONS, ...Object.values(core.neighbourCall(core.CALL_PERSON))]
for (const l of callLines) lines.set(clipOf(l.hi), l.hi)
ok(`${callLines.length} sentences of the phone calls`)

const dir = path.join(WEB, 'public', 'voice')
mkdirSync(dir, { recursive: true })

step('Record them with Polly (Kajal, hi-IN, neural)')
let made = 0
for (const [clip, text] of lines) {
  const file = path.join(dir, `${clip}.mp3`)
  if (existsSync(file)) continue
  aws(['polly', 'synthesize-speech', '--engine', 'neural', '--voice-id', 'Kajal', '--language-code', 'hi-IN', '--output-format', 'mp3', '--text', text, file], { json: false })
  made++
  ok(`${clip}  ${text.slice(0, 60)}${text.length > 60 ? '…' : ''}`)
}

// drop recordings of sentences the replay no longer says
for (const f of readdirSync(dir)) {
  if (f.endsWith('.mp3') && !lines.has(f.slice(0, -4))) {
    rmSync(path.join(dir, f))
    warn(`removed ${f}, no longer said`)
  }
}
writeFileSync(path.join(dir, 'index.json'), JSON.stringify([...lines.keys()].sort()))
ok(`${made} new, ${lines.size} in web/public/voice/index.json`)
