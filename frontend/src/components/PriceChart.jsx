import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { VARIETIES, money, shortDate } from '../api';

export default function PriceChart({ t, lang, history }) {
  const byDate = {};
  for (const r of history) (byDate[r.auction_date] ??= { date: r.auction_date })[r.variety] = r.avg_price;
  return <ResponsiveContainer width="100%" height="100%">
    <LineChart data={Object.values(byDate)} margin={{ right: 12 }}>
      <CartesianGrid stroke="#e4e6dc" vertical={false} />
      <XAxis dataKey="date" tickFormatter={d => shortDate(d, lang)} minTickGap={30} padding={{ left: 14, right: 24 }} tickLine={false} />
      <YAxis width={58} domain={['auto', 'auto']} tickFormatter={money} axisLine={false} tickLine={false} />
      <Tooltip formatter={v => money(v)} labelFormatter={d => shortDate(d, lang)} />
      <Legend />
      {VARIETIES.map(v => <Line key={v} dataKey={v} name={t[v]} stroke={v === 'BV' ? '#1E5C3A' : '#9a6510'} strokeDasharray={v === 'BV' ? undefined : '7 4'}
        dot={{ r: 4, fill: v === 'BV' ? '#1E5C3A' : '#9a6510' }} strokeWidth={3} connectNulls isAnimationActive={false} />)}
    </LineChart>
  </ResponsiveContainer>;
}
