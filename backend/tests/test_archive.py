import gzip
import sqlite3
from datetime import date, timedelta

import pytest

import archive
import config
import main
import scraper
import store
from test_admin import A, add, other
from test_app import HEAD, client, fixture, scrape_with  # noqa: F401

BULLETIN, PRICES = fixture('csb_bulletin.html'), fixture('csb_prices.html')


def rows(sql='SELECT * FROM csb_records ORDER BY id'):
    with store.db() as c:
        return [dict(r) for r in c.execute(sql)]


def on(monkeypatch, day):
    monkeypatch.setattr(config, 'today', lambda: day)


def test_every_product_and_market_is_recorded_exactly(client):
    archive.record(scraper.PRICES_URL, PRICES)
    got = {(r['product'], r['market']): tuple(r[k] for k in ('auction_date', 'min_text', 'avg_text', 'max_text', 'quantity_text')) for r in rows()}
    assert got['Cross Breed Cocoons', 'Ramanagara'] == ('30-11-2026', '355', '705', '813', '9.34')
    assert got['Cross Breed Cocoons', 'Hindupur'] == ('28-10-2026', '350', '350', '350', '0.05')
    assert got['Bivoltine Hybrid Cocoon', 'Dharmapuri'][4] == '3.72'
    assert got['Raw Silk (Filature)', 'Karnataka Silk Exchange'] == ('30-11-2026', '3800', '3823', '4350', '')
    assert {'Bivoltine Seed Cocoon', 'Multivoltine Seed Cocoon'} <= {p for p, _ in got}


def test_bulletin_markets_the_app_does_not_show_are_recorded(client):
    archive.record(scraper.BULLETIN_URL, BULLETIN)
    got = {(r['product'].split()[0], r['market'].split()[0]): (r['auction_date'], r['min_text'], r['avg_text'], r['max_text']) for r in rows()}
    assert got['Cross', 'Vijayapura'] == ('29-11-2026', '525', '696', '770')
    assert got['Bivoltine', 'Kanakapura'] == ('29-11-2026', '782', '858', '895')
    assert ('Bivoltine', 'Kollegala') not in got  # Not traded: nothing was printed.
    assert len({m for _, m in got}) == 8


def test_rejected_rows_are_recorded_too(client, monkeypatch):
    r = scrape_with(monkeypatch, BULLETIN.replace('566', '5660'), PRICES)
    assert len(r['errors']) == 1
    assert any(x['min_text'] == '5660' for x in rows())


def test_same_figures_are_not_duplicated(client):
    assert archive.record(scraper.PRICES_URL, PRICES) > 0
    first = rows()
    assert archive.record(scraper.PRICES_URL, PRICES) == 0
    again = rows()
    assert len(again) == len(first) and again[0]['first_seen'] == first[0]['first_seen'] and again[0]['last_seen'] > first[0]['last_seen']
    assert len(rows('SELECT id FROM csb_pages')) == 1


def test_a_correction_keeps_both_figures(client, monkeypatch):
    scrape_with(monkeypatch, BULLETIN, PRICES)
    scrape_with(monkeypatch, BULLETIN, PRICES.replace('>813', '>815'))
    both = [r['max_text'] for r in rows() if r['market'] == 'Ramanagara' and r['product'].startswith('Cross Breed Coc') and r['auction_date'] == '30-11-2026']
    assert both == ['813', '815']
    shown = rows("SELECT max_price FROM rates WHERE market='Ramanagara' AND variety='CB' AND auction_date='2026-11-30'")
    assert shown == [{'max_price': 815.0}]


def test_whole_page_kept_only_when_figures_change(client):
    for html in (PRICES, PRICES.replace('S.No', 'Visitors 9'), PRICES.replace('>813', '>815')):
        archive.record(scraper.PRICES_URL, html)
    kept = rows('SELECT body FROM csb_pages ORDER BY id')
    assert [gzip.decompress(k['body']).decode('utf8') for k in kept] == [PRICES, PRICES.replace('>813', '>815')]


def test_new_auction_days_accumulate(client, monkeypatch):
    monkeypatch.setattr(config, 'today', lambda: date(2026, 12, 5))
    for d in ('30-11-2026', '01-12-2026', '02-12-2026'):
        scrape_with(monkeypatch, None, PRICES.replace('30-11-2026', d))
    assert len(rows("SELECT DISTINCT auction_date FROM rates WHERE market='Ramanagara' AND source='csb'")) == 3
    assert len(rows("SELECT DISTINCT auction_date FROM csb_records WHERE market='Ramanagara'")) == 3


@pytest.mark.parametrize('sql', ['DELETE FROM csb_records', "UPDATE csb_records SET avg_text='1'", "UPDATE csb_records SET first_seen='x'",
                                 'DELETE FROM csb_pages', "UPDATE csb_pages SET body='x'", "INSERT OR REPLACE INTO csb_records SELECT * FROM csb_records"])
def test_the_record_cannot_be_rewritten(client, sql):
    archive.record(scraper.PRICES_URL, PRICES)
    before = rows()
    with pytest.raises(sqlite3.IntegrityError), store.db() as c:
        c.execute(sql)
    assert rows() == before


def test_staff_actions_never_touch_the_record(client, monkeypatch):
    scrape_with(monkeypatch, BULLETIN, PRICES)
    before = rows()
    client.post(A + '/csb', headers=HEAD, json={'auction_date': '2026-11-30', 'market': 'Ramanagara', 'variety': 'BV', 'hidden': True})
    add(client, auction_date='2026-11-30', market='Siddlaghatta')
    assert rows() == before


