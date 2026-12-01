import { useEffect, useState } from 'react';
import { Choice } from '../components/Fields';
import { call, message } from './api';

const ACCESS = ['add', 'edit_any', 'delete_any', 'fetch', 'history', 'accounts'];
const DEFAULT = { admin: ACCESS, staff: ['add', 'edit_any', 'fetch', 'history'] };

// The same rule as the server, explained while typing.
function idProblem(id) {
  if (/[^a-z0-9._-]/.test(id)) return 'idChars';
  if (/^[^a-z]/.test(id)) return 'idStart';
  return id.length < 3 ? 'idShort' : '';
}

function Editor({ t, user, busy, onSave, onCancel }) {
  const [f, setF] = useState({ name: user.name, role: user.role, perms: user.perms });
  const toggle = p => setF(x => ({ ...x, perms: x.perms.includes(p) ? x.perms.filter(y => y !== p) : [...x.perms, p] }));
  const shown = ACCESS.filter(p => p !== 'accounts' || f.role === 'admin');
  return <form className="editor" onSubmit={e => { e.preventDefault(); onSave({ ...f, perms: f.perms.filter(p => shown.includes(p)) }); }}>
    <label>{t.name}<input name="edit-name" autoComplete="off" required maxLength={60} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
    <p className="lbl">{t.role}</p>
    <Choice label={t.role} options={[['admin', t.role_admin], ['staff', t.role_staff]]} value={f.role} onChange={role => setF({ ...f, role, perms: DEFAULT[role] })} />
    <fieldset><legend className="lbl">{t.access}</legend>
      {shown.map(p => <label key={p} className="switch"><input type="checkbox" checked={f.perms.includes(p)} onChange={() => toggle(p)} /><span>{t['perm_' + p]}</span></label>)}
    </fieldset>
    <div className="rowbar"><button type="button" disabled={busy} onClick={() => setF({ ...f, perms: shown })}>{t.allAccess}</button><button type="button" disabled={busy} onClick={() => setF({ ...f, perms: [] })}>{t.noAccess}</button></div>
    <button className="primary" disabled={busy}>{t.saveEdit}</button><button type="button" className="wide" onClick={onCancel}>{t.cancel}</button>
  </form>;
}

export default function People({ t, me, onSignedOut }) {
  const isSuper = me.role === 'super';
  const [list, setList] = useState([]), [f, setF] = useState({ username: '', name: '', role: 'staff' }), [msg, setMsg] = useState('');
  const [shown, setShown] = useState(null), [asking, setAsking] = useState(null), [editing, setEditing] = useState(null), [busy, setBusy] = useState(false);
  const run = async fn => {
    setBusy(true); setMsg(''); setShown(null); setAsking(null);
    try { const m = await fn(); setList(await call('users')); setMsg(m || ''); } catch (e) {
      if (e.status === 401) { onSignedOut(); return; }
      setMsg(message(e));
      if ([403, 404].includes(e.status)) call('users').then(setList, () => {});
    } finally { setBusy(false); }
  };
  useEffect(() => { run(async () => {}); }, []);
  const problem = f.username && idProblem(f.username);
  const add = e => {
    e.preventDefault();
    if (idProblem(f.username) || !f.name.trim()) { setMsg(f.name.trim() ? idProblem(f.username) : 'nameNeeded'); return; }
    run(async () => { const r = await call('users', 'POST', { ...f, name: f.name.trim() }); setShown({ name: r.user.username, password: r.temporary }); setF({ username: '', name: '', role: 'staff' }); });
  };
  const act = (u, kind) => run(async () => {
    if (kind === 'reset') setShown({ name: u.username, password: (await call(`users/${u.id}/reset`, 'POST')).temporary });
    else if (kind === 'signout') await call(`users/${u.id}/signout`, 'POST');
    else if (kind === 'delete') await call(`users/${u.id}`, 'DELETE');
    else await call(`users/${u.id}/active`, 'POST', { active: kind === 'enable' });
    return kind === 'reset' ? '' : 'success';
  });
  const ask = (u, kind) => <button disabled={busy} onClick={() => { setEditing(null); setAsking({ id: u.id, kind }); }}>{t['do_' + kind]}</button>;

  return <section className="block"><h2>{t.people}</h2>
    <form onSubmit={add}><h3>{isSuper ? t.addPerson : t.addStaff}</h3>
      {isSuper && <Choice label={t.role} options={[['admin', t.role_admin], ['staff', t.role_staff]]} value={f.role} onChange={role => setF({ ...f, role })} />}
      <label>{t.name}<input name="name" autoComplete="off" required maxLength={60} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>{t.userId}<input name="staff-id" autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={30} aria-describedby="idhelp" aria-invalid={!!problem} value={f.username} onChange={e => setF({ ...f, username: e.target.value.toLowerCase().replace(/\s/g, '') })} /></label>
      <p id="idhelp" role="status" className={problem ? 'fielderror' : 'hint'}>{t[problem] || (f.username ? `✓ ${t.idOk}` : t.idRule)}</p>
      <button className="primary" disabled={busy}>{isSuper ? t.addPerson : t.addStaff}</button></form>
    <p role="status" className="staffmsg">{t[msg]}</p>
    {shown && <div className="notice" role="status"><p>{t.tempFor} <b>{shown.name}</b>:</p><code>{shown.password}</code><p>{t.tempHint}</p><button onClick={() => setShown(null)}>{t.doneNoted}</button></div>}
    <h3>{t.people} ({list.length})</h3>
    {!list.length && <p className="hint">{t.noPeople}</p>}
    <ul className="entries people">{list.map(u => <li key={u.id}>
      <div><b>{u.name}</b> <span>{u.username}</span> <em className={'badge is-' + u.role}>{t['role_' + u.role]}</em>
        <p>{!u.active ? <b className="down">{t.disabled}</b> : u.must_change ? t.notYet : t.activeNow}{u.id === me.id && ` · ${t.you}`}</p>
        {u.role !== 'super' && <p><span>{u.perms.length ? u.perms.map(p => t['short_' + p]).join(' · ') : t.readOnly}</span></p>}</div>
      {u.role !== 'super' && (asking?.id === u.id
        ? <div className="confirm" role="alertdialog" aria-label={t['ask_' + asking.kind]}><p>{t['ask_' + asking.kind]}</p><button autoFocus onClick={() => setAsking(null)}>{t.cancel}</button><button className="danger" disabled={busy} onClick={() => act(u, asking.kind)}>{t['do_' + asking.kind]}</button></div>
        : editing === u.id
          ? <Editor t={t} user={u} busy={busy} onCancel={() => setEditing(null)} onSave={b => run(async () => { await call('users/' + u.id, 'PUT', b); setEditing(null); return 'success'; })} />
          : <div className="rowbar">
            {isSuper && <button disabled={busy} onClick={() => { setAsking(null); setEditing(u.id); }}>{t.editAccess}</button>}
            {ask(u, 'reset')}{ask(u, 'signout')}
            {u.active ? ask(u, 'disable') : <button disabled={busy} onClick={() => act(u, 'enable')}>{t.do_enable}</button>}
            {isSuper && ask(u, 'delete')}</div>)}
    </li>)}</ul>
    {isSuper && <p className="hint">{t.superHint}</p>}
  </section>;
}
