"""Adapters for the two Central Silk Board (CSB) reeling cocoon price pages.

Unrecognized layouts are rejected, and malformed rows for our markets are reported, never guessed.
"""
import logging
import re
import threading
import time
from datetime import datetime

import httpx
from bs4 import BeautifulSoup

import config
import store
from models import Rate

log = logging.getLogger('reshme')
PRICES_URL = 'https://csb.gov.in/Statistics/silk-prices'
BULLETIN_URL = 'https://csb.gov.in/statistics/silk-bulletin/reeling-cocoons-prices'
ALIASES = {
    'Ramanagara': ('ramanagara', 'ramanagaram', 'ramanagar'),
    'Siddlaghatta': ('siddlaghatta', 'sidlaghatta', 'shidlaghatta', 'siddalaghatta', 'shidlagatta', 'sidlagatta'),
    'Kollegal': ('kollegal', 'kollegala'),
    'Kolar': ('kolar', 'kolara'),
}
MARKET = {alias: market for market, names in ALIASES.items() for alias in names}
GOODS = {'cross breed cocoons': 'CB', 'bivoltine hybrid cocoon': 'BV', 'bivoltine hybrid cocoons': 'BV'}
_lock = threading.Lock()


def norm(s):
    return re.sub(r'[^a-z0-9]+', ' ', s.lower()).strip()


def text(el):
    return el.get_text(' ', strip=True)


def cells(tr):
    return [text(x) for x in tr.find_all(['td', 'th'], recursive=False)]


def number(s):
    return float(re.sub(r'[,₹\s]', '', s))


def parse_date(s):
    for fmt in ('%d-%m-%Y', '%d/%m/%Y', '%d.%m.%Y', '%Y-%m-%d'):
        try:
            return datetime.strptime(s.strip(), fmt).date()
        except ValueError:
            pass
    raise ValueError(f'Unrecognized date {s[:20]!r}')


def parse_prices(html):
    """Outer S.No/Goods/Description table, with one price table nested per product."""
    rows, issues = [], []
    for inner in BeautifulSoup(html, 'html.parser').select('td table'):
        outer_cells = inner.find_parent('tr').find_all('td', recursive=False)
        variety = GOODS.get(norm(text(outer_cells[1]))) if len(outer_cells) > 1 else None
        if not variety:
            continue
        trs = inner.find_all('tr')
        head = [norm(x) for x in cells(trs[0])] if trs else []
        if not {'market', 'date', 'min', 'max', 'average'} <= set(head):
            issues.append(f'{variety}: unexpected columns')
            continue
        for tr in trs[1:]:
            values = cells(tr)
            d = dict(zip(head, values))
            market = MARKET.get(norm(d.get('market', '')))
            if not market:
                continue  # A market this app does not cover.
            try:
                if len(values) != len(head):
                    raise ValueError('wrong column count')
                qty = d.get('quantity', '')
                rows.append(Rate(auction_date=parse_date(d['date']), market=market, variety=variety,
                                 min_price=number(d['min']), avg_price=number(d['average']), max_price=number(d['max']),
                                 arrival_mt=number(qty) if config.CSB_QUANTITY_IS_MT and qty not in ('', '-') else None))
            except ValueError as e:
                issues.append(f'{market}/{variety}: {str(e)[:120]}')
    return rows, issues


def parse_bulletin(html):
    """Karnataka bulletin: auction date and unit in the heading, CB then BV price columns."""
    soup = BeautifulSoup(html, 'html.parser')
    page = text(soup)
    heading = re.search(r'TRANSACTED IN KARNATAKA ON\s+(\d{1,2}[-/.]\d{1,2}[-/.]\d{4})', page, re.I)
    if not heading or not re.search(r'Rs\.?.{0,20}/\s*Kg', page, re.I):
        raise ValueError('Bulletin date or Rs/Kg unit not found')
    day = parse_date(heading[1])
    rows, issues = [], []
    for table in soup.find_all('table'):
        trs = table.find_all('tr')
        if len(trs) < 3:
            continue
        top, sub = [norm(x) for x in cells(trs[0])], [norm(x) for x in cells(trs[1])]
        if not (len(top) == 4 and top[1].startswith('markets') and top[2].startswith('cross breed')
                and top[3].startswith('bivoltine') and [x.split(' ')[0] for x in sub] == ['min', 'max', 'avg'] * 2):
            continue
        for tr in trs[2:]:
            v = cells(tr)
            market = MARKET.get(norm(v[1])) if len(v) > 1 else None
            if not market:
                continue
            if len(v) != 8:
                issues.append(f'{market}: wrong column count')
                continue
            for variety, (lo, hi, avg) in (('CB', v[2:5]), ('BV', v[5:8])):
                if all(x in ('', '-') for x in (lo, hi, avg)):
                    continue  # Not traded that day.
                try:
                    rows.append(Rate(auction_date=day, market=market, variety=variety, min_price=number(lo),
                                     avg_price=number(avg), max_price=number(hi)))
                except ValueError as e:
                    issues.append(f'{market}/{variety}: {str(e)[:120]}')
    return rows, issues


SOURCES = ((BULLETIN_URL, parse_bulletin), (PRICES_URL, parse_prices))


def fetch(url, attempts=3):
    for i in range(attempts):
        try:
            r = httpx.get(url, timeout=20, follow_redirects=True,
                          headers={'User-Agent': 'ReshmeTrack/1.0 (public market data reader)'})
            r.raise_for_status()
            return r.text
        except httpx.HTTPError:
            if i == attempts - 1:
                raise
            time.sleep(2 ** i)


def scrape():
    if not _lock.acquire(blocking=False):
        return {'status': 'busy', 'records': 0, 'errors': []}
    try:
        errors, records = [], 0
        for url, parse in SOURCES:
            try:
                rows, issues = parse(fetch(url))
                if not rows:
                    issues.append('No supported rows found')
                with store.db() as c:
                    for r in rows:
                        store.save(c, r, 'csb', url)
                records += len(rows)
                errors += [f'{url}: {i}' for i in issues]
            except Exception as e:
                log.warning('Scrape of %s failed', url, exc_info=True)
                errors.append(f'{url}: {type(e).__name__}: {str(e)[:180]}')
        status = ('partial' if errors else 'success') if records else 'failed'
        store.log_scrape(status, '; '.join(errors))
        return {'status': status, 'records': records, 'errors': errors}
    finally:
        _lock.release()
