import { useEffect, useRef, useState } from 'react';
import { Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { MARKETS, MARKET_KEYS, localDate, money, shortDate } from '../api';
import { MarketChoice, VarietyChoice } from '../components/Fields';
import { call, message } from './api';

const FIELDS = { min_price: 'min', avg_price: 'avg', max_price: 'max', arrival_mt: 'arrival' };
const EMPTY = { min_price: '', avg_price: '', max_price: '', arrival_mt: '' };
const id = r => `${r.auction_date}|${r.market}|${r.variety}`;

export default function Prices({ t, lang, can, onSignedOut }) {
  const [form, setForm] = useState({ ...EMPTY, market: MARKETS[0], variety: 'BV', auction_date: localDate() });
  const [list, setList] = useState(null), [editing, setEditing] = useState(null), [asking, setAsking] = useState(null);
  const [msg, setMsg] = useState(''), [problems, setProblems] = useState([]), [busy, setBusy] = useState(false);
  const formRef = useRef(null), set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const load = async () => setList(await call('rates'));
  const run = async fn => {
    setMsg(''); setProblems([]); setBusy(true);
    try { setMsg(await fn()); } catch (e) {
      if (e.status === 401 || e.detail === 'must_change') { onSignedOut(); return; }
      setMsg(message(e));
      if ([403, 404, 409].includes(e.status)) await load().catch(() => {}); // Show what is really there now.
    } finally { setBusy(false); setAsking(null); }
  };
  useEffect(() => { run(async () => { await load(); return ''; }); }, []);

  const stopEditing = () => { setEditing(null); setForm(f => ({ ...f, ...EMPTY })); };
  const submit = e => {
    e.preventDefault();
    run(async () => {
      const rate = { ...form };
      for (const k in FIELDS) rate[k] = form[k] === '' ? null : Number(form[k]);
      if (editing) {
        const { auction_date, market, variety, updated_at } = editing;
        await call('rates', 'PUT', { auction_date, market, variety, updated_at, rate });
      } else await call('rates', 'POST', rate);
      stopEditing();
      await load();
      return 'success';
    });
  };
  const edit = r => {
    setEditing(r); setMsg(''); setAsking(null);
    setForm({ market: r.market, variety: r.variety, auction_date: r.auction_date, ...Object.fromEntries(Object.keys(FIELDS).map(k => [k, r[k] ?? ''])) });
    requestAnimationFrame(() => {
      formRef.current.scrollIntoView({ block: 'start' });
      formRef.current.querySelector('input[name=min_price]').focus({ preventScroll: true });
    });
  };
  const remove = r => run(async () => {
    const done = await call('rates?' + new URLSearchParams({ auction_date: r.auction_date, market: r.market, variety: r.variety, updated_at: r.updated_at }), 'DELETE');
    if (editing && id(editing) === id(r)) stopEditing();
    await load();
    return done.restored ? 'deletedRestored' : 'deleted';
  });
  const locked = editing && !editing.mine; // Someone else's entry: prices only.

  return <>
    <section className="block"><h2>{t.entries}{list && ` (${list.length})`}</h2>
      {can('fetch') && <div className="staffbar"><button disabled={busy} onClick={() => run(async () => { const r = await call('scrape', 'POST'); setProblems(r.errors); return r.status === 'busy' ? 'busyFetch' : r.status; })}>
        <RefreshCw size={18} aria-hidden="true" />{t.scrape}</button></div>}
      <p role="status" className="staffmsg">{t[msg]}</p>
      {problems.length > 0 && <ul className="problems">{problems.map(p => <li key={p}>{p}</li>)}</ul>}
      {list && !list.length && <p className="hint">{t.noEntries}</p>}
      <ul className="entries">{list?.map(r => <li key={id(r)} className={editing && id(editing) === id(r) ? 'current' : ''}>
        <div><b>{t[MARKET_KEYS[r.market]]} · {t[r.variety]}</b> <span>{shortDate(r.auction_date, lang)} {r.auction_date.slice(0, 4)}</span>
          <p>{t.min} {money(r.min_price)} · {t.avg} <b>{money(r.avg_price)}</b> · {t.max} {money(r.max_price)}{r.arrival_mt != null && ` · ${r.arrival_mt} ${t.tonnes}`}</p>
          <p><span>{t.addedBy}: {r.created_by || '—'}</span></p></div>
        {asking === id(r)
          ? <div className="confirm" role="alertdialog" aria-label={t.askDelete}>
            <p><b>{t.askDelete}</b> {r.csb_avg != null ? `${t.willRestore} ${money(r.csb_avg)}.` : t.willRemove}</p>
            <button autoFocus onClick={() => setAsking(null)}>{t.cancel}</button>
            <button className="danger" disabled={busy} onClick={() => remove(r)}>{t.yesDelete}</button></div>
          : <div className="rowbar">
            {r.editable && <button disabled={busy} onClick={() => edit(r)}><Pencil size={18} aria-hidden="true" />{t.edit}</button>}
            {r.mine && <button disabled={busy} onClick={() => setAsking(id(r))}><Trash2 size={18} aria-hidden="true" />{t.del}</button>}</div>}
      </li>)}</ul>
    </section>

    {(can('add') || editing) && <form onSubmit={submit} ref={formRef} className="block">
      <h2>{editing ? t.editTitle : t.addTitle}</h2>
      {editing && <p className="notice">{t.editingNow}: {t[MARKET_KEYS[editing.market]]} · {t[editing.variety]} · {shortDate(editing.auction_date, lang)}{locked && <><br />{t.pricesOnly}</>}</p>}
      <fieldset disabled={locked}>
        <p className="lbl">{t.market}</p><MarketChoice t={t} value={form.market} onChange={v => set('market', v)} />
        <label>{t.date}<input required type="date" name="auction_date" max={localDate()} value={form.auction_date} onChange={e => set('auction_date', e.target.value)} /></label>
        <p className="lbl">{t.variety}</p><VarietyChoice t={t} value={form.variety} onChange={v => set('variety', v)} />
      </fieldset>
      {Object.entries(FIELDS).map(([f, name]) => <label key={f}>{t[name]}
        <input name={f} type="number" inputMode="decimal" autoComplete="off" step="any" min="0" max="10000" required={f !== 'arrival_mt'} value={form[f]} onChange={e => set(f, e.target.value)} /></label>)}
      <button className="primary" disabled={busy}>{editing ? t.saveEdit : t.submit}</button>
      {editing && <button type="button" className="wide" onClick={stopEditing}>{t.cancel}</button>}
      <p className="staffmsg" aria-hidden="true">{t[msg]}</p>
    </form>}
  </>;
}
