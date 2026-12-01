import { useState } from 'react';
import { Bell, X } from 'lucide-react';
import { MARKET_KEYS, api, errorKey, money, post } from '../api';
import { MarketSelect, VarietySelect } from './Fields';

function load() {
  try {
    const list = JSON.parse(localStorage.getItem('alerts'));
    if (Array.isArray(list)) return list;
    const old = JSON.parse(localStorage.getItem('alert')); // Single alert saved by the previous version.
    return old?.id ? [old] : [];
  } catch { return []; }
}

export default function Alerts({ t, market: initial }) {
  const [list, setList] = useState(load), [market, setMarket] = useState(initial), [variety, setVariety] = useState('BV');
  const [target, setTarget] = useState('850'), [status, setStatus] = useState({}), [msg, setMsg] = useState('');

  // Functional updates, so overlapping requests cannot drop each other's alerts.
  const update = fn => setList(current => {
    const next = fn(current);
    localStorage.setItem('alerts', JSON.stringify(next));
    localStorage.removeItem('alert');
    return next;
  });
  const submit = async e => {
    e.preventDefault(); setMsg('');
    try {
      const created = await api('alerts', post({ market, variety, threshold: Number(target) }));
      update(l => [...l, created]);
      setMsg('saved');
    } catch (err) { setMsg(errorKey(err)); }
  };
  const check = async a => {
    setMsg('');
    try {
      const s = await api('alerts/' + a.id, { headers: { 'X-Alert-Token': a.token } });
      setStatus(x => ({ ...x, [a.id]: s.matched_at ? 'matched' : 'pending' }));
      update(l => l.map(x => x.id === a.id ? { ...x, market: s.market, variety: s.variety, threshold: s.threshold } : x));
    } catch (err) {
      if (err.status === 404) setStatus(x => ({ ...x, [a.id]: 'expired' })); else setMsg(errorKey(err));
    }
  };

  return <section className="panel">
    <h2><Bell />{t.alert}</h2><p>{t.alertnote}</p>
    <form onSubmit={submit}>
      <label>{t.market}<MarketSelect t={t} value={market} onChange={setMarket} /></label>
      <label>{t.variety}<VarietySelect t={t} value={variety} onChange={setVariety} /></label>
      <label>{t.threshold}<input required type="number" min="0.01" max="10000" step="any" value={target} onChange={e => setTarget(e.target.value)} /></label>
      <button className="primary">{t.save}</button>
    </form>
    <p role="status">{t[msg]}</p>
    <ul className="alertlist">{list.map(a => <li key={a.id}>
      <span>{a.market ? `${t[MARKET_KEYS[a.market]]} · ${a.variety} · ${money(a.threshold)}` : `#${a.id}`}
        {status[a.id] && <small>{t[status[a.id]]}</small>}</span>
      <button onClick={() => check(a)}>{t.check}</button>
      <button aria-label={t.remove} onClick={() => update(l => l.filter(x => x.id !== a.id))}><X size={16} /></button>
    </li>)}</ul>
  </section>;
}
