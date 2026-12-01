import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Bell, Calculator, IndianRupee, RefreshCw, Share2, Store } from 'lucide-react';
import { MARKETS, MARKET_KEYS, VARIETIES, api, money, realRate, shortDate } from './api';
import { dict } from './i18n';
import Admin from './components/Admin';
import Alerts from './components/Alerts';
import CocoonHero from './components/CocoonHero';
import Earnings from './components/Earnings';
import { Choice, MarketChoice } from './components/Fields';
import { Logo, Symbol } from './components/Logo';
import { Markets, PriceCard } from './components/Rates';

const PriceChart = lazy(() => import('./components/PriceChart')); // Keeps Recharts out of the initial load.
const TABS = [['prices', 'tabPrice', IndianRupee], ['earnings', 'tabCalc', Calculator], ['markets', 'tabCompare', Store], ['alerts', 'tabAlert', Bell]];

const params = new URLSearchParams(location.search);
const firstMarket = () => [params.get('market'), localStorage.getItem('market')].find(m => MARKETS.includes(m)) || MARKETS[0];

function Trend({ t, lang, history, days, onDays }) {
  const box = useRef(null), [near, setNear] = useState(false);
  useEffect(() => { // Load the chart library only when the farmer scrolls near it.
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); o.disconnect(); } }, { rootMargin: '300px' });
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  return <section className="block" id="trend"><h2>{t.trend}</h2>
    <Choice label={t.trend} className="three" options={[7, 30, 90].map(n => [n, `${n} ${t.days}`])} value={days} onChange={onDays} />
    <div className="chart" ref={box} role="img" aria-label={`${t.chartAlt}: ${history.map(r => `${shortDate(r.auction_date, lang)} ${t[r.variety]} ${money(r.avg_price)}`).join(', ')}`}>
      {!history.length ? <p className="hint">{t.nodata}</p> : near && <Suspense fallback={<p>{t.loading}</p>}><PriceChart t={t} lang={lang} history={history} /></Suspense>}
    </div>
  </section>;
}

export default function App() {
  const [lang, setLang] = useState(localStorage.getItem('lang') === 'en' ? 'en' : 'kn'); // Kannada first.
  const [market, setMarket] = useState(firstMarket), [variety, setVariety] = useState('BV');
  const [days, setDays] = useState(30), [all, setAll] = useState(null), [history, setHistory] = useState([]);
  const [scrape, setScrape] = useState(null), [busy, setBusy] = useState(true), [err, setErr] = useState(false), [refresh, setRefresh] = useState(0);
  const t = dict[lang], reload = () => setRefresh(x => x + 1), name = t[MARKET_KEYS[market]], data = all?.[market];

  useEffect(() => { document.documentElement.lang = lang; localStorage.setItem('lang', lang); document.title = `${t.todayPrice} · ${lang === 'kn' ? 'ರೇಷ್ಮೆ ಟ್ರ್ಯಾಕ್' : 'ReshmeTrack'}`; }, [lang, t]);
  useEffect(() => {
    localStorage.setItem('market', market);
    const url = new URL(location.href);
    url.searchParams.set('market', market); window.history.replaceState(null, '', url);
  }, [market]);
  useEffect(() => {
    let active = true;
    setBusy(true);
    // All markets at once: switching market is then instant.
    Promise.all([Promise.all(MARKETS.map(m => api('rates/latest?market=' + m))), api('status')])
      .then(([list, s]) => { if (active) { setAll(Object.fromEntries(MARKETS.map((m, i) => [m, list[i]]))); setScrape(s); setErr(false); } })
      .catch(() => { if (active) setErr(true); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [refresh]);
  useEffect(() => {
    let active = true;
    setHistory([]);
    api(`rates/history?market=${market}&days=${days}`).then(h => { if (active) setHistory(h.filter(r => r.source !== 'demo')); }).catch(() => {});
    return () => { active = false; };
  }, [market, days, refresh]);

  const lines = VARIETIES.map(v => [v, realRate(data, v)]).filter(([, r]) => r);
  const message = [`${name} · ${t.todayPrice}`, ...lines.map(([v, r]) => `${t[v]} (${v}): ${money(r.avg_price)} ${t.per} (${money(r.min_price)} – ${money(r.max_price)}), ${t.auctionOn} ${shortDate(r.auction_date, lang)}`)].join('\n');

  return <>
    <a className="skip" href="#prices">{t.skip}</a>
    <header>
      <a className="brand" href="#prices" translate="no"><Logo lang={lang} /></a>
      <button className="lang" lang={lang === 'en' ? 'kn' : 'en'} onClick={() => setLang(lang === 'en' ? 'kn' : 'en')}>{lang === 'en' ? 'ಕನ್ನಡ' : 'English'}</button>
    </header>
    <main>
      <div className="top">
        <section className="prices" id="prices">
          <h1>{t.todayPrice}<span>{name}</span></h1>
          <MarketChoice t={t} value={market} onChange={setMarket} className="market" />
          {err && <div className="notice" role="alert">{t.error} <button onClick={reload}>{t.retry}</button></div>}
          {scrape && { failed: t.fetchfail, partial: t.fetchpartial }[scrape.status] && <p className="notice">{{ failed: t.fetchfail, partial: t.fetchpartial }[scrape.status]}</p>}
          <div className="pair" aria-live="polite" aria-busy={busy}>
            {data ? VARIETIES.map(v => <PriceCard key={v} t={t} lang={lang} data={data} variety={v} />)
              : busy && VARIETIES.map(v => <div key={v} className="price skeleton"><Symbol />{t.loading}</div>)}
          </div>
          <div className="actions">
            {lines.length > 0 && <a className="whatsapp" href={'https://wa.me/?text=' + encodeURIComponent(message)} target="_blank" rel="noreferrer"><Share2 size={20} aria-hidden="true" />{t.share}</a>}
            <button onClick={reload} disabled={busy}><RefreshCw size={20} aria-hidden="true" />{t.refresh}</button>
          </div>
        </section>
        <CocoonHero t={t} ready={!!all || err} />
      </div>
      {all && <div className="two">
        <Earnings t={t} market={market} data={data} variety={variety} onVariety={setVariety} />
        <Markets t={t} lang={lang} all={all} market={market} onMarket={setMarket} variety={variety} onVariety={setVariety} />
      </div>}
      <div className="two">
        <Trend t={t} lang={lang} history={history} days={days} onDays={setDays} />
        <Alerts t={t} market={market} />
      </div>
      <Admin t={t} market={market} onChange={reload} />
      <footer><Logo lang={lang} /><p>{t.footer}</p></footer>
    </main>
    <nav className="tabs" aria-label="ReshmeTrack">{TABS.map(([id, label, Icon]) => <a key={id} href={'#' + id}><Icon size={22} aria-hidden="true" />{t[label]}</a>)}</nav>
  </>;
}
