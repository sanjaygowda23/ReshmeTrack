import { MARKETS, MARKET_KEYS, VARIETIES } from '../api';

export const MarketSelect = ({ t, value, onChange }) => (
  <select aria-label={t.market} value={value} onChange={e => onChange(e.target.value)}>
    {MARKETS.map(m => <option key={m} value={m}>{t[MARKET_KEYS[m]]}</option>)}
  </select>
);

export const VarietySelect = ({ t, value, onChange }) => (
  <select aria-label={t.variety} value={value} onChange={e => onChange(e.target.value)}>
    {VARIETIES.map(v => <option key={v} value={v}>{t[v]} ({v})</option>)}
  </select>
);
