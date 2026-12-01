import { MARKETS, MARKET_KEYS, VARIETIES } from '../api';

// Large buttons rather than dropdowns: every choice is visible and one tap away.
export function Choice({ label, options, value, onChange, className = '' }) {
  return <div className={'choice ' + className} role="group" aria-label={label}>
    {options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
  </div>;
}
export const MarketChoice = ({ t, ...p }) => <Choice label={t.chooseMarket} options={MARKETS.map(m => [m, t[MARKET_KEYS[m]]])} {...p} />;
export const VarietyChoice = ({ t, ...p }) => <Choice label={t.variety} options={VARIETIES.map(v => [v, <>{t[v]} <small>{v}</small></>])} {...p} />;
