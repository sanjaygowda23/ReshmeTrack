import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { MARKETS, MARKET_KEYS, VARIETIES, money } from '../api';

function Change({ t, value }) {
  if (value == null) return null;
  if (value === 0) return <div className="same"><Minus size={17} /> {t.nochange} <small>{t.change}</small></div>;
  const up = value > 0, Icon = up ? ArrowUpRight : ArrowDownRight;
  return <div className={up ? 'up' : 'down'}><Icon size={17} /> {up ? '+' : '−'}{money(Math.abs(value))} <small>{t.change}</small></div>;
}

export function RateCard({ t, rate: r }) {
  return <article className="rate">
    <div className="sectionhead"><h3>{t[r.variety]}</h3><span className="pill">{r.variety}</span></div>
    <small>{r.auction_date} · {t[r.source]} · {r.is_today ? t.today : t.stale}</small>
    <div className="big">{money(r.avg_price)}<span> / {t.kg}</span></div>
    <div>{t.avg}</div>
    <Change t={t} value={r.change} />
    <div className="stats">
      <div>{t.min}<strong>{money(r.min_price)}</strong></div>
      <div>{t.max}<strong>{money(r.max_price)}</strong></div>
      <div>{t.arrival}<strong>{r.arrival_mt ?? '—'}</strong></div>
    </div>
  </article>;
}

export function CompareTable({ t, data }) {
  return <div className="panel tablewrap"><table>
    <thead><tr><th>{t.market}</th>{VARIETIES.map(v => <th key={v}>{t[v]}</th>)}</tr></thead>
    <tbody>{data.map((d, i) => <tr key={MARKETS[i]}>
      <th>{t[MARKET_KEYS[MARKETS[i]]]}</th>
      {VARIETIES.map(v => {
        const r = d.rates.find(x => x.variety === v);
        return <td key={v}>{money(r?.avg_price)}<small>{r && `${r.auction_date} · ${t[r.source]}`}</small></td>;
      })}
    </tr>)}</tbody>
  </table></div>;
}
