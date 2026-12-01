import { useState } from 'react';
import { Calculator } from 'lucide-react';
import { MARKET_KEYS, money } from '../api';
import { VarietySelect } from './Fields';

export default function Earnings({ t, market, rates, loading }) {
  const [weight, setWeight] = useState('100'), [fee, setFee] = useState('0'), [variety, setVariety] = useState('BV');
  const rate = loading ? null : rates.find(r => r.variety === variety);
  const w = Number(weight), f = Number(fee);
  const valid = weight !== '' && fee !== '' && w > 0 && f >= 0 && f <= 100;
  return <section className="panel">
    <h2><Calculator />{t.calc}</h2>
    <label>{t.weight}<input type="number" min="0" step="any" value={weight} onChange={e => setWeight(e.target.value)} /></label>
    <label>{t.variety}<VarietySelect t={t} value={variety} onChange={setVariety} /></label>
    <label>{t.fee}<input type="number" min="0" max="100" step="any" value={fee} onChange={e => setFee(e.target.value)} /></label>
    <small>{t.note}</small>
    <h3>{t.net}</h3>
    <small>{t[MARKET_KEYS[market]]}{rate && ` · ${rate.auction_date} · ${t[rate.source]}`}</small>
    <div className="stats payout">{['min', 'avg', 'max'].map(k =>
      <div key={k}>{t[k]}<strong>{rate && valid ? money(w * rate[k + '_price'] * (1 - f / 100)) : '—'}</strong></div>)}</div>
    {!valid && <p role="alert">{t.notifail}</p>}
  </section>;
}
