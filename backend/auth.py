"""Staff accounts: passwords, sessions, lockout and the account history."""
import base64
import hashlib
import re
import secrets
import threading
import time

import config
import store

N, R, P = 2 ** 15, 8, 1          # scrypt: about 32 MB and 0.1 s per guess.
IDLE, ABSOLUTE = 30 * 60, 12 * 3600
TRIES, LOCK = 5, 15 * 60
COMMON = {'password', 'password1', 'password12', 'password123', '1234567890', '0123456789', 'qwertyuiop', 'reshmetrack',
          'reshmetrack1', 'ramanagara1', 'karnataka1', 'admin12345', 'iloveyou12', 'welcome123'}
_hashing = threading.BoundedSemaphore(2)  # Bounds memory when many logins arrive at once.


class Denied(Exception):
    """Wrong user ID or password, or a disabled account. Deliberately one reason."""


class Locked(Exception):
    pass


class Busy(Exception):
    pass


class Weak(Exception):
    pass


def _scrypt(password, salt):
    if not _hashing.acquire(timeout=10):
        raise Busy
    try:
        return hashlib.scrypt(password.encode(), salt=salt, n=N, r=R, p=P, maxmem=64 * 2 ** 20, dklen=32)
    finally:
        _hashing.release()


def hash_password(password):
    salt = secrets.token_bytes(16)
    return 'scrypt$' + base64.b64encode(salt).decode() + '$' + base64.b64encode(_scrypt(password, salt)).decode()


def verify(password, stored):
    _, salt, digest = stored.split('$')
    return secrets.compare_digest(_scrypt(password, base64.b64decode(salt)), base64.b64decode(digest))


_DUMMY = 'scrypt$' + base64.b64encode(bytes(16)).decode() + '$' + base64.b64encode(bytes(32)).decode()


def check_strength(password, username):
    p = password.lower()
    if not 10 <= len(password) <= 128 or len(set(p)) < 5 or p in COMMON or username.lower() in p:
        raise Weak


def check_username(username):
    if not re.fullmatch(r'[a-z][a-z0-9._-]{2,29}', username):
        raise ValueError('User ID: 3 to 30 small letters, digits, dot, dash or underscore, starting with a letter')


def temporary_password():
    letters = 'abcdefghjkmnpqrstuvwxyz23456789'  # Nothing that looks alike when read aloud or written down.
    return '-'.join(''.join(secrets.choice(letters) for _ in range(4)) for _ in range(4))


def event(c, actor, action, target=''):
    c.execute('INSERT INTO admin_events(at,actor,action,target) VALUES(?,?,?,?)',
              (config.now().isoformat(), actor, action, target))


# What an account may do. A super admin may do everything, always.
PERMS = ('add', 'edit_any', 'delete_any', 'fetch', 'history', 'accounts')
DEFAULTS = {'super': PERMS, 'admin': PERMS, 'staff': ('add', 'edit_any', 'fetch', 'history')}
ADMIN_ONLY = {'accounts'}


def clean_perms(role, perms):
    """Known access only, and nothing that the role may never hold."""
    return [p for p in PERMS if p in perms and not (role == 'staff' and p in ADMIN_ONLY)]


def public(u):
    perms = list(PERMS) if u['role'] == 'super' else clean_perms(u['role'], u['perms'].split(','))
    return {k: u[k] for k in ('id', 'username', 'name', 'role', 'active', 'must_change')} | {'perms': perms}


def has_super():
    with store.db() as c:
        return c.execute("SELECT 1 FROM users WHERE role='super' AND active=1").fetchone() is not None


def create_user(username, name, password, role, actor, must_change):
    check_username(username)
    hashed = hash_password(password)
    with store.db() as c:
        c.execute('INSERT INTO users(username,name,password,role,active,must_change,created_at,perms,deleted) VALUES(?,?,?,?,1,?,?,?,0)',
                  (username, name, hashed, role, int(must_change), config.now().isoformat(), ','.join(DEFAULTS[role])))
        event(c, actor, 'user-add', f'{username} ({role})')
        return public(c.execute('SELECT * FROM users WHERE username=?', (username,)).fetchone())


