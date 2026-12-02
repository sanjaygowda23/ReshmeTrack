import { useSyncExternalStore } from 'react';
import { Download, RefreshCw, WifiOff } from 'lucide-react';
import { DEMO } from '../api';
import { getState, install, isIos, standalone, subscribe, update } from '../pwa';

const moment = (iso, lang) => new Date(iso).toLocaleString(lang === 'kn' ? 'kn-IN-u-nu-latn' : 'en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

export function Notices({ t, lang, savedAt, onRetry, busy }) {
  const { update: ready } = useSyncExternalStore(subscribe, getState);
  return <>
    {savedAt && <div className="notice offline" role="status"><WifiOff size={22} aria-hidden="true" /><span><b>{t.offline}</b> {t.savedOn} <b>{moment(savedAt, lang)}</b>. {t.offlineAsk}</span><button onClick={onRetry} disabled={busy}>{t.retry}</button></div>}
    {ready && <div className="notice offline" role="status"><RefreshCw size={22} aria-hidden="true" /><span>{t.newVersion}</span><button onClick={update}>{t.updateNow}</button></div>}
  </>;
}

export function Install({ t }) {
  const { install: prompt, installed } = useSyncExternalStore(subscribe, getState);
  if (DEMO || standalone()) return null;
  if (installed) return <p className="installed" role="status">{t.installed}</p>;
  if (prompt) return <button className="install" onClick={install}><Download size={20} aria-hidden="true" />{t.install}</button>;
  return isIos() ? <p className="hint">{t.installIos}</p> : null;
}
