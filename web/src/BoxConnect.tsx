// "Your own box, plugged in": connect the real Subah Tak box by USB and watch it work in the page, with the
// same index, forecast and oxygen estimate as the cloud, and switch its fan or write on its screen. See serial.ts.
import clsx from 'clsx'
import { Fan, PlugZap, RotateCcw, Send, Unplug } from 'lucide-react'
import { useState } from 'react'
import { Gauge } from './Gauge.tsx'
import { Panel, Spark, Tag } from './kit.tsx'
import type { Heater } from '../../core/src/index.ts'
import { combine, heaterName, verdictOf } from './live.ts'
import { SERIAL_OK, useBox } from './serial.ts'
import { isHi, t } from './lang.ts'

export function BoxConnect() {
  const [heater, setHeater] = useState<Heater>('gas-heater')
  const [sleepers, setSleepers] = useState(2)
  const box = useBox(100, { heater, size: 1, sleepers })
  const [text, setText] = useState('')
  const { status, last, f, o2 } = box
  const on = status === 'warming' || status === 'learning' || status === 'live' || status === 'connecting'
  const now = f && status === 'live' ? combine(f, o2) : undefined
  const v = now && verdictOf(now.status, now.at, now.cause)
  const recent = box.rows.filter((r) => r.index !== undefined && r.t > Date.now() - 30 * 60_000).map((r) => r.index!)
  const tiles: [string, string][] = last
    ? [
        ['PM2.5 · PMS7003', `${last.pm25} µg/m³`],
        [t('MQ-2 · gas', 'MQ-2 · गैस'), `${last.gas}${box.baseline ? t(` (clean ${Math.round(box.baseline.gas)})`, ` (साफ़ ${Math.round(box.baseline.gas)})`) : ''}`],
        [t('MQ-135 · gases', 'MQ-135 · गैसें'), `${last.air}${box.baseline ? t(` (clean ${Math.round(box.baseline.air)})`, ` (साफ़ ${Math.round(box.baseline.air)})`) : ''}`],
        ['DHT11', last.temp > -50 ? `${last.temp} °C · ${last.rh}%` : t('not reading', 'पढ़ नहीं रहा')],
        [t('Exhaust fan', 'एग्ज़ॉस्ट पंखा'), last.fan ? t('On', 'चालू') : t('Off', 'बंद')],
        [t("Box's own line", 'बॉक्स की अपनी रेखा'), last.localDanger ? t('Crossed: fan on', 'पार हुई: पंखा चालू') : t('Not crossed', 'पार नहीं हुई')],
        [t("Box's oxygen line", 'बॉक्स की ऑक्सीजन रेखा'), last.oxyDanger ? t('Reached: fan on', 'छू गई: पंखा चालू') : last.oxyLine ? t(`Exhaust ${last.oxyLine} · not reached`, `धुआँ ${last.oxyLine} · नहीं छुई`) : t('Not set yet', 'अभी तय नहीं')],
        ...(o2 ? ([[t('Oxygen · estimated', 'ऑक्सीजन · अनुमान'), `${o2.now.toFixed(1)}%${o2.source === 'assumed' ? t(' · learning the air', ' · हवा सीख रहा है') : ''}`]] as [string, string][]) : []),
      ]
    : []

  return (
    <Panel label={t('Your own box, plugged in', 'आपका अपना बॉक्स, जुड़ा हुआ')} right={<Tag tone="ok">Web Serial · Chrome, Edge</Tag>} id="connect">
      {!on ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div>
            <p className="text-[1.25rem] leading-snug font-semibold">{t('Plug the box into this computer by USB and watch it read your room, right here.', 'बॉक्स को USB से इस कंप्यूटर में लगाइए और उसे यहीं अपना कमरा पढ़ते देखिए।')}</p>
            <p className="mt-2 max-w-[70ch] text-[0.9375rem] leading-relaxed text-muted">
              {t(
                "The page reads the box's line every 2 seconds, learns your room's clean air once the sensors have warmed up, and runs the same Smoke-Gas Index and forecast as the cloud. You can switch the fan and write on the box's screen. Nothing leaves your computer; to send the box to AWS, run the bridge instead (only one program can hold the port).",
                'पन्ना हर 2 सेकंड में बॉक्स की लाइन पढ़ता है, सेंसर गरम होने पर आपके कमरे की साफ़ हवा सीखता है, और क्लाउड वाला ही स्मोक-गैस इंडेक्स और अनुमान चलाता है। आप पंखा चला सकते हैं और बॉक्स की स्क्रीन पर लिख सकते हैं। कुछ भी आपके कंप्यूटर से बाहर नहीं जाता; बॉक्स को AWS से जोड़ना हो तो इसकी जगह ब्रिज चलाइए (पोर्ट एक समय में एक ही प्रोग्राम ले सकता है)।',
              )}
            </p>
            {box.error && <p className="mt-3 text-[0.9375rem] text-bad">{box.error}</p>}
            {status === 'closed' && <p className="mt-3 text-[0.9375rem] text-muted">{t('Disconnected. The box keeps protecting the room on its own.', 'कनेक्शन हटा। बॉक्स अपने आप कमरे की हिफ़ाज़त करता रहता है।')}</p>}
          </div>
          {SERIAL_OK ? (
            <button type="button" onClick={() => void box.connect()} className="btn btn-ember h-12 justify-center px-6 text-[1rem]">
              <PlugZap size={18} /> {t('Connect the box', 'बॉक्स जोड़िए')}
            </button>
          ) : (
            <p className="max-w-xs text-[0.9375rem] text-muted">{t('Open this page in Chrome or Edge on a computer to connect a box.', 'बॉक्स जोड़ने के लिए यह पन्ना कंप्यूटर पर Chrome या Edge में खोलिए।')}</p>
          )}
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Gauge value={last?.index ?? 0} settle={f?.settle} className="mx-auto w-full max-w-[340px]" />
            <p className={clsx('mt-2 text-center text-[1.125rem] font-bold', now?.status.startsWith('danger') ? 'text-bad' : status === 'live' ? 'text-ink' : 'text-muted')}>
              {status === 'connecting' && t('Opening the port…', 'पोर्ट खुल रहा है…')}
              {status === 'warming' && t('Warming up the gas sensors…', 'गैस सेंसर गरम हो रहे हैं…')}
              {status === 'learning' && t(`Learning clean air: ${box.learnt} of ${box.need}`, `साफ़ हवा सीख रहा है: ${box.need} में से ${box.learnt}`)}
              {status === 'live' && v?.en}
            </p>
            {status === 'live' && v && !isHi() && <p className="hindi mt-1 text-center text-muted">{v.hi}</p>}
            {status === 'warming' && (
              <p className="mt-1 text-center text-[0.875rem] text-faint">{t('The MQ sensors need about two minutes to heat. Keep the box in fresh air.', 'MQ सेंसर को गरम होने में लगभग दो मिनट लगते हैं। बॉक्स को ताज़ी हवा में रखिए।')}</p>
            )}
            {status === 'learning' && <p className="mt-1 text-center text-[0.875rem] text-faint">{t("These 30 seconds become this box's clean-air reference.", 'ये 30 सेकंड इस बॉक्स की साफ़ हवा का पैमाना बनेंगे।')}</p>}
          </div>
          <div className="lg:col-span-8">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {tiles.map(([k, val]) => (
                <div key={k} className="tile px-3 py-2.5">
                  <p className="text-[0.8125rem] text-faint">{k}</p>
                  <p className="tnum font-semibold">{val}</p>
                </div>
              ))}
              {!last && <p className="col-span-full text-muted">{t('Waiting for the first line from the box…', 'बॉक्स की पहली लाइन का इंतज़ार…')}</p>}
            </div>
            <div className="tile mt-2 px-3 py-2.5">
              <p className="flex justify-between text-[0.8125rem] text-faint">
                <span>{t('Smoke-Gas Index, last 30 minutes', 'स्मोक-गैस इंडेक्स, पिछले 30 मिनट')}</span>
                <span>{f?.fit ? t(`curve fit r² ${f.fit.r2.toFixed(2)} · ${box.rows.length} readings`, `कर्व r² ${f.fit.r2.toFixed(2)} · ${box.rows.length} रीडिंग`) : t(`${box.rows.length} readings`, `${box.rows.length} रीडिंग`)}</span>
              </p>
              <Spark values={recent.length > 1 ? recent : [0, 0]} line={100} className="mt-1 h-12 w-full" stroke="var(--ember)" />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.875rem]">
              <span className="text-faint">{t('For the oxygen estimate:', 'ऑक्सीजन के अनुमान के लिए:')}</span>
              <label className="flex items-center gap-2">
                {t('heater', 'हीटर')}
                <select value={heater} onChange={(e) => setHeater(e.target.value as Heater)} className="h-9 rounded-[8px] border border-line-strong bg-surface-2 px-2 text-[0.875rem]">
                  {(['gas-heater', 'angithi', 'off'] as const).map((h) => (
                    <option key={h} value={h}>
                      {heaterName(h)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2">
                {t('people asleep', 'सोने वाले')}
                <select value={sleepers} onChange={(e) => setSleepers(Number(e.target.value))} className="h-9 rounded-[8px] border border-line-strong bg-surface-2 px-2 text-[0.875rem]">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => void box.send('F1')} className="btn btn-line h-10">
                <Fan size={15} /> {t('Fan on', 'पंखा चालू')}
              </button>
              <button type="button" onClick={() => void box.send('F0')} className="btn btn-line h-10">
                {t('Fan off', 'पंखा बंद')}
              </button>
              <form
                className="flex min-w-0 flex-1 gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (text.trim()) void box.send(`L${text.trim().slice(0, 16)}`)
                }}
              >
                <input
                  value={text}
                  onChange={(e) =>
                    setText(
                      e.target.value
                        .toUpperCase()
                        .replace(/[^ -~]/g, '')
                        .slice(0, 16),
                    )
                  }
                  placeholder={t('WRITE ON SCREEN', 'स्क्रीन पर लिखिए (A-Z)')}
                  aria-label={t("Text for the box's screen, 16 letters", 'बॉक्स की स्क्रीन के लिए 16 अक्षर, अंग्रेज़ी में')}
                  className="h-10 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-surface-2 px-3 font-mono text-[0.9375rem] tracking-wider outline-none focus:border-ember"
                />
                <button type="submit" className="btn btn-line h-10" aria-label={t('Send to the screen', 'स्क्रीन पर भेजिए')}>
                  <Send size={15} />
                </button>
              </form>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={box.relearn} disabled={status !== 'live'} className="btn btn-line h-10 disabled:opacity-40">
                <RotateCcw size={15} /> {t('Learn clean air again', 'साफ़ हवा फिर से सीखिए')}
              </button>
              <button type="button" onClick={() => void box.disconnect()} className="btn btn-line h-10">
                <Unplug size={15} /> {t('Disconnect', 'कनेक्शन हटाइए')}
              </button>
            </div>
            <p className="mt-3 text-[0.8125rem] text-faint">
              {t(
                'The box decides on its own as well: at its own danger line it switches the fan on and shows KHATRA! KHIDKI! on its screen, connected or not.',
                'बॉक्स ख़ुद भी फ़ैसला करता है: अपनी ख़तरे की रेखा पर वह पंखा चला देता है और स्क्रीन पर KHATRA! KHIDKI! दिखाता है, जुड़ा हो या न हो।',
              )}
            </p>
          </div>
        </div>
      )}
    </Panel>
  )
}
