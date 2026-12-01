import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { api, errorKey, localDate, post } from '../api';
import { MarketSelect, VarietySelect } from './Fields';

const FIELDS = { min_price: 'min', avg_price: 'avg', max_price: 'max', arrival_mt: 'arrival' };
const EMPTY = { min_price: '', avg_price: '', max_price: '', arrival_mt: '' };

export default function Admin({ t, market, onChange }) {
  const [key, setKey] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ ...EMPTY, market, variety: 'BV', auction_date: localDate() });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const run = async fn => {
    setMsg(''); setBusy(true);
    try { setMsg(await fn()); onChange(); } catch (e) { setMsg(errorKey(e)); } finally { setBusy(false); }
  };
  const scrape = () => run(async () => (await api('scrape/trigger', post({}, key))).status);
  const submit = e => {
    e.preventDefault();
    run(async () => {
      const body = { ...form };
      for (const k in FIELDS) body[k] = form[k] === '' ? null : Number(form[k]);
      await api('rates/manual', post(body, key));
      setForm(f => ({ ...f, ...EMPTY }));
      return 'success';
    });
  };

  return <details className="panel">
    <summary><ShieldCheck size={20} />{t.admin}</summary>
    <label>{t.key}<input type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} /></label>
    <button disabled={busy} onClick={scrape}>{t.scrape}</button>
    <form onSubmit={submit}>
      <label>{t.market}<MarketSelect t={t} value={form.market} onChange={v => set('market', v)} /></label>
      <label>{t.date}<input required type="date" max={localDate()} value={form.auction_date} onChange={e => set('auction_date', e.target.value)} /></label>
      <label>{t.variety}<VarietySelect t={t} value={form.variety} onChange={v => set('variety', v)} /></label>
      {Object.entries(FIELDS).map(([f, name]) => <label key={f}>{t[name]}
        <input type="number" step="any" min="0" max="10000" required={f !== 'arrival_mt'} value={form[f]} onChange={e => set(f, e.target.value)} /></label>)}
      <button className="primary" disabled={busy}>{t.submit}</button>
    </form>
    <p role="status">{t[msg]}</p>
  </details>;
}
