from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import config
import main
import scraper
import store
from models import Rate

KEY = 'unit-test-admin-key-123'
HEAD = {'X-Admin-Key': KEY, 'Content-Type': 'application/json'}
FIX = Path(__file__).with_name('fixtures')


def fixture(name):
    return (FIX / name).read_text('utf8')


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(config, 'DB', str(tmp_path / 't.db'))
    monkeypatch.setattr(config, 'ADMIN_KEY', KEY)
    monkeypatch.setattr(config, 'ENABLE_SCHEDULER', False)
    main._recent.clear()
    with TestClient(main.app, raise_server_exceptions=False) as c:
        yield c


def put(c, day=None, top=900, arrival='1', low=500):
    body = ('{"auction_date":"%s","market":"Kolar","variety":"BV","min_price":%s,"avg_price":600,'
            '"max_price":%s,"arrival_mt":%s}' % (day or config.today(), low, top, arrival))
    return c.post('/api/v1/rates/manual', headers=HEAD, content=body).status_code


@pytest.mark.parametrize('key', ['', 'short', 'replace-with-a-long-random-secret'])
def test_unsafe_admin_keys_disabled(client, monkeypatch, key):
    monkeypatch.setattr(config, 'ADMIN_KEY', key)
    assert client.post('/api/v1/scrape/trigger', headers={'X-Admin-Key': key}).status_code == 401


def test_bad_keys_rejected(client):
    for key in (b'wrong', b'\xe9abc'):
        assert client.post('/api/v1/scrape/trigger', headers={b'X-Admin-Key': key}).status_code == 401


@pytest.mark.parametrize('kw', [{'arrival': 'Infinity'}, {'arrival': 'NaN'}, {'top': 'NaN'}, {'top': 'Infinity'},
                                {'low': 700}, {'day': '2999-01-01'}])
def test_bad_rates_are_422(client, kw):
    assert put(client, **kw) == 422
    assert client.get('/api/v1/rates/latest?market=Kolar').status_code == 200


def test_huge_alert_id(client):
    assert client.get('/api/v1/alerts/99999999999999999999').status_code == 422


def test_demo_rolls_forward(client, monkeypatch):
    later = config.today() + timedelta(days=31)
    monkeypatch.setattr(config, 'today', lambda: later)
    store.seed()
    assert len(client.get('/api/v1/rates/history').json()) == 60


def test_real_data_replaces_demo_series(client):
    assert put(client) == 200
    rows = client.get('/api/v1/rates/history?market=Kolar').json()
    assert [r['source'] for r in rows if r['variety'] == 'BV'] == ['manual']
    assert {r['source'] for r in rows if r['variety'] == 'CB'} == {'demo'}


def test_csb_never_overwrites_manual(client):
    put(client, top=900)
    with store.db() as c:
        store.save(c, Rate(auction_date=config.today(), market='Kolar', variety='BV', min_price=1, avg_price=2,
                           max_price=3), 'csb')
    assert client.get('/api/v1/rates/latest?market=Kolar').json()['rates'][0]['max_price'] == 900


def make_alert(c):
    a = c.post('/api/v1/alerts', json={'market': 'Kolar', 'variety': 'BV', 'threshold': 850}).json()
    return lambda: c.get(f"/api/v1/alerts/{a['id']}", headers={'X-Alert-Token': a['token']}).json()['matched_at']


def test_alert_matches_then_unmatches_on_correction(client):
    matched = make_alert(client)
    assert matched() is None
    put(client, top=900)
    assert matched()
    put(client, top=800)
    assert matched() is None


def test_alert_matches_auction_published_late(client):
    put(client, day=config.today() - timedelta(days=2), top=900)
    matched = make_alert(client)
    put(client, day=config.today() - timedelta(days=2), top=950)
    assert matched() is None
    put(client, day=config.today() - timedelta(days=1), top=900)
    assert matched()


def test_alert_private_and_rate_limited(client):
    matched = make_alert(client)
    assert matched() is None
    assert client.get('/api/v1/alerts/1').status_code == 404
    codes = [client.post('/api/v1/alerts', json={'variety': 'BV', 'threshold': 9}).status_code for _ in range(10)]
    assert codes == [201] * 9 + [429]


def test_expired_alert_removed(client):
    make_alert(client)
    with store.db() as c:
        c.execute("UPDATE alerts SET created_at='2020-01-01T00:00:00+05:30'")
    assert store.get_alert(1, 'x') is None
    with store.db() as c:
        assert c.execute('SELECT count(*) FROM alerts').fetchone()[0] == 0