def test_a_recording_fault_is_reported_but_does_not_lose_prices(client, monkeypatch):
    monkeypatch.setattr(archive, 'record', lambda *a: 1 / 0)
    r = scrape_with(monkeypatch, BULLETIN, PRICES)
    assert r['status'] == 'partial' and r['records'] == 11 and any('not archived' in e for e in r['errors'])


def test_a_page_that_stops_matching_is_still_kept(client, monkeypatch):
    scrape_with(monkeypatch, BULLETIN, '<html>New design 805</html>')
    assert any(gzip.decompress(p['body']) == b'<html>New design 805</html>' for p in rows('SELECT body FROM csb_pages'))


def test_backup_is_complete_readable_and_without_sessions(client, monkeypatch):
    scrape_with(monkeypatch, BULLETIN, PRICES)
    path = archive.backup()
    b = sqlite3.connect(path)
    with store.db() as c:
        for t in ('rates', 'csb_rates', 'csb_records', 'csb_pages', 'users', 'rate_changes', 'admin_events'):
            assert b.execute(f'SELECT * FROM {t}').fetchall() == [tuple(r) for r in c.execute(f'SELECT * FROM {t}')], t
        assert c.execute('SELECT count(*) FROM sessions').fetchone()[0] == 1
    assert b.execute('SELECT count(*) FROM sessions').fetchone()[0] == 0
    b.close()
    assert client.get(A + '/me').status_code == 200


def test_every_check_refreshes_todays_backup(client, monkeypatch):
    scrape_with(monkeypatch, BULLETIN, PRICES)
    main.check()
    assert [p.name for p in archive.folder().iterdir()] == [f'reshme-{config.today()}.db']


def test_backup_happens_even_when_csb_is_down(client, monkeypatch):
    def down(url):
        raise RuntimeError('down')
    monkeypatch.setattr(scraper, 'fetch', down)
    main.check()
    assert archive.last_backup() == str(config.today())


def test_a_failed_backup_leaves_the_last_good_one(client, monkeypatch):
    good = archive.backup().read_bytes()
    monkeypatch.setattr(archive.os, 'replace', lambda *a: (_ for _ in ()).throw(OSError('disk full')))
    main.check()
    assert (archive.folder() / f'reshme-{config.today()}.db').read_bytes() == good


def test_backup_restores(client, monkeypatch, tmp_path):
    scrape_with(monkeypatch, BULLETIN, PRICES)
    path = archive.backup()
    want = rows()
    monkeypatch.setattr(config, 'DB', str(path))
    store.init()
    assert rows() == want


def test_old_backups_are_thinned_but_nothing_else_is_touched(client):
    f, today = archive.folder(), config.today()
    f.mkdir(parents=True, exist_ok=True)
    for i in range(120):
        (f / f'reshme-{today - timedelta(days=i)}.db').write_text('x')
    mine = [f / 'reshme-20200101-120000-before-delete.db', f / 'notes.txt', f.parent / 'reshme-2020-01-01.db']
    [m.write_text('keep') for m in mine]
    archive.prune()
    left = sorted(p.name for p in f.iterdir() if archive.DAILY.fullmatch(p.name))
    assert all(f'reshme-{today - timedelta(days=i)}.db' in left for i in range(31))
    assert 31 < len(left) <= 31 + 5 and all(m.exists() for m in mine)


def report(c):
    return c.get(A + '/records').json()


def test_report_shows_each_day_and_what_is_missing(client, monkeypatch):
    real = config.today()
    scrape_with(monkeypatch, BULLETIN, PRICES)
    on(monkeypatch, real + timedelta(days=2))
    r = report(client)
    d = {x['day']: x for x in r['days']}
    assert (d[str(real)]['checks'], d[str(real)]['worked']) == (1, 1)
    assert d[str(real + timedelta(days=1))]['checks'] == 0 and d[str(real + timedelta(days=1))]['prices'] == []
    assert d['2026-11-30']['before'] is True and len(d['2026-11-30']['prices']) == 4
    assert r['real_prices'] == 11 and r['csb_records'] > 20


def test_report_flags_stale_collection(client, monkeypatch):
    assert report(client)['stale'] is True
    scrape_with(monkeypatch, BULLETIN, PRICES)
    assert report(client)['stale'] is False
    now = config.now() + timedelta(hours=27)
    monkeypatch.setattr(config, 'now', lambda: now)
    assert archive.report()['stale'] is True


def test_failed_checks_do_not_count_as_collected(client, monkeypatch):
    scrape_with(monkeypatch, None, None)
    r = report(client)
    assert r['stale'] is True and (r['days'][0]['checks'], r['days'][0]['worked']) == (1, 0)


def test_demo_prices_never_appear_in_the_report(client):
    assert report(client)['real_prices'] == 0 and all(not d['prices'] for d in report(client)['days'])


def test_record_pages(client):
    archive.record(scraper.PRICES_URL, PRICES)
    page = client.get(A + '/records/csb').json()
    assert page[0]['id'] > page[-1]['id'] and page[-1]['product'] == 'Cross Breed Cocoons'
    assert client.get(A + '/records/csb', params={'before': page[1]['id']}).json() == page[2:]


def test_history_access_is_needed(client):
    asha = other(client)
    assert asha.get(A + '/records').status_code == 200
    with store.db() as c:
        c.execute("UPDATE users SET perms='add' WHERE username='asha'")
    assert asha.get(A + '/records').status_code == 403 and asha.get(A + '/records/csb').status_code == 403


def test_checks_are_scheduled_through_the_day(client, monkeypatch):
    jobs = {j.id: str(j.trigger) for j in main.schedule(start=False).get_jobs()}
    assert "hour='8-22/2'" in jobs['check'] and "minute='30'" in jobs['check']
