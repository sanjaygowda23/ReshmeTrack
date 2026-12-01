import hashlib
import json
import random
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import timedelta

import config
from models import Rate

SCHEMA = '''
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS rates(
  auction_date TEXT, market TEXT, variety TEXT, min_price REAL, avg_price REAL, max_price REAL,
  arrival_mt REAL, source TEXT, source_url TEXT, updated_at TEXT,
  PRIMARY KEY(auction_date, market, variety));
CREATE TABLE IF NOT EXISTS alerts(
  id INTEGER PRIMARY KEY, token_hash TEXT, market TEXT, variety TEXT, threshold REAL,
  created_at TEXT, matched_at TEXT, baseline_date TEXT, matched_date TEXT);
CREATE TABLE IF NOT EXISTS csb_rates(
  auction_date TEXT, market TEXT, variety TEXT, min_price REAL, avg_price REAL, max_price REAL,
  arrival_mt REAL, source TEXT, source_url TEXT, updated_at TEXT,
  PRIMARY KEY(auction_date, market, variety));
CREATE TABLE IF NOT EXISTS rate_changes(
  id INTEGER PRIMARY KEY, changed_at TEXT, actor TEXT, action TEXT,
  auction_date TEXT, market TEXT, variety TEXT, before TEXT, after TEXT);
CREATE TABLE IF NOT EXISTS rate_owners(
  auction_date TEXT, market TEXT, variety TEXT, username TEXT, PRIMARY KEY(auction_date, market, variety));
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, password TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('super','admin','staff')), active INTEGER NOT NULL, must_change INTEGER NOT NULL, created_at TEXT,
  perms TEXT NOT NULL DEFAULT '', deleted INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS hidden_csb(auction_date TEXT, market TEXT, variety TEXT, PRIMARY KEY(auction_date, market, variety));
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created REAL, seen REAL);
CREATE TABLE IF NOT EXISTS login_tries(username TEXT PRIMARY KEY, tries INTEGER, since REAL);
CREATE TABLE IF NOT EXISTS admin_events(id INTEGER PRIMARY KEY, at TEXT, actor TEXT, action TEXT, target TEXT);
CREATE TABLE IF NOT EXISTS csb_records(
  id INTEGER PRIMARY KEY, url TEXT, product TEXT, market TEXT, auction_date TEXT, min_text TEXT, avg_text TEXT,
  max_text TEXT, quantity_text TEXT, first_seen TEXT, last_seen TEXT,
  UNIQUE(url, product, market, auction_date, min_text, avg_text, max_text, quantity_text));
CREATE TABLE IF NOT EXISTS csb_pages(id INTEGER PRIMARY KEY, url TEXT, fetched_at TEXT, digest TEXT, body BLOB);
CREATE TRIGGER IF NOT EXISTS csb_records_no_delete BEFORE DELETE ON csb_records
  BEGIN SELECT RAISE(ABORT, 'the record cannot be changed'); END;
CREATE TRIGGER IF NOT EXISTS csb_records_no_replace BEFORE INSERT ON csb_records WHEN EXISTS(SELECT 1 FROM csb_records WHERE id=NEW.id)
  BEGIN SELECT RAISE(ABORT, 'the record cannot be changed'); END;
CREATE TRIGGER IF NOT EXISTS csb_pages_no_delete BEFORE DELETE ON csb_pages
  BEGIN SELECT RAISE(ABORT, 'the record cannot be changed'); END;
CREATE TRIGGER IF NOT EXISTS csb_pages_no_replace BEFORE INSERT ON csb_pages WHEN EXISTS(SELECT 1 FROM csb_pages WHERE id=NEW.id)
  BEGIN SELECT RAISE(ABORT, 'the record cannot be changed'); END;
CREATE TRIGGER IF NOT EXISTS csb_pages_no_update BEFORE UPDATE ON csb_pages
  BEGIN SELECT RAISE(ABORT, 'the record cannot be changed'); END;
CREATE TRIGGER IF NOT EXISTS csb_records_no_update BEFORE UPDATE OF id, url, product, market, auction_date, min_text, avg_text,
  max_text, quantity_text, first_seen ON csb_records
  BEGIN SELECT RAISE(ABORT, 'the record cannot be changed'); END;
CREATE TABLE IF NOT EXISTS scrape_log(
  id INTEGER PRIMARY KEY, attempted_at TEXT, status TEXT, detail TEXT);
CREATE TRIGGER IF NOT EXISTS rate_changes_no_update BEFORE UPDATE ON rate_changes
  BEGIN SELECT RAISE(ABORT, 'history cannot be changed'); END;
CREATE TRIGGER IF NOT EXISTS rate_changes_no_delete BEFORE DELETE ON rate_changes
  BEGIN SELECT RAISE(ABORT, 'history cannot be changed'); END;
CREATE TRIGGER IF NOT EXISTS admin_events_no_update BEFORE UPDATE ON admin_events
  BEGIN SELECT RAISE(ABORT, 'history cannot be changed'); END;
CREATE TRIGGER IF NOT EXISTS admin_events_no_delete BEFORE DELETE ON admin_events
  BEGIN SELECT RAISE(ABORT, 'history cannot be changed'); END;
'''


