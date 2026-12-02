"""Writes the public demo's data: CSB prices only, as farmers see them. No accounts, staff entries, alerts or history.

    python export_demo.py ../frontend/public/demo.json
"""
import json
import sys
from datetime import date, timedelta

import config
import store

DAYS = 90


def snapshot():
    with store.db() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM rates WHERE source='csb' ORDER BY auction_date")]
        checked = c.execute("SELECT max(attempted_at) FROM scrape_log WHERE status!='failed'").fetchone()[0]
    if not rows:
        sys.exit('No CSB prices recorded yet.')
    # The demo's "today" is the day after the newest auction, so its prices read as they did when recorded.
    today = date.fromisoformat(max(r['auction_date'] for r in rows)) + timedelta(days=1)
    keep = ('auction_date', 'market', 'variety', 'min_price', 'avg_price', 'max_price', 'arrival_mt', 'source')
    markets = {}
    for m in config.MARKETS:
        mine = [r for r in rows if r['market'] == m and r['auction_date'] >= str(today - timedelta(days=DAYS))]
        latest = []
        for v in config.VARIETIES:
            series = [r for r in mine if r['variety'] == v]
            if series:
                last = {k: series[-1][k] for k in keep}
                last['change'] = round(series[-1]['avg_price'] - series[-2]['avg_price'], 2) if len(series) > 1 else None
                latest.append(last)
        markets[m] = {'latest': latest, 'history': [{k: r[k] for k in keep} for r in mine]}
    return {'today': str(today), 'checked': checked, 'status': {'attempted_at': checked, 'status': 'success'}, 'markets': markets}


if __name__ == '__main__':
    data = snapshot()
    with open(sys.argv[1], 'w', encoding='utf8', newline='\n') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    n = sum(len(m['history']) for m in data['markets'].values())
    print(f"{n} prices, newest auction before {data['today']}")
