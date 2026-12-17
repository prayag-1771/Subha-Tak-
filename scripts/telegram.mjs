#!/usr/bin/env node
// Connects a Telegram bot: stores its token as an SSM SecureString, points its webhook at the API
// (with a secret header), records the bot's name for the family page, and republishes the web pages.
//
//   node scripts/telegram.mjs --token <token from @BotFather>     (or set TELEGRAM_BOT_TOKEN)
import { arg, flag, getParam, ok, outputs, putParam, run, step, ROOT } from './lib.mjs'

step('Telegram bot')
let token = arg('token', process.env.TELEGRAM_BOT_TOKEN)
if (token && !flag('skip-store')) {
  putParam('/subahtak/telegram/token', token)
  ok('token stored in SSM (SecureString)')
}
token ??= getParam('/subahtak/telegram/token')
if (!token) throw new Error('no token: pass --token or set TELEGRAM_BOT_TOKEN')
const secret = getParam('/subahtak/telegram/secret')
if (!secret) throw new Error('run node scripts/deploy.mjs first (it creates the webhook secret)')

const call = async (method, body = {}) => {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const data = await r.json()
  if (!data.ok) throw new Error(`${method}: ${data.description}`)
  return data.result
}
const me = await call('getMe')
putParam('/subahtak/telegram/username', me.username, false)
ok(`bot @${me.username}`)
await call('setWebhook', { url: `${outputs().ApiUrl}/telegram`, secret_token: secret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true })
ok('webhook set')
await call('setMyCommands', { commands: [{ command: 'status', description: 'How the linked rooms look tonight' }] })
await call('setMyDescription', { description: 'Subah Tak: warnings before bedtime and alerts at night for rooms warmed by gas heaters and angithis. Send the room code from the family page.' })

if (!flag('skip-store')) run('node scripts/publish-web.mjs', ROOT)
