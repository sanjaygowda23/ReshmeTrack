import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { DEMO, MARKETS, MARKET_KEYS, VARIETIES, daysOld, money, realRate, shortDate, when } from '../api';
import { VarietyChoice } from './Fields';

function Change({ t, value }) {
  if (value == null) return null;
  const kind = value > 0 ? 'up' : value < 0 ? 'down' : 'same', Icon = { up: ArrowUp, down: ArrowDown, same: Minus }[kind];
  return <p className={'change ' + kind}><Icon size={20} strokeWidth={3} aria-hidden="true" />
    <span>{value ? `${money(Math.abs(value))} ${t[kind]}` : t.nochange} <small>{t.sinceLast}</small></span></p>;
}

export function PriceCard({ t, lang, data, variety }) {
  const r = realRate(data, variety);
  return <article className={'price ' + variety}>
    <h2>{t[variety]} <span translate="no">{variety}</span></h2>
    {!r ? <div className="noprice"><strong>{t.noprice}</strong><p>{t.nopriceHint}</p></div> : <>
      <p className="amount"><strong>{money(r.avg_price)}</strong> <span>{t.avg}, {t.per}</span></p>
      <Change t={t} value={r.change} />
      <dl><div><dt>{t.range}</dt><dd>{money(r.min_price)} – {money(r.max_price)}</dd></div>
        {r.arrival_mt != null && <div><dt>{t.arrivalShort}</dt><dd>{r.arrival_mt} {t.tonnes}</dd></div>}</dl>
      <p className={'fresh' + (daysOld(r.auction_date, data.today) > 2 ? ' late' : '')}>
        {t.auctionOn}: <b>{when(r.auction_date, data.today, t, lang)}</b>{!DEMO && daysOld(r.auction_date, data.today) === 1 && ` (${shortDate(r.auction_date, lang)})`}
        {daysOld(r.auction_date, data.today) > 2 && ` · ${t.late.replace('{n}', daysOld(r.auction_date, data.today))}`}
        <br />{r.source === 'manual' ? t.sourceManual : t.sourceCsb}</p>
    </>}
  </article>;
}

export function Markets({ t, lang, all, market, onMarket, variety, onVariety }) {
  const rows = MARKETS.map(m => ({ m, r: realRate(all[m], variety) })).sort((a, b) => (b.r?.avg_price || 0) - (a.r?.avg_price || 0));
  // Only the newest auctions compete for the badge: an older price may no longer be available.
  const newest = rows.map(x => x.r?.auction_date || '').sort().at(-1), best = rows.find(x => x.r?.auction_date === newest)?.m;
  const top = rows[0].r?.avg_price || 1;
  return <section className="block" id="markets"><h2>{t.tabCompare}</h2>
    <VarietyChoice t={t} value={variety} onChange={onVariety} />
    <ol className="markets">{rows.map(({ m, r }) => <li key={m}>
      <button aria-pressed={m === market} onClick={() => onMarket(m)}>
        <span className="mname">{t[MARKET_KEYS[m]]}{m === best && <em>{t.bestNow}</em>}
          <small>{r ? `${t.auctionOn}: ${when(r.auction_date, all[m].today, t, lang)}` : t.noprice}</small></span>
        <strong>{r ? money(r.avg_price) : '—'}</strong>
        <i aria-hidden="true" style={{ transform: `scaleX(${r ? r.avg_price / top : 0})` }} />
      </button></li>)}</ol>
    <p className="hint">{t.compareHint}</p>
  </section>;
}
