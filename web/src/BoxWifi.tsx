// The two ways a box reaches AWS IoT Core: the laptop bridge for development, and its own ESP8266 on Wi-Fi for homes.
// For a box on Wi-Fi, its thing's shadow: what the cloud wants the box to hold against what the box reports holding.
// Every detail here is from bridge/bridge.mjs, firmware/subah_tak_wifi and scripts/provision-box.mjs.
import { Laptop, Wifi } from 'lucide-react'
import { useState } from 'react'
import { thingName, type BoxReported, type BoxShadowView } from '../../core/src/index.ts'
import { get, usePoll } from './api.ts'
import { Panel, Tag } from './kit.tsx'
import { t } from './lang.ts'

const ago = (at?: number) => {
  if (!at) return t('never', 'कभी नहीं')
  const s = Math.max(0, Math.round((Date.now() - at) / 1000))
  if (s < 60) return t(`${s} s ago`, `${s} सेकंड पहले`)
  if (s < 3600) return t(`${Math.round(s / 60)} min ago`, `${Math.round(s / 60)} मिनट पहले`)
  if (s < 86_400) return t(`${Math.round(s / 3600)} h ago`, `${Math.round(s / 3600)} घंटे पहले`)
  return t(`${Math.round(s / 86_400)} d ago`, `${Math.round(s / 86_400)} दिन पहले`)
}

function Cmd({ children }: { children: string }) {
  return <code className="mt-2 block overflow-x-auto rounded-[10px] bg-surface-2 px-3 py-2 font-mono text-[0.8125rem] whitespace-nowrap text-muted">{children}</code>
}

/** One way to connect: an icon, what it is for, the path the readings take, and what is true of it. */
function Way({ icon: Icon, title, use, path, points, cmd }: { icon: typeof Wifi; title: string; use: string; path: string; points: string[]; cmd: string }) {
  return (
    <div className="tile flex flex-col p-4">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-ember/12 text-ember">
          <Icon size={17} />
        </span>
        <div className="min-w-0">
          <p className="leading-tight font-bold">{title}</p>
          <p className="text-[0.8125rem] text-faint">{use}</p>
        </div>
      </div>
      <p className="mt-3 font-mono text-[0.8125rem] leading-relaxed text-ink">{path}</p>
      <ul className="mt-2 grid flex-1 content-start gap-1.5 text-[0.875rem] leading-snug text-muted">
        {points.map((p) => (
          <li key={p} className="flex gap-2">
            <span className="mt-[0.45em] h-1 w-1 shrink-0 rounded-full bg-faint" aria-hidden />
            <span>{p}</span>
          </li>
        ))}
      </ul>
      <Cmd>{cmd}</Cmd>
    </div>
  )
}

const FIELDS: [keyof BoxReported, () => string][] = [
  ['fan', () => t('Fan (the cloud’s request)', 'पंखा (क्लाउड का आदेश)')],
  ['screen', () => t('Screen line', 'स्क्रीन की लाइन')],
  ['oxygen', () => t('Oxygen line (on / off)', 'ऑक्सीजन रेखा (चालू / बंद)')],
  ['line', () => t('Danger line', 'ख़तरे की रेखा')],
  ['interval', () => t('A reading every', 'हर इतने में एक रीडिंग')],
  ['link', () => t('Connected by', 'कैसे जुड़ा है')],
]

function value(k: keyof BoxReported, v: unknown): string {
  if (v === undefined) return '—'
  if (k === 'fan') return v ? t('on', 'चालू') : t('off', 'बंद')
  if (k === 'oxygen') return `${(v as { on: number }).on} / ${(v as { off: number }).off}`
  if (k === 'interval') return t(`${v} s`, `${v} सेकंड`)
  if (k === 'link') return v === 'wifi' ? 'Wi-Fi (ESP8266)' : t('virtual box', 'वर्चुअल बॉक्स')
  return String(v)
}

