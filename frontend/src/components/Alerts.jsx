import { useState } from 'react';
import { X } from 'lucide-react';
import { DEMO, MARKET_KEYS, api, errorKey, money, post } from '../api';
import { MarketChoice, VarietyChoice } from './Fields';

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
  const [target, setTarget] = useState('850'), [status, setStatus] = useState({}), [msg, setMsg] = useState(""), [sending, setSending] = useState(false);

  // Functional updates, so overlapping requests cannot drop each other's alerts.
  const update = fn => setList(current => {
    const next = fn(current);
    localStorage.setItem('alerts', JSON.stringify(next));
    localStorage.removeItem('alert');
    return next;
  });
  const submit = async e => {
    e.preventDefault(); setSending(true); setMsg('');
    try {
      const created = await api('alerts', post({ market, variety, threshold: Number(target) }));
      update(l => [...l, created]);
      setMsg('saved');
    } catch (err) { setMsg(errorKey(err)); } finally { setSending(false); }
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

  return <section className="block" id="alerts">
    <h2>{t.alertTitle}</h2><p className="hint">{t.alertnote}</p>
    {DEMO ? <p className="notice">{t.demoAlerts}</p> : <><form onSubmit={submit}>
      <p className="lbl">{t.market}</p><MarketChoice t={t} value={market} onChange={setMarket} />
      <p className="lbl">{t.variety}</p><VarietyChoice t={t} value={variety} onChange={setVariety} />
      <label>{t.threshold}<input required name="target" inputMode="decimal" autoComplete="off" type="number" min="0.01" max="10000" step="any" value={target} onChange={e => setTarget(e.target.value)} /></label>
      <button className="primary" disabled={sending}>{sending ? t.saving : t.save}</button>
    </form>
    <p role="status">{t[msg]}</p>
    <ul className="alertlist">{list.map(a => <li key={a.id}>
      <span>{a.market ? `${t[MARKET_KEYS[a.market]]} · ${a.variety} · ${money(a.threshold)}` : `#${a.id}`}
        {status[a.id] && <small>{t[status[a.id]]}</small>}</span>
      <button onClick={() => check(a)}>{t.check}</button>
      <button aria-label={t.remove} onClick={() => update(l => l.filter(x => x.id !== a.id))}><X size={20} aria-hidden="true" /></button>
    </li>)}</ul></>}
  </section>;
}
