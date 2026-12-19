// The air model on the Accuracy page: what telling the oxygen estimate a room's description (through SageMaker)
// changes on a first night, and how close the model's rates are on rooms it never saw.
import clsx from 'clsx'
import type { DescribedFigures } from './accuracy.ts'
import type { AirModelCard } from './api.ts'
import { Panel, Tag } from './kit.tsx'
import { t as tr } from './lang.ts'
import { hm } from './live.ts'

const mins = (x?: number) => (x === undefined ? '…' : hm(Math.round(x)))

/** The held-out test as three bars: how far off each way of guessing a room's rate is (median, lower is better). */
export function AirModelBars({ card }: { card: AirModelCard }) {
  const rows: [string, AirModelCard['test']['model'], string][] = [
    [tr('SageMaker, from the description', 'SageMaker, ब्योरे से'), card.test.model, 'bg-ember'],
    [tr('The leakage rules, on a typical night', 'रिसाव के नियम, आम रात पर'), card.test.formula, 'bg-line-strong'],
    [tr('Every room assumed airtight', 'हर कमरे को बिल्कुल बंद मानना'), card.test.assumed, 'bg-bad/70'],
  ]
  const top = Math.max(...rows.map(([, x]) => x.medianPct))
  return (
    <ul className="grid gap-3">
      {rows.map(([label, x, tone]) => (
        <li key={label}>
          <p className="flex justify-between gap-3 text-[0.9375rem]">
            <span className="text-muted">{label}</span>
            <span className="tnum font-semibold">{tr(`${x.medianPct}% off`, `${x.medianPct}% दूर`)}</span>
          </p>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-3">
            <div className={clsx('h-full rounded-full', tone)} style={{ width: `${(x.medianPct / top) * 100}%` }} />
          </div>
          <p className="tnum mt-1 text-[0.8125rem] text-faint">{tr(`within ±30% for ${x.within30Pct}% of rooms; 9 in 10 within ${x.p90Pct}%`, `${x.within30Pct}% कमरों में ±30% के अंदर; 10 में से 9 ${x.p90Pct}% के अंदर`)}</p>
        </li>
      ))}
    </ul>
  )
}

