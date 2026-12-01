import { useEffect, useState } from 'react';
import { MARKET_KEYS, money, shortDate } from '../api';
import { call, message } from './api';

// Super admin only: CSB's own figures, and the price alerts farmers saved.
function Panel({ t, title, hint, path, onSignedOut, children }) {
  const [list, setList] = useState(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [asking, setAsking] = useState(null);
  const run = async fn => {
    setBusy(true); setMsg('');
    try { const m = await fn(); setList(await call(path)); setMsg(m || ''); } catch (e) {
      if (e.status === 401) { onSignedOut(); return; }
      setMsg(message(e));
      if ([404, 409].includes(e.status)) call(path).then(setList, () => {});
    } finally { setBusy(false); setAsking(null); }
  };
  useEffect(() => { run(async () => {}); }, []);
  return <section className="block"><h2>{title}{list && ` (${list.length})`}</h2><p className="hint">{hint}</p>
    <p role="status" className="staffmsg">{t[msg]}</p>
    {list && !list.length && <p className="hint">{t.noHistory}</p>}
    <ul className="entries">{list?.map(r => children(r, run, busy, asking, setAsking))}</ul></section>;
}

const Confirm = ({ t, text, label, busy, onYes, onNo }) => <div className="confirm" role="alertdialog" aria-label={text}><p>{text}</p>
  <button autoFocus onClick={onNo}>{t.cancel}</button><button className="danger" disabled={busy} onClick={onYes}>{label}</button></div>;

export default function Control({ t, lang, onSignedOut }) {
  return <>
    <Panel t={t} title={t.csbPrices} hint={t.csbHint} path="csb" onSignedOut={onSignedOut}>{(r, run, busy, asking, setAsking) => {
      const id = `${r.auction_date}|${r.market}|${r.variety}`;
      const set = hidden => run(async () => { await call('csb', 'POST', { auction_date: r.auction_date, market: r.market, variety: r.variety, hidden }); return 'success'; });
      return <li key={id}><div><b>{t[MARKET_KEYS[r.market]]} · {t[r.variety]}</b> <span>{shortDate(r.auction_date, lang)} {r.auction_date.slice(0, 4)}</span>
        <p>{money(r.min_price)} / <b>{money(r.avg_price)}</b> / {money(r.max_price)}</p>
        {(r.hidden || r.overridden) ? <p><b className="down">{[r.hidden && t.isHidden, r.overridden && t.isOverridden].filter(Boolean).join(' · ')}</b></p> : null}</div>
        {asking === id ? <Confirm t={t} text={t.askHide} label={t.hide} busy={busy} onYes={() => set(true)} onNo={() => setAsking(null)} />
          : <div className="rowbar">{r.hidden ? <button disabled={busy} onClick={() => set(false)}>{t.unhide}</button> : <button disabled={busy} onClick={() => setAsking(id)}>{t.hide}</button>}</div>}</li>;
    }}</Panel>
    <Panel t={t} title={t.farmerAlerts} hint={t.alertsHint} path="alerts" onSignedOut={onSignedOut}>{(a, run, busy, asking, setAsking) =>
      <li key={a.id}><div><b>{t[MARKET_KEYS[a.market]]} · {t[a.variety]} · {money(a.threshold)}</b> <span>{shortDate(a.created_at.slice(0, 10), lang)}</span>
        <p><span>#{a.id} · {a.matched_date ? `${t.matched} ${shortDate(a.matched_date, lang)}` : t.pending}</span></p></div>
        {asking === a.id ? <Confirm t={t} text={t.askAlert} label={t.yesDelete} busy={busy} onYes={() => run(async () => { await call('alerts/' + a.id, 'DELETE'); return 'deleted'; })} onNo={() => setAsking(null)} />
          : <div className="rowbar"><button disabled={busy} onClick={() => setAsking(a.id)}>{t.del}</button></div>}</li>}</Panel>
  </>;
}