def test_old_database_upgrades(tmp_path, monkeypatch):
    monkeypatch.setattr(config, 'DB', str(tmp_path / 'old.db'))
    with store.db() as c:
        c.execute('CREATE TABLE alerts(id INTEGER PRIMARY KEY,token_hash TEXT,market TEXT,variety TEXT,'
                  'threshold REAL,created_at TEXT,matched_at TEXT)')
        c.execute("INSERT INTO alerts VALUES(1,'h','Kolar','BV',1,'2026-11-30T10:00:00+05:30',NULL)")
    store.init()
    with store.db() as c:
        assert c.execute('SELECT baseline_date FROM alerts').fetchone()[0] == '2026-11-29'


def test_parse_real_prices_page():
    rows, issues = scraper.parse_prices(fixture('csb_prices.html'))
    got = {(r.market, r.variety): (r.min_price, r.avg_price, r.max_price) for r in rows}
    assert got == {('Ramanagara', 'CB'): (355, 705, 813), ('Siddlaghatta', 'CB'): (401, 702, 856),
                   ('Ramanagara', 'BV'): (350, 830, 1000), ('Siddlaghatta', 'BV'): (790, 874, 960)}
    assert not issues and all(r.auction_date == date(2026, 11, 30) and r.arrival_mt is None for r in rows)


def test_parse_real_bulletin():
    rows, issues = scraper.parse_bulletin(fixture('csb_bulletin.html'))
    got = {(r.market, r.variety): (r.min_price, r.avg_price, r.max_price) for r in rows}
    assert len(got) == 7 and not issues
    assert got['Kolar', 'BV'] == (578, 890, 999) and ('Kollegal', 'BV') not in got
    assert all(r.auction_date == date(2026, 11, 29) for r in rows)


def test_malformed_rows_reported():
    rows, issues = scraper.parse_prices(fixture('csb_prices.html').replace('813', 'oops'))
    assert len(rows) == 3 and len(issues) == 1


def test_unknown_bulletin_rejected():
    with pytest.raises(ValueError):
        scraper.parse_bulletin('<table><tr><td>hello</td></tr></table>')


@pytest.mark.parametrize('name', ['Ramanagaram', 'Sidlaghatta', 'Shidlaghatta', 'Kollegala', 'Kolara'])
def test_spellings(name):
    assert scraper.MARKET[scraper.norm(name)] in config.MARKETS


def test_scrape_status(client, monkeypatch):
    monkeypatch.setattr(scraper, 'fetch', lambda u: fixture(
        'csb_prices.html' if u == scraper.PRICES_URL else 'csb_bulletin.html'))
    assert scraper.scrape()['status'] == 'success'

    def down(u):
        raise RuntimeError('down')
    monkeypatch.setattr(scraper, 'fetch', down)
    assert scraper.scrape()['status'] == 'failed'
    assert client.get('/api/v1/status').json()['status'] == 'failed'


def scrape_with(monkeypatch, bulletin, prices):
    def fetch(url):
        page = prices if url == scraper.PRICES_URL else bulletin
        if page is None:
            raise RuntimeError('down')
        return page
    monkeypatch.setattr(scraper, 'fetch', fetch)
    return scraper.scrape()


def test_bad_row_covered_by_other_page_is_not_a_gap(client, monkeypatch):
    # Ramanagara CB: an impossible minimum in the bulletin, but valid and newer on the prices page.
    bad = fixture('csb_bulletin.html').replace('566', '5660')
    r = scrape_with(monkeypatch, bad, fixture('csb_prices.html'))
    assert r['status'] == 'success' and len(r['errors']) == 1 and 'Ramanagara/CB 2026-11-29' in r['errors'][0]
    assert client.get('/api/v1/status').json()['status'] == 'success'


def test_bad_row_without_cover_is_partial(client, monkeypatch):
    # Kolar BV appears only in the bulletin.
    r = scrape_with(monkeypatch, fixture('csb_bulletin.html').replace('999', '10'), fixture('csb_prices.html'))
    assert r['status'] == 'partial' and len(r['errors']) == 1


def test_older_row_does_not_cover_a_newer_rejection(client, monkeypatch):
    # The prices page is newer (30 Nov) and broken; the bulletin's 29 Nov row cannot stand in for it.
    r = scrape_with(monkeypatch, fixture('csb_bulletin.html'), fixture('csb_prices.html').replace('813', '8'))
    assert r['status'] == 'partial'


def test_page_down_or_undated_row_is_partial(client, monkeypatch):
    assert scrape_with(monkeypatch, None, fixture('csb_prices.html'))['status'] == 'partial'
    undated = fixture('csb_prices.html').replace('30-11-2026', 'soon', 1)
    assert scrape_with(monkeypatch, fixture('csb_bulletin.html'), undated)['status'] == 'partial'
