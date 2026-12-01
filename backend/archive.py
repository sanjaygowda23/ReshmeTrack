"""The permanent record: what CSB published, word for word, and a verified copy of the database every day.

`rates` is what farmers see. `csb_records` is the evidence behind it: every product and market, including those the app
does not show and rows it rejects, as the exact text CSB printed. A corrected figure is a new record beside the old one.
"""
import gzip
import hashlib
import logging
import os
import re
import sqlite3
from datetime import timedelta
from pathlib import Path

from bs4 import BeautifulSoup

import config
import store

log = logging.getLogger('reshme')
DAILY = re.compile(r'reshme-(\d{4}-\d{2}-\d{2})\.db$')
KEEP_DAYS, KEEP_MONTHS = 30, 24


def _text(el):
    return el.get_text(' ', strip=True)


def _cells(tr):
    return [_text(x) for x in tr.find_all(['td', 'th'], recursive=False)]


def published_rows(html):
    """Every price row on either CSB page as (product, market, date, min, avg, max, quantity), untouched text."""
    soup, rows = BeautifulSoup(html, 'html.parser'), []
    for inner in soup.select('td table'):
        outer = inner.find_parent('tr').find_all('td', recursive=False)
        trs = inner.find_all('tr')
        head = [h.lower() for h in _cells(trs[0])] if trs else []
        if len(outer) < 2 or 'market' not in head or 'average' not in head:
            continue
        for tr in trs[1:]:
            d = dict(zip(head, _cells(tr)))
            rows.append((_text(outer[1]), *(d.get(k, '') for k in ('market', 'date', 'min', 'average', 'max', 'quantity'))))
    heading = re.search(r'TRANSACTED IN KARNATAKA ON\s+(\S+)', _text(soup), re.I)
    if heading:
        for table in soup.find_all('table'):
            trs = table.find_all('tr')
            top = _cells(trs[0]) if trs else []
            if len(top) != 4 or 'market' not in top[1].lower():
                continue
            for tr in trs[2:]:
                v = _cells(tr)
                for product, p in ((top[2], v[2:5]), (top[3], v[5:8])):
                    if len(v) > 1 and any(p):
                        lo, hi, avg = (p + ['', '', ''])[:3]
                        rows.append((product, v[1], heading[1], lo, avg, hi, ''))
    return rows


def record(url, html):
    """Returns how many records are new. A page is kept whole whenever any figure on it changes."""
    rows, now = published_rows(html), config.now().isoformat()
    digest = hashlib.sha256(repr(rows).encode()).hexdigest()
    new = 0
    with store.db() as c:
        c.execute('BEGIN IMMEDIATE')
        for r in rows:
            if not c.execute('''UPDATE csb_records SET last_seen=? WHERE url=? AND product=? AND market=? AND auction_date=?
                    AND min_text=? AND avg_text=? AND max_text=? AND quantity_text=?''', (now, url, *r)).rowcount:
                c.execute('INSERT INTO csb_records(url,product,market,auction_date,min_text,avg_text,max_text,quantity_text,'
                          'first_seen,last_seen) VALUES(?,?,?,?,?,?,?,?,?,?)', (url, *r, now, now))
                new += 1
        last = c.execute('SELECT digest FROM csb_pages WHERE url=? ORDER BY id DESC LIMIT 1', (url,)).fetchone()
        if not last or last[0] != digest:
            c.execute('INSERT INTO csb_pages(url,fetched_at,digest,body) VALUES(?,?,?,?)',
                      (url, now, digest, gzip.compress(html.encode('utf8'))))
    return new


def folder():
    return Path(config.DB).resolve().parent / 'backups' / 'daily'


def backup():
    """Replace today's copy with a fresh one, but only once the copy is proven readable and complete."""
    target = folder() / f'reshme-{config.today()}.db'
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_suffix('.part')
    part.unlink(missing_ok=True)
    source, copy = sqlite3.connect(config.DB, timeout=15), sqlite3.connect(part)
    try:
        source.backup(copy)
        if copy.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise RuntimeError('The backup copy is damaged')
        for t in ('rates', 'csb_rates', 'csb_records', 'rate_changes', 'users'):
            # The live table may have grown since, but the copy must never be short.
            if copy.execute(f'SELECT count(*) FROM {t}').fetchone()[0] == 0 < source.execute(f'SELECT count(*) FROM {t}').fetchone()[0]:
                raise RuntimeError(f'The backup copy has no {t}')
        # Sign-in sessions are not worth keeping in a copy.
        copy.execute('DELETE FROM sessions')
        copy.commit()
        copy.execute('PRAGMA journal_mode=DELETE')
    finally:
        copy.close()
        source.close()
    os.replace(part, target)
    prune()
    return target


def prune():
    """Keep 30 days, and the first copy of each month for two years. Touches only files this module named."""
    oldest, months = str(config.today() - timedelta(days=KEEP_DAYS)), {}
    dated = sorted((m[1], p) for p in folder().iterdir() if (m := DAILY.fullmatch(p.name)))
    for day, p in dated:
        months.setdefault(day[:7], p)
    monthly = set(list(months.values())[-KEEP_MONTHS:])
    for day, p in dated:
        if day < oldest and p not in monthly:
            p.unlink()


def last_backup():
    try:
        return max(m[1] for p in folder().iterdir() if (m := DAILY.fullmatch(p.name)))
    except (OSError, ValueError):
        return None


def report(days=30):
    """Day by day: was CSB checked, and which auctions are recorded?"""
    today = config.today()
    start = str(today - timedelta(days=days - 1))
    with store.db() as c:
        # Nothing to miss before the app began recording.
        began = c.execute('SELECT min(d) FROM (SELECT substr(min(attempted_at),1,10) d FROM scrape_log)').fetchone()[0] or str(today)
        checks = {r[0]: dict(r) for r in c.execute("""SELECT substr(attempted_at,1,10) AS day, count(*) AS checks,
            sum(status!='failed') AS worked FROM scrape_log WHERE attempted_at>=? GROUP BY 1""", (start,))}
        prices = {}
        for r in c.execute("""SELECT r.auction_date, r.market, r.variety, r.avg_price, r.source FROM rates r
                WHERE r.source!='demo' AND r.auction_date>=? ORDER BY r.market, r.variety""", (start,)):
            prices.setdefault(r['auction_date'], []).append(dict(r))
        last = c.execute("SELECT max(attempted_at) FROM scrape_log WHERE status!='failed'").fetchone()[0]
        totals = {t: c.execute(f'SELECT count(*) FROM {t}').fetchone()[0] for t in ('csb_records', 'csb_pages')}
        real = c.execute("SELECT count(*) FROM rates WHERE source!='demo'").fetchone()[0]
    rows, day = [], today
    while str(day) >= min(max(began, start), min(prices, default='9999')):
        k = checks.get(str(day), {})
        rows.append({'day': str(day), 'checks': k.get('checks', 0), 'worked': k.get('worked', 0) or 0,
                     'prices': prices.get(str(day), []), 'before': str(day) < began})
        day -= timedelta(days=1)
    stale = last is None or last < (config.now() - timedelta(hours=26)).isoformat()
    return {'days': rows, 'last_success': last, 'stale': stale, 'last_backup': last_backup(), 'real_prices': real, **totals}


def records(before, limit=100):
    with store.db() as c:
        return [dict(r) for r in c.execute('SELECT * FROM csb_records WHERE id<? ORDER BY id DESC LIMIT ?', (before, limit))]
