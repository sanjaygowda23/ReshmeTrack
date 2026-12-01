import { Suspense, lazy, useEffect, useState } from 'react';
import { ArrowUpRight, ChartNoAxesCombined, Leaf, RefreshCw } from 'lucide-react';
import { MARKETS, api } from './api';
import { dict } from './i18n';
import Admin from './components/Admin';
import Alerts from './components/Alerts';
import CocoonHero from './components/CocoonHero';
import Earnings from './components/Earnings';
import { MarketSelect } from './components/Fields';
import { CompareTable, RateCard } from './components/Rates';

const PriceChart = lazy(() => import('./components/PriceChart')); // Keeps Recharts out of the initial load.

function ScrapeStatus({ t, scrape }) {
  if (!scrape?.attempted_at) return null;
  const when = new Date(scrape.attempted_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const note = { failed: t.fetchfail, partial: t.fetchpartial }[scrape.status];
  return <p className={note ? 'warning' : 'checked'}><small>{t.updated}: {when}</small> {note}</p>;
}

export default function App() {
  const [lang, setLang] = useState(localStorage.getItem('lang') === 'kn' ? 'kn' : 'en');
  const [market, setMarket] = useState(MARKETS[0]), [days, setDays] = useState(30);
  const [rates, setRates] = useState([]), [history, setHistory] = useState([]);
  const [compare, setCompare] = useState(false), [others, setOthers] = useState([]);
  const [scrape, setScrape] = useState(null), [busy, setBusy] = useState(true), [err, setErr] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const t = dict[lang], reload = () => setRefresh(x => x + 1);

  useEffect(() => { document.documentElement.lang = lang; localStorage.setItem('lang', lang); }, [lang]);
  useEffect(() => {
    let active = true;
    setBusy(true); setErr(false);
    Promise.all([
      api(`rates/latest?market=${market}`), api(`rates/history?market=${market}&days=${days}`),
      compare ? Promise.all(MARKETS.map(m => api('rates/latest?market=' + m))) : [],
      api('status'),
    ]).then(([a, b, c, s]) => { if (active) { setRates(a.rates); setHistory(b); setOthers(c); setScrape(s); } })
      .catch(() => { if (active) { setErr(true); setRates([]); setHistory([]); setOthers([]); } })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [market, days, compare, refresh]);

  return <>
    <header>
      <a className="brand" href="#"><Leaf size={25} /><span>ReshmeTrack<small>ರೇಷ್ಮೆ ಟ್ರ್ಯಾಕ್</small></span></a>
      <button className="lang" onClick={() => setLang(lang === 'en' ? 'kn' : 'en')}>{lang === 'en' ? 'ಕನ್ನಡ' : 'English'}</button>
    </header>
    <main>
      <section className="hero">
        <div>
          <div className="eyebrow">{t.tag}</div><h1>{t.hero}</h1><p>{t.sub}</p>
          <a href="#rates" className="cta">{t.rates} <ArrowUpRight size={18} /></a>
        </div>
        <CocoonHero t={t} />
      </section>

      <section id="rates">
        <div className="sectionhead"><h2>{t.rates}</h2><div className="controls">
          <MarketSelect t={t} value={market} onChange={setMarket} />
          <button aria-label={t.refresh} onClick={reload}><RefreshCw size={18} /></button>
        </div></div>
        <ScrapeStatus t={t} scrape={scrape} />
        {!busy && rates.some(r => r.source === 'demo') && <div className="warning">{t.demo}</div>}
        {busy ? <p>{t.loading}</p> : err ? <p role="alert">{t.error}</p>
          : <div className="cards">{rates.map(r => <RateCard key={r.variety} t={t} rate={r} />)}</div>}
        <label className="check"><input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} />{t.compare}</label>
        {compare && others.length > 0 && <CompareTable t={t} data={others} />}
      </section>

      <section className="panel">
        <div className="sectionhead"><h2><ChartNoAxesCombined />{t.trend}</h2><div className="segments">
          {[7, 30, 90].map(n => <button key={n} aria-pressed={days === n} className={days === n ? 'active' : ''} onClick={() => setDays(n)}>{n} {t.days}</button>)}
        </div></div>
        <div className="chart">{history.length
          ? <Suspense fallback={t.loading}><PriceChart t={t} history={history} /></Suspense> : t.empty}</div>
      </section>

      <div className="cards">
        <Earnings t={t} market={market} rates={rates} loading={busy} />
        <Alerts t={t} market={market} />
      </div>
      <Admin t={t} market={market} onChange={reload} />
      <footer>{t.footer}</footer>
    </main>
  </>;
}
