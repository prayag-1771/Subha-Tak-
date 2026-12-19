import type { Heater } from './room.ts'

/**
 * Every message Subah Tak speaks or sends, in Hindi and English. Fixed templates make the
 * safety decision; an AI model may later rephrase the friendly parts, but the numbers and the
 * instructions always come from here.
 */

const TZ = 'Asia/Kolkata'

function parts(ms: number): { h: number; m: number } {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const [h, m] = f.format(new Date(ms)).split(':').map(Number)
  return { h, m }
}

/** Round to 5 minutes: the forecast is an estimate, so we never pretend to the minute. */
function rounded(ms: number): { h: number; m: number } {
  const step = 5 * 60_000
  return parts(Math.round(ms / step) * step)
}

export function clockEn(ms: number): string {
  const { h, m } = rounded(ms)
  const h12 = h % 12 || 12
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

export function clockHi(ms: number): string {
  const { h, m } = rounded(ms)
  const period = h < 4 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 19 ? 'शाम' : 'रात'
  const h12 = h % 12 || 12
  return m === 0 ? `${period} ${h12} बजे` : `${period} ${h12} बजकर ${m} मिनट`
}

export const HEATER_HI: Record<Heater, string> = { 'gas-heater': 'गैस हीटर', angithi: 'अंगीठी', off: 'हीटर' }
export const HEATER_EN: Record<Heater, string> = { 'gas-heater': 'gas heater', angithi: 'angithi', off: 'heater' }

export interface Message {
  hi: string
  en: string
}

export const messages = {
  bedtimeWarning(at: number, heater: Heater): Message {
    return {
      hi: `इस कमरे की हवा आज लगभग ${clockHi(at)} तक ज़हरीली हो सकती है। सोने से पहले खिड़की थोड़ी खोल दीजिए, या ${HEATER_HI[heater]} बंद करके कमरे से बाहर रख दीजिए।`,
      en: `Tonight this room's air could turn poisonous by about ${clockEn(at)}. Before you sleep, open the window a little, or switch the ${HEATER_EN[heater]} off and keep it outside the room.`,
    }
  },
  oxygenWarning(at: number, heater: Heater): Message {
    return {
      hi: `आज रात इस बंद कमरे में ${clockHi(at)} से ही ऑक्सीजन ख़तरनाक हद तक कम हो सकती है। सोने से पहले खिड़की थोड़ी खोल दीजिए, या ${HEATER_HI[heater]} बंद करके कमरे से बाहर रख दीजिए।`,
      en: `Tonight, with this room shut, its oxygen could fall to a dangerous level as early as ${clockEn(at)}. Before you sleep, open the window a little, or switch the ${HEATER_EN[heater]} off and keep it outside the room.`,
    }
  },
  safeTonight(): Message {
    return {
      hi: 'अच्छी ख़बर: अभी के हिसाब से आज रात यह कमरा सुरक्षित रहना चाहिए। फिर भी हीटर जलाकर कमरा पूरी तरह बंद मत कीजिए।',
      en: 'Good news: as things stand, this room should stay safe tonight. Still, never seal the room completely with a heater on.',
    }
  },
  clearing(): Message {
    return { hi: 'हवा साफ़ हो रही है। शुक्रिया!', en: 'The air is clearing. Thank you!' }
  },
  alarm(heater: Heater): Message {
    return {
      hi: `जागिए! कमरे की हवा ख़तरनाक हो गई है। अभी खिड़की और दरवाज़ा खोलिए, ${HEATER_HI[heater]} बंद कीजिए और कमरे से बाहर निकलिए।`,
      en: `Wake up! The air in this room has turned dangerous. Open the window and door now, switch off the ${HEATER_EN[heater]} and get out of the room.`,
    }
  },
  family(person: string): Message {
    return {
      hi: `${person} के कमरे की हवा ख़तरनाक स्तर पर पहुँच गई है और कमरे से अभी तक कोई जवाब नहीं आया। कृपया उन्हें तुरंत फ़ोन कीजिए।`,
      en: `The air in ${person}'s room has reached a dangerous level and nobody in the room has responded yet. Please call them right now.`,
    }
  },
  neighbour(person: string): Message {
    return {
      hi: `कृपया अभी ${person} का दरवाज़ा खटखटाइए। उनके कमरे की हवा ख़राब हो गई है और वे जवाब नहीं दे रहे।`,
      en: `Please knock on ${person}'s door right now. The air in their room has turned bad and they are not responding.`,
    }
  },
  allClear(person: string): Message {
    return {
      hi: `राहत की बात: ${person} के कमरे की हवा फिर से साफ़ है।`,
      en: `Relief: the air in ${person}'s room is clean again.`,
    }
  },
}