def _reserve_try(username):
    """Count the attempt before checking it, so parallel guesses cannot slip past the limit. Unknown user IDs are
    counted the same way, so a lock does not reveal which accounts exist."""
    now = time.time()
    with store.db() as c:
        c.execute('BEGIN IMMEDIATE')
        c.execute('DELETE FROM login_tries WHERE since<?', (now - LOCK,))
        r = c.execute('SELECT tries FROM login_tries WHERE username=?', (username,)).fetchone()
        if r and r['tries'] >= TRIES:
            return False
        if r:
            c.execute('UPDATE login_tries SET tries=tries+1, since=? WHERE username=?', (now, username))
            if r['tries'] + 1 == TRIES and c.execute('SELECT 1 FROM users WHERE username=?', (username,)).fetchone():
                event(c, username, 'locked', username)
        else:
            c.execute('INSERT INTO login_tries VALUES(?,1,?)', (username, now))
        return True


def _new_session(c, user_id):
    token, now = secrets.token_urlsafe(32), time.time()
    c.execute('DELETE FROM sessions WHERE seen<? OR created<?', (now - IDLE, now - ABSOLUTE))
    c.execute('INSERT INTO sessions VALUES(?,?,?,?)', (_digest(token), user_id, now, now))
    return token


def _digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def login(username, password):
    username = username.strip().lower()
    if not _reserve_try(username):
        raise Locked
    with store.db() as c:
        u = c.execute('SELECT * FROM users WHERE username=?', (username,)).fetchone()
    ok = verify(password, u['password'] if u and u['password'] else _DUMMY)  # Same work whether or not the account exists.
    if not (u and ok and u['active']):
        raise Denied
    with store.db() as c:
        c.execute('BEGIN IMMEDIATE')
        # The account may have been disabled or reset while the password was being checked.
        again = c.execute('SELECT * FROM users WHERE id=?', (u['id'],)).fetchone()
        if not again['active'] or again['password'] != u['password']:
            raise Denied
        c.execute('DELETE FROM login_tries WHERE username=?', (username,))
        event(c, username, 'login')
        return _new_session(c, u['id']), public(again)


def session_user(token):
    if not token:
        return None
    now = time.time()
    with store.db() as c:
        r = c.execute('''SELECT u.*, s.seen, s.created AS started FROM sessions s JOIN users u ON u.id=s.user_id
            WHERE s.token=? AND u.active=1''', (_digest(token),)).fetchone()
        if not r or r['seen'] < now - IDLE or r['started'] < now - ABSOLUTE:
            return None
        if r['seen'] < now - 30:
            c.execute('UPDATE sessions SET seen=? WHERE token=?', (now, _digest(token)))
        return public(r)


def logout(token, user):
    with store.db() as c:
        c.execute('DELETE FROM sessions WHERE token=?', (_digest(token),))
        event(c, user['username'], 'logout')


def change_password(user, current, new):
    if not _reserve_try(user['username']):
        raise Locked
    with store.db() as c:
        stored = c.execute('SELECT password FROM users WHERE id=?', (user['id'],)).fetchone()[0]
    if not verify(current, stored):
        raise Denied
    if current == new:
        raise Weak
    check_strength(new, user['username'])
    hashed = hash_password(new)
    with store.db() as c:
        c.execute('BEGIN IMMEDIATE')
        if not c.execute('UPDATE users SET password=?, must_change=0 WHERE id=? AND password=? AND active=1',
                         (hashed, user['id'], stored)).rowcount:
            raise Denied
        c.execute('DELETE FROM sessions WHERE user_id=?', (user['id'],))  # Sign out everywhere else.
        c.execute('DELETE FROM login_tries WHERE username=?', (user['username'],))
        event(c, user['username'], 'password-change', user['username'])
        return _new_session(c, user['id'])