@contextmanager
def db():
    c = sqlite3.connect(config.DB, timeout=15)
    c.row_factory = sqlite3.Row
    try:
        yield c
        c.commit()
    finally:
        c.close()


def init():
    with db() as c:
        c.executescript(SCHEMA)
        # Accounts made when there were only owners and staff.
        old = c.execute("SELECT sql FROM sqlite_master WHERE name='users'").fetchone()[0]
        if "'owner'" in old:
            c.executescript("""BEGIN IMMEDIATE;
                CREATE TABLE users_new(
                  id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, password TEXT NOT NULL,
                  role TEXT NOT NULL CHECK(role IN ('super','admin','staff')), active INTEGER NOT NULL, must_change INTEGER NOT NULL,
                  created_at TEXT, perms TEXT NOT NULL DEFAULT '', deleted INTEGER NOT NULL DEFAULT 0);
                INSERT INTO users_new SELECT id, username, name, password, CASE role WHEN 'owner' THEN 'super' ELSE 'staff' END,
                  active, must_change, created_at, 'add,edit_any,fetch,history', 0 FROM users;
                DROP TABLE users; ALTER TABLE users_new RENAME TO users; COMMIT;""")
        # CSB's own figures are kept apart, so that removing a manual entry can bring them back.
        c.execute("INSERT OR IGNORE INTO csb_rates SELECT * FROM rates WHERE source='csb'")
        # Upgrade databases created before these columns existed.
        columns = {r['name'] for r in c.execute('PRAGMA table_info(alerts)')}
        for name in ('baseline_date', 'matched_date'):
            if name not in columns:
                c.execute(f'ALTER TABLE alerts ADD COLUMN {name} TEXT')
        c.execute("UPDATE alerts SET baseline_date=date(substr(created_at,1,10),'-1 day') WHERE baseline_date IS NULL")


def _hidden(c, key):
    return c.execute('SELECT 1 FROM hidden_csb WHERE auction_date=? AND market=? AND variety=?', key).fetchone() is not None


def save(c, rate, source, url=None):
    """Upsert a rate. Precedence for the same auction: manual > csb > demo."""
    d = rate.model_dump(mode='json')
    values = (d['auction_date'], d['market'], d['variety'], d['min_price'], d['avg_price'], d['max_price'],
              d['arrival_mt'], source, url, config.now().isoformat())
    if source == 'csb':
        c.execute('''INSERT INTO csb_rates VALUES(?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(auction_date,market,variety) DO UPDATE SET
              min_price=excluded.min_price, avg_price=excluded.avg_price, max_price=excluded.max_price,
              arrival_mt=COALESCE(excluded.arrival_mt, csb_rates.arrival_mt),
              source_url=excluded.source_url, updated_at=excluded.updated_at''', values)
        if _hidden(c, values[:3]):
            return  # A super admin withdrew this figure; keep it out of sight.
    c.execute('''INSERT INTO rates VALUES(?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(auction_date,market,variety) DO UPDATE SET
          min_price=excluded.min_price, avg_price=excluded.avg_price, max_price=excluded.max_price,
          arrival_mt=CASE WHEN excluded.source='csb' AND rates.source='csb'
                          THEN COALESCE(excluded.arrival_mt, rates.arrival_mt) ELSE excluded.arrival_mt END,
          source=excluded.source, source_url=excluded.source_url, updated_at=excluded.updated_at
        WHERE excluded.source='manual' OR rates.source='demo'
           OR (excluded.source='csb' AND rates.source='csb')''',
        values)
    if source != 'demo':
        evaluate_alerts(c, d['auction_date'], d['market'], d['variety'])


