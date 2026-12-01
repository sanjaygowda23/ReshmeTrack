import hashlib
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
CREATE TABLE IF NOT EXISTS scrape_log(
  id INTEGER PRIMARY KEY, attempted_at TEXT, status TEXT, detail TEXT);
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
        # Upgrade databases created before these columns existed.
        columns = {r['name'] for r in c.execute('PRAGMA table_info(alerts)')}
        for name in ('baseline_date', 'matched_date'):
            if name not in columns:
                c.execute(f'ALTER TABLE alerts ADD COLUMN {name} TEXT')
        c.execute("UPDATE alerts SET baseline_date=date(substr(created_at,1,10),'-1 day') WHERE baseline_date IS NULL")


def save(c, rate, source, url=None):
    """Upsert a rate. Precedence for the same auction: manual > csb > demo."""
    d = rate.model_dump(mode='json')
    c.execute('''INSERT INTO rates VALUES(?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(auction_date,market,variety) DO UPDATE SET
          min_price=excluded.min_price, avg_price=excluded.avg_price, max_price=excluded.max_price,
          arrival_mt=CASE WHEN excluded.source='csb' AND rates.source='csb'
                          THEN COALESCE(excluded.arrival_mt, rates.arrival_mt) ELSE excluded.arrival_mt END,
          source=excluded.source, source_url=excluded.source_url, updated_at=excluded.updated_at
        WHERE excluded.source='manual' OR rates.source='demo'
           OR (excluded.source='csb' AND rates.source='csb')''',
        (d['auction_date'], d['market'], d['variety'], d['min_price'], d['avg_price'], d['max_price'],
         d['arrival_mt'], source, url, config.now().isoformat()))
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
