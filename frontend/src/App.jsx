import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Bell, Calculator, IndianRupee, RefreshCw, Share2, Store } from 'lucide-react';
import { DEMO, MARKETS, MARKET_KEYS, VARIETIES, localDate, money, read, realRate, shortDate } from './api';
import { dict } from './i18n';
import Alerts from './components/Alerts';
import { Install, Notices } from './components/AppBar';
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
  const [scrape, setScrape] = useState(null), [busy, setBusy] = useState(true), [err, setErr] = useState(false), [refresh, setRefresh] = useState(0), [savedAt, setSavedAt] = useState(null);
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
    Promise.all([Promise.all(MARKETS.map(m => read('rates/latest?market=' + m))), read('status')])
      .then(([list, s]) => {
        if (!active) return;
        // "Today" is the phone's day, not the day a saved copy was made: an old price must never read as today's.
        setAll(Object.fromEntries(MARKETS.map((m, i) => [m, { ...list[i].data, today: DEMO ? list[i].data.today : localDate() }])));
        // The oldest saved copy speaks for all of them.
        setSavedAt([...list, s].map(x => x.savedAt).filter(Boolean).sort()[0] || null);
        setScrape(s.data); setErr(false);
      })
      .catch(() => { if (active) setErr(true); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [refresh]);
  useEffect(() => { // Fresh prices as soon as the connection returns, or the app is opened again after a while.
    let hidden = 0;
    const back = () => { if (document.hidden) hidden = Date.now(); else if (hidden && Date.now() - hidden > 10 * 60000) setRefresh(x => x + 1); };
    const online = () => setRefresh(x => x + 1);
    addEventListener('online', online); document.addEventListener('visibilitychange', back);
    return () => { removeEventListener('online', online); document.removeEventListener('visibilitychange', back); };
  }, []);
  useEffect(() => {
    let active = true;
    setHistory([]);
    read(`rates/history?market=${market}&days=${days}`).then(({ data: h }) => { if (active) setHistory(h.filter(r => r.source !== 'demo')); }).catch(() => {});
    return () => { active = false; };
  }, [market, days, refresh]);

  const lines = VARIETIES.map(v => [v, realRate(data, v)]).filter(([, r]) => r);
  const savedLine = savedAt ? [`(${t.savedOn} ${new Date(savedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })})`] : [];
  const message = [`${name} · ${t.todayPrice}`, ...lines.map(([v, r]) => `${t[v]} (${v}): ${money(r.avg_price)} ${t.per} (${money(r.min_price)} – ${money(r.max_price)}), ${t.auctionOn} ${shortDate(r.auction_date, lang)}`), ...savedLine].join('\n');

  return <>
    <a className="skip" href="#prices">{t.skip}</a>
    <header>
      <a className="brand" href="#prices" translate="no"><Logo lang={lang} /></a>
      <button className="lang" lang={lang === 'en' ? 'kn' : 'en'} onClick={() => setLang(lang === 'en' ? 'kn' : 'en')}>{lang === 'en' ? 'ಕನ್ನಡ' : 'English'}</button>
    </header>
    <main>
      <div className="top">
        <section className="prices" id="prices">
          {DEMO && <p className="notice" role="note">{t.demoNote} <b>{all ? shortDate(Object.values(all).flatMap(m => m.rates.map(r => r.auction_date)).sort().at(-1), lang) : '…'}</b>. {t.demoLimits}</p>}
          <h1>{t.todayPrice}<span>{name}</span></h1>
          <MarketChoice t={t} value={market} onChange={setMarket} className="market" />
          <Notices t={t} lang={lang} savedAt={savedAt} onRetry={reload} busy={busy} />
          {err && <div className="notice" role="alert">{t.error} <button onClick={reload}>{t.retry}</button></div>}
          {!savedAt && scrape && { failed: t.fetchfail, partial: t.fetchpartial }[scrape.status] && <p className="notice">{{ failed: t.fetchfail, partial: t.fetchpartial }[scrape.status]}</p>}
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
      <footer><Logo lang={lang} /><p>{t.footer}</p><Install t={t} /></footer>
    </main>
    <nav className="tabs" aria-label="ReshmeTrack">{TABS.map(([id, label, Icon]) => <a key={id} href={'#' + id}><Icon size={22} aria-hidden="true" />{t[label]}</a>)}</nav>
  </>;
}