def evaluate_alerts(c, day, market, variety):
    """Match auctions newer than those known at alert creation; undo a match if its price is corrected."""
    top = c.execute('SELECT max_price FROM rates WHERE auction_date=? AND market=? AND variety=?',
                    (day, market, variety)).fetchone()[0]
    c.execute('''UPDATE alerts SET matched_at=NULL, matched_date=NULL
        WHERE market=? AND variety=? AND matched_date=? AND threshold>?''', (market, variety, day, top))
    if day < str(config.today() - timedelta(days=7)):
        return  # Backfilled old auctions must not fire alerts.
    c.execute('''UPDATE alerts SET matched_at=?, matched_date=?
        WHERE market=? AND variety=? AND matched_at IS NULL AND baseline_date<? AND threshold<=?''',
        (config.now().isoformat(), day, market, variety, day, top))


class Conflict(Exception):
    """The entry changed since the administrator loaded it, or the new auction already has one."""


class Missing(Exception):
    """There is no such manual entry."""


class Forbidden(Exception):
    """This account's access does not cover that."""


def allowed(user, perm):
    return user['role'] == 'super' or perm in user['perms']


def may_remove(user, created_by):
    return allowed(user, 'delete_any') or (allowed(user, 'add') and created_by == user['username'])


def may_edit(user, created_by):
    return allowed(user, 'edit_any') or (allowed(user, 'add') and created_by == user['username'])


def _row(c, key):
    r = c.execute('SELECT * FROM rates WHERE auction_date=? AND market=? AND variety=?', key).fetchone()
    return dict(r) if r else None


def _manual(c, key, version):
    r = _row(c, key)
    if not r or r['source'] != 'manual':
        raise Missing
    if r['updated_at'] != version:
        raise Conflict
    return r


def _creator(c, key):
    r = c.execute('SELECT username FROM rate_owners WHERE auction_date=? AND market=? AND variety=?', key).fetchone()
    return r[0] if r else None


def _set_creator(c, key, username):
    c.execute('DELETE FROM rate_owners WHERE auction_date=? AND market=? AND variety=?', key)
    if username:
        c.execute('INSERT INTO rate_owners VALUES(?,?,?,?)', (*key, username))


def _record(c, user, action, key, before, after):
    c.execute("""INSERT INTO rate_changes(changed_at,actor,action,auction_date,market,variety,before,after)
        VALUES(?,?,?,?,?,?,?,?)""",
        (config.now().isoformat(), user['username'], action, *key, json.dumps(before), json.dumps(after)))


def _key(rate):
    return str(rate.auction_date), rate.market, rate.variety


def _recheck_alerts(c, key):
    """After an auction's price is withdrawn, undo alerts it matched and look again at recent real auctions."""
    day, market, variety = key
    c.execute('UPDATE alerts SET matched_at=NULL, matched_date=NULL WHERE market=? AND variety=? AND matched_date=?',
              (market, variety, day))
    for r in c.execute("""SELECT auction_date FROM rates WHERE market=? AND variety=? AND source!='demo'
            AND auction_date>=? ORDER BY auction_date""",
            (market, variety, str(config.today() - timedelta(days=7)))).fetchall():
        evaluate_alerts(c, r[0], market, variety)


def _withdraw(c, key):
    c.execute('DELETE FROM rates WHERE auction_date=? AND market=? AND variety=?', key)
    if not _hidden(c, key):
        c.execute('INSERT INTO rates SELECT * FROM csb_rates WHERE auction_date=? AND market=? AND variety=?', key)
    _recheck_alerts(c, key)
    return _row(c, key)


