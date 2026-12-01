import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { money } from '../api';

export default function PriceChart({ t, history }) {
  const byDate = {}, series = new Set();
  for (const r of history) {
    const key = r.variety + (r.source === 'demo' ? 'Demo' : '');
    (byDate[r.auction_date] ??= { date: r.auction_date })[key] = r.avg_price;
    series.add(key);
  }
  return <ResponsiveContainer width="100%" height="100%">
    <LineChart data={Object.values(byDate)}>
      <CartesianGrid strokeDasharray="3 5" vertical={false} />
      <XAxis dataKey="date" tickFormatter={s => s.slice(5)} minTickGap={26} padding={{ left: 12, right: 24 }} />
      <YAxis width={55} domain={['auto', 'auto']} />
      <Tooltip formatter={v => money(v)} />
      <Legend />
      {['BV', 'CB', 'BVDemo', 'CBDemo'].filter(k => series.has(k)).map(k => {
        const demo = k.endsWith('Demo'), color = k.startsWith('BV') ? '#276b50' : '#b17a26';
        // Dots on real data, so a lone auction is still visible. Lines join available auctions.
        return <Line key={k} dataKey={k} name={t[k.slice(0, 2)] + (demo ? ' · ' + t.demoShort : '')} stroke={color}
          strokeDasharray={demo ? '5 5' : undefined} dot={demo ? false : { r: 4, fill: color }} strokeWidth={2.5} connectNulls />;
      })}
    </LineChart>
  </ResponsiveContainer>;
}
