import { useEffect, useState } from 'react';
import { MARKETS, MARKET_KEYS, VARIETIES, money, shortDate } from '../api';
import { call, message } from './api';

const when = (iso, lang) => iso ? new Date(iso).toLocaleString(lang === 'kn' ? 'kn-IN-u-nu-latn' : 'en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '—';

// What is really in the database, day by day, so that a gap is seen instead of assumed away.
export default function Records({ t, lang, onSignedOut }) {
  const [r, setR] = useState(null), [raw, setRaw] = useState(null), [more, setMore] = useState(true), [msg, setMsg] = useState('');
  const guard = async fn => { try { await fn(); } catch (e) { if (e.status === 401) onSignedOut(); else setMsg(message(e)); } };
  useEffect(() => { guard(async () => setR(await call('records'))); }, []);
  const older = list => guard(async () => {
    const next = await call('records/csb' + (list.length ? '?before=' + list.at(-1).id : ''));
    setRaw([...list, ...next]); setMore(next.length === 100);
  });
  if (!r) return <p>{t[msg] || t.loading}</p>;
  return <>
    <section className="block"><h2>{t.recordTitle}</h2>
      <p className={r.stale ? 'notice' : 'okay'} role="status">{r.stale ? t.recordStale : t.recordGood}</p>
      <dl className="facts">
        <div><dt>{t.lastCheck}</dt><dd>{when(r.last_success, lang)}</dd></div>
        <div><dt>{t.lastBackup}</dt><dd>{r.last_backup ? shortDate(r.last_backup, lang) : '—'}</dd></div>
        <div><dt>{t.realPrices}</dt><dd>{r.real_prices}</dd></div>
        <div><dt>{t.exactRows}</dt><dd>{r.csb_records}</dd></div>
        <div><dt>{t.pagesKept}</dt><dd>{r.csb_pages}</dd></div>
      </dl>
      <p className="hint">{t.recordHint}</p></section>
    <section className="block"><h2>{t.dayByDay}</h2>
      <div className="daytable" tabIndex={0} role="region" aria-label={t.dayByDay}><table><thead><tr><th scope="col">{t.auctionOn}</th>{MARKETS.map(m => <th key={m} scope="col">{t[MARKET_KEYS[m]]}</th>)}<th scope="col">{t.checksDone}</th></tr></thead>
        <tbody>{r.days.map(d => <tr key={d.day}><th scope="row">{shortDate(d.day, lang)}</th>
          {MARKETS.map(m => <td key={m}>{VARIETIES.map(v => { const p = d.prices.find(x => x.market === m && x.variety === v); return <span key={v} className={p ? '' : 'none'}>{v} {p ? money(p.avg_price) + (p.source === 'manual' ? '*' : '') : '—'}</span>; })}</td>)}
          <td>{d.before ? '—' : d.worked ? `${d.worked}/${d.checks}` : <b className="down">{d.checks ? t.allFailed : t.notChecked}</b>}</td></tr>)}</tbody></table></div>
      <p className="hint">{t.dayHint}</p></section>
    <section className="block"><h2>{t.exactTitle}</h2><p className="hint">{t.exactHint}</p>
      {!raw ? <button onClick={() => older([])}>{t.showExact}</button> : <>
        <ul className="entries">{raw.map(x => <li key={x.id}><div><b>{x.market} · {x.product}</b> <span>{x.auction_date}</span>
          <p>{x.min_text || '—'} / <b>{x.avg_text || '—'}</b> / {x.max_text || '—'}{x.quantity_text && ` · ${t.quantity} ${x.quantity_text}`}</p>
          <p><span>{t.firstSeen} {when(x.first_seen, lang)} · {x.url.includes('bulletin') ? t.srcBulletin : t.srcPrices}</span></p></div></li>)}</ul>
        {more && <button className="wide" onClick={() => older(raw)}>{t.older}</button>}</>}
      <p role="status" className="staffmsg">{t[msg]}</p></section>
  </>;
}