def add_manual(rate, user):
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        key = _key(rate)
        before = _row(c, key)
        if before and before['source'] == 'manual':
            raise Conflict  # Changing an existing entry is an edit, made knowingly.
        save(c, rate, 'manual')
        _set_creator(c, key, user['username'])
        _record(c, user, 'add', key, before, _row(c, key))


def edit_manual(key, version, rate, user):
    """Change an entry's prices, or move it to the right auction if it was saved under the wrong one."""
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        before, new, creator = _manual(c, key, version), _key(rate), _creator(c, key)
        if not may_edit(user, creator):
            raise Forbidden
        if new == key:
            save(c, rate, 'manual')
            _record(c, user, 'edit', key, before, _row(c, key))
            return
        if not may_remove(user, creator):
            raise Forbidden  # Moving an entry removes it from where it was.
        there = _row(c, new)
        if there and there['source'] == 'manual':
            raise Conflict
        _record(c, user, 'move-out', key, before, _withdraw(c, key))
        _set_creator(c, key, None)
        save(c, rate, 'manual')
        _set_creator(c, new, creator)
        _record(c, user, 'move-in', new, there, _row(c, new))


def delete_manual(key, version, user):
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        before = _manual(c, key, version)
        if not may_remove(user, _creator(c, key)):
            raise Forbidden
        restored = _withdraw(c, key)
        _set_creator(c, key, None)
        _record(c, user, 'delete', key, before, restored)
        return restored


def manual_rates(limit=100):
    with db() as c:
        return [dict(r) for r in c.execute("""SELECT r.*, k.avg_price AS csb_avg, o.username AS created_by FROM rates r
            LEFT JOIN csb_rates k USING(auction_date, market, variety)
            LEFT JOIN rate_owners o USING(auction_date, market, variety) WHERE r.source='manual'
            ORDER BY r.auction_date DESC, r.updated_at DESC LIMIT ?""", (limit,))]


def csb_list(limit=200):
    with db() as c:
        return [dict(r) for r in c.execute("""SELECT k.*, h.market IS NOT NULL AS hidden, r.source='manual' AS overridden
            FROM csb_rates k LEFT JOIN hidden_csb h USING(auction_date, market, variety)
            LEFT JOIN rates r USING(auction_date, market, variety)
            ORDER BY k.auction_date DESC, k.market, k.variety LIMIT ?""", (limit,))]


def set_hidden(key, hidden, user):
    """Withdraw a wrong CSB figure from the site, or bring it back. The figure itself is kept."""
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        if not c.execute('SELECT 1 FROM csb_rates WHERE auction_date=? AND market=? AND variety=?', key).fetchone():
            raise Missing
        if _hidden(c, key) == hidden:
            raise Conflict
        before = _row(c, key)
        c.execute('INSERT INTO hidden_csb VALUES(?,?,?)' if hidden else
                  'DELETE FROM hidden_csb WHERE auction_date=? AND market=? AND variety=?', key)
        if not before or before['source'] != 'manual':
            _withdraw(c, key)
        _record(c, user, 'hide' if hidden else 'unhide', key, before, _row(c, key))


def alert_list(limit=500):
    with db() as c:
        purge_alerts(c)
        return [dict(r) for r in c.execute(
            'SELECT id,market,variety,threshold,created_at,matched_date FROM alerts ORDER BY id DESC LIMIT ?', (limit,))]


def delete_alert(id):
    with db() as c:
        return c.execute('DELETE FROM alerts WHERE id=?', (id,)).rowcount > 0


def price_history(before, limit=50):
    with db() as c:
        return [dict(r) | {'before': json.loads(r['before']), 'after': json.loads(r['after'])} for r in c.execute(
            'SELECT * FROM rate_changes WHERE id<? ORDER BY id DESC LIMIT ?', (before, limit))]


def account_events(before, limit=50):
    with db() as c:
        return [dict(r) for r in c.execute('SELECT * FROM admin_events WHERE id<? ORDER BY id DESC LIMIT ?', (before, limit))]


