import { useState } from 'react';
import { call, message } from './api';

export function SignIn({ t, notice, onDone }) {
  const [f, setF] = useState({ username: '', password: '' }), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setMsg('');
    try { onDone(await call('login', 'POST', f)); } catch (err) { setMsg(message(err)); setF(x => ({ ...x, password: '' })); } finally { setBusy(false); }
  };
  return <form className="block card" onSubmit={submit}>
    <h1>{t.signIn}</h1>
    {notice && <p className="notice">{t[notice]}{notice === 'setup' && <code>.\.venv\Scripts\python.exe manage.py create-super-admin</code>}</p>}
    <label>{t.userId}<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={60} value={f.username} onChange={e => setF({ ...f, username: e.target.value })} /></label>
    <label>{t.password}<input name="password" type="password" autoComplete="current-password" required maxLength={128} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></label>
    <p role="alert" className="staffmsg">{t[msg]}</p>
    <button className="primary" disabled={busy}>{busy ? t.saving : t.signIn}</button>
    <p className="hint">{t.forgot}</p>
  </form>;
}

export function ChangePassword({ t, user, forced, onDone, onCancel }) {
  const [f, setF] = useState({ current: '', new: '', again: '' }), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setMsg('');
    if (f.new !== f.again) { setMsg('mismatch'); return; }
    setBusy(true);
    try { onDone(await call('password', 'POST', { current: f.current, new: f.new })); } catch (err) { setMsg(message(err)); if (err.status === 401) onDone(null); } finally { setBusy(false); }
  };
  const field = (k, label, ac) => <label>{label}<input type="password" name={k} autoComplete={ac} required maxLength={128} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>;
  return <form className="block card" onSubmit={submit}>
    <h1>{t.changePassword}</h1>
    {forced && <p className="notice">{t.mustChange}</p>}
    <input type="text" name="username" autoComplete="username" value={user.username} readOnly hidden />
    {field('current', t.currentPassword, 'current-password')}{field('new', t.newPassword, 'new-password')}{field('again', t.newAgain, 'new-password')}
    <p className="hint">{t.passwordRule}</p>
    <p role="alert" className="staffmsg">{t[msg]}</p>
    <button className="primary" disabled={busy}>{t.changePassword}</button>
    {onCancel && <button type="button" className="wide" onClick={onCancel}>{t.cancel}</button>}
  </form>;
}