def users(viewer):
    with store.db() as c:
        rows = [public(u) for u in c.execute('SELECT * FROM users WHERE deleted=0 ORDER BY username')]
    rows = rows if viewer['role'] == 'super' else [u for u in rows if u['role'] == 'staff']
    return sorted(rows, key=lambda u: ('super', 'admin', 'staff').index(u['role']))


def _target(c, user_id, actor):
    """The account, if this person may manage it: a super admin manages admins and staff, an admin manages staff.
    Super admins are managed only from the computer itself, so a stolen session can never lock them out."""
    u = c.execute("SELECT * FROM users WHERE id=? AND deleted=0 AND role!='super'", (user_id,)).fetchone()
    return u if u and (actor['role'] == 'super' or u['role'] == 'staff') else None


def set_active(user_id, active, actor):
    with store.db() as c:
        c.execute('BEGIN IMMEDIATE')
        u = _target(c, user_id, actor)
        if not u:
            return False
        c.execute('UPDATE users SET active=? WHERE id=?', (int(active), user_id))
        c.execute('DELETE FROM sessions WHERE user_id=?', (user_id,))
        event(c, actor['username'], 'user-enable' if active else 'user-disable', u['username'])
        return True


def sign_out(user_id, actor):
    with store.db() as c:
        c.execute('BEGIN IMMEDIATE')
        u = _target(c, user_id, actor)
        if not u:
            return False
        c.execute('DELETE FROM sessions WHERE user_id=?', (user_id,))
        event(c, actor['username'], 'user-signout', u['username'])
        return True


def update_user(user_id, name, role, perms, actor):
    with store.db() as c:
        c.execute('BEGIN IMMEDIATE')
        u = _target(c, user_id, actor)
        if not u:
            return False
        perms = clean_perms(role, perms)
        before = public(u)
        c.execute('UPDATE users SET name=?, role=?, perms=? WHERE id=?', (name, role, ','.join(perms), user_id))
        if role != u['role']:
            c.execute('DELETE FROM sessions WHERE user_id=?', (user_id,))
        changes = [f"name {u['name']} > {name}"] * (name != u['name']) + [f"{u['role']} > {role}"] * (role != u['role'])
        changes += [f'+{p}' for p in perms if p not in before['perms']] + [f'-{p}' for p in before['perms'] if p not in perms]
        if changes:
            event(c, actor['username'], 'user-edit', f"{u['username']}: {', '.join(changes)}")
        return True


def delete_user(user_id, actor):
    """The account and its password go; the user ID stays reserved, so history can never point at someone new."""
    with store.db() as c:
        c.execute('BEGIN IMMEDIATE')
        u = _target(c, user_id, actor)
        if not u:
            return False
        c.execute("UPDATE users SET deleted=1, active=0, password='', perms='' WHERE id=?", (user_id,))
        c.execute('DELETE FROM sessions WHERE user_id=?', (user_id,))
        event(c, actor['username'], 'user-delete', u['username'])
        return True


def _set_password(c, u, hashed, must_change, actor):
    c.execute('UPDATE users SET password=?, must_change=? WHERE id=?', (hashed, int(must_change), u['id']))
    c.execute('DELETE FROM sessions WHERE user_id=?', (u['id'],))
    c.execute('DELETE FROM login_tries WHERE username=?', (u['username'],))
    event(c, actor, 'password-reset', u['username'])


def reset_password(user_id, password, actor):
    hashed = hash_password(password)
    with store.db() as c:
        c.execute('BEGIN IMMEDIATE')
        u = _target(c, user_id, actor)
        if not u:
            return False
        _set_password(c, u, hashed, True, actor['username'])
        return True


def local_reset(username, password):
    """From manage.py on this computer: works for anyone, super admins included."""
    hashed = hash_password(password)
    with store.db() as c:
        c.execute('BEGIN IMMEDIATE')
        u = c.execute('SELECT * FROM users WHERE username=? AND deleted=0', (username,)).fetchone()
        if not u:
            return False
        _set_password(c, u, hashed, u['role'] != 'super', 'this-computer')
        return True
