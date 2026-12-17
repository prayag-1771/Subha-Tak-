import { param } from './voice.ts'
import { log } from './shared.ts'

/** Call the Telegram Bot API. Without a configured bot token, alerts are logged and skipped, never thrown. */
export async function tg(method: string, body: Record<string, unknown>): Promise<Record<string, unknown> | undefined> {
  const token = await param('/subahtak/telegram/token', true)
  if (!token) {
    log('telegram-skipped', { method })
    return undefined
  }
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = (await r.json()) as Record<string, unknown>
  if (!data.ok) log('telegram-error', { method, status: r.status, description: data.description })
  return data
}

export function ackButton(roomId: string, label = '✅ मैं संभाल रहा हूँ · I am on it') {
  return { inline_keyboard: [[{ text: label, callback_data: `ack:${roomId}` }]] }
}

/** A Hindi voice note with the English line as caption, falling back to text when there is no audio. */
export async function alert(chatId: number, hi: string, en: string, audioUrl?: string, roomId?: string): Promise<boolean> {
  const caption = `${hi}\n\n${en}`.slice(0, 1000)
  const reply_markup = roomId ? ackButton(roomId) : undefined
  const sent = audioUrl
    ? await tg('sendVoice', { chat_id: chatId, voice: audioUrl, caption, reply_markup })
    : await tg('sendMessage', { chat_id: chatId, text: caption, reply_markup })
  if (sent?.ok) return true
  // Telegram could not fetch the audio: send the words anyway
  const text = await tg('sendMessage', { chat_id: chatId, text: caption, reply_markup })
  return Boolean(text?.ok)
}