/** A room's box shadow, refreshed every 5 seconds: wanted against held, field by field. */
function Shadow() {
  const [room, setRoom] = useState(() => new URLSearchParams(window.location.search).get('room') ?? 'vbox1')
  const [draft, setDraft] = useState(room)
  const { data, error } = usePoll(() => get<BoxShadowView>(`/rooms/${room}/box`), 5000, room)
  const view = data?.thing === thingName(room) && !error ? data : undefined
  return (
    <Panel
      label={t('A box’s shadow: what the cloud wants, what the box holds', 'बॉक्स का shadow: क्लाउड क्या चाहता है, बॉक्स के पास क्या है')}
      right={view ? view.pending.length ? <Tag tone="ember">{t(`${view.pending.length} on its way`, `${view.pending.length} रास्ते में`)}</Tag> : <Tag tone="ok">{t('In step', 'मेल खाता है')}</Tag> : undefined}
      className="lg:col-span-5"
    >
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const next = draft.trim().toLowerCase()
          if (/^[a-z0-9-]{1,32}$/.test(next)) setRoom(next)
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={t('Room id', 'कमरे की id')}
          className="h-10 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-surface-2 px-3 font-mono text-[0.9375rem] outline-none focus:border-ember"
        />
        <button type="submit" className="btn btn-line h-10">
          {t('Show', 'दिखाइए')}
        </button>
      </form>
      {view ? (
        <>
          <table className="mt-4 w-full text-left text-[0.875rem]">
            <thead>
              <tr className="mono text-faint">
                <th className="pb-2 font-normal" />
                <th className="pb-2 font-normal">{t('Cloud wants', 'क्लाउड चाहता है')}</th>
                <th className="pb-2 font-normal">{t('Box holds', 'बॉक्स के पास')}</th>
              </tr>
            </thead>
            <tbody>
              {FIELDS.filter(([k]) => (view.desired as BoxReported)[k] !== undefined || view.reported[k] !== undefined).map(([k, label]) => {
                const pending = view.pending.includes(k as keyof typeof view.desired)
                return (
                  <tr key={k} className="border-t border-line">
                    <td className="py-1.5 pr-2 text-muted">{label()}</td>
                    <td className="py-1.5 pr-2 font-mono">{value(k, (view.desired as BoxReported)[k])}</td>
                    <td className={pending ? 'py-1.5 font-mono text-ember' : 'py-1.5 font-mono'}>
                      {value(k, view.reported[k])}
                      {pending && <span className="ml-1.5 font-sans text-[0.75rem]">{t('on its way', 'रास्ते में')}</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="mt-3 text-[0.8125rem] leading-snug text-faint">
            {view.thing} · v{view.version} · {t('the cloud changed it', 'क्लाउड ने बदला')} {ago(view.desiredAt)} · {t('the box reported', 'बॉक्स ने बताया')} {ago(view.reportedAt)}
          </p>
        </>
      ) : (
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted">
          {data === undefined && !error
            ? t('Reading the shadow…', 'shadow पढ़ रहे हैं…')
            : t(`No box on Wi-Fi has a shadow for room “${room}” yet. Give one a certificate and run the virtual box:`, `कमरे “${room}” के लिए अभी किसी Wi-Fi बॉक्स का shadow नहीं है। एक बॉक्स को सर्टिफ़िकेट दीजिए और वर्चुअल बॉक्स चलाइए:`)}
          {(data !== undefined || error) && (
            <>
              <Cmd>{`node scripts/provision-box.mjs --room ${room}`}</Cmd>
              <Cmd>{`node scripts/virtual-box.mjs --room ${room}`}</Cmd>
            </>
          )}
        </p>
      )}
      <p className="mt-3 text-[0.8125rem] leading-snug text-faint">
        {t(
          'The cloud writes here whenever it commands the box. A box that was offline asks for it when it reconnects, applies it, and reports back what it holds.',
          'क्लाउड जब भी बॉक्स को आदेश देता है, यहाँ भी लिखता है। जो बॉक्स ऑफ़लाइन था, वह दोबारा जुड़ते ही इसे माँगता है, लागू करता है, और बताता है कि उसके पास क्या है।',
        )}
      </p>
    </Panel>
  )
}

export function BoxWifi() {
  return (
    <section className="grid gap-4 lg:grid-cols-12">
      <Panel label={t('Two ways a box connects', 'बॉक्स जुड़ने के दो तरीक़े')} right={<Tag>MQTT · TLS · X.509</Tag>} className="lg:col-span-7">
        <div className="grid gap-3 sm:grid-cols-2">
          <Way
            icon={Laptop}
            title={t('Laptop bridge', 'लैपटॉप ब्रिज')}
            use={t('For development', 'बनाते और जाँचते समय')}
            path="Mega ─USB→ bridge.mjs ─→ IoT Core"
            points={[
              t('The Mega’s line goes over USB to a laptop, which publishes it to AWS IoT Core.', 'Mega की लाइन USB से लैपटॉप तक जाती है, जो उसे AWS IoT Core पर भेजता है।'),
              t('One development certificate that can stand in for any room.', 'एक डेवलपमेंट सर्टिफ़िकेट, जो किसी भी कमरे की ओर से भेज सकता है।'),
              t('The laptop has to stay on all night, so it is not for a home.', 'लैपटॉप को पूरी रात चालू रहना पड़ता है, इसलिए यह घर के लिए नहीं है।'),
            ]}
            cmd="cd bridge && node bridge.mjs --port COM5"
          />
          <Way
            icon={Wifi}
            title={t('Wi-Fi, straight to AWS', 'सीधे Wi-Fi से AWS')}
            use={t('For homes', 'घरों के लिए')}
            path="Mega ─Serial1→ ESP8266 ─Wi-Fi→ IoT Core"
            points={[
              t(
                'Its own certificate and thing: it can send only its room’s readings, and hear only its own commands, shadow and jobs.',
                'अपना सर्टिफ़िकेट और अपना thing: यह बस अपने कमरे की रीडिंग भेज सकता है, और बस अपने आदेश, shadow और jobs सुन सकता है।',
              ),
              t('Jobs set its danger line to 80 for a baby’s or an elder’s room, or how often it sends a reading.', 'Jobs से बच्चे या बुज़ुर्ग के कमरे के लिए ख़तरे की रेखा 80 होती है, या यह तय होता है कि रीडिंग कितनी बार जाए।'),
              t('With the Wi-Fi down, the Mega still runs the fan by itself on its own lines.', 'Wi-Fi न हो, तब भी Mega अपनी रेखाओं पर ख़ुद पंखा चलाता है।'),
              t('Wiring: Mega TX1 (18) → 1k/2k divider → D7; D8 → RX1 (19); GND to GND; 5 V to VIN.', 'तार: Mega TX1 (18) → 1k/2k डिवाइडर → D7; D8 → RX1 (19); GND से GND; 5 V से VIN।'),
            ]}
            cmd="node scripts/provision-box.mjs --room <id>"
          />
        </div>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted">
          <b className="text-ink">{t('No hardware? A virtual box.', 'हार्डवेयर नहीं? एक वर्चुअल बॉक्स।')}</b>{' '}
          {t(
            'scripts/virtual-box.mjs connects with the same per-box certificate the ESP8266 uses, plays a room from the simulator through a software copy of the Mega, and answers the shadow and the jobs. The firmware itself has not been flashed onto a board yet.',
            'scripts/virtual-box.mjs उसी बॉक्स के सर्टिफ़िकेट से जुड़ता है जो ESP8266 इस्तेमाल करता है, Mega की सॉफ़्टवेयर नक़ल से सिम्युलेटर का एक कमरा चलाता है, और shadow और jobs का जवाब देता है। फ़र्मवेयर अभी किसी बोर्ड पर डाला नहीं गया है।',
          )}
        </p>
      </Panel>
      <Shadow />
    </section>
  )
}
