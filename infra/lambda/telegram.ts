// Telegram webhook. Family members and neighbours link a room by opening the bot with the room's
// code; their "I am on it" button releases the alert chain.
import { ScanCommand } from '@aws-sdk/lib-dynamodb'
import type { APIGatewayProxyEventV2 } from 'aws-lambda'
import { clockEn } from '../../core/src/index.ts'
import { acknowledge } from './ack.ts'
import { ddb, env, json, log, patchRoom, type Contact, type Room } from './shared.ts'
import { tg } from './telegram-api.ts'
import { param } from './voice.ts'

async function roomByCode(code: string): Promise<Room | undefined> {
  const r = await ddb.send(new ScanCommand({ TableName: env.rooms, FilterExpression: 'linkCode = :c', ExpressionAttributeValues: { ':c': code } }))
  return r.Items?.[0] as Room | undefined
}

async function roomsOf(chatId: number): Promise<Room[]> {
  const r = await ddb.send(new ScanCommand({ TableName: env.rooms }))
  return ((r.Items ?? []) as Room[]).filter((room) => room.contacts?.some((c) => c.chatId === chatId))
}

const say = (chatId: number, text: string) => tg('sendMessage', { chat_id: chatId, text })

export async function handler(event: APIGatewayProxyEventV2) {
  const secret = await param('/subahtak/telegram/secret', true)
  if (!secret || event.headers?.['x-telegram-bot-api-secret-token'] !== secret) return json(403, { ok: false })
  const update = JSON.parse(event.body ?? '{}')

  const cb = update.callback_query
  if (cb) {
    const [kind, roomId] = String(cb.data ?? '').split(':')
    const name = cb.from?.first_name ?? 'family'
    const released = kind === 'ack' && roomId ? await acknowledge(roomId, name) : false
    await tg('answerCallbackQuery', { callback_query_id: cb.id, text: released ? 'धन्यवाद! Thank you, we told the others.' : 'Already handled. धन्यवाद!' })
    if (cb.message) await tg('editMessageReplyMarkup', { chat_id: cb.message.chat.id, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } })
    return json(200, { ok: true })
  }

  const msg = update.message
  const text = String(msg?.text ?? '').trim()
  if (!msg || !text) return json(200, { ok: true })
  const chatId = Number(msg.chat.id)

  if (text === '/status') {
    const rooms = await roomsOf(chatId)
    if (!rooms.length) await say(chatId, 'अभी आप किसी कमरे से जुड़े नहीं हैं। Send the room code to link a room.')
    for (const room of rooms) {
      const f = room.state?.forecast
      const o = room.state?.oxygen
      const oxygen = o ? ` Oxygen about ${o.now.toFixed(1)}% (estimate)${o.at ? `, could reach the 18% cut-off as early as ${clockEn(Math.min(o.at, o.window?.[0] ?? o.at))}` : ''}.` : ''
      const line = f?.status === 'danger-soon' && f.at ? `could turn dangerous around ${clockEn(f.at)}` : f?.status === 'danger-now' ? 'is above the danger line now' : f?.status === 'safe' ? 'looks safe for tonight' : 'is clear'
      await say(chatId, `${room.person}: the room ${line}. (Smoke-Gas Index ${Math.round(room.state?.index ?? 0)}/100)${oxygen}`)
    }
    return json(200, { ok: true })
  }

  // "/start CODE" (family) or "/start n_CODE" (neighbour), from the link on the family page; a bare code also works
  const token = text.replace(/^\/start\s*/i, '').trim()
  const neighbour = /^n[_-]/i.test(token)
  const code = token.replace(/^n[_-]/i, '').toUpperCase()
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    await say(chatId, 'नमस्ते! कमरे से जुड़ने के लिए परिवार वाले पेज पर दिया कोड भेजिए।\nHello! Send the room code from the family page to link a room. /status shows your rooms.')
    return json(200, { ok: true })
  }
  const room = await roomByCode(code)
  if (!room) {
    await say(chatId, 'यह कोड नहीं मिला। That code did not match a room.')
    return json(200, { ok: true })
  }
  const contact: Contact = { chatId, name: msg.from?.first_name ?? 'Family', role: neighbour ? 'neighbour' : 'family' }
  const contacts = [...(room.contacts ?? []).filter((c) => c.chatId !== chatId), contact]
  await patchRoom(room.roomId, { contacts })
  log('contact-linked', { roomId: room.roomId, role: contact.role })
  await say(
    chatId,
    neighbour
      ? `✅ जुड़ गए! अगर ${room.person} के कमरे की हवा ख़राब हुई और परिवार ने जवाब नहीं दिया, तो हम आपको बताएँगे।\nLinked as a neighbour for ${room.person}'s room.`
      : `✅ जुड़ गए! ${room.person} के कमरे की रात की चेतावनियाँ अब आपको मिलेंगी।\nLinked as family for ${room.person}'s room. /status shows it any time.`,
  )
  return json(200, { ok: true })
}
