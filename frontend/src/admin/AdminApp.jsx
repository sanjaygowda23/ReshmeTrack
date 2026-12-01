import { useEffect, useState } from 'react';
import { MARKET_KEYS, money, shortDate } from '../api';
import { Logo } from '../components/Logo';
import { dict } from '../i18n';
import { call, message } from './api';
import Control from './Control';
import People from './People';
import Prices from './Prices';
import Records from './Records';
import { ChangePassword, SignIn } from './Sign';
import { text } from './text';

const moment = (iso, lang) => new Date(iso).toLocaleString(lang === 'kn' ? 'kn-IN-u-nu-latn' : 'en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const prices = r => r && r.source !== 'demo' ? `${money(r.min_price)} / ${money(r.avg_price)} / ${money(r.max_price)}${r.arrival_mt != null ? ` (${r.arrival_mt})` : ''}` : '—';

// Newest first, 50 at a time.
function Feed({ t, path, onSignedOut, children }) {
  const [rows, setRows] = useState(null), [more, setMore] = useState(true), [msg, setMsg] = useState('');
  const load = async list => {
    try {
      const next = await call(path + (list.length ? '?before=' + list.at(-1).id : ''));
      setRows([...list, ...next]); setMore(next.length === 50);
    } catch (e) { if (e.status === 401) onSignedOut(); else setMsg(message(e)); }
  };
  useEffect(() => { setRows(null); load([]); }, [path]);
  return <>
    <p role="status" className="staffmsg">{t[msg]}</p>
    {rows && !rows.length && <p className="hint">{t.noHistory}</p>}
    <ul className="entries">{rows?.map(r => <li key={r.id}>{children(r)}</li>)}</ul>
    {rows?.length > 0 && more && <button className="wide" onClick={() => load(rows)}>{t.older}</button>}
  </>;
}

function History({ t, lang, prices: canPrices, accounts, onSignedOut }) {
  return <>
    {canPrices && <section className="block"><h2>{t.priceHistory}</h2><p className="hint">{t.historyHint}</p>
      <Feed t={t} path="history" onSignedOut={onSignedOut}>{r => <div>
        <b>{r.actor === 'shared-key' ? t.sharedKey : r.actor}</b> · {t['act_' + r.action] || r.action} <span>{moment(r.changed_at, lang)}</span>
        <p>{t[MARKET_KEYS[r.market]]} · {t[r.variety]} · {shortDate(r.auction_date, lang)}</p>
        <p><span>{prices(r.before)}</span> → <b>{prices(r.after)}</b></p></div>}</Feed></section>}
    {accounts && <section className="block"><h2>{t.accountHistory}</h2>
      <Feed t={t} path="events" onSignedOut={onSignedOut}>{e => <div>
        <b>{e.actor === 'this-computer' ? t.thisComputer : e.actor}</b> · {t['ev_' + e.action] || e.action}{e.target && e.target !== e.actor && ` · ${e.target}`} <span>{moment(e.at, lang)}</span></div>}</Feed></section>}
  </>;
}

export default function AdminApp() {
  const [lang, setLang] = useState(localStorage.getItem('lang') === 'en' ? 'en' : 'kn');
  const [user, setUser] = useState(undefined), [notice, setNotice] = useState(''), [tab, setTab] = useState('prices');
  const t = { ...dict[lang], ...text[lang] };
  useEffect(() => { document.documentElement.lang = lang; localStorage.setItem('lang', lang); document.title = t.title; }, [lang]);
  useEffect(() => { call('me').then(setUser, e => { setNotice(e.detail === 'setup' ? 'setup' : e.status === 401 ? '' : 'error'); setUser(null); }); }, []);

  const signedOut = () => { setUser(null); setNotice('expired'); setTab('prices'); };
  const signIn = u => { setUser(u); setNotice(''); setTab('prices'); };
  const logout = async () => { try { await call('logout', 'POST'); setUser(null); setNotice(''); } catch (e) { if (e.status === 401) signedOut(); else setNotice('error'); } };
  const can = p => user?.role === 'super' || user?.perms.includes(p);
  const tabs = user ? ['prices', ...(can('history') ? ['records', 'history'] : []), ...(can('accounts') ? ['people'] : []), ...(user.role === 'super' ? ['control'] : []), 'password'] : [];

  return <>
    <header><a className="brand" href="/" translate="no"><Logo lang={lang} /></a>
      <button className="lang" onClick={() => setLang(lang === 'en' ? 'kn' : 'en')}>{lang === 'en' ? 'ಕನ್ನಡ' : 'English'}</button></header>
    <main className="admin">
      {user === undefined ? <p>{t.loading}</p>
        : !user ? <SignIn t={t} notice={notice} onDone={signIn} />
          : user.must_change ? <><ChangePassword t={t} user={user} forced onDone={u => u ? signIn(u) : signedOut()} /><button className="wide" onClick={logout}>{t.signOut}</button></>
            : <>
              <div className="who"><p>{t.signedInAs} <b>{user.name}</b> · {t['role_' + user.role]}</p><button onClick={logout}>{t.signOut}</button></div>
              {notice && <p className="notice" role="status">{t[notice]}</p>}
              <nav className="admintabs" aria-label={t.title}>{tabs.map(x => <button key={x} aria-current={x === tab ? 'page' : undefined} onClick={() => { setTab(x); setNotice(''); }}>{t['tab_' + x]}</button>)}</nav>
              {tab === 'prices' && <Prices t={t} lang={lang} can={can} onSignedOut={signedOut} />}
              {tab === 'records' && <Records t={t} lang={lang} onSignedOut={signedOut} />}
              {tab === 'history' && <History t={t} lang={lang} prices={can('history')} accounts={user.role === 'super'} onSignedOut={signedOut} />}
              {tab === 'people' && <People t={t} me={user} onSignedOut={signedOut} />}
              {tab === 'control' && <Control t={t} lang={lang} onSignedOut={signedOut} />}
              {tab === 'password' && <ChangePassword t={t} user={user} onDone={u => { if (u) { setUser(u); setTab('prices'); setNotice('passwordChanged'); } else signedOut(); }} onCancel={() => setTab('prices')} />}
            </>}
    </main>
  </>;
}
