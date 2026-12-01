import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { MARKET_KEYS, realRate, roundMoney } from '../api';
import { VarietyChoice } from './Fields';

export default function Earnings({ t, market, data, variety, onVariety }) {
  const [weight, setWeight] = useState('100'), [fee, setFee] = useState('0');
  const r = realRate(data, variety), w = Number(weight), f = Number(fee);
  const valid = weight !== '' && fee !== '' && w > 0 && w <= 100000 && f >= 0 && f <= 100;
  const pay = price => roundMoney(w * price * (1 - f / 100));
  const step = d => setWeight(String(Math.max(1, (Number(weight) || 0) + d)));
  return <section className="block" id="earnings"><h2>{t.myEarnings}</h2>
    <VarietyChoice t={t} value={variety} onChange={onVariety} />
    <label htmlFor="weight">{t.howMany}</label>
    <div className="stepper">
      <button type="button" aria-label={t.less} onClick={() => step(-10)}><Minus aria-hidden="true" /></button>
      <input id="weight" name="weight" type="number" inputMode="decimal" min="0" step="any" autoComplete="off" value={weight} onChange={e => setWeight(e.target.value)} />
      <button type="button" aria-label={t.more} onClick={() => step(10)}><Plus aria-hidden="true" /></button>
    </div>
    <div className="quick">{[25, 50, 100, 200].map(n => <button key={n} type="button" aria-pressed={w === n} onClick={() => setWeight(String(n))}>{n} {t.kg}</button>)}</div>
    <div className="result" aria-live="polite">
      {!r ? <><strong className="small">{t.noprice}</strong><p>{t[MARKET_KEYS[market]]} · {t[variety]}</p></> : !valid ? <p role="alert">{t.notifail}</p> : <>
        <p>{t.youGet} · {t[MARKET_KEYS[market]]}</p><strong>{pay(r.avg_price)}</strong>
        <p>{t.lowToHigh}:<br /><b>{pay(r.min_price)} – {pay(r.max_price)}</b></p></>}
    </div>
    <label>{t.feeHint}<input name="fee" type="number" inputMode="decimal" min="0" max="100" step="any" autoComplete="off" value={fee} onChange={e => setFee(e.target.value)} /></label>
  </section>;
}