def has_real(c, market, variety):
    return c.execute("SELECT 1 FROM rates WHERE market=? AND variety=? AND source!='demo' LIMIT 1",
                     (market, variety)).fetchone() is not None


def seed():
    """Keep a rolling 30 days of deterministic demo prices for series with no real data."""
    start = config.today() - timedelta(days=29)
    with db() as c:
        for market in config.MARKETS:
            for variety in config.VARIETIES:
                if has_real(c, market, variety):
                    continue
                for i in range(30):
                    day = start + timedelta(days=i)
                    rng = random.Random(f'{day}|{market}|{variety}')
                    avg = (680 if variety == 'BV' else 450) + rng.randint(-45, 45)
                    save(c, Rate(auction_date=day, market=market, variety=variety,
                                 min_price=avg - rng.randint(50, 100), avg_price=avg,
                                 max_price=avg + rng.randint(70, 150),
                                 arrival_mt=round(rng.uniform(3, 15), 2)), 'demo')


def latest(market):
    rows = []
    with db() as c:
        for variety in config.VARIETIES:
            r = c.execute('''SELECT * FROM rates WHERE market=? AND variety=?
                ORDER BY (source!='demo') DESC, auction_date DESC LIMIT 1''', (market, variety)).fetchone()
            if not r:
                continue
            d = dict(r)
            prev = c.execute('''SELECT avg_price FROM rates WHERE market=? AND variety=? AND auction_date<?
                AND (source='demo')=? ORDER BY auction_date DESC LIMIT 1''',
                (market, variety, d['auction_date'], d['source'] == 'demo')).fetchone()
            d['change'] = round(d['avg_price'] - prev[0], 2) if prev else None
            d['is_today'] = d['auction_date'] == str(config.today())
            rows.append(d)
    return rows


def history(market, days, variety=None):
    """Demo rows are hidden for any series that has real data, so the two are never mixed."""
    start = str(config.today() - timedelta(days=days - 1))
    out = []
    with db() as c:
        for v in ([variety] if variety else config.VARIETIES):
            out += [dict(r) for r in c.execute('''SELECT * FROM rates WHERE market=? AND variety=?
                AND auction_date>=? AND (source='demo')=?''', (market, v, start, not has_real(c, market, v)))]
    return sorted(out, key=lambda r: (r['auction_date'], r['variety']))


def log_scrape(status, detail):
    with db() as c:
        c.execute('INSERT INTO scrape_log(attempted_at,status,detail) VALUES(?,?,?)',
                  (config.now().isoformat(), status, detail))


def last_scrape():
    with db() as c:
        r = c.execute('SELECT attempted_at,status FROM scrape_log ORDER BY id DESC LIMIT 1').fetchone()
        return dict(r) if r else {'status': 'not_run'}


def _hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def purge_alerts(c):
    c.execute('DELETE FROM alerts WHERE created_at<?',
              ((config.now() - timedelta(days=config.ALERT_TTL_DAYS)).isoformat(),))


def create_alert(a):
    """Returns the new alert, or None when storage is at capacity."""
    token = secrets.token_urlsafe(32)
    with db() as c:
        purge_alerts(c)
        if c.execute('SELECT count(*) FROM alerts').fetchone()[0] >= config.ALERT_MAX_TOTAL:
            return None
        newest = c.execute("SELECT max(auction_date) FROM rates WHERE market=? AND variety=? AND source!='demo'",
                           (a.market, a.variety)).fetchone()[0]
        baseline = newest or str(config.today() - timedelta(days=1))
        cur = c.execute('''INSERT INTO alerts(token_hash,market,variety,threshold,created_at,baseline_date)
            VALUES(?,?,?,?,?,?)''', (_hash(token), a.market, a.variety, a.threshold, config.now().isoformat(), baseline))
        return {'id': cur.lastrowid, 'token': token, **a.model_dump()}


def get_alert(id, token):
    with db() as c:
        purge_alerts(c)
        r = c.execute('''SELECT id,market,variety,threshold,created_at,matched_at,matched_date FROM alerts
            WHERE id=? AND token_hash=?''', (id, _hash(token))).fetchone()
        return dict(r) if r else None