export function AirModelSection({ d, card, asked, extra, near }: { d: DescribedFigures; card?: AirModelCard; asked: boolean; extra: number; near: number }) {
  const tiles: [string, string, string, string][] = [
    [tr('Warned before 18%', '18% से पहले चेताया'), `${d.warnedWith}/${d.fell}`, `${d.warnedWithout}/${d.fell}`, tr('first nights the oxygen really fell that far', 'पहली रातें जिनमें ऑक्सीजन सच में इतनी गिरी')],
    [tr('The warning came', 'चेतावनी आई'), mins(d.soonWith), mins(d.soonWithout), tr('after the heater went on, median', 'हीटर जलने के इतनी देर बाद, बीच का आँकड़ा')],
    [tr('Warning ahead of 18%', '18% से कितना पहले'), mins(d.leadWith), mins(d.leadWithout), tr('median, to the real 18%', 'बीच का आँकड़ा, असल 18% तक')],
    [tr('Warnings the night did not need', 'बेवजह चेतावनियाँ'), String(d.extraWith), String(d.extraWithout), tr(`of ${d.nights} first nights`, `${d.nights} पहली रातों में`)],
  ]
  return (
    <>
      <p className="mono pt-2 text-faint">{tr("The room's description · SageMaker reckons how fast it changes its air", 'कमरे का ब्योरा · SageMaker अंदाज़ा लगाता है कि कमरा कितनी तेज़ी से हवा बदलता है')}</p>
      <section className="grid gap-4 lg:grid-cols-12">
        <div className="grid content-start gap-3 sm:grid-cols-2 lg:col-span-7">
          {tiles.map(([k, w, wo, sub]) => (
            <div key={k} className="panel p-4">
              <p className="text-[0.875rem] text-muted">{k}</p>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
                <p className="title tnum text-[2rem] leading-none text-ember">{asked ? w : '…'}</p>
                <p className="tnum text-[0.9375rem] text-faint">{tr(`without it: ${asked ? wo : '…'}`, `इसके बिना: ${asked ? wo : '…'}`)}</p>
              </div>
              <p className="mt-2 text-[0.8125rem] leading-snug text-faint">{sub}</p>
            </div>
          ))}
          <p className="text-[0.8125rem] leading-snug text-faint sm:col-span-2">
            {asked
              ? tr(
                  `On a first night the box needs about 40 minutes of curve before it trusts its own rate. Told the rate SageMaker gives the room's description, the oxygen estimate can speak within minutes. Each first night is played twice, with the description and without. The cost is more warnings: of all ${extra} oxygen warnings the night did not need, the oxygen still fell under 19.5% on ${near}; most of the rest are nights the heater went off early, the knob stayed low or a window was left open a crack, which no bedtime warning can know.`,
                  `पहली रात बॉक्स को अपनी रफ़्तार पर भरोसा करने के लिए लगभग 40 मिनट का वक्र चाहिए। कमरे के ब्योरे से SageMaker जो रफ़्तार देता है, उससे ऑक्सीजन का अनुमान कुछ ही मिनटों में बोल सकता है। हर पहली रात दो बार चलाई गई: ब्योरे के साथ और बिना। क़ीमत है ज़्यादा चेतावनियाँ: कुल ${extra} बेवजह चेतावनियों में से ${near} रातों में ऑक्सीजन फिर भी 19.5% से नीचे गई; बाक़ी ज़्यादातर वे रातें हैं जिनमें हीटर जल्दी बंद हुआ, आँच धीमी रही या खिड़की थोड़ी खुली रह गई, जो सोने से पहले कोई चेतावनी नहीं जान सकती।`,
                )
              : tr('SageMaker could not be reached, so the first nights ran without a description.', 'SageMaker तक नहीं पहुँच पाए, इसलिए पहली रातें ब्योरे के बिना चलीं।')}
          </p>
        </div>
        <Panel label={tr('The air model on rooms it never saw', 'एयर मॉडल, उन कमरों पर जो उसने कभी नहीं देखे')} right={<Tag tone="ember">SageMaker</Tag>} className="lg:col-span-5">
          {card ? (
            <>
              <AirModelBars card={card} />
              <ul className="mt-4 grid gap-1.5 border-t border-line pt-3 text-[0.875rem]">
                {card.examples.map((e) => (
                  <li key={e.label} className="flex justify-between gap-3">
                    <span className="text-muted">{e.label}</span>
                    <span className="tnum shrink-0 font-semibold">{tr(`${e.ach.toFixed(2)} /h`, `${e.ach.toFixed(2)} /घंटा`)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[0.8125rem] leading-snug text-faint">
                {tr(
                  `${card.rows.learned.toLocaleString('en-IN')} rooms played with the room model and learned from their curves the way a box learns them; ${card.rows.test.toLocaleString('en-IN')} held back for this test. XGBoost on the log of the rate, served by a SageMaker serverless endpoint: ${card.latencyMs.warm} ms a room through the API, nothing while idle. ${card.trainedOn === 'local' ? "Trained on our computer with the same XGBoost 1.7 as SageMaker's container, because this new AWS account has no SageMaker training quota yet; the same script trains it on SageMaker once it does." : `Trained on SageMaker (${card.instance}, ${card.billableSeconds} s billed).`} Every real room its family describes and its box learns joins the next training.`,
                  `${card.rows.learned.toLocaleString('en-IN')} कमरे, कमरे के मॉडल पर चलाए गए और उनके वक्र से वैसे ही सीखे गए जैसे बॉक्स सीखता है; ${card.rows.test.toLocaleString('en-IN')} इस जाँच के लिए अलग रखे गए। रफ़्तार के लॉग पर XGBoost, SageMaker के serverless endpoint से: API से एक कमरा ${card.latencyMs.warm} ms में, ख़ाली बैठे कोई ख़र्च नहीं। ${card.trainedOn === 'local' ? 'इसे हमारे कंप्यूटर पर उसी XGBoost 1.7 से सिखाया गया जो SageMaker के कंटेनर में है, क्योंकि इस नए AWS खाते में अभी SageMaker ट्रेनिंग का कोटा नहीं है; कोटा मिलते ही वही स्क्रिप्ट इसे SageMaker पर सिखाती है।' : `SageMaker पर सिखाया गया (${card.instance}, ${card.billableSeconds} सेकंड का बिल)।`} हर असली कमरा, जिसका ब्योरा परिवार दे और जिसकी रफ़्तार बॉक्स सीखे, अगली ट्रेनिंग में जुड़ता है।`,
                )}
              </p>
            </>
          ) : (
            <p className="text-muted">{tr('The model card is not published yet (scripts/train-air.mjs).', 'मॉडल का ब्योरा अभी प्रकाशित नहीं हुआ (scripts/train-air.mjs)।')}</p>
          )}
        </Panel>
      </section>
    </>
  )
}
